import { z } from "zod";
import { AgentsClient } from "@lingya-ai/agents-sdk/browser";

/**
 * 第一方同源内置 AI 顾问签票接口响应 Schema。
 *
 * 既兼容上游四端产品后端签票端点：
 * - `POST /api/studio/advisor/token`
 * - `POST /api/portal/advisor/token`
 * - `POST /api/lingfang/advisor/token`
 * - `POST /api/lingqu-console/advisor/token`
 * 也兼容外部 OpenAPI 宿主直接返回 `{ enabled, visible, configured, baseUrl, channelId, token, expiresAt }`。
 */
export const advisorTokenResponseSchema = z.object({
  enabled: z.boolean(),
  visible: z.boolean(),
  configured: z.boolean(),
  productKey: z.string().nullable().optional(),
  channelId: z.string().nullable().optional(),
  baseUrl: z.string().nullable().optional(),
  token: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  apiBasePath: z.string().nullable().optional(),
});

export type AdvisorTokenResponse = z.infer<typeof advisorTokenResponseSchema>;

export class AdvisorTokenError extends Error {
  public readonly statusCode?: number;
  public readonly reason:
    | "http_error"
    | "disabled"
    | "hidden"
    | "unconfigured"
    | "missing_token";

  public constructor(
    message: string,
    reason: AdvisorTokenError["reason"],
    statusCode?: number,
  ) {
    super(message);
    this.name = "AdvisorTokenError";
    this.reason = reason;
    this.statusCode = statusCode;
  }
}

/** 根据产品路由段拼装默认签票端点（`/api/{product}/advisor/token`）。 */
export function resolveAdvisorTokenEndpoint(productKey: string): string {
  const normalized = productKey.trim().replace(/^\/+|\/+$/g, "");
  return `/api/${encodeURIComponent(normalized)}/advisor/token`;
}

/**
 * 归一化后端返回的 `apiBasePath`：
 * 去除尾部斜杠与意外携带的尾部 `/chat`，确保路径结构统一。
 */
export function normalizeAdvisorApiBasePath(apiBasePath: string): string {
  const withoutTrailingSlash = apiBasePath.trim().replace(/\/+$/, "");
  if (withoutTrailingSlash.endsWith("/chat")) {
    return withoutTrailingSlash.slice(0, -"/chat".length);
  }
  return withoutTrailingSlash;
}

const OPENAPI_CHANNEL_PATH_PATTERN =
  /^(https?:\/\/[^/]+)?(.*?)\/api\/agents\/channel\/openapi\/v1\/([^/]+)$/;

export interface ResolvedAdvisorChannelEndpoint {
  baseUrl: string;
  channelId: string;
}

/**
 * 将引导配置解析为 `@lingya-ai/agents-sdk` `AgentsClient` 所需的 `{ baseUrl, channelId }`：
 * - 优先使用显式 `baseUrl` + `channelId`；
 * - 兼容上游后端下发的 `apiBasePath`（如 `/api/agents/channel/openapi/v1/{channelId}` 或带网关源站前缀）。
 */
export function parseAdvisorChannelEndpoint(input: {
  baseUrl?: string | null;
  channelId?: string | null;
  apiBasePath?: string | null;
  fallbackOrigin?: string;
}): ResolvedAdvisorChannelEndpoint {
  const explicitBaseUrl = input.baseUrl?.trim().replace(/\/+$/, "") ?? "";
  const explicitChannelId = input.channelId?.trim() ?? "";
  if (explicitBaseUrl && explicitChannelId) {
    return { baseUrl: explicitBaseUrl, channelId: explicitChannelId };
  }

  const rawApiBasePath = input.apiBasePath?.trim() ?? "";
  if (rawApiBasePath) {
    const normalized = normalizeAdvisorApiBasePath(rawApiBasePath);
    const match = normalized.match(OPENAPI_CHANNEL_PATH_PATTERN);
    if (match) {
      const origin = match[1] ?? "";
      const prefix = (match[2] ?? "").replace(/\/+$/, "");
      const parsedChannelId = decodeURIComponent(match[3]!);
      const resolvedChannelId = explicitChannelId || parsedChannelId;
      if (origin) {
        return {
          baseUrl: `${origin}${prefix}`,
          channelId: resolvedChannelId,
        };
      }
      const fallbackOrigin = (
        input.fallbackOrigin ??
        (typeof window !== "undefined" && window.location?.origin
          ? window.location.origin
          : "http://localhost")
      ).replace(/\/+$/, "");
      return {
        baseUrl: `${fallbackOrigin}${prefix}`,
        channelId: resolvedChannelId,
      };
    }
  }

  throw new AdvisorTokenError(
    "无法从引导配置解析有效的 OpenAPI 渠道地址（需提供 baseUrl+channelId 或标准 apiBasePath）",
    "unconfigured",
  );
}

