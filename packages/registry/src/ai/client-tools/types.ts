import type {
  AgentsClient,
  AiChatAwaitingClientActionBriefEvent,
  ClientContextInput,
  ClientToolCallStatusOutput,
  ClientToolDefinitionInput,
  ClientToolResultInput,
  ClientToolResultInputStatusEnum,
  ClientToolResultOutput,
} from "@lingya-ai/agents-sdk/browser";

export type AiChatToolExecutionAwaitingClientActionEvent =
  AiChatAwaitingClientActionBriefEvent;
export type ClientToolResultStatus = ClientToolResultInputStatusEnum;

export type {
  AgentsClient,
  AiChatAwaitingClientActionBriefEvent,
  ClientContextInput,
  ClientToolCallStatusOutput,
  ClientToolDefinitionInput,
  ClientToolResultInput,
  ClientToolResultInputStatusEnum,
  ClientToolResultOutput,
};

/**
 * 客户端工具实时权限判定结果。
 *
 * - 返回 `true` 或 `{ allowed: true }` 允许向模型暴露与执行；
 * - 返回 `false` 或 `{ allowed: false, reason? }` 自动隐藏（最小暴露）并在调度前拒止（防 TOCTOU）。
 */
export type ToolAuthorizationResult =
  | boolean
  | {
      allowed: boolean;
      reason?: string;
    };

/** 归一化后的权限判定结果。 */
export interface NormalizedToolAuthorization {
  allowed: boolean;
  reason?: string;
}

/** 将 `ToolAuthorizationResult` 归一化为 `{ allowed, reason? }`。 */
export function normalizeToolAuthorization(
  result: ToolAuthorizationResult | undefined,
): NormalizedToolAuthorization {
  if (result === undefined) return { allowed: true };
  if (typeof result === "boolean") return { allowed: result };
  return {
    allowed: result.allowed === true,
    ...(result.reason ? { reason: result.reason } : {}),
  };
}

/** 执行客户端工具时透传的调用元数据。 */
export interface ClientToolExecutionMeta {
  callId: string;
  toolCallId: string;
  conversationId: string;
  messageId: string;
  signal?: AbortSignal;
}

/** 客户端工具处理函数返回值。 */
export interface ClientToolHandlerResult {
  status?: ClientToolResultStatus;
  output?: Record<string, unknown> | null;
  errorMessage?: string | null;
  updatedContext?: ClientContextInput | null;
}

/** 注册到 `ClientToolRegistry` 的客户端工具定义。 */
export interface RegisteredClientTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly?: boolean;
  timeoutSeconds?: number;
  /**
   * 实时权限判定回调（可选）：
   * - 组装请求 `clientTools` 时自动剔除当前无权工具（最小暴露）；
   * - `ClientToolDispatcher` 执行前二次复核（防会话期间撤权导致的 TOCTOU 越权）。
   */
  authorize?: () => ToolAuthorizationResult;
  handler: (
    args: Record<string, unknown>,
    meta: ClientToolExecutionMeta,
  ) => Promise<ClientToolHandlerResult> | ClientToolHandlerResult;
}

/** 注册到 `ClientToolRegistry` 的宿主上下文提供器。 */
export interface RegisteredClientContextProvider {
  id: string;
  getContext: () => ClientContextInput | null;
}

/** 单回合聊天提交时解析出的客户端工具与上下文载荷。 */
export interface ResolvedClientInteraction {
  clientTools?: ClientToolDefinitionInput[];
  clientContext?: ClientContextInput | null;
}

/** 客户端工具本地调度执行轨迹记录。 */
export interface ClientToolExecutionRecord {
  callId: string;
  toolCallId: string;
  toolName: string;
  status: "PENDING" | "SUCCESS" | "ERROR" | "REJECTED" | "SKIPPED_STALE";
  timestamp: number;
  summary?: string;
}

/** 重连/回放及正常调度上下文。 */
export interface AwaitingClientActionDispatchContext {
  conversationId: string;
  messageId: string;
  /** 是否来自断线重连、传输切换或页面刷新后的事件重放。 */
  isReplayOrReconnect: boolean;
}

/** `ClientToolDispatcher` 构造参数（兼容 `client` 与显式传输回调注入）。 */
export interface ClientToolDispatcherOptions {
  /** 可选 SDK `AgentsClient` 实例；未传 `fetchStatus` / `submitResult` 时走 `client.interactions.*`。 */
  client?: AgentsClient;
  registry: {
    getTool: (name: string) => RegisteredClientTool | undefined;
    resolveContext: () => ClientContextInput | null;
  };
  signal?: AbortSignal;
  onExecutionRecord?: (record: ClientToolExecutionRecord) => void;
  /** 可选状态查询覆写（缺省直调 `client.interactions.getClientToolStatus`）。 */
  fetchStatus?: (
    callId: string,
    params: {
      conversationId: string;
      messageId: string;
      signal?: AbortSignal;
    },
  ) => Promise<ClientToolCallStatusOutput>;
  /** 可选结果回传覆写（缺省直调 `client.interactions.submitClientToolResult`）。 */
  submitResult?: (
    input: ClientToolResultInput,
    options?: { signal?: AbortSignal },
  ) => Promise<ClientToolResultOutput>;
}
