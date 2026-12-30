import { ApiError } from "../../api/types";
import {
  getApiBusinessCode,
  getApiBusinessMessage,
  getResourceLimitMessage,
} from "../../api/utils/business-error";

const CHAT_SUBMIT_BLOCKED_ERROR_BRAND = Symbol.for(
  "workspace.ai.chat-submit-blocked-error",
);

/** 后端会话处于等待人类回答/计划审批状态时的 409 冲突业务码。 */
export const AWAITING_USER_ACTION_ERROR_CODE =
  "conversation.execution.awaiting_user_action";

const GENERIC_SERVER_ERROR_CODE = "internal-server-error";

/**
 * 聊天发送前置校验拦截错误。
 *
 * 用于表示预期内的前置条件未满足（如页面存在未保存修改、只读版本、权限不足等），
 * `message` 必须是面向用户的可读提示文案。
 * `AgentsChat` 捕获后会直接向用户展示 `message`，不覆盖为通用的「发送消息失败」，
 * 也不按未预期异常写入 `console.error`。
 */
export class ChatSubmitBlockedError extends Error {
  readonly [CHAT_SUBMIT_BLOCKED_ERROR_BRAND] = true;

  constructor(message: string) {
    super(message);
    this.name = "ChatSubmitBlockedError";
  }
}

/** 判断错误是否为发送前置校验拦截错误。 */
export function isChatSubmitBlockedError(
  error: unknown,
): error is ChatSubmitBlockedError {
  return (
    error instanceof Error &&
    (error instanceof ChatSubmitBlockedError ||
      CHAT_SUBMIT_BLOCKED_ERROR_BRAND in error)
  );
}

/** 判断错误是否为服务端等待人类交互态 409 冲突（回答提问 / 计划审批）。 */
export function isAwaitingUserActionError(error: unknown): boolean {
  return getApiBusinessCode(error) === AWAITING_USER_ACTION_ERROR_CODE;
}

/** 从 422 字段校验响应体（FieldsRespMsg）提取首条面向用户的字段错误说明。 */
function getValidationFieldMessage(error: ApiError): string | undefined {
  if (
    error.statusCode !== 422 ||
    typeof error.data !== "object" ||
    error.data === null ||
    !("fields" in error.data)
  ) {
    return undefined;
  }
  const fields = (error.data as { fields?: unknown }).fields;
  if (typeof fields !== "object" || fields === null) return undefined;

  for (const fieldErrors of Object.values(fields as Record<string, unknown>)) {
    if (!Array.isArray(fieldErrors)) continue;
    for (const item of fieldErrors) {
      if (typeof item !== "object" || item === null) continue;
      const message = (item as { message?: unknown }).message;
      if (typeof message === "string" && message.trim()) {
        return message.trim();
      }
    }
  }
  return undefined;
}

/**
 * 从聊天提交失败的 `ApiError` 中提取可展示给用户的具体业务原因。
 *
 * 只采信后端结构化响应体（资源额度、422 字段校验、显式业务消息），
 * 屏蔽通用的 `internal-server-error`、非 JSON 网关错误页及原始 JS 异常，
 * 避免向用户泄露 `HTTP 502: Bad Gateway` 或内部堆栈文案。
 */
export function resolveChatSubmitErrorMessage(
  error: unknown,
): string | undefined {
  if (!(error instanceof ApiError)) return undefined;

  const resourceLimitMessage = getResourceLimitMessage(error)?.trim();
  if (resourceLimitMessage) return resourceLimitMessage;

  const validationFieldMessage = getValidationFieldMessage(error);
  if (validationFieldMessage) return validationFieldMessage;

  const businessCode = getApiBusinessCode(error)?.trim();
  if (businessCode === GENERIC_SERVER_ERROR_CODE) return undefined;

  const businessMessage = getApiBusinessMessage(error)?.trim();
  if (!businessMessage) return undefined;
  if (businessCode && businessMessage === businessCode) return undefined;

  return businessMessage;
}

function isExpectedBusinessRejection(error: unknown): error is ApiError {
  return (
    error instanceof ApiError &&
    error.statusCode !== undefined &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  );
}

export interface NotifyChatSubmitErrorOptions<TMessage> {
  fallbackMessage: TMessage;
  onWarning: (message: string | TMessage) => void;
  onError: (message: string | TMessage) => void;
  onUnexpectedFailure: (error: unknown) => void;
  /** 命中等待人类交互态 409 冲突时的专用处理回调（不记异常日志、不弹通用失败）。 */
  onAwaitingUserAction?: (error: unknown) => void;
  /** 命中可预期服务端 4xx 业务拒绝时的附加回调（如刷新会话生命周期），不按未预期异常写 console.error。 */
  onBusinessRejection?: (error: ApiError) => void;
}

/**
 * 分流聊天消息提交失败通知：
 * - 等待人类交互态 409：走专用自愈与双语 warning 回调，不记录异常日志；
 * - 前置校验阻断：直接提示具体拦截文案，不记录异常日志、不触发异常后的状态刷新；
 * - 可预期服务端 4xx 业务拒绝（含具体业务原因）：展示后端具体原因，不写异常日志；
 *   其中 409 状态/资源冲突走 warning 提示，其余 4xx 走 error 提示；
 * - 真正提交异常（5xx / 网络错误 / 未知异常）：触发异常恢复回调，有显式业务原因时展示原因，否则回退通用失败文案。
 */
export function notifyChatSubmitError<TMessage>(
  error: unknown,
  options: NotifyChatSubmitErrorOptions<TMessage>,
): void {
  if (isAwaitingUserActionError(error)) {
    if (options.onAwaitingUserAction) {
      options.onAwaitingUserAction(error);
    } else {
      options.onWarning(options.fallbackMessage);
    }
    return;
  }
  if (isChatSubmitBlockedError(error)) {
    options.onWarning(error.message || options.fallbackMessage);
    return;
  }

  const detailMessage = resolveChatSubmitErrorMessage(error);
  if (detailMessage && isExpectedBusinessRejection(error)) {
    options.onBusinessRejection?.(error);
    if (error.statusCode === 409) {
      options.onWarning(detailMessage);
    } else {
      options.onError(detailMessage);
    }
    return;
  }

  options.onUnexpectedFailure(error);
  options.onError(detailMessage ?? options.fallbackMessage);
}
