import type {
  ClientMessages,
  DownloadRequestConfig,
  DownloadResponse,
  HttpClientConfig,
  RequestConfig,
  SSEConfig,
  SSEController,
  SSEDiagnosticEvent,
  SSEMessage,
} from "./types";
import {ApiError} from "./types";
import {validateResponse} from "./utils/validate";
import {retryRequest} from "./utils/retry";
import {buildQueryString} from "./utils/query";
import {parseSSEData, readSSEStream} from "./utils/sse";
import {linkAbortSignals} from "./utils/abort";

type SseErrorPhase = 'connection' | 'parse' | 'schema-validation' | 'message-callback';

/**
 * 以 fail-open 方式通知诊断监听器。
 * 诊断属于旁路能力，即使调用方埋点代码抛错，也不能中断实际 HTTP/SSE 请求。
 */
function emitSseDiagnostic(
  callback: ((event: SSEDiagnosticEvent) => void) | undefined,
  event: SSEDiagnosticEvent
): void {
  try {
    callback?.(event);
  } catch {
    // 诊断回调不能影响主请求链路。
  }
}

type SseErrorContext = {
  phase: SseErrorPhase;
  method: string;
  url: string;
  message?: SSEMessage;
};

/** 从 ZodError 等结构化异常中提取 issues，避免仅剩不可读的 message 文本。 */
function getValidationIssues(error: unknown): unknown {
  if (typeof error === 'object' && error !== null && 'issues' in error) {
    return error.issues;
  }

  return undefined;
}

/** 从 Content-Disposition 中解析普通文件名或 RFC 5987 UTF-8 文件名。 */
function parseDownloadFileName(contentDisposition: string | null): string | undefined {
  if (!contentDisposition) return undefined;

  const encodedMatch = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(contentDisposition);
  if (encodedMatch?.[1]) {
    const encodedFileName = encodedMatch[1].trim().replace(/^"|"$/g, '');
    try {
      return decodeURIComponent(encodedFileName);
    } catch {
      return encodedFileName;
    }
  }

  const fileNameMatch = /filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(contentDisposition);
  return fileNameMatch?.[1]?.trim() || fileNameMatch?.[2]?.trim();
}

/** 将任意标准 `HeadersInit` 合并到普通头对象中，避免对 `Headers` 实例做对象展开导致头丢失。 */
function assignHeadersInit(
  target: Record<string, string>,
  source: HeadersInit | undefined
): void {
  if (!source) return;
  if (source instanceof Headers) {
    source.forEach((value, key) => {
      target[key] = value;
    });
    return;
  }
  if (Array.isArray(source)) {
    for (const [key, value] of source) {
      target[key] = value;
    }
    return;
  }
  Object.assign(target, source);
}

/** 默认中文错误消息 */
const DEFAULT_MESSAGES: Required<ClientMessages> = {
  sseInvalidContentType: '无效的 SSE 响应：Content-Type 不是 text/event-stream',
  sseResponseBodyNull: '响应体为空',
  sseStreamError: 'SSE 流错误',
  unknownError: '未知错误',
  responseDataFormatError: '响应数据格式错误',
  responseBodyEmpty: '响应体为空',
  requestTimeout: '请求超时',
  networkError: '网络错误',
};

/**
 * HTTP 客户端类
 * 基于原生 fetch API，支持 Next.js 服务端和客户端环境
 */
export class HttpClient {
  private readonly config: HttpClientConfig;
  private readonly messages: Required<ClientMessages>;

  constructor(config: HttpClientConfig) {
    this.config = {
      isServer: typeof window === 'undefined',
      ...config,
    };
    this.messages = {...DEFAULT_MESSAGES, ...config.messages};
  }

  /**
   * GET 请求
   */
  async get<TData = unknown>(
    url: string,
    config?: RequestConfig<TData>
  ): Promise<TData> {
    return this.request<TData>('GET', url, {...config});
  }

  /**
   * POST 请求
   */
  async post<TData = unknown, TPayload = unknown>(
    url: string,
    config?: RequestConfig<TData, TPayload>
  ): Promise<TData> {
    return this.request<TData>("POST", url, {...config});
  }

  /**
   * PUT 请求
   */
  async put<TData = unknown, TPayload = unknown>(
    url: string,
    config?: RequestConfig<TData, TPayload>
  ): Promise<TData> {
    return this.request<TData>('PUT', url, {...config});
  }

