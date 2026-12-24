"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  Download,
  ImageOff,
  Maximize2,
  Paintbrush,
  Pencil,
  Sparkles,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";
import type {
  GeneratedImageItem,
  ImageToolsetFrontendCapabilities,
} from "../hooks/use-chat/schema";
import {
  useFileBlobUrlRequest,
  useFilePreviewUrlCallback,
} from "../hooks/use-chat/use-file-preview-url-callback";
import { useAiChatConfigContext } from "./config";
import { useAiChatContext } from "./context";
import { useOptionalAiChatContextEvent } from "./events";
import { FilePreviewSheet } from "./file-preview-sheet";

export interface TextToImagePreviewProps {
  fileId: number;
  items?: readonly GeneratedImageItem[];
  capabilities?: ImageToolsetFrontendCapabilities | null;
}

/**
 * 生图结果画廊与单图预览组件。
 *
 * - 1 张图沿用单卡展示并约束最大宽高（`sm:max-w-[30rem]`、`max-h-[min(26rem,50vh)]`），避免高清/竖图撑满对话列，点击图片可进入 `FilePreviewSheet` 查看原图；2..4 张图采用响应式双列网格画廊；
 * - 真实文件名与扩展名下载；
 * - 结合当前会话 `imageToolsetCapabilities`（及扩展快照兜底）自适应展示「引用微调」与「局部重绘 / 修改图片」按钮。
 */
export function TextToImagePreview({
  fileId,
  items,
  capabilities: snapshotCapabilities,
}: TextToImagePreviewProps) {
  const { conversationId, httpClient } = useAiChatContext();
  const { config } = useAiChatConfigContext();

  const resolvedItems = useMemo<GeneratedImageItem[]>(() => {
    if (items && items.length > 0) return [...items];
    return [
      {
        fileId,
        path: "",
        fileName: `image-${fileId}.png`,
        mimeType: "image/png",
      },
    ];
  }, [fileId, items]);

  const effectiveCapabilities =
    config.imageToolsetCapabilities ?? snapshotCapabilities ?? null;

  if (!conversationId) return null;

  const isMulti = resolvedItems.length > 1;

  return (
    <div className="p-4">
      <div
        className={
          isMulti
            ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
            : "inline-block max-w-full"
        }
      >
        {resolvedItems.map((item) => (
          <GeneratedImageTile
            key={`${item.fileId}-${item.path}`}
            conversationId={conversationId}
            item={item}
            httpClient={httpClient}
            capabilities={effectiveCapabilities}
            isMulti={isMulti}
          />
        ))}
      </div>
    </div>
  );
}

