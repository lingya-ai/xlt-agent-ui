"use client";

import { useAgentMessages } from "../../i18n/runtime";

import type { ConversationReference } from "../hooks/use-chat/conversation-reference";
import { UserMessageContextRail } from "./user-message-context-rail";

export type UserMessageReferencesProps = {
  references: ConversationReference[];
};

/**
 * 用户消息引用会话渲染组件（委托至统一的 Zone 2 胶囊轨，保留既有叶导出）。
 */
export function UserMessageReferences({
  references,
}: UserMessageReferencesProps) {
  const t = useAgentMessages("user-message-references");
  return (
    <UserMessageContextRail
      references={references}
      ariaLabel={t.referencesLabel.value}
    />
  );
}
