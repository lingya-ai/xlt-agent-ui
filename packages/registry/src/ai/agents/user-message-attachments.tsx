"use client";

import { FileTextIcon, ImageIcon, ImageOff, Paintbrush, Pencil, Sparkles } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";
import React, { useState } from "react";
import { formatFileSize } from "../../file-preview/utils/format-size";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../../ui/components/popover";
import {
  Attachment,
  type AttachmentData,
  AttachmentHoverCard,
  AttachmentHoverCardContent,
  AttachmentHoverCardTrigger,
  AttachmentPreview,
  Attachments,
} from "../components/attachments";
import type { MediaAttachment } from "../hooks/use-chat/schema";
import { useFileBlobUrlRequest } from "../hooks/use-chat/use-file-preview-url-callback";
import { useOptionalAiChatConfigContext } from "./config";
import { useOptionalAiChatContext } from "./context";
import { useOptionalAiChatContextEvent } from "./events";
import { FilePreviewSheet } from "./file-preview-sheet";

export type UserMessageAttachmentsProps = {
  attachments: MediaAttachment[];
  /** 只读审计模式（如管理端）：不发文件下载请求，降级展示文件名与大小。 */
  readOnly?: boolean;
};

interface SelectedFile {
  fileId: number;
  fileName?: string;
  mimeType?: string;
  sourcePath?: string;
}

/** 一行最多展示的附件数量（含“查看更多”入口）。 */
const MAX_ROW_ITEMS = 4;

/** 判断附件是否为图片。 */
function isImageAttachment(attachment: MediaAttachment): boolean {
  return attachment.mimeType.startsWith("image/");
}

/** 将 schema 附件转换为 attachments.tsx 的 AttachmentData。 */
function toAttachmentData(
  attachment: MediaAttachment,
  url = "",
): AttachmentData {
  return {
    type: "file" as const,
    id: String(attachment.fileId),
    mediaType: attachment.mimeType,
    filename: attachment.fileName,
    url,
  };
}

/**
 * 用户消息附件渲染组件
 *
 * 所有附件固定占一行：图片显示缩略图、文档显示文件图标与文件名；
 * 超出一行容量时在行尾显示“+N 查看全部”，点击后在浮层菜单中查看全部附件，
 * 不占用消息列表的垂直空间。
 */
