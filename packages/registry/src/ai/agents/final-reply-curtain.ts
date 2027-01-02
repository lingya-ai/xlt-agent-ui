import type { CSSProperties } from "react";

/**
 * 最终回复 60fps 柔性幕布揭示的纯几何与光学参数模块。
 *
 * 设计原则（第一性原理）：
 * 1. 全文在 `End` 到达时经 `<Streamdown mode="static">` 仅做 1 次 AST 解析与布局，
 *    揭示全程 0 次 React 重渲染、0 次 Markdown 重解析、0 次 ResizeObserver 回流；
 * 2. 以屏幕物理像素速度（px/s）而非全文字符数推进，无论 500 字还是 5000 字，
 *    首屏每行浮现的阅读节奏始终温润一致；
 * 3. 采用 4 段 S 型渐变羽化带消除 2 段线性渐变常见的马赫带（Mach Band）硬边感，
 *    同时输出 `WebkitMaskImage` 与 `maskImage` 兼容 Chromium 102 及现代内核。
 */

/** 羽化过渡带高度（px，约 2.5~3 行中文正文高度）。 */
export const CURTAIN_FEATHER_PX = 72;

/** 幕布匀速下滑基准速度（px/s，约每秒 30 行自然扫读节奏）。 */
export const CURTAIN_SPEED_PX_PER_SEC = 840;

/** 极短回复（如单行确认）的最小柔和时长（ms）。 */
export const CURTAIN_MIN_DURATION_MS = 280;

/** 首屏（含底边缓冲）单次幕布揭示时长上限（ms）。 */
export const CURTAIN_MAX_DURATION_MS = 1400;

/** 视口底边外的无缝缓冲余量（px），确保解除遮罩时屏内 0% 跳变。 */
export const CURTAIN_VIEWPORT_BUFFER_PX = 120;

/** 幕布推进期间若用户主动向下滚动，加速追平至视口底边的过渡时长（ms）。 */
export const CURTAIN_FAST_CATCHUP_DURATION_MS = 220;

/** 兜底最大揭示存活时长（ms），覆盖隐藏标签页、jsdom 与远距离未挂载超时收敛。 */
export const MAX_FINAL_REPLY_REVEAL_AGE_MS = 2200;

/** 首帧前沿起始偏移（px）：首行顶部从柔和半透明起步，无生硬截断感。 */
export const CURTAIN_INITIAL_FRONTIER_PX = -Math.round(CURTAIN_FEATHER_PX * 0.45);

export interface CurtainFrontierFrame {
  /** 当前完全不透明区域底边在目标元素内的像素偏移。 */
  frontierPx: number;
  /** 是否已完成整段可见区域揭示。 */
  done: boolean;
}

/**
 * 计算本次幕布实际需要平滑扫过的目标高度。
 *
 * 超过当前视口 + 缓冲区的内容位于屏外，扫过底边缓冲后直接解除遮罩，
 * 既保证用户眼前的首屏完整柔和浮现，又确保向下滚动随时可见全文。
 */
export function computeCurtainTargetHeight(
  contentHeightPx: number,
  viewportHeightPx: number,
): number {
  const safeContent = Number.isFinite(contentHeightPx)
    ? Math.max(0, contentHeightPx)
    : 0;
  if (safeContent <= 0) return 0;
  if (!Number.isFinite(viewportHeightPx) || viewportHeightPx <= 0) {
    return safeContent;
  }
  return Math.min(safeContent, viewportHeightPx + CURTAIN_VIEWPORT_BUFFER_PX);
}

/** 根据目标高度按恒定视觉像素速度计算幕布时长（含上下界收敛）。 */
export function computeCurtainDurationMs(targetHeightPx: number): number {
  if (!Number.isFinite(targetHeightPx) || targetHeightPx <= 0) {
    return CURTAIN_MIN_DURATION_MS;
  }
  const travelPx = targetHeightPx + CURTAIN_FEATHER_PX;
  const rawMs = (travelPx / CURTAIN_SPEED_PX_PER_SEC) * 1000;
  return Math.round(
    Math.min(CURTAIN_MAX_DURATION_MS, Math.max(CURTAIN_MIN_DURATION_MS, rawMs)),
  );
}

/**
 * 根据已过去毫秒数计算当帧幕布前沿像素位置。
 *
 * 采用近似匀速叠加轻度缓出曲线（0.78 线性 + 0.22 二次缓出），
 * 开头无起步死区、中段恒速流淌、触底轻柔落定。
 */
export function computeCurtainFrontierPx(
  targetHeightPx: number,
  durationMs: number,
  elapsedMs: number,
): CurtainFrontierFrame {
  const safeTarget = Number.isFinite(targetHeightPx)
    ? Math.max(0, targetHeightPx)
    : 0;
  const endFrontier = safeTarget + 12;

  if (durationMs <= 0 || elapsedMs >= durationMs) {
    return { frontierPx: endFrontier, done: true };
  }
  if (elapsedMs <= 0) {
    return { frontierPx: CURTAIN_INITIAL_FRONTIER_PX, done: false };
  }

  const progress = Math.min(1, Math.max(0, elapsedMs / durationMs));
  const eased = 0.78 * progress + 0.22 * (1 - (1 - progress) ** 2);
  const frontierPx =
    CURTAIN_INITIAL_FRONTIER_PX +
    (endFrontier - CURTAIN_INITIAL_FRONTIER_PX) * eased;

  return { frontierPx, done: false };
}

/**
 * 构造 4 段 S 型柔光渐变遮罩，避免 2 段线性渐变的马赫带硬边。
 */
export function buildCurtainMaskGradient(frontierPx: number): string {
  const s0 = Math.max(0, Math.round(frontierPx));
  const s1 = Math.max(0, Math.round(frontierPx + CURTAIN_FEATHER_PX * 0.32));
  const s2 = Math.max(0, Math.round(frontierPx + CURTAIN_FEATHER_PX * 0.68));
  const s3 = Math.max(0, Math.round(frontierPx + CURTAIN_FEATHER_PX));
  return `linear-gradient(to bottom, rgba(0, 0, 0, 1) 0px, rgba(0, 0, 0, 1) ${s0}px, rgba(0, 0, 0, 0.72) ${s1}px, rgba(0, 0, 0, 0.24) ${s2}px, rgba(0, 0, 0, 0) ${s3}px)`;
}

/** 首帧（`rAF` 第一帧执行前）预置遮罩梯度，杜绝全文闪现。 */
export const INITIAL_CURTAIN_MASK = buildCurtainMaskGradient(
  CURTAIN_INITIAL_FRONTIER_PX,
);

/** 模块级常量首帧样式对象：引用恒定，确保父行偶发重渲染时 React 不覆盖 `rAF` 推进中的行内遮罩。 */
export const INITIAL_CURTAIN_STYLE: CSSProperties = {
  WebkitMaskImage: INITIAL_CURTAIN_MASK,
  maskImage: INITIAL_CURTAIN_MASK,
};
