"use client";

import React, { useMemo, useState } from "react";
import { ImageIcon, Lock, Paintbrush, Sparkles } from "lucide-react";
import { useAgentMessages } from "../../../i18n/runtime";
import type { ImagePreviewOverlay } from "../../../file-preview/types";
import { Badge } from "../../../ui/components/badge";
import type { ImageEditIntent } from "../../hooks/use-chat/schema";
import { useFileBlobUrlRequest } from "../../hooks/use-chat/use-file-preview-url-callback";
import { useOptionalAiChatContext } from "../context";
import { FilePreviewSheet } from "../file-preview-sheet";
import { MaskThumbnailOverlay } from "./mask-thumbnail-overlay";

export interface UserMessageImageIntentsProps {
  intents: readonly ImageEditIntent[];
  conversationId?: string;
  /** 只读审计模式（管理端）：仅展示模式与文件名，不触发图片拉取或编辑快捷操作。 */
  readOnly?: boolean;
}

/**
 * 用户消息气泡中的结构化图片编辑意图回显组件。
 *
 * 展示原图缩略图、编辑模式徽章以及 `maskBoxes` 或 `maskFileId` 选区轮廓，点击打开大图预览。
 */
export function UserMessageImageIntents({
  intents,
  conversationId: explicitConversationId,
  readOnly = false,
}: UserMessageImageIntentsProps) {
  const t = useAgentMessages("user-message-image-intents");
  const chatContext = useOptionalAiChatContext();

  if (intents.length === 0) return null;

  if (readOnly || !chatContext) {
    return (
      <div
        role="group"
        aria-label={t.groupLabel.value}
        className="flex flex-wrap justify-end gap-1.5"
      >
        {intents.map((intent, index) => {
          const fileName =
            intent.sourceFileName?.trim() ||
            intent.sourcePath?.split("/").pop()?.trim() ||
            "image";
          const modeLabel =
            intent.editMode === "REPAINT_SELECTED"
              ? t.repaintSelected
              : intent.editMode === "LOCK_SELECTED"
                ? t.lockSelected
                : t.referenceEdit;
          return (
            <span
              key={`${intent.sourcePath ?? intent.sourceFileId ?? index}-${index}`}
              title={`${fileName}`}
              className="inline-flex h-6 max-w-56 items-center gap-1 rounded-md border border-border bg-muted px-2 text-xs text-foreground"
            >
              <Paintbrush
                className="size-3 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="shrink-0 font-medium">{modeLabel}</span>
              <span className="truncate text-muted-foreground">{fileName}</span>
            </span>
          );
        })}
      </div>
    );
  }

  return (
    <InteractiveUserMessageImageIntents
      intents={intents}
      conversationId={explicitConversationId ?? chatContext.conversationId}
      httpClient={chatContext.httpClient}
    />
  );
}

function InteractiveUserMessageImageIntents({
  intents,
  conversationId,
  httpClient,
}: {
  intents: readonly ImageEditIntent[];
  conversationId?: string;
  httpClient: NonNullable<ReturnType<typeof useOptionalAiChatContext>>["httpClient"];
}) {
  const t = useAgentMessages("user-message-image-intents");
  const [previewTarget, setPreviewTarget] = useState<{
    fileId: number;
    fileName?: string;
    mimeType?: string;
    sourcePath?: string;
    intent: ImageEditIntent;
  } | null>(null);

  const previewMaskFileId = previewTarget?.intent.maskFileId ?? 0;
  const { data: previewMaskUrl, loading: previewMaskLoading } =
    useFileBlobUrlRequest(
      httpClient,
      conversationId ?? "",
      previewMaskFileId,
      { ready: Boolean(conversationId && previewMaskFileId > 0) },
    );

  const previewImageOverlay = useMemo<ImagePreviewOverlay | undefined>(() => {
    const intent = previewTarget?.intent;
    if (!intent) return undefined;
    const hasBoxes = Boolean(intent.maskBoxes && intent.maskBoxes.length > 0);
    const hasMaskFile = Boolean(intent.maskFileId);
    if (!hasBoxes && !hasMaskFile) return undefined;
    return {
      mode:
        intent.editMode === "LOCK_SELECTED"
          ? "dim-unselected"
          : "highlight-selected",
      maskBoxes: intent.maskBoxes ?? undefined,
      maskSrc:
        hasMaskFile && !previewMaskLoading ? previewMaskUrl : undefined,
    };
  }, [previewMaskLoading, previewMaskUrl, previewTarget?.intent]);

  if (intents.length === 0) return null;

  return (
    <div
      role="group"
      aria-label={t.groupLabel.value}
      className="flex flex-wrap justify-end gap-2"
    >
      {intents.map((intent, index) => (
        <UserImageIntentCard
          key={`${intent.sourcePath ?? intent.sourceFileId ?? index}-${index}`}
          intent={intent}
          conversationId={conversationId}
          httpClient={httpClient}
          onPreview={(fileId, fileName, mimeType, sourcePath) =>
            setPreviewTarget({ fileId, fileName, mimeType, sourcePath, intent })
          }
        />
      ))}
      <FilePreviewSheet
        open={Boolean(previewTarget)}
        onOpenChange={(open) => {
          if (!open) setPreviewTarget(null);
        }}
        fileId={previewTarget?.fileId}
        conversationId={conversationId}
        fileName={previewTarget?.fileName}
        mimeType={previewTarget?.mimeType}
        sourcePath={previewTarget?.sourcePath}
        imageOverlay={previewImageOverlay}
      />
    </div>
  );
}

