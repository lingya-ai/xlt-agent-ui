"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, Paintbrush } from "lucide-react";
import type { ImageEditIntentMode } from "../../hooks/use-chat/schema";
import {
  type CanvasDrawOp,
  type CanvasRectOp,
  type CanvasStrokeOp,
  replaySelectionOps,
} from "./mask-export";

export type MaskCanvasTool = "rect" | "brush" | "eraser";

export interface ImageMaskCanvasProps {
  image: HTMLImageElement | null;
  initialMaskImage?: HTMLImageElement | null;
  ops: readonly CanvasDrawOp[];
  tool: MaskCanvasTool;
  /** 逻辑笔刷大小（UI 滑块值 8..120，按原图短边自适应缩放）。 */
  brushSize: number;
  editMode: Extract<ImageEditIntentMode, "REPAINT_SELECTED" | "LOCK_SELECTED">;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  resetToken: number;
  onCommitOp: (op: CanvasDrawOp) => void;
}

interface ViewState {
  scale: number;
  offsetX: number;
  offsetY: number;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4.0;

/**
 * 双层 HTML5 Canvas 选区绘制组件。
 *
 * - 底层绘制原图，顶层按编辑模式渲染选区遮罩；
 * - 指针事件统一通过视图逆矩阵换算回原图逻辑坐标系，缩放平移零漂移；
 * - 物理像素乘 `window.devicePixelRatio` 适配高分屏。
 */
export function ImageMaskCanvas({
  image,
  initialMaskImage,
  ops,
  tool,
  brushSize,
  editMode,
  zoom,
  onZoomChange,
  resetToken,
  onCommitOp,
}: ImageMaskCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const lastPointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const [viewport, setViewport] = useState({ width: 640, height: 420 });
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const activeRectRef = useRef<CanvasRectOp | null>(null);
  const activeStrokeRef = useRef<CanvasStrokeOp | null>(null);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const [draftTick, setDraftTick] = useState(0);

  // 监听容器尺寸变化
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const updateSize = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // 重置视图时清零平移偏移
  useEffect(() => {
    setPanOffset({ x: 0, y: 0 });
  }, [resetToken, image]);

  // 空格拖拽平移监听
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space" && !event.repeat) {
        setSpacePressed(true);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        setSpacePressed(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  const computeView = useCallback((): ViewState => {
    if (!image || image.naturalWidth <= 0 || image.naturalHeight <= 0) {
      return { scale: 1, offsetX: 0, offsetY: 0 };
    }
    const pad = 24;
    const availW = Math.max(1, viewport.width - pad * 2);
    const availH = Math.max(1, viewport.height - pad * 2);
    const fitScale = Math.min(
      availW / image.naturalWidth,
      availH / image.naturalHeight,
      1,
    );
    const scale = fitScale * zoom;
    const drawnW = image.naturalWidth * scale;
    const drawnH = image.naturalHeight * scale;
    const offsetX = (viewport.width - drawnW) / 2 + panOffset.x;
    const offsetY = (viewport.height - drawnH) / 2 + panOffset.y;
    return { scale, offsetX, offsetY };
  }, [image, panOffset.x, panOffset.y, viewport.height, viewport.width, zoom]);

  // 将笔刷滑块值（8..120）按原图短边自适应换算为原图逻辑像素直径
  const logicalBrushSize = image
    ? Math.max(
        4,
        (brushSize / 512) * Math.min(image.naturalWidth, image.naturalHeight),
      )
    : brushSize;

  const isStrokeTool = tool === "brush" || tool === "eraser";
  const showBrushCursor = Boolean(image) && isStrokeTool && !spacePressed && !isPanning;
  const viewScale = computeView().scale;
  const cursorDiameter = Math.max(8, Math.round(logicalBrushSize * viewScale));
  const badgeOffset = Math.round((cursorDiameter / 2) * Math.SQRT1_2) + 2;

  const syncCursorElement = useCallback(
    (pos: { x: number; y: number } | null) => {
      const node = cursorRef.current;
      if (!node) return;
      if (!pos) {
        node.style.opacity = "0";
        return;
      }
      node.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
      node.style.opacity = "1";
    },
    [],
  );

  useEffect(() => {
    if (!showBrushCursor) {
      syncCursorElement(null);
      return;
    }
    syncCursorElement(lastPointerPosRef.current);
  }, [showBrushCursor, syncCursorElement]);

  // 渲染底层原图与顶层选区遮罩
  useEffect(() => {
    const baseCanvas = baseCanvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!baseCanvas || !overlayCanvas || !image) return;

    const dpr = window.devicePixelRatio || 1;
    const physW = Math.max(1, Math.round(viewport.width * dpr));
    const physH = Math.max(1, Math.round(viewport.height * dpr));

    if (baseCanvas.width !== physW || baseCanvas.height !== physH) {
      baseCanvas.width = physW;
      baseCanvas.height = physH;
    }
    if (overlayCanvas.width !== physW || overlayCanvas.height !== physH) {
      overlayCanvas.width = physW;
      overlayCanvas.height = physH;
    }

    const view = computeView();
    const baseCtx = baseCanvas.getContext("2d");
    if (baseCtx) {
      baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      baseCtx.clearRect(0, 0, viewport.width, viewport.height);
      baseCtx.drawImage(
        image,
        view.offsetX,
        view.offsetY,
        image.naturalWidth * view.scale,
        image.naturalHeight * view.scale,
      );
    }

    const overlayCtx = overlayCanvas.getContext("2d");
    if (!overlayCtx) return;
    overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    overlayCtx.clearRect(0, 0, viewport.width, viewport.height);

    const allOps: CanvasDrawOp[] = [...ops];
    if (activeRectRef.current) allOps.push(activeRectRef.current);
    if (activeStrokeRef.current) allOps.push(activeStrokeRef.current);

    const hasSelection = allOps.length > 0 || Boolean(initialMaskImage);
    if (!hasSelection) return;

    // 在与视口绘制区域匹配的离屏层合成选区 Alpha，再映射到顶层展示
    const drawW = Math.max(1, Math.round(image.naturalWidth * view.scale));
    const drawH = Math.max(1, Math.round(image.naturalHeight * view.scale));
    const maskLayer = document.createElement("canvas");
    maskLayer.width = drawW;
    maskLayer.height = drawH;
    const maskCtx = maskLayer.getContext("2d");
    if (!maskCtx) return;

    if (initialMaskImage) {
      maskCtx.drawImage(initialMaskImage, 0, 0, drawW, drawH);
      const data = maskCtx.getImageData(0, 0, drawW, drawH);
      for (let i = 0; i < data.data.length; i += 4) {
        const wasTransparent = (data.data[i + 3] ?? 255) < 128;
        const selected =
          editMode === "REPAINT_SELECTED" ? wasTransparent : !wasTransparent;
        data.data[i] = 0;
        data.data[i + 1] = 0;
        data.data[i + 2] = 0;
        data.data[i + 3] = selected ? 255 : 0;
      }
      maskCtx.putImageData(data, 0, 0);
    }

    replaySelectionOps(maskCtx, allOps, view.scale, view.scale);

    // 将选区层着色渲染到 overlayCanvas
    const tinted = document.createElement("canvas");
    tinted.width = drawW;
    tinted.height = drawH;
    const tintedCtx = tinted.getContext("2d");
    if (!tintedCtx) return;

    if (editMode === "REPAINT_SELECTED") {
      // 高亮半透明主题色覆盖选中待重绘区域
      tintedCtx.drawImage(maskLayer, 0, 0);
      tintedCtx.globalCompositeOperation = "source-in";
      tintedCtx.fillStyle = "rgba(59, 130, 246, 0.38)";
      tintedCtx.fillRect(0, 0, drawW, drawH);
    } else {
      // 区域锁定：对未选区域覆盖暗色半透明遮罩，保持锁定主体清晰高亮
      tintedCtx.fillStyle = "rgba(15, 23, 42, 0.56)";
      tintedCtx.fillRect(0, 0, drawW, drawH);
      // 叠加细斜纹提升可读性
      tintedCtx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      tintedCtx.lineWidth = 1;
      const step = 12;
      for (let pos = -drawH; pos < drawW + drawH; pos += step) {
        tintedCtx.beginPath();
        tintedCtx.moveTo(pos, 0);
        tintedCtx.lineTo(pos - drawH, drawH);
        tintedCtx.stroke();
      }
      tintedCtx.globalCompositeOperation = "destination-out";
      tintedCtx.drawImage(maskLayer, 0, 0);
    }

    overlayCtx.drawImage(tinted, view.offsetX, view.offsetY);

    // 额外绘制矩形虚线边框方便精确定位
    overlayCtx.save();
    overlayCtx.setLineDash([6, 4]);
    overlayCtx.lineWidth = 1.5;
    overlayCtx.strokeStyle =
      editMode === "REPAINT_SELECTED"
        ? "rgba(37, 99, 235, 0.95)"
        : "rgba(16, 185, 129, 0.95)";
    for (const op of allOps) {
      if (op.kind !== "rect") continue;
      const rx = view.offsetX + Math.min(op.x, op.x + op.width) * view.scale;
      const ry = view.offsetY + Math.min(op.y, op.y + op.height) * view.scale;
      const rw = Math.abs(op.width) * view.scale;
      const rh = Math.abs(op.height) * view.scale;
      overlayCtx.strokeRect(rx, ry, rw, rh);
    }
    overlayCtx.restore();
  }, [computeView, draftTick, editMode, image, initialMaskImage, ops, viewport.height, viewport.width]);

  const toImagePoint = useCallback(
    (clientX: number, clientY: number) => {
      const overlay = overlayCanvasRef.current;
      if (!overlay || !image) return null;
      const rect = overlay.getBoundingClientRect();
      const view = computeView();
      const imgX = (clientX - rect.left - view.offsetX) / view.scale;
      const imgY = (clientY - rect.top - view.offsetY) / view.scale;
      return {
        x: Math.max(0, Math.min(image.naturalWidth, imgX)),
        y: Math.max(0, Math.min(image.naturalHeight, imgY)),
      };
    },
    [computeView, image],
  );

  const updatePointerCursor = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (event.pointerType === "touch") {
        lastPointerPosRef.current = null;
        syncCursorElement(null);
        return;
      }
      const rect = event.currentTarget.getBoundingClientRect();
      const pos = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      lastPointerPosRef.current = pos;
      if (showBrushCursor) {
        syncCursorElement(pos);
      }
    },
    [showBrushCursor, syncCursorElement],
  );

  const handlePointerEnter = (event: React.PointerEvent<HTMLCanvasElement>) => {
    updatePointerCursor(event);
  };

  const handlePointerLeave = () => {
    lastPointerPosRef.current = null;
    syncCursorElement(null);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!image) return;
    updatePointerCursor(event);
    event.currentTarget.setPointerCapture(event.pointerId);

    if (spacePressed || event.button === 1) {
      panDragRef.current = {
        startX: event.clientX,
        startY: event.clientY,
        originX: panOffset.x,
        originY: panOffset.y,
      };
      setIsPanning(true);
      return;
    }

    if (event.button !== 0) return;
    const point = toImagePoint(event.clientX, event.clientY);
    if (!point) return;

    if (tool === "rect") {
      activeRectRef.current = {
        kind: "rect",
        x: point.x,
        y: point.y,
        width: 0,
        height: 0,
      };
    } else {
      activeStrokeRef.current = {
        kind: tool,
        points: [point],
        size: logicalBrushSize,
      };
    }
    setDraftTick((tick) => tick + 1);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    updatePointerCursor(event);
    if (panDragRef.current) {
      const drag = panDragRef.current;
      setPanOffset({
        x: drag.originX + (event.clientX - drag.startX),
        y: drag.originY + (event.clientY - drag.startY),
      });
      return;
    }

    const point = toImagePoint(event.clientX, event.clientY);
    if (!point) return;

    if (activeRectRef.current) {
      activeRectRef.current = {
        ...activeRectRef.current,
        width: point.x - activeRectRef.current.x,
        height: point.y - activeRectRef.current.y,
      };
      setDraftTick((tick) => tick + 1);
    } else if (activeStrokeRef.current) {
      activeStrokeRef.current = {
        ...activeStrokeRef.current,
        points: [...activeStrokeRef.current.points, point],
      };
      setDraftTick((tick) => tick + 1);
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (panDragRef.current) {
      panDragRef.current = null;
      setIsPanning(false);
      return;
    }

    if (activeRectRef.current) {
      const rect = activeRectRef.current;
      activeRectRef.current = null;
      if (Math.abs(rect.width) >= 2 && Math.abs(rect.height) >= 2) {
        onCommitOp({
          kind: "rect",
          x: Math.min(rect.x, rect.x + rect.width),
          y: Math.min(rect.y, rect.y + rect.height),
          width: Math.abs(rect.width),
          height: Math.abs(rect.height),
        });
      }
      setDraftTick((tick) => tick + 1);
      return;
    }

    if (activeStrokeRef.current) {
      const stroke = activeStrokeRef.current;
      activeStrokeRef.current = null;
      onCommitOp(stroke);
      setDraftTick((tick) => tick + 1);
    }
  };

  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextZoom = Math.min(
      MAX_ZOOM,
      Math.max(MIN_ZOOM, Math.round(zoom * factor * 100) / 100),
    );
    onZoomChange(nextZoom);
  };

  const canvasCursorClass = !image
    ? "cursor-default"
    : spacePressed || isPanning
      ? isPanning
        ? "cursor-grabbing"
        : "cursor-grab"
      : tool === "rect"
        ? "cursor-crosshair"
        : "cursor-none";

  return (
    <div
      ref={containerRef}
      className="relative h-[55vh] min-h-[320px] w-full overflow-hidden rounded-lg border border-border bg-muted/40 select-none"
    >
      <canvas
        ref={baseCanvasRef}
        className="pointer-events-none absolute inset-0 size-full"
      />
      <canvas
        ref={overlayCanvasRef}
        className={`absolute inset-0 size-full touch-none ${canvasCursorClass}`}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      />
      {showBrushCursor && (
        <div
          ref={cursorRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-10 opacity-0 will-change-transform"
        >
          <div
            className={
              tool === "brush"
                ? "flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[1.5px] border-blue-600 bg-blue-500/20 shadow-[0_0_0_1px_rgba(255,255,255,0.92)]"
                : "flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[1.5px] border-dashed border-slate-900 bg-white/25 shadow-[0_0_0_1.5px_rgba(255,255,255,0.92)]"
            }
            style={{ width: cursorDiameter, height: cursorDiameter }}
          >
            <span className="size-1 rounded-full bg-white ring-1 ring-slate-900/80" />
          </div>
          <span
            className={
              tool === "brush"
                ? "absolute flex size-5 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm ring-1 ring-white/90"
                : "absolute flex size-5 items-center justify-center rounded-full bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/25"
            }
            style={{ left: badgeOffset, top: badgeOffset }}
          >
            {tool === "brush" ? (
              <Paintbrush className="size-3" />
            ) : (
              <Eraser className="size-3" />
            )}
          </span>
        </div>
      )}
    </div>
  );
}
