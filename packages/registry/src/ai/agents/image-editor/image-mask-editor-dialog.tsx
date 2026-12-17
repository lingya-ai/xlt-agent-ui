"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Eraser,
  Info,
  Loader2,
  Lock,
  Paintbrush,
  Redo2,
  RotateCcw,
  Square,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useAgentMessages } from "../../../i18n/runtime";
import { Alert, AlertDescription } from "../../../ui/components/alert";
import { Button } from "../../../ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../ui/components/dialog";
import { toast } from "../../../ui/components/sonner";
import type {
  ImageEditIntentMode,
  NormalizedMaskBox,
  RegionEditStrategy,
} from "../../hooks/use-chat/schema";
import { useFileBlobUrlRequest } from "../../hooks/use-chat/use-file-preview-url-callback";
import { useUploadChatAttachment } from "../../hooks/use-chat/use-upload-chat-attachment";
import { useAiChatContext } from "../context";
import { useAiChatAccess } from "../use-ai-chat-access";
import { ImageMaskCanvas, type MaskCanvasTool } from "./image-mask-canvas";
import {
  type CanvasDrawOp,
  EmptyMaskExportError,
  exportBinaryMaskPngFile,
  extractNormalizedMaskBoxes,
  isPureRectHistory,
  MAX_MASK_HISTORY_DEPTH,
  normalizedBoxesToRectOps,
} from "./mask-export";

export interface ImageMaskEditorTarget {
  intentId?: string;
  sourcePath?: string;
  sourceFileId?: number;
  previewFileId: number;
  fileName: string;
  initialEditMode?: ImageEditIntentMode;
  initialMaskBoxes?: NormalizedMaskBox[];
  initialMaskFileId?: number;
}

export interface ImageMaskEditorResult {
  intentId?: string;
  sourcePath?: string;
  sourceFileId?: number;
  previewFileId: number;
  fileName: string;
  editMode: Extract<ImageEditIntentMode, "REPAINT_SELECTED" | "LOCK_SELECTED">;
  maskBoxes?: NormalizedMaskBox[];
  maskFileId?: number;
}

export interface ImageMaskEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  strategy: Extract<RegionEditStrategy, "PIXEL_MASK" | "BOX_GUIDED_PROMPT">;
  supportsLockRegion: boolean;
  target: ImageMaskEditorTarget | null;
  onConfirm: (result: ImageMaskEditorResult) => void;
}

/**
 * 自适应双形态选区编辑器弹窗。
 *
 * - `PIXEL_MASK`：默认自由画笔涂抹，同时提供橡皮擦、矩形框选、笔刷大小、撤销/重做（20步）、缩放平移及「局部重绘 / 区域锁定」切换；
 * - `BOX_GUIDED_PROMPT`：同样默认自由画笔涂抹（并保留橡皮擦与矩形框选），纯矩形框选走零上传 `maskBoxes` 快路径，
 *   画笔/橡皮擦涂抹统一导出二值蒙版 PNG 保留精确涂抹形状供前端预览与后端方位识别，顶部展示说明并隐藏「区域锁定」。
 */
