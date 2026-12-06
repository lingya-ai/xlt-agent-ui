import { z } from "zod";

import { ApiError } from "../../../api/types";

import { type AiChatEvent, aiChatEventSchema } from "./schema";

const chatWebSocketEnvelopeSchema = z.object({
  id: z.string().min(1),
  event: z.string().min(1),
  data: z.unknown().optional(),
});

const chatWebSocketTransportErrorDataSchema = z.object({
  code: z.union([z.string(), z.number()]),
  message: z.string().min(1),
});

export type ChatWebSocketFrame =
  | { kind: "ready"; id: string }
  | { kind: "complete"; id: string }
  | {
      kind: "transport-error";
      id: string;
      code: string;
      message: string;
    }
  | { kind: "event"; id: string; event: AiChatEvent };

export interface BuildChatWebSocketUrlOptions {
  baseURL: string;
  conversationId: string;
  messageId: string;
  requestId?: string;
  origin?: string;
}

/** 按现有 HttpClient baseURL 构造只读聊天 WebSocket 地址。 */
export function buildChatWebSocketUrl({
  baseURL,
  conversationId,
  messageId,
  requestId,
  origin,
}: BuildChatWebSocketUrlOptions): string {
  const fallbackOrigin =
    origin ??
    (typeof window === "undefined" ? undefined : window.location.origin);
  if (!fallbackOrigin && !/^https?:\/\//u.test(baseURL)) {
    throw new Error("相对 WebSocket 基础地址缺少页面 Origin");
  }

  const url = new URL(baseURL, fallbackOrigin);
  if (url.protocol === "https:") {
    url.protocol = "wss:";
  } else if (url.protocol === "http:") {
    url.protocol = "ws:";
  } else {
    throw new Error(`不支持的聊天 WebSocket 基础协议：${url.protocol}`);
  }

  const basePath = url.pathname.replace(/\/$/u, "");
  url.pathname = `${basePath}/chat/conversations/${encodeURIComponent(conversationId)}/stream/ws`;
  url.search = "";
  url.hash = "";
  url.searchParams.set("messageId", messageId);
  if (requestId) url.searchParams.set("requestId", requestId);
  return url.toString();
}

function createFrameApiError(
  message: string,
  url?: string,
  cause?: unknown,
): ApiError {
  return new ApiError(
    message,
    -1,
    undefined,
    undefined,
    undefined,
    "GET",
    url,
    { cause, details: { phase: "ws-frame-validation" } },
  );
}

/** 解析并校验服务端 WebSocket 文本帧。 */
export function parseChatWebSocketFrame(
  payload: unknown,
  expectedMessageId: string,
  url?: string,
): ChatWebSocketFrame {
  if (typeof payload !== "string") {
    throw createFrameApiError("聊天 WebSocket 收到了非文本帧", url);
  }

  let data: unknown;
  try {
    data = JSON.parse(payload) as unknown;
  } catch (cause) {
    throw createFrameApiError("聊天 WebSocket 返回了无效 JSON", url, cause);
  }

  const envelopeResult = chatWebSocketEnvelopeSchema.safeParse(data);
  if (!envelopeResult.success) {
    throw createFrameApiError(
      "聊天 WebSocket 返回的数据格式不正确",
      url,
      envelopeResult.error,
    );
  }

  const envelope = envelopeResult.data;
  if (envelope.id !== expectedMessageId) {
    throw createFrameApiError("聊天 WebSocket 返回了不匹配的消息 ID", url);
  }

  if (envelope.event === "ready") return { kind: "ready", id: envelope.id };
  if (envelope.event === "complete") {
    return { kind: "complete", id: envelope.id };
  }
  if (envelope.event === "transport-error") {
    const errorResult = chatWebSocketTransportErrorDataSchema.safeParse(
      envelope.data,
    );
    if (!errorResult.success) {
      throw createFrameApiError(
        "聊天 WebSocket 返回了无效的传输错误",
        url,
        errorResult.error,
      );
    }
    return {
      kind: "transport-error",
      id: envelope.id,
      code: String(errorResult.data.code),
      message: errorResult.data.message,
    };
  }

  const eventResult = aiChatEventSchema.safeParse(envelope.data);
  if (!eventResult.success) {
    throw createFrameApiError(
      "聊天 WebSocket 返回的事件格式不正确",
      url,
      eventResult.error,
    );
  }
  return {
    kind: "event",
    id: envelope.id,
    event: eventResult.data,
  };
}

/** 为每次 WebSocket 连接生成独立的排障请求 ID。 */
export function createChatWebSocketRequestId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `chat-ws-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
