import type {
  ClientContextInput,
  ClientToolDefinitionInput,
  ClientToolResultInputStatusEnum,
} from "@lingya-ai/agents-sdk/browser";

/** 与后端 ClientToolNaming 完全对齐的外部工具名正则（字母开头，长度 1-56）。 */
export const CLIENT_TOOL_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{0,55}$/;

const MAX_CONTEXT_TYPE_LENGTH = 32;
const MAX_CONTEXT_REVISION_LENGTH = 64;
const MAX_CONTEXT_SUMMARY_LENGTH = 1000;
const CONTEXT_TYPE_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/;

function normalizeClientContext(context: ClientContextInput): ClientContextInput {
  const rawType = context.type.trim().slice(0, MAX_CONTEXT_TYPE_LENGTH);
  const type = CONTEXT_TYPE_PATTERN.test(rawType) ? rawType : "host";
  const revision =
    context.revision == null ? null : context.revision.slice(0, MAX_CONTEXT_REVISION_LENGTH);
  const summary =
    context.summary == null ? null : context.summary.slice(0, MAX_CONTEXT_SUMMARY_LENGTH);
  const state =
    context.state && typeof context.state === "object" && !Array.isArray(context.state)
      ? context.state
      : {};
  return { type, revision, summary, state };
}

export interface ClientToolExecutionMeta {
  callId: string;
  toolCallId: string;
  conversationId: string;
  messageId: string;
  signal?: AbortSignal;
}

export interface ClientToolHandlerResult {
  status?: ClientToolResultInputStatusEnum;
  output?: Record<string, unknown> | null;
  errorMessage?: string | null;
  updatedContext?: ClientContextInput | null;
}

export interface RegisteredClientTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly?: boolean;
  timeoutSeconds?: number;
  handler: (
    args: Record<string, unknown>,
    meta: ClientToolExecutionMeta,
  ) => Promise<ClientToolHandlerResult> | ClientToolHandlerResult;
}

export interface RegisteredClientContextProvider {
  id: string;
  getContext: () => ClientContextInput | null;
}

export interface ResolvedClientInteraction {
  clientTools?: ClientToolDefinitionInput[];
  clientContext?: ClientContextInput | null;
}

export interface ClientToolExecutionRecord {
  callId: string;
  toolCallId: string;
  toolName: string;
  status: "PENDING" | "SUCCESS" | "ERROR" | "REJECTED" | "SKIPPED_STALE";
  timestamp: number;
  summary?: string;
}

/**
 * 页面级客户端工具与宿主上下文注册表。
 *
 * - 支持多组件动态挂载/卸载（StrictMode 安全，通过令牌引用比较防止误删新注册）
 * - 发送消息时按需快照当前 `clientTools` 与 `clientContext`
 * - 计划模式下自动过滤写类工具（仅保留 `readOnly === true`），防止触发 400 模式互斥
 */
export class ClientToolRegistry {
  private readonly tools = new Map<string, { token: symbol; tool: RegisteredClientTool }>();
  private readonly contexts = new Map<string, { token: symbol; provider: RegisteredClientContextProvider }>();
  private readonly listeners = new Set<() => void>();

  public registerTool(tool: RegisteredClientTool): () => void {
    if (!CLIENT_TOOL_NAME_REGEX.test(tool.name)) {
      throw new Error(
        `非法的客户端工具名 "${tool.name}"：必须匹配 ${CLIENT_TOOL_NAME_REGEX.source}`,
      );
    }
    const token = Symbol(tool.name);
    this.tools.set(tool.name, { token, tool });
    this.emit();
    return () => {
      const current = this.tools.get(tool.name);
      if (current?.token === token) {
        this.tools.delete(tool.name);
        this.emit();
      }
    };
  }

  public registerContext(provider: RegisteredClientContextProvider): () => void {
    const token = Symbol(provider.id);
    this.contexts.set(provider.id, { token, provider });
    this.emit();
    return () => {
      const current = this.contexts.get(provider.id);
      if (current?.token === token) {
        this.contexts.delete(provider.id);
        this.emit();
      }
    };
  }

  public getTool(name: string): RegisteredClientTool | undefined {
    return this.tools.get(name)?.tool;
  }

  public listToolDefinitions(options?: { planMode?: boolean }): ClientToolDefinitionInput[] {
    const planMode = options?.planMode === true;
    const result: ClientToolDefinitionInput[] = [];
    for (const { tool } of this.tools.values()) {
      if (planMode && !tool.readOnly) {
        continue;
      }
      result.push({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        readOnly: tool.readOnly ?? false,
        timeoutSeconds: tool.timeoutSeconds ?? 60,
      });
    }
    return result;
  }

  public resolveContext(): ClientContextInput | null {
    const snapshots: Array<{ id: string; context: ClientContextInput }> = [];
    for (const { provider } of this.contexts.values()) {
      const snapshot = provider.getContext();
      if (snapshot) {
        snapshots.push({ id: provider.id, context: normalizeClientContext(snapshot) });
      }
    }
    if (snapshots.length === 0) return null;
    if (snapshots.length === 1) return snapshots[0]!.context;

    // 多个上下文并存时聚合为 composite 快照，保持确定性并保留全部子状态
    const latest = snapshots[snapshots.length - 1]!.context;
    const rawRevision = snapshots
      .map((item) => `${item.id}:${item.context.revision ?? "0"}`)
      .join("|");
    const rawSummary =
      snapshots
        .map((item) => item.context.summary)
        .filter((text): text is string => Boolean(text))
        .join("；") || latest.summary || null;
    return normalizeClientContext({
      type: "composite",
      revision: rawRevision,
      summary: rawSummary,
      state: Object.fromEntries(
        snapshots.map((item) => [
          item.id,
          {
            type: item.context.type,
            revision: item.context.revision ?? null,
            state: item.context.state,
          },
        ]),
      ),
    });
  }

  /** 为单次聊天请求采集当前可用客户端工具与上下文快照。 */
  public resolveInteraction(options?: { planMode?: boolean; goalMode?: boolean }): ResolvedClientInteraction {
    // Goal 模式与客户端工具互斥，避免前端自动携带触发 400
    if (options?.goalMode === true) {
      return {};
    }
    const clientTools = this.listToolDefinitions({ planMode: options?.planMode });
    const clientContext = this.resolveContext();
    const resolved: ResolvedClientInteraction = {};
    if (clientTools.length > 0) {
      resolved.clientTools = clientTools;
    }
    if (clientContext) {
      resolved.clientContext = clientContext;
    }
    return resolved;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
