import type {ApiError} from "../types";

/**
 * 重试配置
 */
export interface RetryConfig {
  /**
   * 重试次数
   */
  count: number;
  /**
   * 重试延迟（毫秒）
   */
  delay?: number;
  /**
   * 判断是否应该重试
   */
  shouldRetry?: (error: ApiError) => boolean;
}

/**
 * 默认重试判断逻辑
 */
function defaultShouldRetry(error: ApiError): boolean {
  // 网络错误或 5xx 服务器错误才重试
  if (!error.statusCode) {
    return true; // 网络错误
  }
  return error.statusCode >= 500;
}

/**
 * 延迟函数
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 带重试的请求执行
 */
export async function retryRequest<T>(
  fn: () => Promise<T>,
  config: RetryConfig
): Promise<T> {
  const {count, delay: delayMs = 1000, shouldRetry = defaultShouldRetry} = config;

  let lastError: ApiError | undefined;

  for (let i = 0; i <= count; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as ApiError;

      // 最后一次尝试失败，直接抛出
      if (i === count) {
        throw error;
      }

      // 判断是否应该重试
      if (!shouldRetry(lastError)) {
        throw error;
      }

      // 等待后重试，使用指数退避
      const backoffDelay = delayMs * Math.pow(2, i);
      await delay(backoffDelay);
    }
  }

  throw lastError;
}
