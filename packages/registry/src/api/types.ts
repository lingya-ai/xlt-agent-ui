import {z} from 'zod';

export type OnAbortController = (abortController: AbortController) => void

/**
 * API 响应数据结构
 */
export interface ApiResponse<TData = unknown> {
  code: number;
  message: string;
  data: TData;
}

/**
 * 分页数据结构
 */
export interface PaginatedData<TItem = unknown> {
  items: TItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore?: boolean;
}

export type RequestSchema<TData = unknown> = z.ZodType<TData, z.ZodTypeDef, unknown>

/**
 * 请求配置选项
 */
export interface RequestConfig<TData = unknown, TPayload = unknown> extends Omit<RequestInit, 'body' | 'method'> {
  /**
   * url查询参数
   */
  params?: QueryParams,
  /**
   * 请求体
   */
  data?: TPayload,
  /**
   * Zod schema 用于响应数据验证
   */
  schema?: RequestSchema<TData>
  /**
   * 是否允许空响应，默认不允许
   */
  allowNullResponses?: boolean
  /**
   * 是否跳过认证
   */
  skipAuth?: boolean;
  /**
   * 请求超时时间（毫秒）
   */
  timeout?: number;
  /**
   * 自定义错误处理
   */
  onError?: (error: ApiError) => void;
  /**
   * 重试配置
   */
  retry?: {
    count: number;
    delay?: number;
    shouldRetry?: (error: ApiError) => boolean;
  };
  /**
   * Next.js 特有选项
   */
  next?: {
    revalidate?: number | false;
    tags?: string[];
  };
}

/** 文件下载请求配置。下载响应不执行 JSON 解析或 Zod 校验。 */
export type DownloadRequestConfig = Omit<
  RequestConfig<DownloadResponse>,
  'allowNullResponses' | 'schema'
>;

/** HTTP 文件下载结果。 */
export interface DownloadResponse {
  /** 后端返回的文件内容。 */
  blob: Blob;
  /** 从 Content-Disposition 响应头解析出的文件名。 */
  fileName?: string;
  /** 后端返回的 MIME 类型。 */
  contentType?: string;
}

/**
 * HTTP 客户端配置
 */
export interface HttpClientConfig {
  /**
   * API 基础 URL
   */
  baseURL: string;
  /** 可替换底层请求实现；服务端可用原始 Host 传输。 */
  request?: (url: string, init: RequestInit) => Promise<Response>;
  /**
   * 默认请求超时时间（毫秒）
   */
  timeout?: number;
  /**
   * 默认请求头
   */
  headers?: Record<string, string>;
  /** 宿主生命周期取消信号；与单次请求取消、超时同时生效，默认不设置。 */
  signal?: AbortSignal;
  /**
   * 获取认证 token 的函数（支持异步）
   */
  getToken?: () => string | Promise<string | null> | null;
  /**
   * 拦截器配置
   */
  interceptors?: {
    /**
     * 请求拦截器
     */
    onRequest?: (config: RequestInit) => RequestInit | Promise<RequestInit>;
    /**
     * 请求错误拦截器
     */
    onRequestError?: (error: Error) => void | Promise<void>;
    /**
     * 响应拦截器
     */
    onResponse?: <T>(response: Response, data: T) => T | Promise<T>;
    /**
     * 响应错误拦截器
     */
    onResponseError?: (error: ApiError) => void | Promise<void>;
  };
  /**
   * 未授权回调（401）
   */
  onUnauthorized?: () => void | Promise<void>;
  /**
   * 服务器错误回调（500+）
   */
  onServerError?: (error: ApiError) => void | Promise<void>;
  /**
   * 是否为服务端环境
   */
  isServer?: boolean;
  /**
   * 客户端错误消息（支持国际化）
   */
  messages?: ClientMessages;
}

/**
 * 客户端可配置的错误消息
 */
export interface ClientMessages {
  sseInvalidContentType?: string;
  sseResponseBodyNull?: string;
  sseStreamError?: string;
  unknownError?: string;
  responseDataFormatError?: string;
  responseBodyEmpty?: string;
  requestTimeout?: string;
  networkError?: string;
}