function UserImageIntentCard({
  intent,
  conversationId,
  httpClient,
  onPreview,
}: {
  intent: ImageEditIntent;
  conversationId?: string;
  httpClient: NonNullable<ReturnType<typeof useOptionalAiChatContext>>["httpClient"];
  onPreview: (
    fileId: number,
    fileName?: string,
    mimeType?: string,
    sourcePath?: string,
  ) => void;
}) {
  const t = useAgentMessages("user-message-image-intents");
  const sourceFileId = intent.resolvedSourceFileId ?? intent.sourceFileId ?? 0;

  const { data: sourceUrl } = useFileBlobUrlRequest(
    httpClient,
    conversationId ?? "",
    sourceFileId,
    { ready: Boolean(conversationId && sourceFileId > 0) },
  );

  const { data: maskUrl } = useFileBlobUrlRequest(
    httpClient,
    conversationId ?? "",
    intent.maskFileId ?? 0,
    { ready: Boolean(conversationId && intent.maskFileId) },
  );

  const modeLabel =
    intent.editMode === "REPAINT_SELECTED"
      ? t.repaintSelected
      : intent.editMode === "LOCK_SELECTED"
        ? t.lockSelected
        : t.referenceEdit;

  const ModeIcon =
    intent.editMode === "REPAINT_SELECTED"
      ? Paintbrush
      : intent.editMode === "LOCK_SELECTED"
        ? Lock
        : Sparkles;

  const displayName =
    intent.sourceFileName ||
    intent.sourcePath?.split("/").pop() ||
    (sourceFileId > 0 ? `image-${sourceFileId}.png` : "image");

  const hasMask = Boolean(
    intent.maskFileId || (intent.maskBoxes && intent.maskBoxes.length > 0),
  );

  return (
    <button
      type="button"
      disabled={sourceFileId <= 0}
      onClick={() => {
        if (sourceFileId > 0) {
          onPreview(
            sourceFileId,
            displayName,
            intent.sourceMimeType ?? "image/png",
            intent.sourcePath ?? undefined,
          );
        }
      }}
      title={hasMask ? t.previewMaskedImage.value : t.previewImage.value}
      className="group flex items-center gap-2 rounded-lg border border-border bg-muted/30 p-1.5 pr-2.5 text-left transition-colors hover:bg-muted/60 disabled:cursor-default"
    >
      <div className="relative size-12 shrink-0 overflow-hidden rounded border border-border/60 bg-background">
        {sourceUrl ? (
          <img
            src={sourceUrl}
            alt={displayName}
            className="size-full object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImageIcon className="size-4" />
          </div>
        )}
        <MaskThumbnailOverlay
          editMode={intent.editMode ?? "REFERENCE_EDIT"}
          maskBoxes={intent.maskBoxes}
          maskUrl={maskUrl}
        />
      </div>

      <div className="flex min-w-0 max-w-[160px] flex-col gap-1">
        <Badge variant="secondary" className="w-fit gap-1 px-1.5 py-0 text-[10px]">
          <ModeIcon className="size-2.5" />
          {modeLabel}
        </Badge>
        <span className="truncate text-xs text-foreground">{displayName}</span>
      </div>
    </button>
  );
}
