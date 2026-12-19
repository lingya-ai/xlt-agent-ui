import { ConversationMessageStatus } from "../hooks/use-chat/conversation-message";
import type { ChatItem } from "../hooks/use-chat/types";

export const UNLOADED_LOAD_BATCH_SIZE = 6;
export const UNLOADED_APPROACH_PX = 48;
export const UNLOADED_PEEK_PX = 48;
export const MAX_RESUME_SCROLL_RATIO = 0.35;
export const MIN_RESUME_SCROLL_PX = 120;
export const SCROLL_GATE_TIMEOUT_MS = 8000;

export type ScrollGateDirection = "up" | "down";

export interface GateVirtualItem {
  index: number;
  start: number;
  end: number;
}

export interface ScrollGateMatch {
  direction: ScrollGateDirection;
  targetIds: string[];
  boundaryScrollTop: number;
  anchorId: string;
  anchorIndex: number;
  anchorOffset: number;
}

/** 判断消息是否属于「尚未拉取事件详情」的历史占位项（排除流式输出与排队/已取消项）。 */
export function isUnloadedHistoryItem(
  item: Pick<ChatItem, "loaded" | "loading" | "status"> | undefined,
): boolean {
  if (!item) return false;
  if (item.loaded || item.loading) return false;
  return (
    item.status !== ConversationMessageStatus.QUEUED &&
    item.status !== ConversationMessageStatus.CANCELLED
  );
}

/**
 * 在指定滚动方向上探测是否已触及未加载消息边界。
 *
 * 向上滚动时在视口顶部/临近上沿寻找最高索引的未加载项，
 * 向下滚动时在视口底部/临近下沿寻找最低索引的未加载项，
 * 从而在用户跨过大量轻量占位骨架直接冲向首条消息前暂停并批量加载。
 */
