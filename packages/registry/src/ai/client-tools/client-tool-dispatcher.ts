import {
  normalizeToolAuthorization,
  type AiChatToolExecutionAwaitingClientActionEvent,
  type AwaitingClientActionDispatchContext,
  type ClientContextInput,
  type ClientToolDispatcherOptions,
  type ClientToolResultStatus,
} from "./types";

export type {
  AwaitingClientActionDispatchContext,
  ClientToolDispatcherOptions,
} from "./types";

const MAX_SETTLED_CALL_IDS = 500;

/**
 * 客户端工具事件调度器。
 *
 * 严格保障 5 条协议不变量：
 * 1. `callId` 幂等去重：同页签内已处理或执行中的 `callId` 绝不重复执行（500 条滑动窗口）。
 * 2. 重连/回放前置确认：`isReplayOrReconnect=true` 时先调 `GET /client-tool/{callId}/status`
 *    校验 `pending===true`，过期事件绝不执行，避免覆盖用户最新输入。
 * 3. 调度前二次权限复核：执行 `handler` 前按最新权限快照再次校验 `authorize()`，防会话期间撤权导致的 TOCTOU 越权。
 * 4. 异常/拒止必回传：未注册工具、鉴权拒绝、handler 抛错或用户拒绝一律回传 `ERROR`/`REJECTED`，
 *    立即唤醒服务端避免空等 60s 超时。
 * 5. 一次性令牌安全：每次直调 `client.interactions.*` 或注入回调，不缓存或复用令牌。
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
    event: AiChatToolExecutionAwaitingClientActionEvent,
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
        const status = await this.fetchStatus(callId, context);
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

      // 不变量 3：调度前二次复核最新权限快照，杜绝会话期间撤权导致的 TOCTOU 越权执行。
      if (registered.authorize) {
        let authAllowed = false;
        let authReason: string | undefined;
        try {
          const normalized = normalizeToolAuthorization(registered.authorize());
          authAllowed = normalized.allowed;
          authReason = normalized.reason;
        } catch (authError) {
          authAllowed = false;
          authReason =
            authError instanceof Error
              ? authError.message
              : "权限校验异常，已拒绝执行";
        }
        if (!authAllowed) {
          const reason =
            authReason?.trim() ||
            `当前用户已不再具备执行工具「${toolName}」的权限`;
          await this.submitOutcome(
            event,
            context,
            "REJECTED",
            {
              rejected: true,
              code: "permission_denied",
              toolName,
              reason,
            },
            reason,
            this.options.registry.resolveContext(),
          );
          return;
        }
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

        const status: ClientToolResultStatus = result.status ?? "SUCCESS";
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

  private async fetchStatus(
    callId: string,
    context: AwaitingClientActionDispatchContext,
  ) {
    const params = {
      conversationId: context.conversationId,
      messageId: context.messageId,
      signal: this.options.signal,
    };
    if (this.options.fetchStatus) {
      return this.options.fetchStatus(callId, params);
    }
    if (!this.options.client) {
      throw new Error("ClientToolDispatcher 缺少 client 或 fetchStatus 配置");
    }
    return this.options.client.interactions.getClientToolStatus(callId, params);
  }

  private async submitOutcome(
    event: AiChatToolExecutionAwaitingClientActionEvent,
    context: AwaitingClientActionDispatchContext,
    status: ClientToolResultStatus,
    output: Record<string, unknown> | null,
    errorMessage: string | null,
    updatedContext: ClientContextInput | null,
  ): Promise<void> {
    if (this.disposed || this.options.signal?.aborted) return;

    const payload = {
      callId: event.callId,
      conversationId: context.conversationId,
      messageId: context.messageId,
      status,
      output,
      errorMessage,
      updatedContext,
    };

    if (this.options.submitResult) {
      await this.options.submitResult(payload, {
        signal: this.options.signal,
      });
    } else if (this.options.client) {
      await this.options.client.interactions.submitClientToolResult(payload, {
        signal: this.options.signal,
      });
    } else {
      throw new Error("ClientToolDispatcher 缺少 client 或 submitResult 配置");
    }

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