  /**
   * PATCH 请求
   */
  async patch<TData = unknown, TPayload = unknown>(
    url: string,
    config?: RequestConfig<TData, TPayload>
  ): Promise<TData> {
    return this.request<TData>('PATCH', url, {...config});
  }

  /**
   * DELETE 请求
   */
  async delete<TData = unknown>(
    url: string,
    config?: RequestConfig<TData>
  ): Promise<TData> {
    return this.request<TData>('DELETE', url, {...config});
  }

  /**
   * 下载文件。
   *
   * 复用普通请求的认证、拦截器、超时、重试和错误处理，但成功响应按 Blob 读取。
   */
  async download(
    url: string,
    config?: DownloadRequestConfig
  ): Promise<DownloadResponse> {
    return this.requestDownload(url, {...config});
  }

  /**
   * SSE 流式请求
   * @param method 请求方法
   * @param url 请求地址
   * @param config SSE 配置
   * @returns SSE 连接控制器
   */
  sse<TData = unknown, TPayload = unknown>(
    method: string,
    url: string,
    config: SSEConfig<TData, TPayload>
  ): SSEController {
    let fullUrl = this.buildFullUrl(url);
    fullUrl = config.params ? `${fullUrl}?${buildQueryString(config.params)}` : fullUrl;

    // 中断控制器
    const controller = new AbortController();
    config.onAbortController?.(controller)

    let closed = false;

    // 保留连接结果，避免 SSE 仅能依赖回调消费错误而导致异常链中断。
    const completion = this.startSSEConnection<TData>(method, fullUrl, controller, config);

    // 调用方未订阅 completion 时仍需避免未处理 Promise；配置了 onError 的场景已由回调消费错误。
    void completion.catch((error: unknown) => {
      if (!config.onError) {
        console.error('SSE 连接失败', error);
      }
    });

    return {
      close: () => {
        if (!closed) {
          closed = true;
          controller.abort();
          const closeResult = config.onClose?.();
          if (closeResult) {
            void closeResult.catch(() => {
              // close() 为同步控制接口，异步关闭回调错误由回调内部负责处理。
            });
          }
        }
      },
      get closed() {
        return closed || controller.signal.aborted;
      },
      completion,
    };
  }