export interface RequestAdvisorTokenOptions {
  endpoint: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

/**
 * 向第一方同源签票端点实时申领一次性 `op1.*` OpenAPI 令牌。
 *
 * - 强制 `cache: "no-store"` 与 `credentials: "same-origin"`；
 * - 绝不在内存、`localStorage` 或 `sessionStorage` 缓存令牌。
 */
export async function requestAdvisorToken({
  endpoint,
  signal,
  fetchImpl = fetch,
}: RequestAdvisorTokenOptions): Promise<AdvisorTokenResponse> {
  const response = await fetchImpl(endpoint, {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    signal,
  });

  if (!response.ok) {
    throw new AdvisorTokenError(
      `获取 AI 顾问令牌失败（HTTP ${response.status}）`,
      "http_error",
      response.status,
    );
  }

  const rawJson: unknown = await response.json();
  // 兼容后端统一 RespMsg<T> 包装（{ code: 0, message, data }）与扁平 JSON 响应
  if (
    rawJson !== null &&
    typeof rawJson === "object" &&
    "code" in rawJson &&
    "data" in rawJson
  ) {
    const envelope = rawJson as {
      code?: unknown;
      message?: unknown;
      data?: unknown;
    };
    if (envelope.code !== 0 && envelope.code !== "0") {
      throw new AdvisorTokenError(
        typeof envelope.message === "string" && envelope.message.trim().length > 0
          ? envelope.message
          : `获取 AI 顾问令牌业务失败（code=${String(envelope.code)}）`,
        "http_error",
        response.status,
      );
    }
    return advisorTokenResponseSchema.parse(envelope.data);
  }
  return advisorTokenResponseSchema.parse(rawJson);
}

export interface CreateAdvisorAgentsClientOptions {
  /** 标准 OpenAPI 网关源站/前缀（与 `channelId` 配合使用，优先于 `apiBasePath`）。 */
  baseUrl?: string | null;
  /** OpenAPI 渠道 ID。 */
  channelId?: string | null;
  /** 兼容上游后端返回的 `apiBasePath`（例如 `/api/agents/channel/openapi/v1/{channelId}`）。 */
  apiBasePath?: string | null;
  /** 第一方同源签票端点（例如 `/api/studio/advisor/token`）。 */
  tokenEndpoint: string;
  /** 当 `apiBasePath` 为同源相对路径时的源站兜底（默认浏览器 `window.location.origin`）。 */
  fallbackOrigin?: string;
  /** 可选自定义 `fetch` 实现（用于测试注入）。 */
  fetchImpl?: typeof fetch;
  /** 当签票返回 `enabled: false` / `visible: false` / `configured: false` 时通知上层同步隐藏顾问 UI。 */
  onTokenUnavailable?: (response: AdvisorTokenResponse) => void;
}

/**
 * 创建内置 AI 顾问专用 SDK `AgentsClient`：
 * - 每次 HTTP/SSE 请求发出前经 `auth.tokenProvider` 实时申领新鲜一次性 `X-OpenAPI-Token`；
 * - 强制 `cache: "no-store"`，绝不缓存或复用已被原子消费的旧令牌重试。
 */
export function createAdvisorAgentsClient({
  baseUrl,
  channelId,
  apiBasePath,
  tokenEndpoint,
  fallbackOrigin,
  fetchImpl,
  onTokenUnavailable,
}: CreateAdvisorAgentsClientOptions): AgentsClient {
  const endpoint = parseAdvisorChannelEndpoint({
    baseUrl,
    channelId,
    apiBasePath,
    fallbackOrigin,
  });

  return new AgentsClient({
    baseUrl: endpoint.baseUrl,
    channelId: endpoint.channelId,
    fetch: fetchImpl,
    auth: {
      type: "token",
      tokenProvider: async ({ signal }) => {
        const tokenResponse = await requestAdvisorToken({
          endpoint: tokenEndpoint,
          signal,
          fetchImpl,
        });

        if (!tokenResponse.enabled) {
          onTokenUnavailable?.(tokenResponse);
          throw new AdvisorTokenError("AI 顾问未启用", "disabled");
        }
        if (!tokenResponse.visible) {
          onTokenUnavailable?.(tokenResponse);
          throw new AdvisorTokenError("AI 顾问当前不可见", "hidden");
        }
        if (!tokenResponse.configured) {
          onTokenUnavailable?.(tokenResponse);
          throw new AdvisorTokenError("AI 顾问尚未完成配置", "unconfigured");
        }
        if (!tokenResponse.token || tokenResponse.token.trim().length === 0) {
          onTokenUnavailable?.(tokenResponse);
          throw new AdvisorTokenError("签票响应缺少有效令牌", "missing_token");
        }

        return tokenResponse.token;
      },
    },
  });
}