export function UserMessageAttachments({
  attachments,
  readOnly = false,
}: UserMessageAttachmentsProps) {
  const t = useAgentMessages("user-message-attachment-list");
  const chatContext = useOptionalAiChatContext();
  const effectiveReadOnly = readOnly || !chatContext;
  const [menuOpen, setMenuOpen] = useState(false);
  const [selected, setSelected] = useState<SelectedFile | null>(null);

  if (attachments.length === 0) return null;

  if (effectiveReadOnly) {
    return (
      <div
        role="group"
        aria-label={t.attachmentsLabel.value}
        className="flex w-fit max-w-full flex-wrap items-center justify-end gap-1.5"
      >
        {attachments.map((attachment) => (
          <span
            key={attachment.fileId}
            title={attachment.fileName}
            className="inline-flex h-6 max-w-56 items-center gap-1 rounded-md border border-border bg-muted px-2 text-xs text-foreground"
          >
            {isImageAttachment(attachment) ? (
              <ImageIcon
                className="size-3 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            ) : (
              <FileTextIcon
                className="size-3 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            )}
            <span className="truncate">{attachment.fileName}</span>
            {attachment.fileSize != null && (
              <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                {formatFileSize(attachment.fileSize)}
              </span>
            )}
          </span>
        ))}
      </div>
    );
  }

  const visibleAttachments =
    attachments.length > MAX_ROW_ITEMS
      ? attachments.slice(0, MAX_ROW_ITEMS - 1)
      : attachments;
  const hiddenCount = attachments.length - visibleAttachments.length;

  const handleSelect = (attachment: MediaAttachment) => {
    setSelected({
      fileId: attachment.fileId,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      sourcePath: attachment.path || undefined,
    });
  };

  return (
    <div
      role="group"
      aria-label={t.attachmentsLabel.value}
      className="flex w-fit max-w-[32rem] flex-col rounded-lg border border-border bg-muted/20 p-2"
    >
      <Attachments
        variant="grid"
        className="flex-nowrap overflow-x-auto"
      >
        {visibleAttachments.map((attachment) =>
          isImageAttachment(attachment) ? (
            <UserImageTile
              key={attachment.fileId}
              attachment={attachment}
              onPreview={handleSelect}
            />
          ) : (
            <UserFileTile
              key={attachment.fileId}
              attachment={attachment}
              onPreview={handleSelect}
            />
          ),
        )}
        {hiddenCount > 0 && (
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger render={<button type="button" aria-label={t.viewAllCount({ count: hiddenCount }).value} className="flex size-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-border bg-muted/40 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:size-16" />}>
                <span className="text-sm font-medium">+{hiddenCount}</span>
                <span className="text-[10px] leading-3 sm:text-xs sm:leading-4">
                  {t.viewAll}
                </span>
              </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-80 max-w-[calc(100vw-2rem)] p-1"
            >
              <div className="flex max-h-80 flex-col overflow-y-auto">
                {attachments.map((attachment) => (
                  <button
                    key={attachment.fileId}
                    type="button"
                    aria-label={attachment.fileName}
                    title={attachment.fileName}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => {
                      setMenuOpen(false);
                      handleSelect(attachment);
                    }}
                  >
                    {isImageAttachment(attachment) ? (
                      <ImageIcon
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : (
                      <FileTextIcon
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      {attachment.fileName}
                    </span>
                    {attachment.fileSize != null && (
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {formatFileSize(attachment.fileSize)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        )}
      </Attachments>
      <FilePreviewSheet
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        fileId={selected?.fileId}
        fileName={selected?.fileName}
        mimeType={selected?.mimeType}
        sourcePath={selected?.sourcePath}
      />
    </div>
  );
}

/**
 * 图片缩略图：悬停展示大图，点击打开预览 Sheet。
 */
function UserImageTile({
  attachment,
  onPreview,
}: {
  attachment: MediaAttachment;
  onPreview: (attachment: MediaAttachment) => void;
}) {
  const chatContext = useOptionalAiChatContext();

  if (!chatContext?.conversationId) {
    return <UserFileTile attachment={attachment} onPreview={onPreview} />;
  }

  return (
    <UserImageTileContent
      attachment={attachment}
      conversationId={chatContext.conversationId}
      httpClient={chatContext.httpClient}
      onPreview={onPreview}
    />
  );
}

function UserImageTileContent({
  attachment,
  conversationId,
  httpClient,
  onPreview,
}: {
  attachment: MediaAttachment;
  conversationId: string;
  httpClient: NonNullable<ReturnType<typeof useOptionalAiChatContext>>["httpClient"];
  onPreview: (attachment: MediaAttachment) => void;
}) {
  const t = useAgentMessages("user-message-attachments");
  const configContext = useOptionalAiChatConfigContext();
  const events = useOptionalAiChatContextEvent();
  const imageCapabilities = configContext?.config.imageToolsetCapabilities;
  const canReferenceEdit = Boolean(events && imageCapabilities?.canReferenceEdit);
  const regionStrategy = imageCapabilities?.regionEditStrategy ?? "NONE";
  const canRegionEdit =
    canReferenceEdit &&
    (regionStrategy === "PIXEL_MASK" || regionStrategy === "BOX_GUIDED_PROMPT");
  const {
    data: imageUrl,
    loading,
    error,
  } = useFileBlobUrlRequest(httpClient, conversationId, attachment.fileId, {
    ready: true,
  });
  const data = toAttachmentData(attachment, imageUrl ?? "");

  return (
    <AttachmentHoverCard>
      <AttachmentHoverCardTrigger render={<div className="group/tile relative size-12 shrink-0 overflow-hidden rounded-lg sm:size-16" />}>
          <button
            type="button"
            aria-label={attachment.fileName}
            title={attachment.fileName}
            className="block size-full overflow-hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => onPreview(attachment)}
          >
            {error ? (
              <div className="flex size-full flex-col items-center justify-center rounded-lg bg-muted/50">
                <ImageOff className="size-4 text-muted-foreground" />
                <span className="sr-only">{t.imageLoadError}</span>
              </div>
            ) : loading || !imageUrl ? (
              <div className="flex size-full items-center justify-center rounded-lg bg-muted/50">
                <span className="max-w-full text-center text-[10px] leading-3 text-muted-foreground [overflow-wrap:anywhere]">
                  {t.loading}
                </span>
              </div>
            ) : (
              <Attachment data={data} className="size-full">
                <AttachmentPreview />
              </Attachment>
            )}
          </button>
          {canReferenceEdit && (
            <div className="absolute right-0.5 bottom-0.5 flex gap-0.5 opacity-0 transition-opacity group-hover/tile:opacity-100 focus-within:opacity-100">
              {canRegionEdit && (
                <button
                  type="button"
                  className="flex size-5 items-center justify-center rounded bg-black/70 text-white hover:bg-black/90"
                  title={
                    regionStrategy === "PIXEL_MASK"
                      ? t.regionRepaint.value
                      : t.editImage.value
                  }
                  aria-label={
                    regionStrategy === "PIXEL_MASK"
                      ? t.regionRepaint.value
                      : t.editImage.value
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    events?.chatInputImageEditIntentEvent.emit({
                      action: "OPEN_EDITOR",
                      ...(attachment.path
                        ? { sourcePath: attachment.path }
                        : { sourceFileId: attachment.fileId }),
                      previewFileId: attachment.fileId,
                      fileName: attachment.fileName,
                    });
                  }}
                >
                  {regionStrategy === "PIXEL_MASK" ? (
                    <Paintbrush className="size-2.5" />
                  ) : (
                    <Pencil className="size-2.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                className="flex size-5 items-center justify-center rounded bg-black/70 text-white hover:bg-black/90"
                title={t.referenceEdit.value}
                aria-label={t.referenceEdit.value}
                onClick={(event) => {
                  event.stopPropagation();
                  events?.chatInputImageEditIntentEvent.emit({
                    action: "APPEND_REFERENCE",
                    ...(attachment.path
                      ? { sourcePath: attachment.path }
                      : { sourceFileId: attachment.fileId }),
                    previewFileId: attachment.fileId,
                    fileName: attachment.fileName,
                  });
                }}
              >
                <Sparkles className="size-2.5" />
              </button>
            </div>
          )}
        </AttachmentHoverCardTrigger>
      <AttachmentHoverCardContent>
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={attachment.fileName}
            className="max-h-[300px] max-w-[300px] rounded object-contain"
          />
        ) : (
          <div className="flex h-24 w-40 items-center justify-center text-xs text-muted-foreground">
            {error ? t.imageLoadError : t.loading}
          </div>
        )}
      </AttachmentHoverCardContent>
    </AttachmentHoverCard>
  );
}

/**
 * 非图片附件在一行中的卡片：文件图标 + 文件名。
 */
function UserFileTile({
  attachment,
  onPreview,
}: {
  attachment: MediaAttachment;
  onPreview: (attachment: MediaAttachment) => void;
}) {
  return (
    <button
      type="button"
      aria-label={attachment.fileName}
      title={attachment.fileName}
      className="flex size-12 shrink-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-lg border border-border bg-background/40 p-1 text-center transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:size-16 sm:gap-1 sm:p-1.5"
      onClick={() => onPreview(attachment)}
    >
      <FileTextIcon
        className="size-3.5 shrink-0 text-muted-foreground sm:size-4"
        aria-hidden="true"
      />
      <span className="block w-full truncate text-[10px] leading-3 sm:text-xs sm:leading-4 [overflow-wrap:anywhere]">
        {attachment.fileName}
      </span>
    </button>
  );
}
