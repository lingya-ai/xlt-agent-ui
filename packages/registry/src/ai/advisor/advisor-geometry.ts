/**
 * 共享三态悬浮 AI 顾问几何与偏好持久化纯函数模块（无 DOM/React 依赖，可直接跑 Node 单测）。
 *
 * - 支持 `minimized`（可拖拽悬浮球）、`floating`（自由拖拽 + 6 向缩放）与 `docked`（右侧吸附）；
 * - 窄桌面屏（1024–1280px）自动钳制停靠宽度上限，保障主业务画布至少保留 520px 可用宽度；
 * - 移动端抽屉高度使用标准 `vh`（84vh），100% 兼容 Chromium 102（零 `dvh` / `svh` / `lvh`）；
 * - 按 `appKey` 隔离 `localStorage` 键，避免四大产品偏好互相串扰。
 */

/** 三态悬浮窗模式。 */
export type FloatingWindowMode = "minimized" | "floating" | "docked";

/** 悬浮窗六向缩放方向。 */
export type ResizeDirection = "n" | "s" | "e" | "w" | "nw" | "sw";

/** 视口宽高。 */
export interface ViewportSize {
  width: number;
  height: number;
}

/** 自由悬浮窗矩形几何。 */
export interface FloatingWindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 收起态悬浮球坐标。 */
export interface FabPosition {
  x: number;
  y: number;
}

/** 持久化窗口偏好（仅几何与形态，不含任何业务数据）。 */
export interface FloatingWindowPrefs {
  mode: FloatingWindowMode;
  x: number;
  y: number;
  width: number;
  height: number;
  dockWidth: number;
  fabX: number;
  fabY: number;
}

/** 全局停靠宽度 CSS 变量名（供各产品主画布留白使用）。 */
export const ADVISOR_DOCK_WIDTH_CSS_VAR = "--xlt-ai-dock-width";

export const DEFAULT_FLOATING_WIDTH = 420;
export const DEFAULT_FLOATING_HEIGHT = 640;
export const MIN_FLOATING_WIDTH = 360;
export const MAX_FLOATING_WIDTH = 680;
export const MIN_FLOATING_HEIGHT = 440;
export const MAX_FLOATING_HEIGHT = 840;

export const DEFAULT_DOCK_WIDTH = 420;
export const MIN_DOCK_WIDTH = 360;
export const MAX_DOCK_WIDTH = 560;

export const MOBILE_BREAKPOINT = 768;
export const MOBILE_DRAWER_HEIGHT_VH = 84;
export const DESKTOP_DOCK_BREAKPOINT = 1024;
export const SIDEBAR_RESERVED_PX = 248;
export const MIN_CANVAS_WIDTH_PX = 520;
export const EDGE_MARGIN = 20;
export const TOP_SAFE_MARGIN = 8;
export const HEADER_MIN_Y_CLEARANCE = 48;
export const SNAP_TO_DOCK_THRESHOLD = 24;
export const FAB_SIZE = 44;
export const FAB_EDGE_MARGIN = 20;
export const FAB_DRAG_THRESHOLD_PX = 5;

