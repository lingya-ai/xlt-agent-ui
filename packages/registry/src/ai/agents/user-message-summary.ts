import type { ConversationReference } from "../hooks/use-chat/conversation-reference";
import { getConversationReferenceLabel } from "../hooks/use-chat/conversation-reference";
import {
  UserMessageTurnMode,
  type ElementAnnotation,
  type ImageEditIntent,
  type ImageEditIntentMode,
  type MediaAttachment,
} from "../hooks/use-chat/schema";
import {
  getSelectedSkillLabel,
  normalizeSelectedSkills,
  type SelectedSkillDraft,
  type SelectedSkillReference,
} from "../hooks/use-chat/selected-skill";
import type { UserChatMessage } from "../hooks/use-chat/types";
import {
  formatElementAnnotationsCopyText,
  formatElementAnnotationsSummary,
} from "./user-message-element-annotations";

export interface UserMessageSummaryLabels {
  /** 局部重绘文案 */
  repaintSelected?: string;
  /** 区域锁定文案 */
  lockSelected?: string;
  /** 引用微调文案 */
  referenceEdit?: string;
  /** 附件兜底文案（如 "附件消息"） */
  attachmentFallback?: string;
  /** 空消息兜底文案 */
  emptyFallback?: string;
}

const DEFAULT_EDIT_MODE_LABELS: Readonly<Record<ImageEditIntentMode, string>> = {
  REPAINT_SELECTED: "局部重绘",
  LOCK_SELECTED: "区域锁定",
  REFERENCE_EDIT: "引用微调",
};

function resolveEditModeLabel(
  mode: ImageEditIntentMode,
  labels?: UserMessageSummaryLabels,
): string {
  if (mode === "REPAINT_SELECTED" && labels?.repaintSelected) {
    return labels.repaintSelected;
  }
  if (mode === "LOCK_SELECTED" && labels?.lockSelected) {
    return labels.lockSelected;
  }
  if (mode === "REFERENCE_EDIT" && labels?.referenceEdit) {
    return labels.referenceEdit;
  }
  return DEFAULT_EDIT_MODE_LABELS[mode] ?? mode;
}

/**
 * 全平台统一用户消息摘要单一事实源（与后端 `UserMessageTitleSource` 同回退链）：
 * 正文 → 界面元素批注 → 图片编辑意图 → 附件 → 本轮技能 / 引用会话 → 兜底文案。
 */
export function summarizeUserMessage(
  user: UserChatMessage | null | undefined,
  options?: {
    submittedAttachmentCount?: number;
    labels?: UserMessageSummaryLabels;
  },
): string {
  const fallback = options?.labels?.emptyFallback ?? "";
  if (!user) {
    const count = options?.submittedAttachmentCount ?? 0;
    if (count > 0) {
      return options?.labels?.attachmentFallback ?? `[${count} 个附件]`;
    }
    return fallback;
  }

  const trimmedText = user.text?.replace(/\s+/g, " ").trim();
  if (trimmedText) return trimmedText;

  const annotations = user.elementAnnotations ?? [];
  if (annotations.length > 0) {
    const summary = formatElementAnnotationsSummary(annotations);
    if (summary) return summary;
  }

  const intents = user.imageEditIntents ?? [];
  if (intents.length > 0) {
    const first = intents[0]!;
    const modeLabel = resolveEditModeLabel(first.editMode ?? "REFERENCE_EDIT", options?.labels);
    const fileName =
      first.sourceFileName?.trim() ||
      first.sourcePath?.split("/").pop()?.trim() ||
      "";
    const head = fileName ? `${modeLabel} · ${fileName}` : modeLabel;
    return intents.length === 1 ? head : `${head} (+${intents.length - 1})`;
  }

  const attachments = user.attachments ?? [];
  if (attachments.length > 0) {
    const firstName = attachments[0]?.fileName?.trim();
    if (firstName) {
      return attachments.length === 1
        ? firstName
        : `${firstName} (+${attachments.length - 1})`;
    }
    return options?.labels?.attachmentFallback ?? `[${attachments.length} 个附件]`;
  }

  const submittedAttachmentCount = options?.submittedAttachmentCount ?? 0;
  if (submittedAttachmentCount > 0) {
    return (
      options?.labels?.attachmentFallback ?? `[${submittedAttachmentCount} 个附件]`
    );
  }

  const skills = user.selectedSkills ?? [];
  if (skills.length > 0) {
    const firstSkill = getSelectedSkillLabel(skills[0]!);
    return skills.length === 1 ? firstSkill : `${firstSkill} (+${skills.length - 1})`;
  }

  const references = user.referenceConversations ?? [];
  if (references.length > 0) {
    const firstRef = getConversationReferenceLabel(references[0]!);
    return references.length === 1 ? firstRef : `${firstRef} (+${references.length - 1})`;
  }

  return fallback;
}

