"use client";

import React from "react";
import { ImageIcon, Lock, Paintbrush, Pencil, Sparkles, X } from "lucide-react";
import { useAgentMessages } from "../../../i18n/runtime";
import { Badge } from "../../../ui/components/badge";
import { Button } from "../../../ui/components/button";
import { useFileBlobUrlRequest } from "../../hooks/use-chat/use-file-preview-url-callback";
import type { ChatInputDraftImageEditIntent } from "../../lib/chat-input-draft";
import { useAiChatContext } from "../context";
import { MaskThumbnailOverlay } from "./mask-thumbnail-overlay";

export interface ImageEditIntentBarProps {
  intents: readonly ChatInputDraftImageEditIntent[];
  canRegionEdit: boolean;
  disabled?: boolean;
  onEdit: (intent: ChatInputDraftImageEditIntent) => void;
  onRemove: (id: string) => void;
}

/**
 * 输入框顶部的图片编辑意图 Chip 栏。
 *
 * 展示已挂载的参考图/局部重绘/区域锁定缩略图、选区框或蒙版预览，支持点击重新编辑选区或移除。
 */
export function ImageEditIntentBar({
  intents,
  canRegionEdit,
  disabled = false,
  onEdit,
  onRemove,
}: ImageEditIntentBarProps) {
  if (intents.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 px-3 pt-2">
      {intents.map((intent) => (
        <ImageEditIntentChip
          key={intent.id}
          intent={intent}
          canRegionEdit={canRegionEdit}
          disabled={disabled}
          onEdit={onEdit}
          onRemove={onRemove}
        />
      ))}
    </div>
  );
}

function ImageEditIntentChip({
  intent,
  canRegionEdit,
  disabled,
  onEdit,
  onRemove,
}: {
  intent: ChatInputDraftImageEditIntent;
  canRegionEdit: boolean;
  disabled: boolean;
  onEdit: (intent: ChatInputDraftImageEditIntent) => void;
  onRemove: (id: string) => void;
}) {
  const t = useAgentMessages("image-edit-intent-bar");
  const { conversationId, httpClient } = useAiChatContext();
  const { data: previewUrl } = useFileBlobUrlRequest(
    httpClient,
    conversationId ?? "",
    intent.previewFileId,
    { ready: Boolean(conversationId && intent.previewFileId) },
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

  const detailText =
    intent.maskBoxes && intent.maskBoxes.length > 0
      ? t.boxCount({ count: intent.maskBoxes.length })
      : intent.maskFileId
        ? t.brushMask
        : null;

  return (
    <div className="flex max-w-[260px] items-center gap-2 rounded-lg border border-border bg-muted/40 p-1.5 pr-2 text-xs">
      <div className="relative size-10 shrink-0 overflow-hidden rounded border border-border/60 bg-background">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt={intent.fileName}
            className="size-full object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImageIcon className="size-4" />
          </div>
        )}
        <MaskThumbnailOverlay
          editMode={intent.editMode}
          maskBoxes={intent.maskBoxes}
          maskUrl={maskUrl}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-1">
          <Badge variant="secondary" className="h-4 gap-1 px-1.5 text-[10px]">
            <ModeIcon className="size-2.5" />
            {modeLabel}
          </Badge>
          {detailText && (
            <span className="truncate text-[10px] text-muted-foreground">
              {detailText}
            </span>
          )}
        </div>
        <span className="truncate text-[11px] font-medium text-foreground">
          {intent.fileName}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {canRegionEdit && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-6"
            disabled={disabled}
            title={t.editRegion.value}
            aria-label={t.editRegion.value}
            onClick={() => onEdit(intent)}
          >
            <Pencil className="size-3" />
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-6"
          disabled={disabled}
          title={t.removeIntent.value}
          aria-label={t.removeIntent.value}
          onClick={() => onRemove(intent.id)}
        >
          <X className="size-3" />
        </Button>
      </div>
    </div>
  );
}
