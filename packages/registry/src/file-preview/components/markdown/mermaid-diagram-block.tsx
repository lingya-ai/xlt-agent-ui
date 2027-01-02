"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  Loader2Icon,
  Maximize2Icon,
  MoveHorizontalIcon,
  MoveIcon,
  MoveVerticalIcon,
  RotateCcwIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react";
import { Badge } from "../../../ui/components/badge";
import { Button } from "../../../ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../../ui/components/dialog";
import { cn } from "../../../ui/lib/utils";
import { useDarkTheme } from "../../hooks/use-dark-theme";
import {
  applyExplicitSvgDimensions,
  computeMermaidDisplayGeometry,
  type MermaidSvgDimensions,
} from "../../utils/mermaid-config";
import { renderMermaidDiagram } from "../../utils/mermaid-runtime";

export interface MermaidDiagramLabels {
  label: string;
  scrollHint: string;
  scrollVerticalHint: string;
  scrollBothHint: string;
  zoomIn: string;
  zoomOut: string;
  resetZoom: string;
  copyCode: string;
  copied: string;
  downloadSvg: string;
  viewFullscreen: string;
  fullscreenTitle: string;
  fullscreenHint: string;
  rendering: string;
  renderError: string;
}

const DEFAULT_MERMAID_LABELS: MermaidDiagramLabels = {
  label: "Mermaid 图表",
  scrollHint: "可横向滚动",
  scrollVerticalHint: "可纵向滚动",
  scrollBothHint: "可横纵滚动",
  zoomIn: "放大",
  zoomOut: "缩小",
  resetZoom: "重置缩放",
  copyCode: "复制源码",
  copied: "已复制",
  downloadSvg: "下载 SVG",
  viewFullscreen: "全屏查看",
  fullscreenTitle: "流程图全屏预览",
  fullscreenHint: "滚轮或 +/- 缩放 · 拖拽或方向键平移 · 0 复位",
  rendering: "正在绘制图表...",
  renderError: "图表渲染失败，已回退展示原始源码",
};

export interface MermaidDiagramBlockProps {
  code: string;
  isIncomplete?: boolean;
  language?: string;
  meta?: string;
  labels?: Partial<MermaidDiagramLabels>;
}

