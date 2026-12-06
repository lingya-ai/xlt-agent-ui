import {
  ConversationScheduleKind,
  type ConversationSchedule,
  type UpdateConversationScheduleInput,
} from "../hooks/use-chat/conversation-schedule-schema";

export interface ConversationScheduleEditDraft {
  title: string;
  prompt: string;
  fireAt: string;
  /** 已按可视化字段组装好的六字段表达式。 */
  cron?: string;
}

/**
 * 由编辑草稿生成 PATCH 载荷。
 *
 * 只提交真正变化的字段，避免后端 `no_change`；标题与正文按 trim 后比较，
 * 空白差异不触发提交。没有任何变化时返回 undefined。
 */
export function buildConversationScheduleUpdate(
  item: ConversationSchedule,
  draft: ConversationScheduleEditDraft,
): UpdateConversationScheduleInput | undefined {
  const input: UpdateConversationScheduleInput = {};
  const title = draft.title.trim();
  const prompt = draft.prompt.trim();
  if (title !== item.title) input.title = title;
  if (prompt !== item.prompt) input.prompt = prompt;
  if (item.kind === ConversationScheduleKind.ONCE) {
    if (draft.fireAt !== (item.fireAt ?? "")) input.fireAt = draft.fireAt;
  } else if (draft.cron !== undefined && draft.cron !== (item.cron ?? "")) {
    input.cron = draft.cron;
  }
  return Object.keys(input).length > 0 ? input : undefined;
}