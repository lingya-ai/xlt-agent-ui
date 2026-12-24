import {z} from "zod";

import {getApiBusinessCode} from "../../../api/utils/business-error";

import {isQueuedMessageStatus, type ConversationMessageStatus} from "./conversation-message-status";

/** 排队消息的投递方式；空值表示按普通排队顺序执行。 */
export enum AgentMessagePlacement {
  /** 已请求插入当前正在执行的回合，等待下一个工具边界生效。 */
  STEERING = "STEERING",
}

export const agentMessagePlacementSchema = z.nativeEnum(AgentMessagePlacement);

/**
 * 提交消息时请求的位置意图。
 *
 * 缺省等价 `QUEUE`；只有 `STEER` 才会请求服务端在存在活动回合时插入当前执行。
 * 这是"意图"，服务端可以降级为普通排队，因此与响应里的 `AgentMessagePlacement`（状态）分开。
 */
export enum AgentMessagePlacementIntent {
  /** 按普通顺序排队。 */
  QUEUE = "QUEUE",
  /** 若存在活动回合，尽量插入当前执行。 */
  STEER = "STEER",
}

/** 后端拒绝插入当前执行时返回的业务错误码。 */
export enum AgentMessageSteerFailure {
  /** 会话当前没有活动执行，消息继续按普通排队等待。 */
  NOT_RUNNING = "ai.agent_message_not_running",
  /** 消息已被认领、已终态或不属于普通排队。 */
  NOT_STEERABLE = "ai.agent_message_not_steerable",
  /** 会话正在等待人类回答或计划审批，不能插入当前执行。 */
  AWAITING_USER_ACTION = "conversation.execution.awaiting_user_action",
}

/**
 * 一次请求过插入的提交是否被服务端降级为普通排队。
 *
 * 以消息状态判定而不是 `disposition`：旧后端缺字段时也能给出正确结论。
 */
export function isSteerFallbackQueued(submission: {
  status: ConversationMessageStatus;
  placement?: AgentMessagePlacement | null;
}): boolean {
  return (
    isQueuedMessageStatus(submission.status) &&
    submission.placement !== AgentMessagePlacement.STEERING
  );
}

/**
 * 发送后是否需要提示"插入已降级为普通排队"。
 *
 * 只有显式请求过插入的提交才提示；普通发送即使进入排队也不打扰用户。
 */
export function shouldNotifySteerFallback(
  query: {placement?: AgentMessagePlacementIntent | null},
  submission: {
    status: ConversationMessageStatus;
    placement?: AgentMessagePlacement | null;
  },
): boolean {
  return (
    query.placement === AgentMessagePlacementIntent.STEER &&
    isSteerFallbackQueued(submission)
  );
}

/**
 * 按后端业务错误码归类插入失败原因。
 *
 * 错误体由 `@workspace/api` 统一解析；拿不到业务码时返回 null，由调用方退回通用文案。
 */
export function resolveAgentMessageSteerFailure(
  error: unknown,
): AgentMessageSteerFailure | null {
  const code = getApiBusinessCode(error);
  if (code === AgentMessageSteerFailure.NOT_RUNNING) return AgentMessageSteerFailure.NOT_RUNNING;
  if (code === AgentMessageSteerFailure.NOT_STEERABLE) return AgentMessageSteerFailure.NOT_STEERABLE;
  if (code === AgentMessageSteerFailure.AWAITING_USER_ACTION) {
    return AgentMessageSteerFailure.AWAITING_USER_ACTION;
  }
  return null;
}