/**
 * ApiError 的附加诊断信息。
 *
 * 这类信息只用于日志、监控和排障，调用方不能直接将其展示给用户。
 */
export interface ApiErrorOptions {
  /** 保留包装前的原始异常，避免丢失根因堆栈和结构化错误信息。 */
  cause?: unknown;
  /** 请求、SSE 事件或 Schema 校验等结构化诊断上下文。 */
  details?: unknown;
}

/**
 * API 错误类
 */
export class ApiError extends Error {
  /**
   * 业务错误码
   */
  code: number;
  /** 后端返回的字符串业务错误码。 */
  businessCode?: string;
  /**
   * HTTP 状态码
   */
  statusCode?: number;
  /**
   * 请求方式
   */
  method?: string;
  /**
   * 请求地址
   */
  url?: string;
  /**
   * 原始响应对象
   */
  response?: Response;
  /**
   * 响应数据
   */
  data?: unknown;
  /**
   * 仅供日志、监控和排障使用的结构化上下文，不应直接展示给用户。
   */
  details?: unknown;

  constructor(
    message: string,
    code: number = -1,
    statusCode?: number,
    response?: Response,
    data?: unknown,
    method?: string,
    url?: string,
    options?: ApiErrorOptions
  ) {
    super(message, {cause: options?.cause});
    this.name = 'ApiError';
    this.code = code;
    this.statusCode = statusCode;
    this.response = response;
    this.data = data;
    this.method = method;
    this.url = url;
    this.details = options?.details;
    this.businessCode = isBusinessErrorData(data) ? data.code : undefined;

    // 保持堆栈跟踪
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, ApiError);
    }
  }

  /**
   * 自定义错误信息输出
   * 包含请求方式和请求地址信息，方便定位问题
   */
  override toString(): string {
    const parts: string[] = [];

    if (this.method) {
      parts.push(`Method: ${this.method}`);
    }

    if (this.url) {
      parts.push(`URL: ${this.url}`);
    }

    if (this.statusCode !== undefined) {
      parts.push(`Status: ${this.statusCode}`);
    }

    if (this.code !== undefined) {
      parts.push(`Code: ${this.code}`);
    }

    parts.push(`${this.message}`);
    return parts.join(', ');
  }

  /**
   * 自定义 JSON 序列化
   * 用于日志输出
   */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      method: this.method,
      url: this.url,
      statusCode: this.statusCode,
      code: this.code,
      businessCode: this.businessCode,
      data: this.data,
      stack: this.stack,
    };
  }
}

/** 请求被主动取消或插件拦截终止的原因分类。 */
export type RequestCancelReason = 'canceled' | 'stopped';

/**
 * 请求被取消或被插件拦截终止时抛出的强类型错误（非业务异常）。
 *
 * - `reason === 'canceled'`：请求被后续同实例请求取代、组件卸载或手动 `cancel()` 取消；
 * - `reason === 'stopped'`：请求在 `onBefore` 阶段被插件主动终止。
 */
export class RequestCanceledError extends Error {
  readonly reason: RequestCancelReason;

  constructor(reason: RequestCancelReason = 'canceled') {
    super(reason === 'stopped' ? 'Request was stopped' : 'Request was canceled');
    this.name = 'RequestCanceledError';
    this.reason = reason;

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, RequestCanceledError);
    }
  }
}

/**
 * 判断异常是否由请求 Hook 主动取消或终止引起。
 *
 * 通过强类型 `RequestCanceledError`（含跨 realm / 打包副本的 `name` 兜底）识别，
 * 避免依赖脆弱的错误文案字符串匹配。
 */
export function isRequestCanceledError(
  error: unknown,
): error is RequestCanceledError {
  if (error instanceof RequestCanceledError) {
    return true;
  }
  return error instanceof Error && error.name === 'RequestCanceledError';
}

function isBusinessErrorData(value: unknown): value is {code: string} {
  return typeof value === 'object'
    && value !== null
    && 'code' in value
    && typeof value.code === 'string';
}

/**
 * 请求方法类型
 */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * 查询参数类型
 */
