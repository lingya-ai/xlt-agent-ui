"use client";

import { MessageSquareIcon } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import {
  getConversationReferenceLabel,
  type ConversationReference,
} from "../hooks/use-chat/conversation-reference";

export type UserMessageReferencesProps = {
  references: ConversationReference[];
};

/**
 * 用户消息引用会话渲染组件。
 *
 * 只展示服务端下发的引用对象，不解析正文里的引用说明；
 * 标题缺失（越权、已删除或自引用目标）时回退到会话 ID。
 */
export function UserMessageReferences({
  references,
}: UserMessageReferencesProps) {
  const t = useAgentMessages("user-message-references");

  if (references.length === 0) return null;

  return (
    <div
      aria-label={t.referencesLabel.value}
      className="flex w-fit max-w-[32rem] flex-wrap items-center justify-end gap-1"
      role="group"
    >
      {references.map((reference) => {
        const label = getConversationReferenceLabel(reference);
        return (
          <span
            className="inline-flex max-w-48 items-center gap-1 rounded-md border border-border bg-muted px-2 py-1 text-xs text-foreground"
            key={reference.id}
            title={label}
          >
            <MessageSquareIcon aria-hidden="true" className="size-3 shrink-0" />
            <span className="truncate">{label}</span>
          </span>
        );
      })}
    </div>
  );
}