/** 统一构造用户气泡可复制正文（有正文或批注时返回非空串，纯附件返回 undefined）。 */
export function formatUserMessageCopyText(
  user: Pick<UserChatMessage, "text" | "elementAnnotations"> | null | undefined,
): string | undefined {
  if (!user) return undefined;
  const visibleText = user.text && user.text.trim() ? user.text : undefined;
  const annotations = user.elementAnnotations ?? [];
  return formatElementAnnotationsCopyText(annotations, visibleText);
}

export interface OptimisticAttachmentDraft {
  fileId: number;
  fileName: string;
  mimeType: string;
  fileSize?: number;
}

export interface OptimisticImageEditIntentDraft {
  sourcePath?: string;
  sourceFileId?: number;
  previewFileId?: number;
  fileName: string;
  editMode: ImageEditIntentMode;
  maskBoxes?: ImageEditIntent["maskBoxes"];
  maskFileId?: number;
}

export interface OptimisticUserMessageDraft {
  text?: string;
  attachments?: readonly OptimisticAttachmentDraft[];
  imageEditIntents?: readonly OptimisticImageEditIntentDraft[];
  referenceConversations?: readonly ConversationReference[];
  selectedSkills?: readonly (SelectedSkillDraft | SelectedSkillReference)[];
  elementAnnotations?: readonly ElementAnnotation[];
  /** 前端按输入框可见状态推导的乐观模式回执。 */
  turnMode?: UserMessageTurnMode | null;
}

/**
 * 乐观用户消息气泡唯一构造纯函数（I2 保障）。
 *
 * PENDING 与 QUEUED 两条占位路径共用此输出，避免纯附件/纯图片意图在发送瞬间空白。
 */
export function buildOptimisticUserMessage(
  draft: OptimisticUserMessageDraft,
): UserChatMessage | undefined {
  const text = draft.text && draft.text.trim() ? draft.text : undefined;
  const attachments: MediaAttachment[] = (draft.attachments ?? []).map((item) => ({
    fileId: item.fileId,
    path: "",
    fileSize: item.fileSize ?? 0,
    fileName: item.fileName,
    mimeType: item.mimeType,
  }));
  const imageEditIntents: ImageEditIntent[] = (draft.imageEditIntents ?? []).map(
    (item) => ({
      sourcePath: item.sourcePath ?? "",
      sourceFileId: item.sourceFileId ?? null,
      resolvedSourceFileId: item.previewFileId ?? item.sourceFileId ?? null,
      sourceFileName: item.fileName,
      editMode: item.editMode,
      maskBoxes: item.maskBoxes ?? null,
      maskFileId: item.maskFileId ?? null,
    }),
  );
  const referenceConversations = [...(draft.referenceConversations ?? [])];
  const selectedSkills = normalizeSelectedSkills(
    (draft.selectedSkills ?? []).map((skill) => ({
      id: skill.id,
      title: skill.title,
      source: skill.source,
      planFirst:
        Boolean(skill.planFirst) ||
        Boolean("requiresPlanMode" in skill && skill.requiresPlanMode),
    })),
  );
  const elementAnnotations = [...(draft.elementAnnotations ?? [])];
  const turnMode = draft.turnMode ?? undefined;

  if (
    !text &&
    attachments.length === 0 &&
    imageEditIntents.length === 0 &&
    referenceConversations.length === 0 &&
    selectedSkills.length === 0 &&
    elementAnnotations.length === 0 &&
    !turnMode
  ) {
    return undefined;
  }

  return {
    text: text ?? null,
    ...(attachments.length > 0 ? { attachments } : {}),
    ...(imageEditIntents.length > 0 ? { imageEditIntents } : {}),
    ...(referenceConversations.length > 0 ? { referenceConversations } : {}),
    ...(selectedSkills.length > 0 ? { selectedSkills } : {}),
    ...(elementAnnotations.length > 0 ? { elementAnnotations } : {}),
    ...(turnMode ? { turnMode } : {}),
  };
}