  /**
   * 启动 SSE 连接
   */
  private async startSSEConnection<TData>(
    method: string,
    url: string,
    controller: AbortController,
    config?: SSEConfig<TData>
  ): Promise<void> {
    const startedAt = Date.now();
    let streamErrorReported = false;
    let connectionTimeoutTriggered = false;
    let responseHeadersTimer: ReturnType<typeof setTimeout> | undefined;
    let unlinkSignals: () => void = () => undefined;
    emitSseDiagnostic(config?.onDiagnostic, {
      type: 'request-start',
      timestamp: startedAt,
      elapsedMs: 0,
    });

    try {
      // 构建请求配置
      const requestConfig = await this.buildRequestConfig(method, config);

      // 请求拦截器
      let finalConfig = requestConfig;
      if (this.config.interceptors?.onRequest) {
        finalConfig = await this.config.interceptors.onRequest(requestConfig);
      }

      unlinkSignals = linkAbortSignals(controller, [this.config.signal, finalConfig.signal]);

      // SSE timeout 只约束等待响应头，不限制已建立连接后的流生命周期。
      const responseHeadersTimeoutMs = config?.timeout ?? this.config.timeout;
      if (responseHeadersTimeoutMs && responseHeadersTimeoutMs > 0) {
        responseHeadersTimer = setTimeout(() => {
          connectionTimeoutTriggered = true;
          const timedOutAt = Date.now();
          emitSseDiagnostic(config?.onDiagnostic, {
            type: 'anomaly',
            timestamp: timedOutAt,
            elapsedMs: timedOutAt - startedAt,
            anomalyName: 'sse_no_response_headers',
          });
          controller.abort();
        }, responseHeadersTimeoutMs);
      }

      // 发起 SSE 请求：使用 Headers 合并，兼容拦截器返回 Headers 实例/二维数组/普通对象
      const sseHeaders = new Headers(finalConfig.headers);
      sseHeaders.set('Accept', 'text/event-stream');
      sseHeaders.set('Cache-Control', 'no-cache');
      const response = await (this.config.request ?? fetch)(url, {
        ...finalConfig,
        method: method,
        headers: sseHeaders,
        signal: controller.signal,
      });

      if (responseHeadersTimer !== undefined) clearTimeout(responseHeadersTimer);
      responseHeadersTimer = undefined;

      const responseReceivedAt = Date.now();
      const contentType = response.headers.get('content-type');
      emitSseDiagnostic(config?.onDiagnostic, {
        type: 'response-headers',
        timestamp: responseReceivedAt,
        elapsedMs: responseReceivedAt - startedAt,
        status: response.status,
        requestId: response.headers.get('x-request-id') ?? undefined,
        contentType,
        contentEncoding: response.headers.get('content-encoding'),
      });

      // 先记录响应元数据，再校验状态与 Content-Type，确保异常响应也能通过 requestId 关联代理日志。
      if (!response.ok) {
        await this.handleHttpError(response, method, url);
      }

      if (!contentType?.includes('text/event-stream')) {
        throw new ApiError(
          this.messages.sseInvalidContentType,
          -1,
          response.status,
          response,
          undefined,
          method,
          url
        );
      }

      // 调用 onOpen 回调
      if (controller.signal.aborted) return;
      await config?.onOpen?.();

      // 读取流
      if (!response.body) {
        throw new ApiError(this.messages.sseResponseBodyNull, -1, response.status, response, undefined, method, url);
      }

      const reader = response.body.getReader();

      // 处理 SSE 消息
      await readSSEStream(
        reader,
        async (message: SSEMessage) => {
          if (controller.signal.aborted || !config?.onMessage) {
            return;
          }

          let data: TData;
          try {
            data = parseSSEData<TData>(message.data);
          } catch (error) {
            throw this.createSseApiError(error, {phase: 'parse', method, url, message});
          }

          let validatedData: TData;
          try {
            validatedData = config.schema
              ? validateResponse<TData>(data, config.schema)
              : data;
          } catch (error) {
            throw this.createSseApiError(error, {phase: 'schema-validation', method, url, message});
          }

          try {
            await config.onMessage(validatedData, message);
          } catch (error) {
            throw this.createSseApiError(error, {phase: 'message-callback', method, url, message});
          }
        },
        undefined,
        controller.signal,
        (event) => {
          if (event.type === 'error') streamErrorReported = true;
          emitSseDiagnostic(config?.onDiagnostic, event);
        },
        config?.diagnosticThresholds
      );

      // 仅自然结束时调用 onClose；Abort 由调用方的 abort 生命周期收口。
      if (!controller.signal.aborted) {
        await config?.onClose?.();
      }
    } catch (error) {
      if (responseHeadersTimer !== undefined) clearTimeout(responseHeadersTimer);
      responseHeadersTimer = undefined;

      // 用户主动停止保持静默；等待响应头超时则进入正常错误和诊断链路。
      if (error instanceof Error && error.name === 'AbortError' && !connectionTimeoutTriggered) {
        return;
      }

      // 消费或回调失败后立即中断底层响应流，避免连接继续占用网络资源
      if (!controller.signal.aborted) {
        controller.abort();
      }

      const apiError = connectionTimeoutTriggered
        ? new ApiError(
          this.messages.requestTimeout,
          -1,
          undefined,
          undefined,
          undefined,
          method,
          url,
          {cause: error, details: {phase: 'response-headers-timeout'}}
        )
        : this.createSseApiError(error, {phase: 'connection', method, url});
      if (!streamErrorReported) {
        const failedAt = Date.now();
        emitSseDiagnostic(config?.onDiagnostic, {
          type: 'error',
          timestamp: failedAt,
          elapsedMs: failedAt - startedAt,
          errorName: apiError.name,
          errorMessage: apiError.message,
        });
      }

      if (config?.onError) {
        try {
          await config.onError(apiError);
        } catch (callbackError) {
          // 错误回调失败不能覆盖原始 SSE 根因；单独记录回调失败并继续抛出 apiError。
          console.error(
            'SSE 错误回调执行失败',
            new ApiError(
              callbackError instanceof Error ? callbackError.message : this.messages.unknownError,
              -1,
              undefined,
              undefined,
              undefined,
              method,
              url,
              {
                cause: callbackError,
                details: {phase: 'error-callback', streamError: apiError},
              }
            )
          );
        }
      }

      throw apiError;
    } finally {
      unlinkSignals();
    }
  }