interface RenderedSvgPayload {
  rawSvg: string;
  dimensions: MermaidSvgDimensions;
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.5;
const ZOOM_STEP = 0.25;
const FULLSCREEN_ZOOM_MIN = 0.35;
const FULLSCREEN_ZOOM_MAX = 4;
const FULLSCREEN_PAN_STEP = 48;
const FULLSCREEN_PAN_FAST_STEP = 160;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function isZoomInKey(event: { key: string; code: string }): boolean {
  return event.key === "+" || event.key === "=" || event.code === "Equal" || event.code === "NumpadAdd";
}

function isZoomOutKey(event: { key: string; code: string }): boolean {
  return event.key === "-" || event.key === "_" || event.code === "Minus" || event.code === "NumpadSubtract";
}

function isZoomResetKey(event: { key: string; code: string }): boolean {
  return event.key === "0" || event.code === "Digit0" || event.code === "Numpad0";
}

function sanitizeRenderId(reactId: string, seq: number): string {
  const clean = reactId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `xlt-mmd-${clean || "chart"}-${seq}`;
}

/**
 * 统一 Excalidraw 风格手绘 Mermaid 图表渲染器（供 `@workspace/ai` 与 `@workspace/file-preview` 共用）。
 *
 * - 固定采用 Excalidraw 手绘白板美学（柔彩排线 + 清晰墨水描边 + 微弱白板点阵），零多余模式切换负担；
 * - 解析 SVG `viewBox` 并维持最小可读比例下限，超宽图默认左对齐横向滚动，全屏弹窗支持滚轮缩放与拖拽平移。
 */
export function MermaidDiagramBlock({
  code,
  isIncomplete = false,
  labels,
}: MermaidDiagramBlockProps) {
  const t = useMemo<MermaidDiagramLabels>(
    () => (labels ? { ...DEFAULT_MERMAID_LABELS, ...labels } : DEFAULT_MERMAID_LABELS),
    [labels],
  );
  const isDark = useDarkTheme();
  const baseId = useId();
  const renderSeqRef = useRef(0);
  const canvasHostRef = useRef<HTMLDivElement>(null);

  const trimmedCode = code.trim();

  const [containerWidth, setContainerWidth] = useState(680);
  const [rendered, setRendered] = useState<RenderedSvgPayload | null>(null);
  const [rendering, setRendering] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  // 全屏交互画布状态（拖拽平移 + 滚轮缩放）
  const [fsCanvasEl, setFsCanvasEl] = useState<HTMLDivElement | null>(null);
  const [fsZoom, setFsZoom] = useState(1);
  const [fsPan, setFsPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  // 内联视口原生 non-passive 监听：指针位于图表区域且按住 Ctrl/Cmd + 滚轮（或捏合）时缩放图表并阻止浏览器整页缩放。
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host || !rendered) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.deltaY === 0) return;
      const step = Math.abs(event.deltaY) < 40 ? 0.05 : 0.15;
      const delta = event.deltaY < 0 ? step : -step;
      setZoom((prev) => clamp(Number((prev + delta).toFixed(2)), ZOOM_MIN, ZOOM_MAX));
    };
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, [rendered]);

  // 全屏画布原生 non-passive 滚轮缩放，兼容普通滚轮与 Ctrl+滚轮且不触发浏览器整页缩放。
  useEffect(() => {
    if (!fsCanvasEl || !fullscreenOpen) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.deltaY === 0) return;
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
      setFsZoom((prev) =>
        clamp(Number((prev * factor).toFixed(2)), FULLSCREEN_ZOOM_MIN, FULLSCREEN_ZOOM_MAX),
      );
    };
    fsCanvasEl.addEventListener("wheel", onWheel, { passive: false });
    return () => fsCanvasEl.removeEventListener("wheel", onWheel);
  }, [fsCanvasEl, fullscreenOpen]);

  // 全屏弹窗标准快捷键：+/-/0（含 Ctrl/Cmd 组合）缩放与复位、方向键（Shift 加速）平移画布。
  useEffect(() => {
    if (!fullscreenOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableEventTarget(event.target)) return;
      const hasPrimaryMod = event.ctrlKey || event.metaKey;

      if (!event.altKey && isZoomInKey(event)) {
        event.preventDefault();
        setFsZoom((prev) =>
          clamp(Number((prev + ZOOM_STEP).toFixed(2)), FULLSCREEN_ZOOM_MIN, FULLSCREEN_ZOOM_MAX),
        );
        return;
      }
      if (!event.altKey && isZoomOutKey(event)) {
        event.preventDefault();
        setFsZoom((prev) =>
          clamp(Number((prev - ZOOM_STEP).toFixed(2)), FULLSCREEN_ZOOM_MIN, FULLSCREEN_ZOOM_MAX),
        );
        return;
      }
      if (!event.altKey && isZoomResetKey(event)) {
        event.preventDefault();
        setFsZoom(1);
        setFsPan({ x: 0, y: 0 });
        return;
      }
      if (!hasPrimaryMod && !event.altKey) {
        const step = event.shiftKey ? FULLSCREEN_PAN_FAST_STEP : FULLSCREEN_PAN_STEP;
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          setFsPan((prev) => ({ x: prev.x + step, y: prev.y }));
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          setFsPan((prev) => ({ x: prev.x - step, y: prev.y }));
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          setFsPan((prev) => ({ x: prev.x, y: prev.y + step }));
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          setFsPan((prev) => ({ x: prev.x, y: prev.y - step }));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreenOpen]);

  // 实时跟踪容器可用宽度，适配聊天卡片、工作区分栏与窗口缩放。
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const updateWidth = () => {
      const next = Math.floor(host.clientWidth - 24);
      if (next > 120) {
        setContainerWidth((prev) => (Math.abs(prev - next) > 4 ? next : prev));
      }
    };
    updateWidth();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  // 按需渲染 Excalidraw 手绘风格 Mermaid SVG（流式未闭合时做短防抖并保留上一帧有效 SVG）。
  useEffect(() => {
    if (!trimmedCode) {
      setRendering(false);
      return;
    }

    let active = true;
    const delay = isIncomplete ? 240 : 0;

    const timer = window.setTimeout(() => {
      renderSeqRef.current += 1;
      const renderId = sanitizeRenderId(baseId, renderSeqRef.current);
      setRendering(true);
      void renderMermaidDiagram({
        id: renderId,
        source: trimmedCode,
        isDark,
      })
        .then((payload) => {
          if (!active) return;
          setRendered(payload);
          setErrorMessage(null);
          setRendering(false);
        })
        .catch((err: unknown) => {
          if (!active) return;
          if (!isIncomplete) {
            setErrorMessage(
              err instanceof Error ? err.message : String(err),
            );
          }
          setRendering(false);
        });
    }, delay);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [baseId, isDark, isIncomplete, trimmedCode]);

  const geometry = useMemo(() => {
    if (!rendered) return null;
    return computeMermaidDisplayGeometry({
      viewBoxWidth: rendered.dimensions.width,
      viewBoxHeight: rendered.dimensions.height,
      containerWidth,
      zoom,
    });
  }, [containerWidth, rendered, zoom]);

  const sizedSvgHtml = useMemo(() => {
    if (!rendered || !geometry) return "";
    return applyExplicitSvgDimensions(
      rendered.rawSvg,
      geometry.renderWidth,
      geometry.renderHeight,
    );
  }, [geometry, rendered]);

  const fullscreenSvgHtml = useMemo(() => {
    if (!rendered) return "";
    return applyExplicitSvgDimensions(
      rendered.rawSvg,
      Math.round(rendered.dimensions.width),
      Math.round(rendered.dimensions.height),
    );
  }, [rendered]);

  // Excalidraw 风格轻点阵白板背景（纯 CSS radial-gradient，兼容 Chromium 102）
  const canvasBackdropStyle = useMemo(
    () => ({
      backgroundImage: isDark
        ? "radial-gradient(rgba(255, 255, 255, 0.08) 1px, transparent 1px)"
        : "radial-gradient(rgba(24, 24, 27, 0.09) 1px, transparent 1px)",
      backgroundSize: "16px 16px",
    }),
    [isDark],
  );

  const handleCopyCode = useCallback(async () => {
    if (!trimmedCode || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(trimmedCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // 忽略剪贴板权限拒绝
    }
  }, [trimmedCode]);

  const handleDownloadSvg = useCallback(() => {
    if (!rendered || typeof document === "undefined") return;
    const exportSvg = applyExplicitSvgDimensions(
      rendered.rawSvg,
      Math.round(rendered.dimensions.width),
      Math.round(rendered.dimensions.height),
    );
    const blob = new Blob([exportSvg], {
      type: "image/svg+xml;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "diagram.svg";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [rendered]);

  const handleOpenFullscreen = useCallback(() => {
    setFsZoom(1);
    setFsPan({ x: 0, y: 0 });
    setFullscreenOpen(true);
  }, []);

  // 内联聚焦态标准快捷键：Ctrl/Cmd + +/-/0 缩放与复位，单独按 F 打开全屏（不拦截 Ctrl+F）。
  const handleInlineKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (!rendered || fullscreenOpen || isEditableEventTarget(event.target)) return;
      const hasPrimaryMod = event.ctrlKey || event.metaKey;

      if (hasPrimaryMod && !event.altKey) {
        if (isZoomInKey(event)) {
          event.preventDefault();
          setZoom((prev) => clamp(Number((prev + ZOOM_STEP).toFixed(2)), ZOOM_MIN, ZOOM_MAX));
          return;
        }
        if (isZoomOutKey(event)) {
          event.preventDefault();
          setZoom((prev) => clamp(Number((prev - ZOOM_STEP).toFixed(2)), ZOOM_MIN, ZOOM_MAX));
          return;
        }
        if (isZoomResetKey(event)) {
          event.preventDefault();
          setZoom(1);
          return;
        }
      }

      if (!hasPrimaryMod && !event.altKey && (event.key === "f" || event.key === "F")) {
        event.preventDefault();
        handleOpenFullscreen();
      }
    },
    [fullscreenOpen, handleOpenFullscreen, rendered],
  );

  const handleFullscreenPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
      dragOriginRef.current = {
        x: event.clientX,
        y: event.clientY,
        panX: fsPan.x,
        panY: fsPan.y,
      };
    },
    [fsPan.x, fsPan.y],
  );

  const handleFullscreenPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!dragOriginRef.current) return;
      const dx = event.clientX - dragOriginRef.current.x;
      const dy = event.clientY - dragOriginRef.current.y;
      setFsPan({
        x: dragOriginRef.current.panX + dx,
        y: dragOriginRef.current.panY + dy,
      });
    },
    [],
  );

  const handleFullscreenPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!dragOriginRef.current) return;
      dragOriginRef.current = null;
      setDragging(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    },
    [],
  );

  const zoomPercent = Math.round(zoom * 100);
  const fsZoomPercent = Math.round(fsZoom * 100);

  return (
    <div
      data-slot="mermaid-diagram-block"
      data-streamdown="mermaid-diagram-custom"
      className="not-prose my-3 flex w-full min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground"
      onKeyDown={handleInlineKeyDown}
    >
      {/* 精简顶栏：仅保留缩放与复制/下载/全屏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/40 px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-mono text-xs font-medium text-muted-foreground">
            {t.label}
          </span>
          {(geometry?.overflowsX || geometry?.overflowsY) && (
            <Badge
              variant="secondary"
              className="gap-1 bg-muted px-1.5 py-0 text-[10px] font-normal text-muted-foreground"
            >
              {geometry.overflowsX && geometry.overflowsY ? (
                <>
                  <MoveIcon className="size-2.5" aria-hidden="true" />
                  <span>{t.scrollBothHint}</span>
                </>
              ) : geometry.overflowsY ? (
                <>
                  <MoveVerticalIcon className="size-2.5" aria-hidden="true" />
                  <span>{t.scrollVerticalHint}</span>
                </>
              ) : (
                <>
                  <MoveHorizontalIcon className="size-2.5" aria-hidden="true" />
                  <span>{t.scrollHint}</span>
                </>
              )}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {rendered && (
            <div className="flex items-center rounded-md border border-border/60 bg-background/70 px-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-6 text-muted-foreground hover:text-foreground"
                aria-label={t.zoomOut}
                title={t.zoomOut}
                disabled={zoom <= ZOOM_MIN}
                onClick={() =>
                  setZoom((prev) =>
                    clamp(Number((prev - ZOOM_STEP).toFixed(2)), ZOOM_MIN, ZOOM_MAX),
                  )
                }
              >
                <ZoomOutIcon className="size-3" aria-hidden="true" />
              </Button>
              <button
                type="button"
                className="min-w-10 px-1 text-center font-mono text-[11px] text-muted-foreground tabular-nums hover:text-foreground"
                title={t.resetZoom}
                onClick={() => setZoom(1)}
              >
                {zoomPercent}%
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-6 text-muted-foreground hover:text-foreground"
                aria-label={t.zoomIn}
                title={t.zoomIn}
                disabled={zoom >= ZOOM_MAX}
                onClick={() =>
                  setZoom((prev) =>
                    clamp(Number((prev + ZOOM_STEP).toFixed(2)), ZOOM_MIN, ZOOM_MAX),
                  )
                }
              >
                <ZoomInIcon className="size-3" aria-hidden="true" />
              </Button>
            </div>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-6 text-muted-foreground hover:text-foreground"
            aria-label={copied ? t.copied : t.copyCode}
            title={copied ? t.copied : t.copyCode}
            onClick={() => void handleCopyCode()}
          >
            {copied ? (
              <CheckIcon className="size-3 text-success" aria-hidden="true" />
            ) : (
              <CopyIcon className="size-3" aria-hidden="true" />
            )}
          </Button>

          {rendered && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-6 text-muted-foreground hover:text-foreground"
                aria-label={t.downloadSvg}
                title={t.downloadSvg}
                onClick={handleDownloadSvg}
              >
                <DownloadIcon className="size-3" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                onClick={handleOpenFullscreen}
              >
                <Maximize2Icon className="size-3" aria-hidden="true" />
                <span>{t.viewFullscreen}</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Excalidraw 轻点阵白板视口：纵向限制最大高度 520px，横/纵超出时平滑滚动，Ctrl+滚轮缩放 */}
      <div
        ref={canvasHostRef}
        tabIndex={0}
        data-slot="mermaid-diagram-viewport"
        className="max-h-[520px] w-full min-w-0 overflow-auto bg-card px-3 py-4 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        style={canvasBackdropStyle}
        onDoubleClick={() => {
          if (rendered) handleOpenFullscreen();
        }}
      >
        {errorMessage && !rendered ? (
          <div className="space-y-2">
            <div className="rounded-md border border-destructive/30 bg-muted/50 px-3 py-2 text-xs text-destructive">
              {t.renderError}
            </div>
            <pre className="overflow-x-auto rounded-md border border-border bg-muted/30 p-3 font-mono text-xs leading-relaxed text-foreground">
              {trimmedCode}
            </pre>
          </div>
        ) : !rendered ? (
          <div className="flex min-h-24 items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2Icon
              className={cn("size-3.5", rendering && "animate-spin")}
              aria-hidden="true"
            />
            <span>{t.rendering}</span>
          </div>
        ) : (
          <div
            data-slot="mermaid-diagram-canvas"
            data-overflow-x={geometry?.overflowsX ? "true" : "false"}
            data-overflow-y={geometry?.overflowsY ? "true" : "false"}
            className={cn(
              "flex min-w-full",
              geometry?.overflowsX ? "justify-start" : "justify-center",
            )}
          >
            <div
              role="img"
              aria-label={t.label}
              className="shrink-0"
              style={
                geometry
                  ? {
                      width: `${geometry.renderWidth}px`,
                      height: `${geometry.renderHeight}px`,
                    }
                  : undefined
              }
              dangerouslySetInnerHTML={{ __html: sizedSvgHtml }}
            />
          </div>
        )}
      </div>

      {/* 全屏精读画布：拖拽平移 + 滚轮缩放 + 一键复位 */}
      {rendered && (
        <Dialog open={fullscreenOpen} onOpenChange={setFullscreenOpen}>
          <DialogContent className="flex h-[85vh] w-[92vw] max-w-[92vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[92vw]">
            <DialogHeader className="flex shrink-0 flex-row items-center justify-between gap-3 border-b border-border px-4 py-2.5 pr-12">
              <div className="flex min-w-0 items-center gap-2">
                <DialogTitle className="truncate text-sm font-semibold">
                  {t.fullscreenTitle}
                </DialogTitle>
                <span className="hidden text-xs text-muted-foreground sm:inline">
                  {t.fullscreenHint}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  className="size-7"
                  aria-label={t.zoomOut}
                  onClick={() =>
                    setFsZoom((prev) =>
                      clamp(Number((prev - 0.25).toFixed(2)), FULLSCREEN_ZOOM_MIN, FULLSCREEN_ZOOM_MAX),
                    )
                  }
                >
                  <ZoomOutIcon className="size-3.5" aria-hidden="true" />
                </Button>
                <span className="min-w-12 text-center font-mono text-xs text-muted-foreground tabular-nums">
                  {fsZoomPercent}%
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  className="size-7"
                  aria-label={t.zoomIn}
                  onClick={() =>
                    setFsZoom((prev) =>
                      clamp(Number((prev + 0.25).toFixed(2)), FULLSCREEN_ZOOM_MIN, FULLSCREEN_ZOOM_MAX),
                    )
                  }
                >
                  <ZoomInIcon className="size-3.5" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  className="size-7"
                  aria-label={t.resetZoom}
                  title={t.resetZoom}
                  onClick={() => {
                    setFsZoom(1);
                    setFsPan({ x: 0, y: 0 });
                  }}
                >
                  <RotateCcwIcon className="size-3.5" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2 text-xs"
                  onClick={handleDownloadSvg}
                >
                  <DownloadIcon className="size-3.5" aria-hidden="true" />
                  <span>{t.downloadSvg}</span>
                </Button>
              </div>
            </DialogHeader>

            <div
              ref={setFsCanvasEl}
              className={cn(
                "relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-card select-none",
                dragging ? "cursor-grabbing" : "cursor-grab",
              )}
              style={canvasBackdropStyle}
              onDoubleClick={() => {
                setFsZoom(1);
                setFsPan({ x: 0, y: 0 });
              }}
              onPointerDown={handleFullscreenPointerDown}
              onPointerMove={handleFullscreenPointerMove}
              onPointerUp={handleFullscreenPointerUp}
              onPointerCancel={handleFullscreenPointerUp}
            >
              <div
                style={{
                  transform: `translate(${fsPan.x}px, ${fsPan.y}px) scale(${fsZoom})`,
                  transformOrigin: "center center",
                }}
                dangerouslySetInnerHTML={{ __html: fullscreenSvgHtml }}
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
