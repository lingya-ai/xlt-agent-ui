"use client";

import React, { useEffect, useRef, useState } from "react";
import { drawImageMaskOverlay } from "../../../file-preview/utils/image-mask-overlay";
import type {
  ImageEditIntentMode,
  NormalizedMaskBox,
} from "../../hooks/use-chat/schema";

export interface MaskThumbnailOverlayProps {
  editMode: ImageEditIntentMode;
  maskBoxes?: readonly NormalizedMaskBox[] | null;
  maskUrl?: string | null;
}

const THUMB_MAX_EDGE = 96;

/**
 * 缩略图蒙版叠加层（复用 `@workspace/file-preview` 的 `drawImageMaskOverlay`）。
 *
 * 与编辑画布、侧边大图预览抽屉保持完全一致的蓝色高亮 / 区域锁定斜纹视觉效果，
 * 并通过 `<canvas className="object-cover">` 与底图缩略图保持一致的居中裁切比例。
 */
export function MaskThumbnailOverlay({
  editMode,
  maskBoxes,
  maskUrl,
}: MaskThumbnailOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [maskImage, setMaskImage] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!maskUrl) {
      setMaskImage(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!cancelled) setMaskImage(img);
    };
    img.onerror = () => {
      if (!cancelled) setMaskImage(null);
    };
    img.src = maskUrl;
    return () => {
      cancelled = true;
    };
  }, [maskUrl]);

  const hasBoxes = Boolean(maskBoxes && maskBoxes.length > 0);
  const hasOverlay = hasBoxes || Boolean(maskImage);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasOverlay) return;

    let drawW = THUMB_MAX_EDGE;
    let drawH = THUMB_MAX_EDGE;
    if (maskImage && maskImage.naturalWidth > 0 && maskImage.naturalHeight > 0) {
      const longest = Math.max(maskImage.naturalWidth, maskImage.naturalHeight);
      const scale = THUMB_MAX_EDGE / longest;
      drawW = Math.max(1, Math.round(maskImage.naturalWidth * scale));
      drawH = Math.max(1, Math.round(maskImage.naturalHeight * scale));
    }

    if (canvas.width !== drawW || canvas.height !== drawH) {
      canvas.width = drawW;
      canvas.height = drawH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, drawW, drawH);
    drawImageMaskOverlay(ctx, drawW, drawH, {
      mode:
        editMode === "LOCK_SELECTED" ? "dim-unselected" : "highlight-selected",
      maskBoxes: maskBoxes ?? undefined,
      maskImage,
    });
  }, [editMode, hasOverlay, maskBoxes, maskImage]);

  if (!hasOverlay) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full object-cover"
    />
  );
}
