import type {
  AgentsClient,
  AiChatAwaitingClientActionBriefEvent,
  ClientToolResultInputStatusEnum,
} from "@lingya-ai/agents-sdk/browser";
import type { ClientToolExecutionRecord, ClientToolRegistry } from "./client-tool-registry";

export interface AwaitingClientActionDispatchContext {
  conversationId: string;
  messageId: string;
  /** 是否来自断线重连、传输切换或页面刷新后的事件重放。 */
  isReplayOrReconnect: boolean;
}

export interface ClientToolDispatcherOptions {
  client: AgentsClient;
  registry: ClientToolRegistry;
  signal?: AbortSignal;
  onExecutionRecord?: (record: ClientToolExecutionRecord) => void;
}

const MAX_SETTLED_CALL_IDS = 500;

/**
 * 客户端工具事件调度器。
 *
 * 严格保障四条协议不变量：
 * 1. `callId` 幂等去重：同页签内已处理或执行中的 `callId` 绝不重复执行。
 * 2. 重连/回放前置确认：`isReplayOrReconnect=true` 时先调 `GET /client-tool/{callId}/status`
 *    校验 `pending===true`，过期事件绝不执行，避免覆盖用户最新输入。
 * 3. 异常必回传：未注册工具、handler 抛错或用户拒绝一律回传 `ERROR`/`REJECTED`，
 *    立即唤醒服务端避免空等 60s 超时。
 * 4. 一次性令牌安全：每次调用直接走 `client.interactions.*`，不缓存或复用令牌。
 */
export class ClientToolDispatcher {
  private readonly inFlightCallIds = new Set<string>();
  private readonly settledCallIds = new Set<string>();
  private readonly settledQueue: string[] = [];
  private disposed = false;

  public constructor(private readonly options: ClientToolDispatcherOptions) {}

  public dispose(): void {
    this.disposed = true;
    this.inFlightCallIds.clear();
  }

  public isSettled(callId: string): boolean {
    return this.settledCallIds.has(callId);
  }

  public async dispatch(
    event: AiChatAwaitingClientActionBriefEvent,
    context: AwaitingClientActionDispatchContext,
  ): Promise<void> {
    if (this.disposed || this.options.signal?.aborted) return;

    const { callId, toolCallId, toolName, arguments: rawArgs } = event;
    if (this.settledCallIds.has(callId) || this.inFlightCallIds.has(callId)) {
      return;
    }

    this.inFlightCallIds.add(callId);
    try {
      if (context.isReplayOrReconnect) {
        const status = await this.options.client.interactions.getClientToolStatus(callId, {
          conversationId: context.conversationId,
          messageId: context.messageId,
          signal: this.options.signal,
        });
        if (this.disposed || this.options.signal?.aborted) return;
        if (!status.pending) {
          this.markSettled(callId);
          this.options.onExecutionRecord?.({
            callId,
            toolCallId,
            toolName,
            status: "SKIPPED_STALE",
            timestamp: Date.now(),
            summary: "重放事件已过期或已被处理，已跳过本地执行",
          });
          return;
        }
      }

      this.options.onExecutionRecord?.({
        callId,
        toolCallId,
        toolName,
        status: "PENDING",
        timestamp: Date.now(),
      });

      const registered = this.options.registry.getTool(toolName);
      if (!registered) {
        await this.submitOutcome(
          event,
          context,
          "ERROR",
          null,
          `客户端工具未注册或所在组件已卸载: ${toolName}`,
          this.options.registry.resolveContext(),
        );
        return;
      }

      try {
        const result = await registered.handler(rawArgs ?? {}, {
          callId,
          toolCallId,
          conversationId: context.conversationId,
          messageId: context.messageId,
          signal: this.options.signal,
        });
        if (this.disposed || this.options.signal?.aborted) return;

        const status: ClientToolResultInputStatusEnum = result.status ?? "SUCCESS";
        const updatedContext =
          result.updatedContext !== undefined
            ? result.updatedContext
            : this.options.registry.resolveContext();

        await this.submitOutcome(
          event,
          context,
          status,
          result.output ?? null,
          result.errorMessage ?? null,
          updatedContext,
        );
      } catch (error) {
        if (this.disposed || this.options.signal?.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        await this.submitOutcome(
          event,
          context,
          "ERROR",
          null,
          message || "客户端工具执行异常",
          this.options.registry.resolveContext(),
        );
      }
    } catch {
      // 网络断开或请求取消时不标记 settled，允许重连后重新经 /status 校验恢复
    } finally {
      this.inFlightCallIds.delete(callId);
    }
  }

  private async submitOutcome(
    event: AiChatAwaitingClientActionBriefEvent,
    context: AwaitingClientActionDispatchContext,
    status: ClientToolResultInputStatusEnum,
    output: Record<string, unknown> | null,
    errorMessage: string | null,
    updatedContext: ReturnType<ClientToolRegistry["resolveContext"]>,
  ): Promise<void> {
    if (this.disposed || this.options.signal?.aborted) return;

    await this.options.client.interactions.submitClientToolResult(
      {
        callId: event.callId,
        conversationId: context.conversationId,
        messageId: context.messageId,
        status,
        output,
        errorMessage,
        updatedContext,
      },
      { signal: this.options.signal },
    );

    this.markSettled(event.callId);
    this.options.onExecutionRecord?.({
      callId: event.callId,
      toolCallId: event.toolCallId,
      toolName: event.toolName,
      status,
      timestamp: Date.now(),
      summary: errorMessage ?? undefined,
    });
  }

  private markSettled(callId: string): void {
    if (this.settledCallIds.has(callId)) return;
    this.settledCallIds.add(callId);
    this.settledQueue.push(callId);
    while (this.settledQueue.length > MAX_SETTLED_CALL_IDS) {
      const oldest = this.settledQueue.shift();
      if (oldest) this.settledCallIds.delete(oldest);
    }
  }
}
