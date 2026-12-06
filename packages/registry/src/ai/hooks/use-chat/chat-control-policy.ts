import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";

/** 控制请求预算独立于聊天流和模型生成时长。 */
export const CHAT_CONTROL_TIMEOUT_MS = 30_000;
export const CHAT_CONTROL_PROXY_TIMEOUT_MS = 28_000;
export const CHAT_STOP_CONFIRMATION_MS = 20_000;

/** 停止提交成功后仍需等待服务端终态。 */
export enum ChatStopState {
  Idle = "idle",
  Requesting = "requesting",
  AwaitingTerminal = "awaiting-terminal",
}

const stops = new WeakMap<AgentsClient, Map<string, Promise<void>>>();

/** 同一客户端、会话和消息共享停止请求，失败后允许显式重试。 */
export function requestChatStop(
  client: AgentsClient,
  conversationId: string,
  messageId: string | null,
): Promise<void> {
  let pending = stops.get(client);
  if (!pending) {
    pending = new Map();
    stops.set(client, pending);
  }
  const key = JSON.stringify([conversationId, messageId]);
  const previous = pending.get(key);
  if (previous) return previous;
  const request = Promise.resolve()
    .then(async () => {
      await client.chat.interruptConversation(conversationId, {
        timeoutMs: CHAT_CONTROL_TIMEOUT_MS,
      });
    })
    .finally(() => {
      if (pending.get(key) === request) pending.delete(key);
    });
  pending.set(key, request);
  return request;
}

/** 只匹配目标写入和中断路由，不改变 SSE 代理超时。 */
export function isChatControlRequest(path: string, method: string): boolean {
  return (
    method !== "GET" &&
    method !== "HEAD" &&
    /\/chat\/conversations\/[^/]+\/(?:interrupt|goal(?:\/(?:pause|resume|clear))?)\/?$/.test(
      path,
    )
  );
}
