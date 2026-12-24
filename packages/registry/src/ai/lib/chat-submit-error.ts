import { getApiBusinessCode } from "../../api/utils/business-error";

const CHAT_SUBMIT_BLOCKED_ERROR_BRAND = Symbol.for(
  "workspace.ai.chat-submit-blocked-error",
);

/** 后端会话处于等待人类回答/计划审批状态时的 409 冲突业务码。 */
export const AWAITING_USER_ACTION_ERROR_CODE =
  "conversation.execution.awaiting_user_action";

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

export interface NotifyChatSubmitErrorOptions<TMessage> {
  fallbackMessage: TMessage;
  onWarning: (message: string | TMessage) => void;
  onError: (message: TMessage) => void;
  onUnexpectedFailure: (error: unknown) => void;
  /** 命中等待人类交互态 409 冲突时的专用处理回调（不记异常日志、不弹通用失败）。 */
  onAwaitingUserAction?: (error: unknown) => void;
}

/**
 * 分流聊天消息提交失败通知：
 * - 等待人类交互态 409：走专用自愈与双语 warning 回调，不记录异常日志；
 * - 前置校验阻断：直接提示具体拦截文案，不记录异常日志、不触发异常后的状态刷新；
 * - 真正提交异常：触发异常恢复回调并提示通用失败文案。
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
  options.onUnexpectedFailure(error);
  options.onError(options.fallbackMessage);
}