export type QueryParams = Record<string, string | number | boolean | null | undefined | string[]>;

/**
 * SSE 消息类型
 */
export type SSEHeartbeatKind = 'ready' | 'ping' | 'other';

/** SSE 传输异常判定阈值。 */
export interface SSEDiagnosticThresholds {
  firstChunkTimeoutMs?: number;
  firstFrameTimeoutMs?: number;
  transportGapTimeoutMs?: number;
  burstQuietPeriodMs?: number;
  burstWindowMs?: number;
  burstEventCount?: number;
}

export interface SSEMessage {
  /**
   * 事件类型
   */
  event?: string;
  /**
   * 消息数据
   */
  data: string;
  /**
   * 消息 ID
   */
  id?: string;
  /**
   * 重连时间（毫秘）
   */
  retry?: number;
}

/** SSE 生命周期诊断事件，不包含 SSE data 正文。 */
export interface SSEDiagnosticEvent {
  type:
    | 'request-start'
    | 'response-headers'
    | 'chunk'
    | 'event'
    | 'heartbeat'
    | 'first-chunk'
    | 'first-event'
    | 'buffer-growth'
    | 'anomaly'
    | 'close'
    | 'error';
  timestamp: number;
  elapsedMs: number;
  status?: number;
  requestId?: string;
  contentType?: string | null;
  contentEncoding?: string | null;
  chunkBytes?: number;
  chunkCount?: number;
  totalBytes?: number;
  eventCount?: number;
  eventName?: string;
  heartbeatKind?: SSEHeartbeatKind;
  frameCount?: number;
  bufferedChars?: number;
  firstChunkElapsedMs?: number;
  firstEventElapsedMs?: number;
  firstFrameElapsedMs?: number;
  quietMs?: number;
  burstEventCount?: number;
  anomalyName?:
    | 'sse_no_response_headers'
    | 'sse_no_first_chunk'
    | 'sse_chunks_without_frames'
    | 'sse_chunks_without_events'
    | 'sse_event_gap'
    | 'sse_burst_after_stall'
    | 'sse_parse_buffer_growth';
  aborted?: boolean;
  errorName?: string;
  errorMessage?: string;
}

/**
 * SSE 连接配置
 */
export interface SSEConfig<TData = unknown, TPayload = unknown> extends Omit<RequestInit, 'body' | 'method'> {
  /**
   * 中断控制器
   */
  onAbortController?: OnAbortController
  /**
   * url查询参数
   */
  params?: QueryParams,
  /**
   * 请求体
   */
  data?: TPayload,
  /**
   * Zod schema 用于每条消息数据验证
   */
  schema?: RequestSchema<TData>;
  /**
   * 是否跳过认证
   */
  skipAuth?: boolean;
  /**
   * 连接超时时间（毫秒）
   */
  timeout?: number;
  /**
   * 消息回调
   */
  onMessage?: (data: TData, raw: SSEMessage) => void | Promise<void>;
  /**
   * 错误回调
   */
  onError?: (error: ApiError) => void | Promise<void>;
  /**
   * 连接关闭回调
   */
  onClose?: () => void | Promise<void>;
  /**
   * 连接开始回调
   */
  onOpen?: () => void | Promise<void>;
  /**
   * 传输诊断回调。事件不包含 SSE data 正文，适合接入前端可观测性系统。
   */
  onDiagnostic?: (event: SSEDiagnosticEvent) => void;
  /** 覆盖默认 SSE 传输异常判定阈值。 */
  diagnosticThresholds?: SSEDiagnosticThresholds;
}

/**
 * SSE 连接控制器
 */
export interface SSEController {
  /**
   * 关闭连接
   */
  close: () => void;
  /**
   * 是否已关闭
   */
  closed: boolean;
  /**
   * SSE 生命周期完成信号。
   *
   * 正常结束或主动中断时 resolve；请求、消息解析、Schema 校验或消息消费失败时 reject。
   * 现有 onError 回调仍会执行，completion 用于让调用方在需要时继续等待和追踪错误链。
   */
  completion: Promise<void>;
}
