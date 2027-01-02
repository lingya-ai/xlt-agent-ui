import {
  normalizeConversationReferences,
  type ConversationReference,
} from "../hooks/use-chat/conversation-reference";
import {
  normalizeSelectedSkills,
  type SelectedSkillReference,
} from "../hooks/use-chat/selected-skill";
import type {
  ElementAnnotation,
  UserMessageTurnMode,
} from "../hooks/use-chat/schema";
import type { ChatItem, UserChatMessage } from "../hooks/use-chat/types";
import type {
  ChatInputDraftAttachment,
  ChatInputDraftImageEditIntent,
} from "../lib/chat-input-draft";

/** 编辑排队消息后写回输入框的结构化草稿内容。 */
export interface QueuedMessageDraftPayload {
  text: string;
  attachments: ChatInputDraftAttachment[];
  imageEditIntents: ChatInputDraftImageEditIntent[];
  referenceConversations: ConversationReference[];
  selectedSkills: SelectedSkillReference[];
  elementAnnotations: ElementAnnotation[];
  turnMode: UserMessageTurnMode | null;
}

const FALLBACK_IMAGE_INTENT_FILE_NAME = "image";

/**
 * 从排队消息提取可回填到输入框的内容。
 *
 * 优先使用服务端 `DELETE .../queue` 返回的权威 `userMessage`（补齐本地刚提交时
 * 尚未由事件回填的附件与图片编辑意图），缺失字段再回退本地 `ChatItem.user`。
 */
export function extractQueuedMessageDraftPayload(
  message: ChatItem,
  cancelledUserMessage?: UserChatMessage,
): QueuedMessageDraftPayload {
  const localUser = message.user;
  const text = cancelledUserMessage?.text ?? localUser?.text ?? "";

  const rawAttachments =
    cancelledUserMessage?.attachments ?? localUser?.attachments ?? [];
  const attachments: ChatInputDraftAttachment[] = [];
  const seenFileIds = new Set<number>();
  for (const attachment of rawAttachments) {
    if (!Number.isInteger(attachment.fileId) || attachment.fileId < 0) continue;
    if (seenFileIds.has(attachment.fileId)) continue;
    seenFileIds.add(attachment.fileId);
    attachments.push({
      fileId: attachment.fileId,
      filename: attachment.fileName,
      mediaType: attachment.mimeType,
    });
  }

  const rawIntents =
    cancelledUserMessage?.imageEditIntents ?? localUser?.imageEditIntents ?? [];
  const imageEditIntents: ChatInputDraftImageEditIntent[] = [];
  rawIntents.forEach((intent, index) => {
    const sourcePath = intent.sourcePath?.trim() || undefined;
    const sourceFileId =
      !sourcePath &&
      typeof intent.sourceFileId === "number" &&
      Number.isInteger(intent.sourceFileId) &&
      intent.sourceFileId > 0
        ? intent.sourceFileId
        : undefined;
    if (!sourcePath && sourceFileId == null) return;

    const previewFileId = intent.resolvedSourceFileId ?? intent.sourceFileId;
    if (
      typeof previewFileId !== "number" ||
      !Number.isInteger(previewFileId) ||
      previewFileId <= 0
    ) {
      return;
    }

    imageEditIntents.push({
      id: `queued-intent:${message.id}:${index}`,
      ...(sourcePath ? { sourcePath } : { sourceFileId }),
      previewFileId,
      fileName: intent.sourceFileName?.trim() || FALLBACK_IMAGE_INTENT_FILE_NAME,
      editMode: intent.editMode ?? "REFERENCE_EDIT",
      ...(intent.maskBoxes && intent.maskBoxes.length > 0
        ? { maskBoxes: intent.maskBoxes }
        : {}),
      ...(typeof intent.maskFileId === "number" &&
      Number.isInteger(intent.maskFileId) &&
      intent.maskFileId > 0
        ? { maskFileId: intent.maskFileId }
        : {}),
    });
  });

  const rawReferences =
    cancelledUserMessage?.referenceConversations ??
    localUser?.referenceConversations ??
    [];
  const referenceConversations = normalizeConversationReferences(rawReferences);

  const rawSkills =
    cancelledUserMessage?.selectedSkills ??
    localUser?.selectedSkills ??
    [];
  const selectedSkills = normalizeSelectedSkills(rawSkills);

  const rawAnnotations =
    cancelledUserMessage?.elementAnnotations ??
    localUser?.elementAnnotations ??
    [];
  const elementAnnotations = rawAnnotations.filter(
    (item): item is ElementAnnotation =>
      Boolean(item && typeof item.file === "string" && item.file.trim()),
  );

  const turnMode =
    cancelledUserMessage?.turnMode ?? localUser?.turnMode ?? null;

  return {
    text,
    attachments,
    imageEditIntents,
    referenceConversations,
    selectedSkills,
    elementAnnotations,
    turnMode,
  };
}
