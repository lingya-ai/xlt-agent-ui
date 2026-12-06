import type {z} from 'zod';
import {RequestSchema} from "../types";

/**
 * 使用 Zod schema 验证响应数据
 */
export function validateResponse<TData>(
  data: unknown,
  schema: RequestSchema<TData>
): TData {
  return schema.parse(data);
}

/**
 * 安全验证（不抛出错误）
 */
export function safeValidate<TData>(
  data: unknown,
  schema: z.ZodType<TData>
): { success: true; data: TData } | { success: false; error: z.ZodError } {
  const result = schema.safeParse(data);
  if (result.success) {
    return {success: true, data: result.data};
  }
  return {success: false, error: result.error};
}