export function ImageMaskEditorDialog({
  open,
  onOpenChange,
  strategy,
  supportsLockRegion,
  target,
  onConfirm,
}: ImageMaskEditorDialogProps) {
  const t = useAgentMessages("image-mask-editor-dialog");
  const { conversationId, httpClient } = useAiChatContext();
  const access = useAiChatAccess();
  const uploadMaskFile = useUploadChatAttachment(
    httpClient,
    () => access.requireAccess("attachmentWrite"),
    "ai-chat-image-masks",
  );

  const isPixelMask = strategy === "PIXEL_MASK";
  const allowLock = isPixelMask && supportsLockRegion;

  const [editMode, setEditMode] = useState<
    Extract<ImageEditIntentMode, "REPAINT_SELECTED" | "LOCK_SELECTED">
  >("REPAINT_SELECTED");
  const [tool, setTool] = useState<MaskCanvasTool>("brush");
  const [brushSize, setBrushSize] = useState(32);
  const [zoom, setZoom] = useState(1);
  const [resetToken, setResetToken] = useState(0);
  const [ops, setOps] = useState<CanvasDrawOp[]>([]);
  const [redoStack, setRedoStack] = useState<CanvasDrawOp[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [imageError, setImageError] = useState(false);
  const [loadedInitialMask, setLoadedInitialMask] =
    useState<HTMLImageElement | null>(null);
  const [clearedInitialMask, setClearedInitialMask] = useState(false);

  const effectiveConversationId = conversationId ?? "";
  const { data: previewUrl, loading: urlLoading, error: urlError } =
    useFileBlobUrlRequest(
      httpClient,
      effectiveConversationId,
      target?.previewFileId ?? 0,
      { ready: open && Boolean(target?.previewFileId) && Boolean(effectiveConversationId) },
    );

  const { data: initialMaskUrl } = useFileBlobUrlRequest(
    httpClient,
    effectiveConversationId,
    target?.initialMaskFileId ?? 0,
    {
      ready:
        open &&
        Boolean(target?.initialMaskFileId) &&
        Boolean(effectiveConversationId),
    },
  );

  // 打开目标切换时重置工具栏和历史栈
  useEffect(() => {
    if (!open || !target) return;
    const initialMode =
      allowLock && target.initialEditMode === "LOCK_SELECTED"
        ? "LOCK_SELECTED"
        : "REPAINT_SELECTED";
    setEditMode(initialMode);
    setTool("brush");
    setZoom(1);
    setResetToken((token) => token + 1);
    setOps([]);
    setRedoStack([]);
    setClearedInitialMask(false);
    setSubmitting(false);
  }, [allowLock, open, target]);

  // 加载底图 HTMLImageElement
  useEffect(() => {
    if (!open || !previewUrl) {
      setLoadedImage(null);
      setImageError(false);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      setLoadedImage(img);
      setImageError(false);
      if (target?.initialMaskBoxes && target.initialMaskBoxes.length > 0) {
        setOps(
          normalizedBoxesToRectOps(
            target.initialMaskBoxes,
            img.naturalWidth,
            img.naturalHeight,
          ),
        );
      }
    };
    img.onerror = () => {
      if (cancelled) return;
      setLoadedImage(null);
      setImageError(true);
    };
    img.src = previewUrl;
    return () => {
      cancelled = true;
    };
  }, [open, previewUrl, target?.initialMaskBoxes]);

  // 加载既有画笔蒙版（若从 Chip 再次打开）
  useEffect(() => {
    if (!open || !initialMaskUrl || clearedInitialMask) {
      setLoadedInitialMask(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!cancelled) setLoadedInitialMask(img);
    };
    img.onerror = () => {
      if (!cancelled) setLoadedInitialMask(null);
    };
    img.src = initialMaskUrl;
    return () => {
      cancelled = true;
    };
  }, [clearedInitialMask, initialMaskUrl, open]);

  const handleCommitOp = useCallback((op: CanvasDrawOp) => {
    setOps((prev) => {
      const next = [...prev, op];
      return next.length > MAX_MASK_HISTORY_DEPTH
        ? next.slice(next.length - MAX_MASK_HISTORY_DEPTH)
        : next;
    });
    setRedoStack([]);
  }, []);

  const handleUndo = useCallback(() => {
    setOps((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1]!;
      setRedoStack((redo) => [...redo, last]);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1]!;
      setOps((curr) => [...curr, last]);
      return prev.slice(0, -1);
    });
  }, []);

  const handleClear = useCallback(() => {
    setOps([]);
    setRedoStack([]);
    setClearedInitialMask(true);
    setLoadedInitialMask(null);
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100));
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoom((z) => Math.min(4, Math.round((z + 0.25) * 100) / 100));
  }, []);

  const handleResetView = useCallback(() => {
    setZoom(1);
    setResetToken((token) => token + 1);
  }, []);

  const handleConfirm = useCallback(async () => {
    if (!target || !loadedImage) return;
    const hasInitialMask = Boolean(loadedInitialMask && !clearedInitialMask);

    if (ops.length === 0 && !hasInitialMask) {
      toast.warning(t.emptySelectionWarning);
      return;
    }

    const effectiveEditMode = allowLock ? editMode : "REPAINT_SELECTED";

    // 纯矩形快路径：零文件上传，直接提取归一化选区矩形
    if (isPureRectHistory(ops) && !hasInitialMask) {
      const boxes = extractNormalizedMaskBoxes(
        ops,
        loadedImage.naturalWidth,
        loadedImage.naturalHeight,
      );
      if (boxes.length === 0) {
        toast.warning(t.emptySelectionWarning);
        return;
      }
      onConfirm({
        intentId: target.intentId,
        sourcePath: target.sourcePath,
        sourceFileId: target.sourceFileId,
        previewFileId: target.previewFileId,
        fileName: target.fileName,
        editMode: effectiveEditMode,
        maskBoxes: boxes,
      });
      onOpenChange(false);
      return;
    }

    // 未做任何新笔触且复用既有画笔蒙版且模式未变时，可直接沿用旧 maskFileId
    if (
      ops.length === 0 &&
      hasInitialMask &&
      target.initialMaskFileId &&
      target.initialEditMode === effectiveEditMode
    ) {
      onConfirm({
        intentId: target.intentId,
        sourcePath: target.sourcePath,
        sourceFileId: target.sourceFileId,
        previewFileId: target.previewFileId,
        fileName: target.fileName,
        editMode: effectiveEditMode,
        maskFileId: target.initialMaskFileId,
      });
      onOpenChange(false);
      return;
    }

    // 含画笔/橡皮擦路径：导出硬阈值二值 RGBA PNG 并上传（完整保留涂抹形状）
    setSubmitting(true);
    try {
      const maskFile = await exportBinaryMaskPngFile(
        ops,
        loadedImage.naturalWidth,
        loadedImage.naturalHeight,
        effectiveEditMode,
        hasInitialMask ? loadedInitialMask : null,
      );
      const maskFileId = await uploadMaskFile(maskFile);
      onConfirm({
        intentId: target.intentId,
        sourcePath: target.sourcePath,
        sourceFileId: target.sourceFileId,
        previewFileId: target.previewFileId,
        fileName: target.fileName,
        editMode: effectiveEditMode,
        maskFileId,
      });
      onOpenChange(false);
    } catch (error) {
      if (error instanceof EmptyMaskExportError) {
        toast.warning(t.emptyRepaintWarning);
      } else {
        toast.error(t.uploadMaskFailed);
      }
    } finally {
      setSubmitting(false);
    }
  }, [
    allowLock,
    clearedInitialMask,
    editMode,
    loadedImage,
    loadedInitialMask,
    onConfirm,
    onOpenChange,
    ops,
    t.emptyRepaintWarning,
    t.emptySelectionWarning,
    t.uploadMaskFailed,
    target,
    uploadMaskFile,
  ]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col gap-3">
        <DialogHeader>
          <DialogTitle>
            {isPixelMask ? t.title : t.boxGuidedTitle}
          </DialogTitle>
        </DialogHeader>

        {!isPixelMask ? (
          <Alert className="bg-muted/40 py-2">
            <Info className="size-4" />
            <AlertDescription className="text-xs">
              {t.boxGuidedBanner}
            </AlertDescription>
          </Alert>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={editMode === "REPAINT_SELECTED" ? "default" : "ghost"}
                onClick={() => setEditMode("REPAINT_SELECTED")}
              >
                <Paintbrush className="mr-1.5 size-3.5" />
                {t.repaintSelected}
              </Button>
              {allowLock && (
                <Button
                  type="button"
                  size="sm"
                  variant={editMode === "LOCK_SELECTED" ? "default" : "ghost"}
                  onClick={() => setEditMode("LOCK_SELECTED")}
                >
                  <Lock className="mr-1.5 size-3.5" />
                  {t.lockSelected}
                </Button>
              )}
            </div>
            <span className="text-xs text-muted-foreground">
              {editMode === "REPAINT_SELECTED" ? t.repaintHint : t.lockHint}
            </span>
          </div>
        )}

        {/* 工具栏 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={tool === "brush" ? "secondary" : "ghost"}
              onClick={() => setTool("brush")}
            >
              <Paintbrush className="mr-1 size-3.5" />
              {t.brushTool}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tool === "eraser" ? "secondary" : "ghost"}
              onClick={() => setTool("eraser")}
            >
              <Eraser className="mr-1 size-3.5" />
              {t.eraserTool}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tool === "rect" ? "secondary" : "ghost"}
              onClick={() => setTool("rect")}
            >
              <Square className="mr-1 size-3.5" />
              {t.rectTool}
            </Button>
            {(tool === "brush" || tool === "eraser") && (
              <label className="ml-2 flex items-center gap-2 text-xs text-muted-foreground">
                <span>{t.brushSize}</span>
                <input
                  type="range"
                  min={8}
                  max={120}
                  step={2}
                  value={brushSize}
                  onChange={(event) =>
                    setBrushSize(Number(event.currentTarget.value))
                  }
                  className="w-24 accent-primary"
                />
                <span className="w-8 tabular-nums">{brushSize}px</span>
              </label>
            )}
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8"
              disabled={ops.length === 0}
              onClick={handleUndo}
              title={t.undo.value}
              aria-label={t.undo.value}
            >
              <Undo2 className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              title={t.redo.value}
              aria-label={t.redo.value}
            >
              <Redo2 className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8"
              disabled={ops.length === 0 && !loadedInitialMask}
              onClick={handleClear}
              title={t.clear.value}
              aria-label={t.clear.value}
            >
              <Trash2 className="size-3.5" />
            </Button>
            <span className="mx-1 h-4 w-px bg-border" />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8"
              onClick={handleZoomOut}
              title={t.zoomOut.value}
              aria-label={t.zoomOut.value}
            >
              <ZoomOut className="size-3.5" />
            </Button>
            <span className="w-11 text-center text-xs tabular-nums text-muted-foreground">
              {Math.round(zoom * 100)}%
            </span>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8"
              onClick={handleZoomIn}
              title={t.zoomIn.value}
              aria-label={t.zoomIn.value}
            >
              <ZoomIn className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8"
              onClick={handleResetView}
              title={t.resetView.value}
              aria-label={t.resetView.value}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </div>
        </div>

        {/* 画布主区域 */}
        {urlLoading || (!loadedImage && !imageError && !urlError) ? (
          <div className="flex h-[55vh] min-h-[320px] items-center justify-center rounded-lg border border-border bg-muted/30 text-xs text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin" />
            {t.loadingImage}
          </div>
        ) : imageError || urlError ? (
          <div className="flex h-[55vh] min-h-[320px] items-center justify-center rounded-lg border border-border bg-muted/30 text-xs text-destructive">
            {t.loadImageError}
          </div>
        ) : (
          <ImageMaskCanvas
            image={loadedImage}
            initialMaskImage={clearedInitialMask ? null : loadedInitialMask}
            ops={ops}
            tool={tool}
            brushSize={brushSize}
            editMode={allowLock ? editMode : "REPAINT_SELECTED"}
            zoom={zoom}
            onZoomChange={setZoom}
            resetToken={resetToken}
            onCommitOp={handleCommitOp}
          />
        )}

        <DialogFooter className="flex items-center justify-between gap-2 sm:justify-between">
          <span className="text-xs text-muted-foreground">{t.panHint}</span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              {t.cancel}
            </Button>
            <Button
              type="button"
              disabled={submitting || !loadedImage}
              onClick={() => void handleConfirm()}
            >
              {submitting && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              {submitting ? t.uploading : t.confirm}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