/** 生成按 `appKey` 隔离的窗口偏好 `localStorage` 键名。 */
export function getAdvisorPrefsStorageKey(appKey: string): string {
  const normalized = appKey.trim().replace(/[^a-zA-Z0-9_-]/g, "-") || "default";
  return `xlt:${normalized}:advisor-window-prefs:v1`;
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

/**
 * 计算当前视口允许的停靠宽度：
 * - 1024–1280px 窄桌面屏自动收窄停靠宽度，保障主画布至少保留 `MIN_CANVAS_WIDTH_PX`（520px）；
 * - 宽屏上限钳制在 `MAX_DOCK_WIDTH`（560px）。
 */
export function clampDockWidth(
  width: number,
  viewportWidth: number,
  sidebarReservedPx = SIDEBAR_RESERVED_PX,
): number {
  const availableForDock = Math.floor(
    viewportWidth - sidebarReservedPx - MIN_CANVAS_WIDTH_PX,
  );
  const maxAllowed = Math.min(
    MAX_DOCK_WIDTH,
    Math.max(MIN_DOCK_WIDTH, availableForDock),
  );
  return Math.round(clampNumber(width, MIN_DOCK_WIDTH, maxAllowed));
}

/** 计算当前视口下的默认右下角悬浮窗矩形。 */
export function getDefaultFloatingRect(
  viewport: ViewportSize,
): FloatingWindowRect {
  const maxWidth = Math.max(
    MIN_FLOATING_WIDTH,
    Math.min(MAX_FLOATING_WIDTH, viewport.width - EDGE_MARGIN * 2),
  );
  const maxHeight = Math.max(
    MIN_FLOATING_HEIGHT,
    Math.min(MAX_FLOATING_HEIGHT, viewport.height - 48),
  );
  const width = Math.round(Math.min(DEFAULT_FLOATING_WIDTH, maxWidth));
  const height = Math.round(Math.min(DEFAULT_FLOATING_HEIGHT, maxHeight));
  const x = Math.max(EDGE_MARGIN, viewport.width - width - EDGE_MARGIN);
  const y = Math.max(TOP_SAFE_MARGIN, viewport.height - height - EDGE_MARGIN);
  return clampFloatingRect({ x, y, width, height }, viewport);
}

/** 将悬浮窗矩形钳制在当前可视视口安全区内，确保顶栏始终可抓回。 */
export function clampFloatingRect(
  rect: FloatingWindowRect,
  viewport: ViewportSize,
): FloatingWindowRect {
  const safeViewportWidth = Math.max(320, Math.round(viewport.width));
  const safeViewportHeight = Math.max(360, Math.round(viewport.height));

  const maxWidth = Math.min(
    MAX_FLOATING_WIDTH,
    Math.max(280, safeViewportWidth - EDGE_MARGIN),
  );
  const minWidth = Math.min(MIN_FLOATING_WIDTH, maxWidth);
  const maxHeight = Math.min(
    MAX_FLOATING_HEIGHT,
    Math.max(300, safeViewportHeight - 32),
  );
  const minHeight = Math.min(MIN_FLOATING_HEIGHT, maxHeight);

  const width = Math.round(clampNumber(rect.width, minWidth, maxWidth));
  const height = Math.round(clampNumber(rect.height, minHeight, maxHeight));

  const minX = TOP_SAFE_MARGIN;
  const maxX = Math.max(
    TOP_SAFE_MARGIN,
    safeViewportWidth - width - TOP_SAFE_MARGIN,
  );
  const minY = TOP_SAFE_MARGIN;
  const maxY = Math.max(
    TOP_SAFE_MARGIN,
    safeViewportHeight - HEADER_MIN_Y_CLEARANCE,
  );

  return {
    x: Math.round(clampNumber(rect.x, minX, maxX)),
    y: Math.round(clampNumber(rect.y, minY, maxY)),
    width,
    height,
  };
}

/** 计算六向拖拽缩放后的新矩形，并自动钳制在合法尺寸与视口内。 */
export function computeResizedRect(
  startRect: FloatingWindowRect,
  direction: ResizeDirection,
  deltaX: number,
  deltaY: number,
  viewport: ViewportSize,
): FloatingWindowRect {
  const maxWidth = Math.min(
    MAX_FLOATING_WIDTH,
    Math.max(MIN_FLOATING_WIDTH, viewport.width - EDGE_MARGIN),
  );
  const maxHeight = Math.min(
    MAX_FLOATING_HEIGHT,
    Math.max(MIN_FLOATING_HEIGHT, viewport.height - 32),
  );

  let { x, y, width, height } = startRect;
  const right = startRect.x + startRect.width;
  const bottom = startRect.y + startRect.height;

  if (direction === "e") {
    width = clampNumber(startRect.width + deltaX, MIN_FLOATING_WIDTH, maxWidth);
  }
  if (direction === "w" || direction === "nw" || direction === "sw") {
    const nextWidth = clampNumber(
      startRect.width - deltaX,
      MIN_FLOATING_WIDTH,
      maxWidth,
    );
    x = right - nextWidth;
    width = nextWidth;
  }
  if (direction === "s" || direction === "sw") {
    height = clampNumber(
      startRect.height + deltaY,
      MIN_FLOATING_HEIGHT,
      maxHeight,
    );
  }
  if (direction === "n" || direction === "nw") {
    const nextHeight = clampNumber(
      startRect.height - deltaY,
      MIN_FLOATING_HEIGHT,
      maxHeight,
    );
    y = bottom - nextHeight;
    height = nextHeight;
  }

  return clampFloatingRect({ x, y, width, height }, viewport);
}

/** 判断拖动中的悬浮窗右边缘是否落入右侧 24px 磁吸停靠带。 */
export function shouldSnapToDock(
  rect: FloatingWindowRect,
  viewportWidth: number,
): boolean {
  if (viewportWidth < DESKTOP_DOCK_BREAKPOINT) return false;
  return viewportWidth - (rect.x + rect.width) <= SNAP_TO_DOCK_THRESHOLD;
}

/** 计算当前视口下悬浮球的默认右下角位置。 */
export function getDefaultFabPosition(viewport: ViewportSize): FabPosition {
  return clampFabPosition(
    {
      x: viewport.width - FAB_SIZE - FAB_EDGE_MARGIN,
      y: viewport.height - FAB_SIZE - FAB_EDGE_MARGIN,
    },
    viewport,
  );
}

/** 将悬浮球坐标钳制在当前可视视口安全区内，防止拖出屏外或窗口缩小时不可见。 */
export function clampFabPosition(
  position: FabPosition,
  viewport: ViewportSize,
): FabPosition {
  const safeViewportWidth = Math.max(FAB_SIZE + TOP_SAFE_MARGIN * 2, Math.round(viewport.width));
  const safeViewportHeight = Math.max(FAB_SIZE + TOP_SAFE_MARGIN * 2, Math.round(viewport.height));
  const maxX = Math.max(TOP_SAFE_MARGIN, safeViewportWidth - FAB_SIZE - TOP_SAFE_MARGIN);
  const maxY = Math.max(TOP_SAFE_MARGIN, safeViewportHeight - FAB_SIZE - TOP_SAFE_MARGIN);
  return {
    x: Math.round(clampNumber(position.x, TOP_SAFE_MARGIN, maxX)),
    y: Math.round(clampNumber(position.y, TOP_SAFE_MARGIN, maxY)),
  };
}

/** 生成首次访问默认偏好（首次默认收起为右下角悬浮球，绝不遮挡工作台）。 */
export function getDefaultFloatingPrefs(
  viewport: ViewportSize,
): FloatingWindowPrefs {
  const rect = getDefaultFloatingRect(viewport);
  const fab = getDefaultFabPosition(viewport);
  return {
    mode: "minimized",
    ...rect,
    dockWidth: clampDockWidth(DEFAULT_DOCK_WIDTH, viewport.width),
    fabX: fab.x,
    fabY: fab.y,
  };
}

/** 安全解析 `localStorage` 中持久化的窗口偏好；缺失或损坏时回退首次默认值。 */
export function parseFloatingWindowPrefs(
  raw: string | null,
  viewport: ViewportSize,
): FloatingWindowPrefs {
  const fallback = getDefaultFloatingPrefs(viewport);
  if (raw === null || raw.trim() === "") return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
      return fallback;
    const obj = parsed as Partial<FloatingWindowPrefs>;
    const mode: FloatingWindowMode =
      obj.mode === "minimized" ||
      obj.mode === "floating" ||
      obj.mode === "docked"
        ? obj.mode
        : fallback.mode;
    const clampedRect = clampFloatingRect(
      {
        x: typeof obj.x === "number" ? obj.x : fallback.x,
        y: typeof obj.y === "number" ? obj.y : fallback.y,
        width: typeof obj.width === "number" ? obj.width : fallback.width,
        height: typeof obj.height === "number" ? obj.height : fallback.height,
      },
      viewport,
    );
    const dockWidth = clampDockWidth(
      typeof obj.dockWidth === "number" ? obj.dockWidth : DEFAULT_DOCK_WIDTH,
      viewport.width,
    );
    const clampedFab = clampFabPosition(
      {
        x: typeof obj.fabX === "number" ? obj.fabX : fallback.fabX,
        y: typeof obj.fabY === "number" ? obj.fabY : fallback.fabY,
      },
      viewport,
    );
    return {
      mode,
      ...clampedRect,
      dockWidth,
      fabX: clampedFab.x,
      fabY: clampedFab.y,
    };
  } catch {
    return fallback;
  }
}

/** 序列化窗口偏好。 */
export function serializeFloatingWindowPrefs(
  prefs: FloatingWindowPrefs,
): string {
  return JSON.stringify(prefs);
}