export function detectScrollLoadingGate({
  items,
  virtualItems,
  scrollTop,
  projectedScrollTop = scrollTop,
  viewportHeight,
  direction,
  dismissedIds,
}: {
  items: readonly Pick<ChatItem, "id" | "loaded" | "loading" | "status">[];
  virtualItems: readonly GateVirtualItem[];
  scrollTop: number;
  projectedScrollTop?: number;
  viewportHeight: number;
  direction: ScrollGateDirection;
  dismissedIds?: ReadonlySet<string>;
}): ScrollGateMatch | null {
  if (items.length === 0 || virtualItems.length === 0 || viewportHeight <= 0) {
    return null;
  }

  const viewportEnd = scrollTop + viewportHeight;
  const visible = virtualItems.filter(
    (item) => item.end > scrollTop && item.start < viewportEnd,
  );
  if (visible.length === 0) return null;

  const firstVisible = visible[0]!;
  const lastVisible = visible[visible.length - 1]!;
  const isCandidate = (index: number) => {
    const item = items[index];
    return Boolean(
      item && isUnloadedHistoryItem(item) && !dismissedIds?.has(item.id),
    );
  };

  if (direction === "up") {
    const sweepStart = Math.min(scrollTop, projectedScrollTop);
    const approachStart = sweepStart - UNLOADED_APPROACH_PX;
    let boundaryIndex = -1;
    for (const vItem of virtualItems) {
      if (vItem.end <= approachStart || vItem.start >= viewportEnd) continue;
      if (isCandidate(vItem.index) && vItem.index > boundaryIndex) {
        boundaryIndex = vItem.index;
      }
    }
    if (
      boundaryIndex < 0 &&
      firstVisible.index > 0 &&
      sweepStart - firstVisible.start <= UNLOADED_APPROACH_PX &&
      isCandidate(firstVisible.index - 1)
    ) {
      boundaryIndex = firstVisible.index - 1;
    }
    if (boundaryIndex < 0) return null;

    const targetIds: string[] = [];
    for (
      let index = boundaryIndex;
      index >= 0 && targetIds.length < UNLOADED_LOAD_BATCH_SIZE;
      index -= 1
    ) {
      const item = items[index];
      if (!item || item.loaded) break;
      if (isCandidate(index)) targetIds.unshift(item.id);
    }
    if (targetIds.length === 0) return null;

    const anchorVirtual =
      virtualItems.find(
        (vItem) =>
          vItem.index > boundaryIndex && items[vItem.index]?.loaded === true,
      ) ?? lastVisible;
    const anchorItem = items[anchorVirtual.index];
    if (!anchorItem) return null;

    const boundaryVirtual = virtualItems.find(
      (vItem) => vItem.index === boundaryIndex,
    );
    const desiredMin = boundaryVirtual
      ? Math.max(0, boundaryVirtual.end - UNLOADED_PEEK_PX)
      : Math.max(0, firstVisible.start - UNLOADED_PEEK_PX);

    return {
      direction: "up",
      targetIds,
      boundaryScrollTop: Math.max(0, Math.min(scrollTop, desiredMin)),
      anchorId: anchorItem.id,
      anchorIndex: anchorVirtual.index,
      anchorOffset: anchorVirtual.start - scrollTop,
    };
  }

  const sweepEnd = Math.max(scrollTop, projectedScrollTop) + viewportHeight;
  const approachEnd = sweepEnd + UNLOADED_APPROACH_PX;
  let boundaryIndex = -1;
  for (const vItem of virtualItems) {
    if (vItem.end <= scrollTop || vItem.start >= approachEnd) continue;
    if (
      isCandidate(vItem.index) &&
      (boundaryIndex < 0 || vItem.index < boundaryIndex)
    ) {
      boundaryIndex = vItem.index;
    }
  }
  if (
    boundaryIndex < 0 &&
    lastVisible.index + 1 < items.length &&
    lastVisible.end - sweepEnd <= UNLOADED_APPROACH_PX &&
    isCandidate(lastVisible.index + 1)
  ) {
    boundaryIndex = lastVisible.index + 1;
  }
  if (boundaryIndex < 0) return null;

  const targetIds: string[] = [];
  for (
    let index = boundaryIndex;
    index < items.length && targetIds.length < UNLOADED_LOAD_BATCH_SIZE;
    index += 1
  ) {
    const item = items[index];
    if (!item || item.loaded) break;
    if (isCandidate(index)) targetIds.push(item.id);
  }
  if (targetIds.length === 0) return null;

  const anchorVirtual =
    virtualItems.find(
      (vItem) =>
        vItem.index < boundaryIndex && items[vItem.index]?.loaded === true,
    ) ?? firstVisible;
  const anchorItem = items[anchorVirtual.index];
  if (!anchorItem) return null;

  const boundaryVirtual = virtualItems.find(
    (vItem) => vItem.index === boundaryIndex,
  );
  const desiredMax = boundaryVirtual
    ? Math.max(0, boundaryVirtual.start + UNLOADED_PEEK_PX - viewportHeight)
    : scrollTop;

  return {
    direction: "down",
    targetIds,
    boundaryScrollTop: Math.max(scrollTop, desiredMax),
    anchorId: anchorItem.id,
    anchorIndex: anchorVirtual.index,
    anchorOffset: anchorVirtual.start - scrollTop,
  };
}

/** 限制加载完成后的恢复滚动步长，避免拦截期间积累的快速惯性跳过刚加载出的消息。 */
export function clampResumeScrollDelta(
  pendingDelta: number,
  viewportHeight: number,
): number {
  if (!Number.isFinite(pendingDelta) || pendingDelta <= 0) return 0;
  const safeViewport = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 0;
  const maxStep = Math.max(
    MIN_RESUME_SCROLL_PX,
    Math.round(safeViewport * MAX_RESUME_SCROLL_RATIO),
  );
  return Math.min(pendingDelta, maxStep);
}