  /**
   * 将 SSE 各阶段的 unknown 异常归一化为 ApiError，并保留原始根因和事件上下文。
   */
  private createSseApiError(error: unknown, context: SseErrorContext): ApiError {
    if (error instanceof ApiError) {
      return error;
    }

    const validationIssues = getValidationIssues(error);

    return new ApiError(
      validationIssues ? this.messages.responseDataFormatError : error instanceof Error ? error.message : this.messages.unknownError,
      -1,
      undefined,
      undefined,
      undefined,
      context.method,
      context.url,
      {
        cause: error,
        details: {
          phase: context.phase,
          event: context.message?.event,
          eventId: context.message?.id,
          validationIssues,
        },
      }
    );
  }

  /**
   * 核心请求方法
   */
  private async request<TData>(
    method: string,
    url: string,
    config: RequestConfig<TData>
  ): Promise<TData> {
    let fullUrl = this.buildFullUrl(url);
    fullUrl = config.params ? `${fullUrl}?${buildQueryString(config.params)}` : fullUrl;

    const requestConfig = await this.buildRequestConfig(method, config);
    // 支持重试
    if (config?.retry) {
      return retryRequest(
        () => this.executeRequest<TData>(fullUrl, requestConfig, config, method),
        config.retry
      );
    }

    return this.executeRequest<TData>(fullUrl, requestConfig, config, method);
  }

  /** 执行 GET 文件下载请求。 */
  private async requestDownload(
    url: string,
    config: DownloadRequestConfig
  ): Promise<DownloadResponse> {
    const method = 'GET';
    let fullUrl = this.buildFullUrl(url);
    fullUrl = config.params ? `${fullUrl}?${buildQueryString(config.params)}` : fullUrl;

    const requestConfig = await this.buildRequestConfig(method, config);
    const execute = () => this.executeRequest<DownloadResponse>(
      fullUrl,
      requestConfig,
      config,
      method,
      (response) => this.handleDownloadResponse(response, method, fullUrl)
    );

    if (config.retry) {
      return retryRequest(execute, config.retry);
    }

    return execute();
  }

  /**
   * 执行请求
   */
  private async executeRequest<TData>(
    url: string,
    requestConfig: RequestInit,
    config: RequestConfig<TData>,
    method: string,
    responseHandler?: (response: Response) => Promise<TData>
  ): Promise<TData> {
    try {
      // 请求拦截器
      let finalConfig = requestConfig;
      if (this.config.interceptors?.onRequest) {
        finalConfig = await this.config.interceptors.onRequest(requestConfig);
      }

      // 宿主取消与单次取消独立生效；配置超时时复用本次控制器。
      const timeoutMs = config?.timeout ?? this.config.timeout;
      const controller = timeoutMs || this.config.signal ? new AbortController() : undefined;
      const unlinkSignals = controller
        ? linkAbortSignals(controller, [this.config.signal, finalConfig.signal])
        : () => undefined;
      const timeoutId = timeoutMs && controller
        ? setTimeout(() => controller.abort(), timeoutMs)
        : undefined;
      try {
        const response = await (this.config.request ?? fetch)(url, {
          ...finalConfig,
          ...(controller ? {signal: controller.signal} : {}),
        });

        // 下载使用独立响应解析器，也必须拒绝已结束生命周期的迟到结果。
        if (controller?.signal.aborted) throw new DOMException('请求已取消', 'AbortError');
        const data = responseHandler
          ? await responseHandler(response)
          : await this.handleResponse<TData>(response, config, method, url);
        if (controller?.signal.aborted) throw new DOMException('请求已取消', 'AbortError');
        return data;
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
        unlinkSignals();
      }
    } catch (error) {
      return this.handleError<TData>(error, config, method, url);
    }
  }

  /**
   * 处理响应
   */
  private async handleResponse<TData>(
    response: Response,
    config: RequestConfig<TData>,
    method: string,
    url: string
  ): Promise<TData> {
    // 检查 HTTP 状态
    if (!response.ok) {
      await this.handleHttpError(response, method, url);
    }

    // 解析 JSON（允许空响应）
    let data: unknown;
    const text = await response.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (error) {
        throw new ApiError(
          this.messages.responseDataFormatError,
          -1,
          response.status,
          response,
          undefined,
          method,
          url,
          {
            cause: error,
            details: {
              phase: 'json-parse',
              contentType: response.headers.get('content-type'),
            },
          }
        );
      }
    } else {
      data = null;
    }