function GeneratedImageTile({
  conversationId,
  item,
  httpClient,
  capabilities,
  isMulti,
}: {
  conversationId: string;
  item: GeneratedImageItem;
  httpClient: ReturnType<typeof useAiChatContext>["httpClient"];
  capabilities: ImageToolsetFrontendCapabilities | null;
  isMulti: boolean;
}) {
  const t = useAgentMessages("text-to-image-preview");
  const events = useOptionalAiChatContextEvent();
  const [sheetOpen, setSheetOpen] = useState(false);
  const filePreviewUrlCallback = useFilePreviewUrlCallback(
    httpClient,
    conversationId,
  );

  const {
    data: imageUrl,
    loading,
    error,
  } = useFileBlobUrlRequest(httpClient, conversationId, item.fileId);

  const canReferenceEdit = Boolean(capabilities?.canReferenceEdit && events);
  const strategy = capabilities?.regionEditStrategy ?? "NONE";
  const canRegionEdit =
    canReferenceEdit &&
    (strategy === "PIXEL_MASK" || strategy === "BOX_GUIDED_PROMPT");

  const handleDownload = useCallback(
    async (event?: React.MouseEvent) => {
      event?.stopPropagation();
      const { url } = await filePreviewUrlCallback(item.fileId);
      try {
        const res = await fetch(url);
        const blob = await res.blob();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = item.fileName || `image-${item.fileId}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(a.href);
      } catch {
        window.open(url, "_blank");
      }
    },
    [filePreviewUrlCallback, item.fileId, item.fileName],
  );

  const handleAppendReference = useCallback(
    (event: React.MouseEvent) => {
      event.stopPropagation();
      if (!events) return;
      events.chatInputImageEditIntentEvent.emit({
        action: "APPEND_REFERENCE",
        ...(item.path ? { sourcePath: item.path } : { sourceFileId: item.fileId }),
        previewFileId: item.fileId,
        fileName: item.fileName || `image-${item.fileId}.png`,
        capabilitiesOverride: capabilities,
      });
    },
    [capabilities, events, item.fileId, item.fileName, item.path],
  );

  const handleOpenEditor = useCallback(
    (event: React.MouseEvent) => {
      event.stopPropagation();
      if (!events) return;
      events.chatInputImageEditIntentEvent.emit({
        action: "OPEN_EDITOR",
        ...(item.path ? { sourcePath: item.path } : { sourceFileId: item.fileId }),
        previewFileId: item.fileId,
        fileName: item.fileName || `image-${item.fileId}.png`,
        capabilitiesOverride: capabilities,
      });
    },
    [capabilities, events, item.fileId, item.fileName, item.path],
  );

  const openSheet = useCallback(() => setSheetOpen(true), []);

  if (error) {
    return (
      <div className="flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-md bg-muted/50 p-4">
        <ImageOff size={20} className="text-muted-foreground" />
        <span className="text-xs text-muted-foreground">
          {t.imageLoadError}
        </span>
      </div>
    );
  }
  if (loading) {
    return (
      <div className="flex min-h-[120px] items-center justify-center rounded-md bg-muted/50 p-4">
        <span className="text-xs text-muted-foreground">{t.loading}</span>
      </div>
    );
  }

  return (
    <>
      <div className="group relative overflow-hidden rounded-md border border-border/40 bg-muted/20">
        <img
          src={imageUrl}
          alt={item.fileName || "Generated"}
          className={
            isMulti
              ? "aspect-square w-full cursor-pointer object-cover"
              : "block h-auto max-h-[min(26rem,50vh)] w-auto max-w-full cursor-pointer rounded-md object-contain sm:max-w-[30rem]"
          }
          loading="lazy"
          onClick={openSheet}
        />
        <div className="pointer-events-none absolute top-2 right-2 left-2 flex flex-wrap justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {canRegionEdit && (
            <button
              type="button"
              className="pointer-events-auto flex h-7 items-center gap-1 rounded-md bg-black/65 px-2 text-xs text-white transition-colors hover:bg-black/85"
              onClick={handleOpenEditor}
              title={
                strategy === "PIXEL_MASK"
                  ? t.regionRepaint.value
                  : t.boxGuidedEdit.value
              }
            >
              {strategy === "PIXEL_MASK" ? (
                <Paintbrush size={13} />
              ) : (
                <Pencil size={13} />
              )}
              <span>
                {strategy === "PIXEL_MASK"
                  ? t.regionRepaint
                  : t.boxGuidedEdit}
              </span>
            </button>
          )}
          {canReferenceEdit && (
            <button
              type="button"
              className="pointer-events-auto flex h-7 items-center gap-1 rounded-md bg-black/65 px-2 text-xs text-white transition-colors hover:bg-black/85"
              onClick={handleAppendReference}
              title={t.referenceEdit.value}
            >
              <Sparkles size={13} />
              <span>{t.referenceEdit}</span>
            </button>
          )}
          <button
            type="button"
            className="pointer-events-auto flex size-7 items-center justify-center rounded-md bg-black/65 text-white transition-colors hover:bg-black/85"
            onClick={openSheet}
            title={t.fullscreenImage.value}
          >
            <Maximize2 size={14} />
          </button>
          <button
            type="button"
            className="pointer-events-auto flex size-7 items-center justify-center rounded-md bg-black/65 text-white transition-colors hover:bg-black/85"
            onClick={handleDownload}
            title={t.downloadImage.value}
          >
            <Download size={14} />
          </button>
        </div>
      </div>

      <FilePreviewSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        fileId={item.fileId}
        fileName={item.fileName || `image-${item.fileId}.png`}
        mimeType={item.mimeType || "image/png"}
        sourcePath={item.path || undefined}
        capabilitiesOverride={capabilities}
      />
    </>
  );
}
