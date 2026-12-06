import type { ChatItem } from "../hooks/use-chat/types";

/**
 * 排队消息的附件数量。
 *
 * 只发附件的消息在 `user-query` 事件回填前没有 `user`，只能用提交时记录的
 * 附件数量兜底，避免排队列表把它显示成「空消息」。
 */
export function resolveQueueAttachmentCount(message: ChatItem): number {
  return (
    message.user?.attachments?.length ?? message.submittedAttachmentCount ?? 0
  );
}