    let finalData = data as TData;

    // HTTP 204 按规范不含响应体；在调用方未声明 schema 且未显式关闭时默认放行空响应。
    const allowsEmptyResponse =
      config.allowNullResponses ?? (response.status === 204 && !config.schema);

    if (!allowsEmptyResponse) {
      if (!data) {
        throw new ApiError(this.messages.responseBodyEmpty, -1, response.status, response, undefined, method, url);
      }

      // Zod 验证
      if (config.schema) {
        try {
          finalData = validateResponse(data, config.schema);
        } catch (error) {
          throw new ApiError(
            error instanceof Error && error.message
              ? error.message
              : this.messages.responseDataFormatError,
            -1,
            response.status,
            response,
            data,
            method,
            url,
            {
              cause: error,
              details: {
                phase: 'schema-validation',
                validationIssues: getValidationIssues(error),
              },
            }
          );
        }
      }
    }

    // 响应拦截器
    if (this.config.interceptors?.onResponse) {
      finalData = await this.config.interceptors.onResponse(response, finalData);
    }

    return finalData;
  }

  /** 将成功响应读取为文件，并保留后端提供的文件元数据。 */
  private async handleDownloadResponse(
    response: Response,
    method: string,
    url: string
  ): Promise<DownloadResponse> {
    if (!response.ok) {
      await this.handleHttpError(response, method, url);
    }

    let download: DownloadResponse = {
      blob: await response.blob(),
      fileName: parseDownloadFileName(response.headers.get('content-disposition')),
      contentType: response.headers.get('content-type') || undefined,
    };

    if (this.config.interceptors?.onResponse) {
      download = await this.config.interceptors.onResponse(response, download);
    }

    return download;
  }

  /**
   * 处理 HTTP 错误
   */
  private async handleHttpError(response: Response, method: string, url: string): Promise<never> {
    let message = `HTTP ${response.status}: ${response.statusText}`;
    let errorData: unknown;

    try {
      const data = await response.json();
      message = data.message || message;
      errorData = data;
    } catch {
      // 忽略 JSON 解析错误
    }

    const error = new ApiError(
      message,
      -1,
      response.status,
      response,
      errorData,
      method,
      url
    );

    // 401 未授权回调
    if (response.status === 401 && this.config.onUnauthorized) {
      await this.config.onUnauthorized();
    }

    // 5xx 服务器错误回调
    if (response.status >= 500 && this.config.onServerError) {
      await this.config.onServerError(error);
    }

    // 响应错误拦截器
    if (this.config.interceptors?.onResponseError) {
      await this.config.interceptors.onResponseError(error);
    }

    throw error;
  }

  /**
   * 处理请求错误
   */
  private async handleError<TData>(
    error: unknown,
    config?: RequestConfig<TData>,
    method?: string,
    url?: string
  ): Promise<never> {
    if (error instanceof Error && error.name === 'AbortError' && config?.signal?.aborted) {
      throw error;
    }

    let apiError: ApiError;

    if (error instanceof ApiError) {
      apiError = error;
    } else if (error instanceof Error) {
      // 网络错误或超时
      const isTimeout = error.name === 'AbortError';
      const validationIssues = getValidationIssues(error);
      apiError = new ApiError(
        isTimeout
          ? this.messages.requestTimeout
          : error.message || (validationIssues ? this.messages.responseDataFormatError : this.messages.networkError),
        -1,
        undefined,
        undefined,
        undefined,
        method,
        url,
        {
          cause: error,
          details: {
            phase: validationIssues ? 'schema-validation' : 'request',
            validationIssues,
          },
        }
      );
    } else {
      apiError = new ApiError(
        this.messages.unknownError,
        -1,
        undefined,
        undefined,
        undefined,
        method,
        url,
        {
          cause: error,
          details: {phase: 'request'},
        }
      );
    }

    // 自定义错误处理
    if (config?.onError) {
      try {
        config.onError(apiError);
      } catch (callbackError) {
        this.logSecondaryError('请求错误回调执行失败', callbackError, apiError, 'error-callback');
      }
    }

    // 请求错误拦截器
    if (this.config.interceptors?.onRequestError && !(error instanceof ApiError)) {
      try {
        await this.config.interceptors.onRequestError(apiError);
      } catch (interceptorError) {
        this.logSecondaryError('请求错误拦截器执行失败', interceptorError, apiError, 'request-error-interceptor');
      }
    }

    throw apiError;
  }

  /** 记录错误处理阶段的次生异常，同时保留原始请求错误作为主异常。 */
  private logSecondaryError(
    label: string,
    error: unknown,
    requestError: ApiError,
    phase: string
  ): void {
    console.error(
      label,
      new ApiError(
        error instanceof Error ? error.message : this.messages.unknownError,
        -1,
        undefined,
        undefined,
        undefined,
        requestError.method,
        requestError.url,
        {
          cause: error,
          details: {phase, requestError},
        }
      )
    );
  }

  /**
   * 构建完整 URL
   */
  private buildFullUrl(url: string): string {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }

    const baseURL = this.config.baseURL.replace(/\/$/, '');
    let path = url.startsWith('/') ? url : `/${url}`;
    path = path.replace(/\/$/, '');
    return `${baseURL}${path}`;
  }

  /**
   * 构建请求配置
   */
  private async buildRequestConfig(
    method: string,
    config?: RequestConfig
  ): Promise<RequestInit> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...this.config.headers,
    };
    assignHeadersInit(headers, config?.headers);

    // 添加认证 token
    if (!config?.skipAuth) {
      const token = this.config.getToken
        ? await this.config.getToken()
        : null;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }

    // Next.js 服务端环境特殊配置
    const fetchConfig: RequestInit = {
      method: method,
      headers,
      credentials: config?.credentials || (this.config.isServer ? 'include' : 'same-origin'),
      mode: config?.mode || 'cors',
      cache: config?.cache,
      signal: config?.signal,
    };

    // Next.js 特有配置
    if (config?.next) {
      (fetchConfig as RequestInit & { next?: unknown }).next = config.next;
    }

    if (config?.data) {
      if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
        // multipart boundary 必须由浏览器生成，否则上传正文无法被服务端解析。
        for (const key of Object.keys(headers)) {
          if (key.toLowerCase() === 'content-type') delete headers[key];
        }
        fetchConfig.body = config.data;
      } else {
        fetchConfig.body = JSON.stringify(config.data);
      }
    }

    return fetchConfig;
  }

  /**
   * 合并配置并返回新的 HttpClient 实例
   * @param config 新配置对象
   * @returns 新的 HttpClient 实例
   * @description
   * - headers: 深度合并，新配置覆盖同名键
   * - interceptors: 深度合并，新拦截器覆盖同名拦截器
   * - 其他配置: 直接覆盖（如 baseURL、timeout、getToken 等）
   * @example
   * const client = new HttpClient({ baseURL: '/api' });
   * const newClient = client.mergeConfig({ timeout: 10000 });
   */
  mergeConfig(config: Partial<HttpClientConfig>): HttpClient {
    // 深度合并 headers
    const mergedHeaders = {
      ...this.config.headers,
      ...config.headers,
    };

    // 深度合并 interceptors
    const mergedInterceptors = config.interceptors
      ? {
        onRequest: config.interceptors.onRequest || this.config.interceptors?.onRequest,
        onResponse: config.interceptors.onResponse || this.config.interceptors?.onResponse,
        onRequestError: config.interceptors.onRequestError || this.config.interceptors?.onRequestError,
        onResponseError: config.interceptors.onResponseError || this.config.interceptors?.onResponseError,
      }
      : this.config.interceptors;

    // 合并所有配置
    const mergedConfig: HttpClientConfig = {
      ...this.config,
      ...config,
      headers: mergedHeaders,
      interceptors: mergedInterceptors,
      isServer: typeof window === 'undefined',
    };

    // 返回新的 HttpClient 实例
    return new HttpClient(mergedConfig);
  }

  /**
   * 获取当前配置
   */
  getConfig(): Readonly<HttpClientConfig> {
    return {...this.config};
  }
}

/**
 * 创建 HTTP 客户端实例
 */
export function createHttpClient(config: HttpClientConfig): HttpClient {
  return new HttpClient(config);
}
