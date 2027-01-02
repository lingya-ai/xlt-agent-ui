"use client";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useVirtualizer, type VirtualItem } from "@tanstack/react-virtual";
import { ArrowDownIcon, Loader2 } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import { Button } from "../../ui/components/button";
import { cn } from "../../ui/lib/utils";

import type { ChatItem } from "../hooks/use-chat/types";
import type { ConversationExecutionContext } from "../hooks/use-chat/conversation-execution-type";
import {
  clampResumeScrollDelta,
  detectScrollLoadingGate,
  isUnloadedHistoryItem,
  SCROLL_GATE_TIMEOUT_MS,
  type ScrollGateDirection,
} from "./message-scroll-gate";
import { MessageNavigator } from "./message-navigator";
import { MessageListSkeleton } from "./message-list-skeleton";
import {
  AT_BOTTOM_EPSILON,
  AT_BOTTOM_LEAVE_EPSILON,
  AT_BOTTOM_SETTLE_MS,
  DISTURB_FREE_VIEWPORT_MULTIPLIER,
  ESTIMATED_MESSAGE_HEIGHT,
  LIST_REVEAL_MIN_FRAMES,
  LIST_REVEAL_TIMEOUT_MS,
  LOAD_OLDER_COOLDOWN_MS,
  LOAD_OLDER_THRESHOLD,
  MAX_LIST_HEIGHT_PX,
  NAVIGATE_ALIGN_TOLERANCE,
  NAVIGATE_RETRY_LIMIT,
  PIN_CORRECTION_INTERVAL_MS,
  PIN_LOCK_TIMEOUT_MS,
  PIN_MAX_RETRIES,
  PIN_RETRY_FRAMES,
  SETTLE_MAX_FRAMES,
  SETTLE_QUIET_MS,
  SETTLE_STABLE_FRAMES,
  TOUCH_SCROLL_THRESHOLD_PX,
  USER_GESTURE_WINDOW_MS,
} from "./message-scroll-constants";
import type { TailReplyAnchor } from "./use-final-reply-reveal";

enum AutoScrollMode {
  LastStart = "last-start",
  ReplyStart = "reply-start",
  Bottom = "bottom",
  Free = "free",
}

const SCROLL_NAVIGATION_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

/** 判断键盘事件目标是否为交互控件，避免在输入框或按钮内按方向键/空格误触发滚动退出。 */
function isInteractiveKeyTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName;
  if (
    tagName === "INPUT" ||
    tagName === "TEXTAREA" ||
    tagName === "SELECT" ||
    tagName === "BUTTON"
  ) {
    return true;
  }
  return target.isContentEditable;
}

/** 按 dataset 属性精确查找已挂载的虚拟行，避免使用 jsdom 不兼容的 `CSS.escape`。 */
function findRowElement(
  list: HTMLElement | null,
  messageId: string,
): HTMLElement | undefined {
  if (!list) return undefined;
  return Array.from(list.children).find(
    (node): node is HTMLElement =>
      node instanceof HTMLElement && node.dataset.messageId === messageId,
  );
}

/** 按消息 ID 与段键精确查找最后消息置顶锚点 DOM 元素。 */
function findReplyAnchorElement(
  list: HTMLElement | null,
  anchor: TailReplyAnchor,
): HTMLElement | undefined {
  const row = findRowElement(list, anchor.messageId);
  if (!row) return undefined;
  const candidates = row.querySelectorAll<HTMLElement>(
    "[data-chat-reply-anchor]",
  );
  for (const candidate of Array.from(candidates)) {
    if (candidate.dataset.chatReplyAnchor === anchor.segmentKey) {
      return candidate;
    }
  }
  return undefined;
}

/** 读取滚动内容容器（`[data-chat-scroll]`）的上下内边距。 */
function getScrollContentPaddings(element: HTMLElement): {
  topPadding: number;
  bottomPadding: number;
} {
  const scrollContent = element.firstElementChild;
  if (!(scrollContent instanceof HTMLElement)) {
    return { topPadding: 0, bottomPadding: 0 };
  }
  const style = window.getComputedStyle(scrollContent);
  return {
    topPadding: Number.parseFloat(style.paddingTop) || 0,
    bottomPadding: Number.parseFloat(style.paddingBottom) || 0,
  };
}

const MESSAGE_GAP = 32;
const MESSAGE_OVERSCAN = 3;

/**
 * 停用 TanStack Virtual `anchorTo: "end"` 在行高增长时的自动贴底补偿。
 *
 * `@tanstack/virtual-core` 的 `resizeItem` 会在 `distanceFromEnd <= scrollEndThreshold`
 * 时把总高增量直接加到 `scrollTop`，导致流式输出与末条消息长高时把视口一路拖到底部。
 * 设为 `-1` 后，非负的 `distanceFromEnd` 永远不命中该分支，同时完整保留 `anchorTo: "end"`
 * 在前插更早历史消息时的锚点稳定性。
 */
const DISABLE_VIRTUALIZER_END_STICK = -1;

/**
 * 把虚拟器给出的像素值收敛到有限且非负的范围。
 *
 * `start`/`size` 只要出现一次 `NaN` 或 `Infinity`，就会以 `translateY(NaNpx)`
 * 或超大容器高度的形式落到布局上：前者被浏览器丢弃（行全部叠在顶部），
 * 后者会触发超大布局块分配，把主线程拖到无法响应。这里做最后一道拦截。
 */
function toFinitePixels(value: number | undefined, fallback = 0): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(value, 0), MAX_LIST_HEIGHT_PX);
}

/** 读取滚动容器的真实最大滚动偏移，供贴底写入使用。 */
function getMaxScrollOffset(element: HTMLElement): number {
  return Math.max(element.scrollHeight - element.clientHeight, 0);
}

interface VirtualizedMessageListProps {
  items: ChatItem[];
  /** 执行时以跳动圆点提示会话仍在进行，按钮保持可点击 */
  isExecuting?: boolean;
  className?: string;
  contentClassName?: string;
  hasOlderMessages?: boolean;
  isLoadingOlder?: boolean;
  onLoadOlderMessages?: () => void;
  /** 批量按需加载进入/临近视口的未加载消息事件。 */
  onLoadMessageEvents?: (messageIds: string[]) => void;
  showMessageNavigator: boolean;
  /** 当前视图的会话角色，供导航器判定协作消息方向。 */
  conversationRole?: ConversationExecutionContext;
  /** 外部请求滚到指定消息（如底部待审批贴片定位计划卡片）。 */
  scrollToMessageRequest?: { messageId: string; nonce: number } | null;
  /** 本轮实时对话出现的最后消息锚点（按 messageId + segmentKey 精确置顶）。 */
  tailReplyAnchor?: TailReplyAnchor | null;
  /** 单调逻辑会话代次（真实切会话或清空时递增，用于归零跑道与未读提示）。 */
  sessionGeneration?: number;
  /** 用户主动点击消息内折叠开合的递增代次，用于礼让滚动写入权。 */
  userDisclosureEpoch?: number;
  /** 用户显式点击回到底部时触发（用于快进未完成的渐进揭示）。 */
  onScrollToBottomClick?: () => void;
  renderItem: (item: ChatItem) => ReactNode;
}

function findLastVisibleItem(
  virtualItems: VirtualItem[],
  scrollOffset: number,
  viewportHeight: number,
): VirtualItem | undefined {
  const viewportEnd = scrollOffset + viewportHeight;
  let lastVisible: VirtualItem | undefined;

  for (const item of virtualItems) {
    if (item.end <= scrollOffset || item.start >= viewportEnd) continue;
    lastVisible = item;
  }

  return lastVisible;
}

/**
 * 面向动态高度聊天消息的虚拟滚动容器。
 *
 * 滚动位置的写入权归 TanStack Virtual：前插历史由 `anchorTo: "end"` 在渲染期完成锚定，
 * 估算→实测的差额由库的逐行补偿处理。本组件只负责三件事：
 *
 * 1. **底部状态**：直接按 DOM 距离判定（{@link AT_BOTTOM_EPSILON}），内容高度变化时重算，
 *    不再只依赖虚拟器的 `onChange`；
 * 2. **分页节奏**：接近顶部时触发加载更早消息，并带冷却避免一次上滚连开多页；
 * 3. **估算记忆**：settle 后把实测中位数写入模块级初值，供后续会话复用。
 *
 * 所有程序化远距离定位均使用瞬时滚动，避免平滑滚动沿途挂载并加载大量历史消息。
 */
export function VirtualizedMessageList({
  items,
  isExecuting = false,
  className,
  contentClassName,
  hasOlderMessages = false,
  isLoadingOlder = false,
  onLoadOlderMessages,
  onLoadMessageEvents,
  showMessageNavigator,
  conversationRole,
  scrollToMessageRequest,
  tailReplyAnchor = null,
  sessionGeneration = 0,
  userDisclosureEpoch = 0,
  onScrollToBottomClick,
  renderItem,
}: VirtualizedMessageListProps) {
  const t = useAgentMessages("agents-chat-message");
  const scrollViewportRef = useRef<HTMLDivElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const runwayRef = useRef<HTMLDivElement>(null);
  const initialScrollCompletedRef = useRef(false);
  const secondNavigationFrameRef = useRef<number | undefined>(undefined);
  const scrollFrameRef = useRef<number | undefined>(undefined);
  const lastLoadOlderAtRef = useRef(0);
  const atBottomRef = useRef(true);
  /** 流式输出中标记：内容增长时按 `pinModeRef` 在 rAF 中温和推进，避免每 32ms 同步写滚动位置。 */
  const isExecutingRef = useRef(isExecuting);
  const streamingAlignFrameRef = useRef<number | undefined>(undefined);
  /** 待提交的底部状态（稳定 {@link AT_BOTTOM_SETTLE_MS} 后才落到 state）。 */
  const pendingAtBottomRef = useRef<boolean | null>(null);
  const atBottomTimerRef = useRef<number | undefined>(undefined);
  const userScrolledRef = useRef(false);
  const lastUserGestureAtRef = useRef(0);
  const lastPinCorrectionAtRef = useRef(0);
  const correctionTimerRef = useRef<number | undefined>(undefined);
  /** 外部移动纠正的连续重试计数，命中上限后不再续期尾随定时器。 */
  const pinRetryCountRef = useRef(0);
  /** 自动定位收敛链的单飞锁与硬超时句柄。 */
  const pinLockRef = useRef(false);
  const pinLockTimerRef = useRef<number | undefined>(undefined);
  /** 收敛链代号：新链启动后旧链的残留帧与释放动作全部失效。 */
  const pinGenerationRef = useRef(0);
  /**
   * 当前自动定位模式：
   * - `last-start`（默认）：停在最后一条消息开始位置（`min(lastStart, maxOffset)`）；
   * - `reply-start`：本轮实时出现最后消息时，精确对齐至最后消息顶部（`data-chat-reply-anchor`），
   *   超出一屏后不再向下滚动；
   * - `bottom`：用户显式点击「回到底部」后的贴底态；
   * - `free`：用户主动滚动、折叠展开或点击导航后的自由浏览态。
   */
  const pinModeRef = useRef<AutoScrollMode>(AutoScrollMode.LastStart);
  /** 当前 `reply-start` 自动对齐指向的锚点。 */
  const pinnedReplyAnchorRef = useRef<TailReplyAnchor | null>(null);
  /**
   * 维持底部阅读跑道的正交锚点。
   *
   * 与 `pinModeRef` 解耦：用户上滚切入 `free` 仅交出 `scrollTop` 自动写入权，
   * 跑道不瞬间清零塌陷，避免 `maxScrollOffset` 骤减夹断视口；仅在会话换代、
   * 新回合启动或内容自身超出一屏时归零。
   */
  const activeRunwayAnchorRef = useRef<TailReplyAnchor | null>(null);
  /**
   * 是否允许在极端超一屏中间图表场景下越过本轮用户消息顶边直达回复顶边：
   * - `false`（默认，所有自动定位）：严格锁死上限在本轮行首（用户消息顶边），绝不将用户消息顶出视口；
   * - `true`（仅用户显式点击未读圆点跳转，且本轮中间内容超一屏装不下回复开头时）：直达回复顶边。
   */
  const allowScrollPastTurnTopRef = useRef(false);
  const tailReplyAnchorRef = useRef<TailReplyAnchor | null>(tailReplyAnchor);
  tailReplyAnchorRef.current = tailReplyAnchor;
  /** 本会话代次已处理过的最后消息锚点集合，保证同一 anchorKey 严格 at-most-once。 */
  const anchoredReplyKeysRef = useRef<Set<string>>(new Set());
  const prevSessionGenerationRef = useRef(sessionGeneration);
  const prevDisclosureEpochRef = useRef(userDisclosureEpoch);
  const touchStartYRef = useRef<number | null>(null);
  const hasUnreadFinalReplyRef = useRef(false);
  const [hasUnreadFinalReply, setHasUnreadFinalReply] = useState(false);
  const lastItemIdRef = useRef<string | undefined>(
    items[items.length - 1]?.id,
  );
  const itemsRef = useRef(items);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [cooldownRetry, setCooldownRetry] = useState(0);

  type ActiveScrollGate =
    | {
        kind: "unloaded";
        direction: ScrollGateDirection;
        targetIds: string[];
        boundaryScrollTop: number;
        anchorId: string;
        anchorOffset: number;
        boundaryAnchorOffset: number;
      }
    | {
        kind: "older";
        direction: "up";
        boundaryScrollTop: number;
        anchorId: string;
        anchorOffset: number;
        boundaryAnchorOffset: number;
      };

  const [scrollGateState, setScrollGateState] =
    useState<ActiveScrollGate | null>(null);
  const scrollGateRef = useRef<ActiveScrollGate | null>(null);
  const pendingResumeDeltaRef = useRef(0);
  const scrollDirectionRef = useRef<ScrollGateDirection | null>(null);
  const lastScrollTopRef = useRef(0);
  const programmaticTargetOffsetRef = useRef<number | null>(null);
  const isNavigatingRef = useRef(false);
  const dismissedUnloadedIdsRef = useRef<Set<string>>(new Set());
  const pendingGateRestoreRef = useRef<{
    anchorId: string;
    anchorOffset: number;
    direction: ScrollGateDirection;
    resumeDelta: number;
    resumeApplied: boolean;
  } | null>(null);
  const virtualItemsRef = useRef<VirtualItem[]>([]);

  const setActiveScrollGate = useCallback((next: ActiveScrollGate | null) => {
    scrollGateRef.current = next;
    setScrollGateState(next);
  }, []);

  const estimateSize = useCallback(() => ESTIMATED_MESSAGE_HEIGHT, []);

  const [isListReady, setIsListReady] = useState(false);
  const isRevealedRef = useRef(false);
  const revealList = useCallback(() => {
    if (isRevealedRef.current) return;
    isRevealedRef.current = true;
    setIsListReady(true);
  }, []);

  // 兜底：内容持续变化（长时间流式或超大附件）时也不能一直停在骨架。
  useEffect(() => {
    const timer = window.setTimeout(revealList, LIST_REVEAL_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [revealList]);

  const setUnreadFinalReply = useCallback((next: boolean) => {
    if (hasUnreadFinalReplyRef.current === next) return;
    hasUnreadFinalReplyRef.current = next;
    setHasUnreadFinalReply(next);
  }, []);

  /**
   * 同步更新 `[data-chat-scroll-runway]` 尾部阅读跑道高度，并返回当前回合的置顶偏移。
   *
   * 默认锚定本轮行首 $T_{\text{turn}}$（`[data-message-id]` 顶边，即用户消息顶边），
   * 确保对话完成自动滚动时始终完整展示本轮用户消息 + 紧随其下的助手回复开头，绝不把用户消息顶出视口顶部；
   * 仅当用户显式点击未读圆点且中间富结果超一屏装不下回复开头时，才允许直达 $T_{\text{reply}}$。
   */
  const syncActiveRunway = useCallback(
    (element: HTMLElement): number | null => {
      const runway = runwayRef.current;
      const anchor = activeRunwayAnchorRef.current;
      if (!anchor) {
        if (runway && runway.style.height !== "0px" && runway.style.height !== "") {
          runway.style.height = "0px";
        }
        return null;
      }

      const list = messageListRef.current;
      const rowEl = findRowElement(list, anchor.messageId);
      const anchorEl = findReplyAnchorElement(list, anchor);
      if (!rowEl || !anchorEl || !list) {
        return null;
      }

      const viewportRect = element.getBoundingClientRect();
      const rowRect = rowEl.getBoundingClientRect();
      const anchorRect = anchorEl.getBoundingClientRect();
      const listRect = list.getBoundingClientRect();
      const { topPadding, bottomPadding } = getScrollContentPaddings(element);

      if (
        viewportRect.height > 0 &&
        rowRect.height > 0 &&
        anchorRect.height > 0
      ) {
        const turnStartOffset = Math.max(
          0,
          element.scrollTop + (rowRect.top - viewportRect.top) - topPadding,
        );
        const replyStartOffset = Math.max(
          turnStartOffset,
          element.scrollTop + (anchorRect.top - viewportRect.top) - topPadding,
        );
        const prefixExceedsViewport =
          replyStartOffset - turnStartOffset >=
          Math.max(80, element.clientHeight - 80);
        const pinOffset =
          allowScrollPastTurnTopRef.current && prefixExceedsViewport
            ? replyStartOffset
            : turnStartOffset;

        const layoutBase =
          element.scrollTop + (listRect.bottom - viewportRect.top) + bottomPadding;
        const requiredRunway = Math.max(
          0,
          Math.ceil(pinOffset + element.clientHeight - layoutBase),
        );
        if (runway) {
          const nextHeight = `${requiredRunway}px`;
          if (runway.style.height !== nextHeight) {
            runway.style.height = nextHeight;
          }
        }
        return pinOffset;
      }

      // jsdom 无真实 DOM rect 时的兜底：按虚拟项行首偏移计算，确保单测跑道与本轮起点对齐
      const targetIndex = itemsRef.current.findIndex(
        (item) => item.id === anchor.messageId,
      );
      const targetVirtual =
        targetIndex >= 0
          ? virtualItemsRef.current.find((entry) => entry.index === targetIndex)
          : undefined;
      if (!targetVirtual || !Number.isFinite(targetVirtual.start)) {
        return null;
      }
      const turnStartOffset = toFinitePixels(targetVirtual.start);
      const currentRunway = runway
        ? Number.parseFloat(runway.style.height) || 0
        : 0;
      const layoutBase = Math.max(0, element.scrollHeight - currentRunway);
      const requiredRunway = Math.max(
        0,
        Math.ceil(turnStartOffset + element.clientHeight - layoutBase),
      );
      if (runway) {
        const nextHeight = `${requiredRunway}px`;
        if (runway.style.height !== nextHeight) {
          runway.style.height = nextHeight;
        }
      }
      return turnStartOffset;
    },
    [],
  );

  const clearRunway = useCallback(() => {
    activeRunwayAnchorRef.current = null;
    allowScrollPastTurnTopRef.current = false;
    if (runwayRef.current) {
      runwayRef.current.style.height = "0px";
    }
  }, []);

  /**
   * 按 DOM 距离计算是否在底部；同时在用户手动滚入未读最后消息可见区域时自动清除未读圆点。
   */
  const syncAtBottom = useCallback(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;

    const distance =
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    const current = atBottomRef.current;
    const next = current
      ? distance <= AT_BOTTOM_LEAVE_EPSILON
      : distance <= AT_BOTTOM_EPSILON;

    if (hasUnreadFinalReplyRef.current) {
      if (distance <= AT_BOTTOM_EPSILON) {
        setUnreadFinalReply(false);
      } else if (tailReplyAnchorRef.current) {
        const anchorEl =
          findReplyAnchorElement(
            messageListRef.current,
            tailReplyAnchorRef.current,
          ) ??
          findRowElement(
            messageListRef.current,
            tailReplyAnchorRef.current.messageId,
          );
        if (anchorEl) {
          const viewportRect = viewport.getBoundingClientRect();
          const anchorRect = anchorEl.getBoundingClientRect();
          if (
            viewportRect.height > 0 &&
            anchorRect.height > 0 &&
            anchorRect.top < viewportRect.bottom &&
            anchorRect.bottom > viewportRect.top
          ) {
            setUnreadFinalReply(false);
          }
        }
      }
    }

    if (next === current) {
      // 目标回退：丢掉待提交的切换，避免按钮晚一拍才消失
      if (pendingAtBottomRef.current !== null) {
        pendingAtBottomRef.current = null;
        if (atBottomTimerRef.current !== undefined) {
          window.clearTimeout(atBottomTimerRef.current);
          atBottomTimerRef.current = undefined;
        }
      }
      return;
    }

    if (pendingAtBottomRef.current === next) return;

    pendingAtBottomRef.current = next;
    if (atBottomTimerRef.current !== undefined) {
      window.clearTimeout(atBottomTimerRef.current);
    }
    atBottomTimerRef.current = window.setTimeout(() => {
      atBottomTimerRef.current = undefined;
      if (pendingAtBottomRef.current !== next) return;
      pendingAtBottomRef.current = null;
      atBottomRef.current = next;
      setIsAtBottom(next);
    }, AT_BOTTOM_SETTLE_MS);
  }, [setUnreadFinalReply]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollViewportRef.current,
    getItemKey: (index) => items[index]?.id ?? index,
    estimateSize,
    gap: MESSAGE_GAP,
    overscan: MESSAGE_OVERSCAN,
    // 不要把 initialOffset 设成 `Number.MAX_SAFE_INTEGER`：该值会先落进虚拟器的
    // scrollOffset 记账，再由 anchorTo: "end" 换算成行偏移，首帧就会带着接近
    // 9e15 的 translateY 提交布局；Chromium 为这种尺寸分配图层后主线程会长时间
    // 无法返回（实测整页无响应）。首屏定位改由初始 useLayoutEffect 的 alignToPinTarget 完成。
    anchorTo: "end",
    followOnAppend: false,
    scrollEndThreshold: DISABLE_VIRTUALIZER_END_STICK,
    // React 19 提交布局副作用期间禁止嵌套 flushSync；普通状态更新仍会在当前提交后刷新虚拟窗口。
    useFlushSync: false,
    // Chromium 102 不支持 scrollend，保持基于定时器的兼容实现。
    useScrollendEvent: false,
    onChange: () => syncAtBottom(),
  });
  const virtualItems = virtualizer.getVirtualItems();
  virtualItemsRef.current = virtualItems;
  const scrollOffset = virtualizer.scrollOffset ?? 0;
  const viewportHeight = virtualizer.scrollRect?.height ?? 0;
  /** 容器高度收敛到有限值：NaN/Infinity 会变成超大布局块，直接把主线程拖死。 */
  const listHeight = toFinitePixels(virtualizer.getTotalSize());
  const lastVisibleItem = findLastVisibleItem(
    virtualItems,
    scrollOffset,
    viewportHeight,
  );
  const activeMessageId = lastVisibleItem
    ? items[lastVisibleItem.index]?.id
    : undefined;
  const firstVisibleIndex = virtualItems.find(
    (item) => item.end > scrollOffset,
  )?.index;

  const writeScrollOffset = useCallback(
    (offset: number) => {
      const clamped = Math.max(0, offset);
      programmaticTargetOffsetRef.current = clamped;
      lastScrollTopRef.current = clamped;
      virtualizer.scrollToOffset(clamped, {
        align: "start",
      });
    },
    [virtualizer],
  );

  const getEffectiveGateBoundary = useCallback(
    (gate: ActiveScrollGate): number => {
      if (!gate.anchorId) return gate.boundaryScrollTop;
      const anchorIndex = itemsRef.current.findIndex(
        (item) => item.id === gate.anchorId,
      );
      if (anchorIndex < 0) return gate.boundaryScrollTop;
      const anchorVirtual = virtualItemsRef.current.find(
        (item) => item.index === anchorIndex,
      );
      if (!anchorVirtual) return gate.boundaryScrollTop;
      return Math.max(0, anchorVirtual.start - gate.boundaryAnchorOffset);
    },
    [],
  );

  const activateUnloadedGate = useCallback(
    (
      direction: ScrollGateDirection,
      scrollTop: number,
      viewportHeight: number,
      projectedScrollTop?: number,
    ): ActiveScrollGate | null => {
      const match = detectScrollLoadingGate({
        items: itemsRef.current,
        virtualItems: virtualItemsRef.current,
        scrollTop,
        projectedScrollTop,
        viewportHeight,
        direction,
        dismissedIds: dismissedUnloadedIdsRef.current,
      });
      if (!match) return null;

      const anchorVirtual = virtualItemsRef.current.find(
        (item) => item.index === match.anchorIndex,
      );
      const boundaryAnchorOffset = anchorVirtual
        ? anchorVirtual.start - match.boundaryScrollTop
        : match.anchorOffset;
      const gate: ActiveScrollGate = {
        kind: "unloaded",
        direction: match.direction,
        targetIds: match.targetIds,
        boundaryScrollTop: match.boundaryScrollTop,
        anchorId: match.anchorId,
        anchorOffset: match.anchorOffset,
        boundaryAnchorOffset,
      };
      setActiveScrollGate(gate);
      onLoadMessageEvents?.(match.targetIds);
      return gate;
    },
    [onLoadMessageEvents, setActiveScrollGate],
  );

  /**
   * 计算当前自动定位模式的目标滚动偏移：
   * - `bottom`：容器真实最大偏移 `maxOffset`；
   * - `reply-start`：先同步跑道高度，再对齐到目标最后消息锚点 `[data-chat-reply-anchor]` 顶边；
   *   目标行已挂载但锚点暂未渲染时保持当前位置，严禁回退到外层用户气泡顶边；
   * - `last-start`：`min(lastStart, maxOffset)`，短消息自然完整贴底、长消息停在开头；
   *   若目标消息尚未挂载进入虚拟窗口则返回 `null`，由调用方先通过 `scrollToIndex` 挂载。
   */
  const getPinnedTargetOffset = useCallback(
    (element: HTMLElement): number | null => {
      const mode = pinModeRef.current;
      if (mode === AutoScrollMode.Free) return null;

      if (mode === AutoScrollMode.Bottom) return getMaxScrollOffset(element);

      if (mode === AutoScrollMode.ReplyStart) {
        const anchor = pinnedReplyAnchorRef.current;
        if (!anchor) return null;
        if (anchor.pinStrategy === "card-visible") {
          const rowEl = findRowElement(
            messageListRef.current,
            anchor.messageId,
          );
          const anchorEl = findReplyAnchorElement(
            messageListRef.current,
            anchor,
          );
          if (rowEl && anchorEl) {
            const viewportRect = element.getBoundingClientRect();
            const rowRect = rowEl.getBoundingClientRect();
            const anchorRect = anchorEl.getBoundingClientRect();
            if (
              viewportRect.height > 0 &&
              rowRect.height > 0 &&
              anchorRect.height > 0
            ) {
              // 待办卡片已完整处于当前视口内时不移动滚动条，同时保留上方用户消息与上下文。
              if (
                anchorRect.top >= viewportRect.top &&
                anchorRect.bottom <= viewportRect.bottom
              ) {
                return element.scrollTop;
              }
              const { topPadding } = getScrollContentPaddings(element);
              const turnStartOffset = Math.max(
                0,
                element.scrollTop + (rowRect.top - viewportRect.top) - topPadding,
              );
              // 自动定位严禁越过本轮行首 turnStartOffset 把用户消息顶出视口顶边
              return Math.min(turnStartOffset, getMaxScrollOffset(element));
            }
            const targetIndex = itemsRef.current.findIndex(
              (item) => item.id === anchor.messageId,
            );
            const targetVirtual =
              targetIndex >= 0
                ? virtualItemsRef.current.find(
                    (entry) => entry.index === targetIndex,
                  )
                : undefined;
            if (targetVirtual && Number.isFinite(targetVirtual.start)) {
              return Math.min(
                toFinitePixels(targetVirtual.start),
                getMaxScrollOffset(element),
              );
            }
            return getMaxScrollOffset(element);
          }
          if (rowEl) {
            return element.scrollTop;
          }
          return null;
        }
        const syncedOffset = syncActiveRunway(element);
        if (syncedOffset !== null) {
          return Math.min(syncedOffset, getMaxScrollOffset(element));
        }
        // 目标行已挂载但锚点暂未就绪时保持当前偏移，绝不反向拉回用户气泡顶部。
        if (findRowElement(messageListRef.current, anchor.messageId)) {
          return element.scrollTop;
        }
        return null;
      }

      const maxOffset = getMaxScrollOffset(element);
      const currentItems = itemsRef.current;
      const lastIndex = currentItems.length - 1;
      const lastItem = lastIndex >= 0 ? currentItems[lastIndex] : undefined;
      if (!lastItem) return 0;

      // 优先读取真实 DOM 几何：自动包含顶部 padding 与「加载更早消息」占位高度，
      // 扣除容器顶内边距使消息顶部保持自然的阅读呼吸边距。
      const row = findRowElement(messageListRef.current, lastItem.id);
      if (row) {
        const viewportRect = element.getBoundingClientRect();
        const rowRect = row.getBoundingClientRect();
        if (viewportRect.height > 0 && rowRect.height > 0) {
          const { topPadding } = getScrollContentPaddings(element);
          const domStart = Math.max(
            0,
            element.scrollTop + (rowRect.top - viewportRect.top) - topPadding,
          );
          return Math.min(domStart, maxOffset);
        }
      }

      const lastVirtual = virtualItemsRef.current.find(
        (entry) => entry.index === lastIndex,
      );
      if (!lastVirtual || !Number.isFinite(lastVirtual.start)) {
        return null;
      }
      return Math.min(toFinitePixels(lastVirtual.start), maxOffset);
    },
    [syncActiveRunway],
  );

  /**
   * 精确对齐到当前自动定位目标（最后一条消息起点、最后回复锚点顶边或最底端）。
   */
  const alignToPinTarget = useCallback(
    (options?: { force?: boolean }) => {
      const viewport = scrollViewportRef.current;
      if (!viewport || pinModeRef.current === AutoScrollMode.Free) return;

      // 单飞：自动定位有初始挂载、新消息追加、最后消息锚点、回底按钮、ResizeObserver settle、
      // 滚动看门狗多个入口，并发进来会互相改写 scrollTop，同一时刻只允许一条收敛链。
      if (pinLockRef.current && !options?.force) return;

      // 抢占式调用（用户点回底、新消息追加或最后消息出现）递增代号，旧链的后续帧全部失效。
      pinGenerationRef.current += 1;
      const generation = pinGenerationRef.current;
      pinLockRef.current = true;
      if (pinLockTimerRef.current !== undefined) {
        window.clearTimeout(pinLockTimerRef.current);
        pinLockTimerRef.current = undefined;
      }

      const finish = () => {
        if (generation !== pinGenerationRef.current) return;
        pinLockRef.current = false;
        if (pinLockTimerRef.current !== undefined) {
          window.clearTimeout(pinLockTimerRef.current);
          pinLockTimerRef.current = undefined;
        }
      };

      // rAF 在隐藏标签页会停摆，收敛链可能永远拿不到下一帧，用硬超时释放锁。
      pinLockTimerRef.current = window.setTimeout(finish, PIN_LOCK_TIMEOUT_MS);

      const resolveMountTargetIndex = (): number => {
        if (
          pinModeRef.current === AutoScrollMode.ReplyStart &&
          pinnedReplyAnchorRef.current
        ) {
          return itemsRef.current.findIndex(
            (item) => item.id === pinnedReplyAnchorRef.current?.messageId,
          );
        }
        return itemsRef.current.length - 1;
      };

      const maxRetries =
        pinModeRef.current === AutoScrollMode.ReplyStart
          ? NAVIGATE_RETRY_LIMIT
          : PIN_RETRY_FRAMES;

      const alignOnce = (): boolean => {
        const element = scrollViewportRef.current;
        if (!element || pinModeRef.current === AutoScrollMode.Free) return true;
        const target = getPinnedTargetOffset(element);
        if (target === null) {
          const targetIndex = resolveMountTargetIndex();
          if (targetIndex < 0) return true;
          virtualizer.scrollToIndex(targetIndex, {
            align: "start",
            behavior: "auto",
          });
          return false;
        }
        if (Math.abs(element.scrollTop - target) <= 1) return true;
        writeScrollOffset(target);
        return false;
      };

      if (alignOnce()) {
        finish();
        return;
      }

      // 行高可能在随后几帧继续回流或跨虚拟窗口挂载，在有限帧内收敛，一旦落定立即停止。
      let attempts = 0;
      const converge = () => {
        if (generation !== pinGenerationRef.current) return;
        const element = scrollViewportRef.current;
        if (
          !element ||
          pinModeRef.current === AutoScrollMode.Free ||
          attempts >= maxRetries
        ) {
          finish();
          return;
        }
        attempts += 1;
        if (alignOnce()) {
          finish();
          return;
        }
        window.requestAnimationFrame(converge);
      };
      window.requestAnimationFrame(converge);
    },
    [getPinnedTargetOffset, virtualizer, writeScrollOffset],
  );

  // 虚拟器更新 listHeight 的同一提交帧同步更新跑道高度，消除与 ResizeObserver 的 1 帧相位差抖动。
  useLayoutEffect(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport || activeRunwayAnchorRef.current === null) return;
    syncActiveRunway(viewport);
  }, [listHeight, syncActiveRunway]);

  // 真实会话代次切换时（不含新草稿转正），同步归零跑道、清除未读圆点与锚点记录。
  useLayoutEffect(() => {
    if (sessionGeneration === prevSessionGenerationRef.current) return;
    prevSessionGenerationRef.current = sessionGeneration;
    clearRunway();
    pinnedReplyAnchorRef.current = null;
    anchoredReplyKeysRef.current.clear();
    setUnreadFinalReply(false);
    pinModeRef.current = AutoScrollMode.LastStart;
    initialScrollCompletedRef.current = false;
  }, [clearRunway, sessionGeneration, setUnreadFinalReply]);

  // 处于 `reply-start` 时用户手动展开/收起折叠块：礼让滚动写入权切入 `free`，保留跑道不塌陷。
  useLayoutEffect(() => {
    if (userDisclosureEpoch === prevDisclosureEpochRef.current) return;
    prevDisclosureEpochRef.current = userDisclosureEpoch;
    if (pinModeRef.current === AutoScrollMode.ReplyStart) {
      pinModeRef.current = AutoScrollMode.Free;
      if (correctionTimerRef.current !== undefined) {
        window.clearTimeout(correctionTimerRef.current);
        correctionTimerRef.current = undefined;
      }
    }
  }, [userDisclosureEpoch]);

  useLayoutEffect(() => {
    const previousLastId = lastItemIdRef.current;
    const lastItem = items[items.length - 1];
    const nextLastId = lastItem?.id;

    itemsRef.current = items;
    if (items.length === 0) {
      dismissedUnloadedIdsRef.current.clear();
      pendingResumeDeltaRef.current = 0;
      lastItemIdRef.current = undefined;
      clearRunway();
      pinnedReplyAnchorRef.current = null;
      anchoredReplyKeysRef.current.clear();
      setUnreadFinalReply(false);
      setActiveScrollGate(null);
      return;
    }

    lastItemIdRef.current = nextLastId;

    // 末尾追加新消息（前插历史不会改变末尾 ID）：清除上一轮跑道并定位到新消息开头。
    if (
      initialScrollCompletedRef.current &&
      nextLastId !== undefined &&
      previousLastId !== undefined &&
      nextLastId !== previousLastId &&
      (pinModeRef.current !== AutoScrollMode.Free ||
        atBottomRef.current ||
        lastItem?.loading === true)
    ) {
      clearRunway();
      pinnedReplyAnchorRef.current = null;
      setUnreadFinalReply(false);
      pinModeRef.current = AutoScrollMode.LastStart;
      alignToPinTarget({ force: true });
    }
  }, [alignToPinTarget, clearRunway, items, setActiveScrollGate, setUnreadFinalReply]);

  // 本轮实时对话出现最后消息锚点时：近距离/跟随态置顶并同步撑开跑道，远距离深翻历史免打扰并点亮未读圆点。
  useLayoutEffect(() => {
    if (!tailReplyAnchor) {
      // 新一轮回合启动（含挂尾排队消息原位转正为 PENDING）时，释放上一轮跑道并移交定位。
      if (isExecutingRef.current && activeRunwayAnchorRef.current !== null) {
        clearRunway();
        pinnedReplyAnchorRef.current = null;
        setUnreadFinalReply(false);
        if (pinModeRef.current === AutoScrollMode.ReplyStart) {
          pinModeRef.current = AutoScrollMode.LastStart;
          alignToPinTarget({ force: true });
        }
      }
      return;
    }

    if (anchoredReplyKeysRef.current.has(tailReplyAnchor.anchorKey)) {
      return;
    }
    anchoredReplyKeysRef.current.add(tailReplyAnchor.anchorKey);

    const viewport = scrollViewportRef.current;
    if (!viewport) return;

    const withinActiveGesture =
      pinModeRef.current === AutoScrollMode.Free &&
      performance.now() - lastUserGestureAtRef.current < USER_GESTURE_WINDOW_MS;

    const isFollowing = pinModeRef.current !== AutoScrollMode.Free;
    const distanceFromBottom =
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    const withinDisturbFreeDistance =
      viewport.clientHeight > 0 &&
      distanceFromBottom <=
        viewport.clientHeight * DISTURB_FREE_VIEWPORT_MULTIPLIER;

    let targetRowVisible = false;
    const targetRow = findRowElement(
      messageListRef.current,
      tailReplyAnchor.messageId,
    );
    if (targetRow) {
      const viewportRect = viewport.getBoundingClientRect();
      const rowRect = targetRow.getBoundingClientRect();
      targetRowVisible =
        viewportRect.height > 0 &&
        rowRect.height > 0 &&
        rowRect.bottom > viewportRect.top &&
        rowRect.top < viewportRect.bottom;
    }

    const shouldAutoPin =
      !withinActiveGesture &&
      (isFollowing || targetRowVisible || withinDisturbFreeDistance);

    const isCardVisibleOnly = tailReplyAnchor.pinStrategy === "card-visible";

    if (!shouldAutoPin) {
      // 仅已完成的最终回复点亮回底按钮未读圆点；执行期待办卡片已由底部贴片独立承载定位入口。
      if (!isCardVisibleOnly) {
        setUnreadFinalReply(true);
      }
      return;
    }

    setUnreadFinalReply(false);
    allowScrollPastTurnTopRef.current = false;
    pinModeRef.current = AutoScrollMode.ReplyStart;
    pinnedReplyAnchorRef.current = tailReplyAnchor;
    if (isCardVisibleOnly) {
      clearRunway();
    } else {
      activeRunwayAnchorRef.current = tailReplyAnchor;
    }
    alignToPinTarget({ force: true });

    // 极端场景：本轮中间包含超一屏大图表，锚定用户消息顶边后最终回复仍完全落在视口底边外时，点亮未读圆点提示下方有完成回复。
    if (!isCardVisibleOnly && targetRow) {
      const anchorEl = findReplyAnchorElement(
        messageListRef.current,
        tailReplyAnchor,
      );
      if (anchorEl) {
        const vpRect = viewport.getBoundingClientRect();
        const rowRect = targetRow.getBoundingClientRect();
        const anchorRect = anchorEl.getBoundingClientRect();
        const { topPadding } = getScrollContentPaddings(viewport);
        if (
          vpRect.height > 0 &&
          rowRect.height > 0 &&
          anchorRect.height > 0 &&
          anchorRect.top - rowRect.top + topPadding >= viewport.clientHeight
        ) {
          setUnreadFinalReply(true);
        }
      }
    }
  }, [alignToPinTarget, clearRunway, setUnreadFinalReply, tailReplyAnchor]);

  useLayoutEffect(() => {
    isExecutingRef.current = isExecuting;
    // 流式刚结束时按当前定位模式收口一次：
    // - `reply-start` / `last-start` 且消息超过一屏时，当前已停在锚点开头，alignOnce 会跳过写入；
    // - `last-start` 且消息不足一屏、或用户显式 `bottom` 时，补齐末尾测量差额。
    if (!isExecuting && pinModeRef.current !== AutoScrollMode.Free) {
      alignToPinTarget();
    }
  }, [alignToPinTarget, isExecuting]);

  useLayoutEffect(() => {
    if (items.length === 0 || initialScrollCompletedRef.current) return;
    pinModeRef.current = AutoScrollMode.LastStart;
    alignToPinTarget();
    initialScrollCompletedRef.current = true;
    const viewport = scrollViewportRef.current;
    const initialAtBottom = viewport
      ? viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <=
        AT_BOTTOM_EPSILON
      : true;
    atBottomRef.current = initialAtBottom;
    setIsAtBottom(initialAtBottom);
  }, [alignToPinTarget, items.length]);

  /**
   * 外部移动的纠正入口（滚动看门狗）。
   *
   * 只处理「仍处于自动定位模式 + 非用户手势」的位移；命中节流窗口时**不丢弃**，
   * 安排一次尾随重试，否则连续打字这类紧凑节奏下纠正会被永久跳过。
   */
  const reconcilePin = useCallback(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;
    if (isExecutingRef.current) return;
    if (pinModeRef.current === AutoScrollMode.Free) return;
    if (
      performance.now() - lastUserGestureAtRef.current <
      USER_GESTURE_WINDOW_MS
    ) {
      return;
    }
    const target = getPinnedTargetOffset(viewport);
    if (target !== null && Math.abs(viewport.scrollTop - target) <= 1) return;

    const wait =
      lastPinCorrectionAtRef.current +
      PIN_CORRECTION_INTERVAL_MS -
      performance.now();
    if (wait > 0) {
      // 尾随重试只允许有限次：内容持续长高时，无限续期会让纠正永远挂在定时器上。
      if (
        correctionTimerRef.current === undefined &&
        pinRetryCountRef.current < PIN_MAX_RETRIES
      ) {
        pinRetryCountRef.current += 1;
        correctionTimerRef.current = window.setTimeout(() => {
          correctionTimerRef.current = undefined;
          reconcilePin();
        }, wait);
      }
      return;
    }

    pinRetryCountRef.current = 0;
    lastPinCorrectionAtRef.current = performance.now();
    alignToPinTarget();
  }, [alignToPinTarget, getPinnedTargetOffset]);

  /**
   * 视口高度变化或外部位移后的即时对齐。
   *
   * 输入框长高会让列表视口变矮：
   * - `bottom` 或短消息 `last-start`：目标为最新 `maxOffset`，立即补齐避免裁切底部；
   * - 长消息 `last-start`：目标仍为 `lastStart`，保持消息开头不被推走。
   */
  const pinAfterViewportResize = useCallback(() => {
    const element = scrollViewportRef.current;
    if (!element) return;
    if (activeRunwayAnchorRef.current !== null) {
      syncActiveRunway(element);
    }
    if (pinModeRef.current === AutoScrollMode.Free) return;
    const target = getPinnedTargetOffset(element);
    if (target === null || Math.abs(element.scrollTop - target) <= 1) return;
    writeScrollOffset(target);
  }, [getPinnedTargetOffset, syncActiveRunway, writeScrollOffset]);

  // 滚轮事件拦截：触及未加载消息边界时先拦截超限滚动并展示对应方向加载态。
  useEffect(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;

    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY === 0 || !isRevealedRef.current) return;
      const element = scrollViewportRef.current;
      if (!element) return;

      const direction: ScrollGateDirection = event.deltaY < 0 ? "up" : "down";
      scrollDirectionRef.current = direction;
      userScrolledRef.current = true;
      lastUserGestureAtRef.current = performance.now();
      pinModeRef.current = AutoScrollMode.Free;
      if (isNavigatingRef.current) return;

      const activeGate = scrollGateRef.current;
      if (activeGate && activeGate.direction !== direction) {
        pendingResumeDeltaRef.current = 0;
        setActiveScrollGate(null);
      }

      const nextScrollTop = element.scrollTop + event.deltaY;
      const gate =
        scrollGateRef.current?.direction === direction
          ? scrollGateRef.current
          : activateUnloadedGate(
              direction,
              element.scrollTop,
              element.clientHeight,
              Math.max(0, nextScrollTop),
            );

      if (!gate) return;
      const boundary = getEffectiveGateBoundary(gate);
      const exceedsBoundary =
        direction === "up"
          ? nextScrollTop < boundary
          : nextScrollTop > boundary;

      if (exceedsBoundary) {
        event.preventDefault();
        pendingResumeDeltaRef.current += Math.abs(nextScrollTop - boundary);
        gate.anchorOffset = gate.boundaryAnchorOffset;
        if (Math.abs(element.scrollTop - boundary) > 1) {
          writeScrollOffset(boundary);
        }
      }
    };

    viewport.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      viewport.removeEventListener("wheel", handleWheel);
    };
  }, [
    activateUnloadedGate,
    getEffectiveGateBoundary,
    setActiveScrollGate,
    writeScrollOffset,
  ]);

  // 滚动事件合并到一帧，避免每像素都触发状态更新。
  useEffect(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;

    const handleScroll = () => {
      const element = scrollViewportRef.current;
      if (!element) return;

      // 浏览器在输入框长高后可能按「旧视口的底部」改写 scrollTop（不经过任何 JS 写入 API），
      // 这类位移不触发 ResizeObserver，只能靠滚动事件兜住。等待 reconcilePin 的
      // 500ms 节流窗口再纠正，会让列表先被压住半秒再弹回，看起来就是打字时上下抽搐；
      // 所以在同一次滚动事件内立即贴底，浏览器通常不会为中间位置合成一帧。
      if (
        pinModeRef.current !== AutoScrollMode.Free &&
        !isExecutingRef.current &&
        performance.now() - lastUserGestureAtRef.current >
          USER_GESTURE_WINDOW_MS
      ) {
        pinAfterViewportResize();
      }

      if (
        programmaticTargetOffsetRef.current !== null &&
        Math.abs(element.scrollTop - programmaticTargetOffsetRef.current) <= 2
      ) {
        programmaticTargetOffsetRef.current = null;
        lastScrollTopRef.current = element.scrollTop;
      } else if (
        isRevealedRef.current &&
        pinModeRef.current === AutoScrollMode.Free &&
        !isNavigatingRef.current
      ) {
        const delta = element.scrollTop - lastScrollTopRef.current;
        lastScrollTopRef.current = element.scrollTop;
        const direction: ScrollGateDirection | null =
          delta < -0.5
            ? "up"
            : delta > 0.5
              ? "down"
              : scrollDirectionRef.current;
        if (direction) {
          scrollDirectionRef.current = direction;
          const existingGate = scrollGateRef.current;
          if (
            existingGate &&
            existingGate.direction !== direction &&
            Math.abs(delta) > 1
          ) {
            pendingResumeDeltaRef.current = 0;
            setActiveScrollGate(null);
          } else {
            const gate =
              existingGate ??
              activateUnloadedGate(
                direction,
                element.scrollTop,
                element.clientHeight,
              );
            if (gate) {
              const boundary = getEffectiveGateBoundary(gate);
              if (direction === "up" && element.scrollTop < boundary - 1) {
                pendingResumeDeltaRef.current += boundary - element.scrollTop;
                writeScrollOffset(boundary);
              } else if (
                direction === "down" &&
                element.scrollTop > boundary + 1
              ) {
                pendingResumeDeltaRef.current += element.scrollTop - boundary;
                writeScrollOffset(boundary);
              }
            }
          }
        }
      } else {
        lastScrollTopRef.current = element.scrollTop;
      }

      if (scrollFrameRef.current !== undefined) return;
      scrollFrameRef.current = window.requestAnimationFrame(() => {
        scrollFrameRef.current = undefined;
        syncAtBottom();
        // 兜住剩余的外部位移（例如用户手势窗口内的调整）。
        reconcilePin();
      });
    };

    viewport.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      viewport.removeEventListener("scroll", handleScroll);
      if (scrollFrameRef.current !== undefined) {
        window.cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = undefined;
      }
      if (correctionTimerRef.current !== undefined) {
        window.clearTimeout(correctionTimerRef.current);
        correctionTimerRef.current = undefined;
      }
    };
  }, [
    activateUnloadedGate,
    getEffectiveGateBoundary,
    pinAfterViewportResize,
    reconcilePin,
    setActiveScrollGate,
    syncAtBottom,
    writeScrollOffset,
  ]);

  // 仅响应真实用户滚动手势（滚轮、触屏位移滑动、原生滚动条槽位点击、非控件导航键），
  // 避免回合内点击计划审批、提问选项、折叠按钮或复制文本误触发 `free` 态。
  useEffect(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;

    const markUserScroll = () => {
      userScrolledRef.current = true;
      lastUserGestureAtRef.current = performance.now();
      pinModeRef.current = AutoScrollMode.Free;
      if (correctionTimerRef.current !== undefined) {
        window.clearTimeout(correctionTimerRef.current);
        correctionTimerRef.current = undefined;
      }
    };

    const handleWheelGesture = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      markUserScroll();
    };

    const handleTouchStart = (event: TouchEvent) => {
      touchStartYRef.current = event.touches[0]?.clientY ?? null;
    };

    const handleTouchMove = (event: TouchEvent) => {
      const startY = touchStartYRef.current;
      const currentY = event.touches[0]?.clientY;
      if (startY === null || currentY === undefined) return;
      if (Math.abs(currentY - startY) > TOUCH_SCROLL_THRESHOLD_PX) {
        markUserScroll();
      }
    };

    const handleTouchEnd = () => {
      touchStartYRef.current = null;
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target !== viewport) return;
      // 仅点击落在容器自身原生滚动条槽位内才判定为拖动滚动条。
      const clickedScrollbar =
        event.offsetX >= viewport.clientWidth ||
        event.offsetY >= viewport.clientHeight;
      if (clickedScrollbar) {
        markUserScroll();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!SCROLL_NAVIGATION_KEYS.has(event.key)) return;
      if (isInteractiveKeyTarget(event.target)) return;
      markUserScroll();
    };

    viewport.addEventListener("wheel", handleWheelGesture, { passive: true });
    viewport.addEventListener("touchstart", handleTouchStart, { passive: true });
    viewport.addEventListener("touchmove", handleTouchMove, { passive: true });
    viewport.addEventListener("touchend", handleTouchEnd, { passive: true });
    viewport.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    viewport.addEventListener("pointerdown", handlePointerDown);
    viewport.addEventListener("keydown", handleKeyDown);
    return () => {
      viewport.removeEventListener("wheel", handleWheelGesture);
      viewport.removeEventListener("touchstart", handleTouchStart);
      viewport.removeEventListener("touchmove", handleTouchMove);
      viewport.removeEventListener("touchend", handleTouchEnd);
      viewport.removeEventListener("touchcancel", handleTouchEnd);
      viewport.removeEventListener("pointerdown", handlePointerDown);
      viewport.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // 内容测量收敛、图片回流或 composer 出现都会改变视口高度/内容高度，
  // 这些变化不一定会触发滚动事件，需要独立重算跑道与底部状态。
  useEffect(() => {
    const viewport = scrollViewportRef.current;
    const messageList = messageListRef.current;
    if (!viewport || !messageList || typeof ResizeObserver === "undefined") {
      return;
    }

    // 视口高度变化（输入框长高、窗口缩放）与内容高度变化要分开处理：
    // 前者同帧重算跑道并贴齐，后者同帧补偿跑道并在流式/settle 时按模式处理。
    let lastViewportHeight = viewport.clientHeight;
    let settleTimer: number | undefined;
    const observer = new ResizeObserver((entries) => {
      const viewportEntry = entries.find((entry) => entry.target === viewport);
      const nextViewportHeight =
        viewportEntry?.contentRect.height ?? viewport.clientHeight;
      const viewportHeightChanged =
        Math.abs(nextViewportHeight - lastViewportHeight) >= 1;
      lastViewportHeight = nextViewportHeight;

      if (viewportHeightChanged) {
        pinAfterViewportResize();
      } else {
        if (activeRunwayAnchorRef.current !== null) {
          syncActiveRunway(viewport);
        }
        if (isExecutingRef.current && pinModeRef.current !== AutoScrollMode.Free) {
          // 流式输出期间合并到单帧推进：
          // - `last-start` / `reply-start`：不足一屏时平滑推进，超出一屏即停止，绝不拉到底部；
          // - `bottom`：仅在用户显式点击「回到底部」后继续跟底。
          if (streamingAlignFrameRef.current === undefined) {
            streamingAlignFrameRef.current = window.requestAnimationFrame(() => {
              streamingAlignFrameRef.current = undefined;
              const element = scrollViewportRef.current;
              if (!element || pinModeRef.current === AutoScrollMode.Free) return;
              const target = getPinnedTargetOffset(element);
              if (target === null) return;
              if (element.scrollTop < target - 1) {
                writeScrollOffset(target);
              }
            });
          }
        }
      }
      syncAtBottom();

      // 尺寸停稳后按自动定位模式决定是否重新对齐：
      if (settleTimer !== undefined) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        settleTimer = undefined;
        if (pinModeRef.current === AutoScrollMode.Free) return;
        if (isExecutingRef.current) return;
        // 已经在收敛的定位链会把位置写到位，这里再插一次只会和它互相改写。
        if (pinLockRef.current) return;
        const element = scrollViewportRef.current;
        if (!element) return;
        const target = getPinnedTargetOffset(element);
        if (target === null || Math.abs(element.scrollTop - target) > 1) {
          alignToPinTarget();
        }
      }, SETTLE_QUIET_MS);
    });
    observer.observe(viewport);
    observer.observe(messageList);
    return () => {
      observer.disconnect();
      if (settleTimer !== undefined) window.clearTimeout(settleTimer);
      if (streamingAlignFrameRef.current !== undefined) {
        window.cancelAnimationFrame(streamingAlignFrameRef.current);
        streamingAlignFrameRef.current = undefined;
      }
    };
  }, [
    alignToPinTarget,
    getPinnedTargetOffset,
    pinAfterViewportResize,
    syncActiveRunway,
    syncAtBottom,
    writeScrollOffset,
  ]);

  // settle（连续若干帧总高不变）后写入估算中位数，只写一次，避免运行期反复改估算造成跳动。
  // 同一个收敛点也决定「首屏可以展示」：总高稳定说明测量已经落定，此时再显示列表，
  // 用户不会看到「先落在半成品位置、随后被内容加载顶开」的连续跳动。
  useEffect(() => {
    if (isRevealedRef.current || items.length === 0) return;

    let frameId: number | undefined;
    let stableFrames = 0;
    let previousTotal = -1;
    let previousOffset = -1;
    let elapsedFrames = 0;

    const sample = () => {
      elapsedFrames += 1;
      const total = toFinitePixels(virtualizer.getTotalSize());
      if (total > 0 && total === previousTotal) {
        stableFrames += 1;
      } else {
        previousTotal = total;
        stableFrames = 0;
      }

      const viewport = scrollViewportRef.current;
      const offset = viewport?.scrollTop ?? 0;
      const target = viewport ? getPinnedTargetOffset(viewport) : null;
      const alignedToTarget =
        pinModeRef.current === AutoScrollMode.Free ||
        (target !== null && Math.abs(offset - target) <= 2);
      const offsetStable = Math.abs(offset - previousOffset) <= 1;
      previousOffset = offset;

      // 仅「总高稳定」不够：首屏常出现短暂停顿后内容才到达。
      // 还必须满足：挂载窗口内没有待加载的行、已对齐到目标锚点、位置不再变化，
      // 三者同时成立才认为「揭示后不会再有可见跳动」。
      const hasPendingRows = virtualizer
        .getVirtualItems()
        .some((item) => itemsRef.current[item.index]?.loaded === false);
      const settled =
        stableFrames >= SETTLE_STABLE_FRAMES &&
        !hasPendingRows &&
        alignedToTarget &&
        offsetStable &&
        elapsedFrames >= LIST_REVEAL_MIN_FRAMES;

      if (settled) {
        revealList();
        return;
      }

      if (elapsedFrames >= SETTLE_MAX_FRAMES) {
        revealList();
        return;
      }
      frameId = window.requestAnimationFrame(sample);
    };

    frameId = window.requestAnimationFrame(sample);
    return () => {
      if (frameId !== undefined) window.cancelAnimationFrame(frameId);
    };
  }, [getPinnedTargetOffset, items, revealList, virtualizer]);

  // 向上分页加载期间启用顶部加载门禁，避免未加载占位全部到达前直接滚穿到顶部。
  useLayoutEffect(() => {
    const viewport = scrollViewportRef.current;
    if (
      !viewport ||
      !isRevealedRef.current ||
      pinModeRef.current !== AutoScrollMode.Free
    )
      return;

    if (hasOlderMessages && isLoadingOlder) {
      if (scrollGateRef.current) return;
      const firstVisible = virtualItemsRef.current.find(
        (item) => item.end > viewport.scrollTop,
      );
      const anchorItem = firstVisible
        ? itemsRef.current[firstVisible.index]
        : undefined;
      if (!firstVisible || !anchorItem) return;
      setActiveScrollGate({
        kind: "older",
        direction: "up",
        boundaryScrollTop: viewport.scrollTop,
        anchorId: anchorItem.id,
        anchorOffset: firstVisible.start - viewport.scrollTop,
        boundaryAnchorOffset: firstVisible.start - viewport.scrollTop,
      });
    }
  }, [hasOlderMessages, isLoadingOlder, setActiveScrollGate]);

  // 检测滚动加载门禁是否完成；完成后锁定锚点并应用有界的恢复滚动。
  useLayoutEffect(() => {
    if (!scrollGateState) return;
    if (scrollGateState.kind === "older") {
      if (isLoadingOlder) return;
    } else {
      const stillLoading = scrollGateState.targetIds.some((id) => {
        const item = items.find((entry) => entry.id === id);
        return isUnloadedHistoryItem(item);
      });
      if (stillLoading) return;
    }

    const viewport = scrollViewportRef.current;
    const resumeDelta = viewport
      ? clampResumeScrollDelta(
          pendingResumeDeltaRef.current,
          viewport.clientHeight,
        )
      : 0;
    pendingGateRestoreRef.current = {
      anchorId: scrollGateState.anchorId,
      anchorOffset: scrollGateState.anchorOffset,
      direction: scrollGateState.direction,
      resumeDelta,
      resumeApplied: false,
    };
    pendingResumeDeltaRef.current = 0;
    setActiveScrollGate(null);
  }, [items, isLoadingOlder, scrollGateState, setActiveScrollGate]);

  // 门禁解除后在布局测量稳定窗口内恢复锚点位置并继续执行被拦截的平滑步进。
  useLayoutEffect(() => {
    const pending = pendingGateRestoreRef.current;
    const viewport = scrollViewportRef.current;
    const messageList = messageListRef.current;
    if (!pending || !viewport || !messageList) return;

    let frame = 0;
    const restore = () => {
      const element = scrollViewportRef.current;
      const list = messageListRef.current;
      if (!element || !list) return;
      const row = Array.from(list.children).find(
        (node): node is HTMLElement =>
          node instanceof HTMLElement &&
          node.dataset.messageId === pending.anchorId,
      );
      const rowRect = row?.getBoundingClientRect();
      const viewportRect = element.getBoundingClientRect();
      const hasDomGeometry =
        Boolean(rowRect) && viewportRect.height > 0 && (rowRect?.height ?? 0) > 0;
      let nextOffset: number | undefined;
      if (rowRect && hasDomGeometry) {
        const currentOffset = rowRect.top - viewportRect.top;
        nextOffset = element.scrollTop + (currentOffset - pending.anchorOffset);
      } else {
        const anchorIndex = itemsRef.current.findIndex(
          (item) => item.id === pending.anchorId,
        );
        const anchorVirtual =
          anchorIndex >= 0
            ? virtualItemsRef.current.find(
                (item) => item.index === anchorIndex,
              )
            : undefined;
        if (anchorVirtual) {
          nextOffset = anchorVirtual.start - pending.anchorOffset;
        }
      }
      if (nextOffset === undefined) return;
      if (!pending.resumeApplied && pending.resumeDelta > 0) {
        pending.resumeApplied = true;
        const delta =
          pending.direction === "up"
            ? -pending.resumeDelta
            : pending.resumeDelta;
        nextOffset += delta;
        pending.anchorOffset -= delta;
      }
      const clamped = Math.min(
        Math.max(0, nextOffset),
        getMaxScrollOffset(element),
      );
      if (Math.abs(element.scrollTop - clamped) > 1) {
        writeScrollOffset(clamped);
      }
    };

    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(restore);
          });
    observer?.observe(messageList);
    restore();
    frame = requestAnimationFrame(restore);
    const timeout = window.setTimeout(() => {
      restore();
      observer?.disconnect();
      pendingGateRestoreRef.current = null;
    }, 220);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      observer?.disconnect();
    };
  }, [items, scrollGateState, writeScrollOffset]);

  // 超时兜底：避免请求异常或挂起时永久锁定滚动。
  useEffect(() => {
    if (!scrollGateState) return;
    const timer = window.setTimeout(() => {
      if (scrollGateState.kind === "unloaded") {
        for (const id of scrollGateState.targetIds) {
          dismissedUnloadedIdsRef.current.add(id);
        }
      }
      pendingResumeDeltaRef.current = 0;
      setActiveScrollGate(null);
    }, SCROLL_GATE_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [scrollGateState, setActiveScrollGate]);

  useEffect(() => {
    if (
      !initialScrollCompletedRef.current ||
      firstVisibleIndex === undefined ||
      firstVisibleIndex > LOAD_OLDER_THRESHOLD ||
      !hasOlderMessages ||
      isLoadingOlder
    ) {
      return;
    }

    // 冷却期未结束时安排一次重试，避免用户停留在顶部却不再触发。
    const wait =
      lastLoadOlderAtRef.current + LOAD_OLDER_COOLDOWN_MS - Date.now();
    if (wait > 0) {
      const timer = window.setTimeout(
        () => setCooldownRetry((value) => value + 1),
        wait,
      );
      return () => window.clearTimeout(timer);
    }

    lastLoadOlderAtRef.current = Date.now();
    onLoadOlderMessages?.();
  }, [
    cooldownRetry,
    firstVisibleIndex,
    hasOlderMessages,
    isLoadingOlder,
    onLoadOlderMessages,
  ]);

  useEffect(
    () => () => {
      if (secondNavigationFrameRef.current !== undefined) {
        window.cancelAnimationFrame(secondNavigationFrameRef.current);
      }
      if (streamingAlignFrameRef.current !== undefined) {
        window.cancelAnimationFrame(streamingAlignFrameRef.current);
      }
      if (pinLockTimerRef.current !== undefined) {
        window.clearTimeout(pinLockTimerRef.current);
        pinLockTimerRef.current = undefined;
      }
      if (atBottomTimerRef.current !== undefined) {
        window.clearTimeout(atBottomTimerRef.current);
        atBottomTimerRef.current = undefined;
      }
      pendingAtBottomRef.current = null;
      pinGenerationRef.current += 1;
      pinLockRef.current = false;
    },
    [],
  );

  const handleScrollToBottom = useCallback(() => {
    // 清理可能激活的历史滚动门禁，防止 220ms 恢复定时器把跳转拉回旧锚点。
    pendingResumeDeltaRef.current = 0;
    pendingGateRestoreRef.current = null;
    setActiveScrollGate(null);

    if (hasUnreadFinalReplyRef.current && tailReplyAnchorRef.current) {
      setUnreadFinalReply(false);
      // 用户显式点击未读提示按钮：常规回合落在本轮起点同时展示问答，若中间图表超一屏则直达回复顶边。
      allowScrollPastTurnTopRef.current = true;
      pinModeRef.current = AutoScrollMode.ReplyStart;
      pinnedReplyAnchorRef.current = tailReplyAnchorRef.current;
      activeRunwayAnchorRef.current = tailReplyAnchorRef.current;
      alignToPinTarget({ force: true });
      return;
    }

    setUnreadFinalReply(false);
    onScrollToBottomClick?.();
    pinModeRef.current = AutoScrollMode.Bottom;
    // 用户显式回底优先于正在进行的收敛链，强制抢占一次。
    alignToPinTarget({ force: true });
  }, [
    alignToPinTarget,
    onScrollToBottomClick,
    setActiveScrollGate,
    setUnreadFinalReply,
  ]);

  const handleNavigate = useCallback(
    (messageId: string, index: number) => {
      const resolvedIndex =
        items[index]?.id === messageId
          ? index
          : items.findIndex((item) => item.id === messageId);
      if (resolvedIndex < 0) return;

      // 用户显式跳到某条消息，放弃自动定位意图与当前滚动门禁，避免把跳转拉回原地。
      pinModeRef.current = AutoScrollMode.Free;
      pendingResumeDeltaRef.current = 0;
      pendingGateRestoreRef.current = null;
      setActiveScrollGate(null);
      isNavigatingRef.current = true;

      // 目标行可能尚未挂载（未加载内容、也不在当前虚拟窗口内）。
      // `scrollToIndex` 的目标偏移会被列表总高实时夹取：点击瞬间若测量正在回落，
      // 位置会被夹到新的最大值，看起来「点了没反应」。因此按 DOM 校验真实落点并在
      // 后续帧重试，直到目标行真的进入视口顶部；行挂载后它的 IntersectionObserver
      // 才会触发按需加载。
      const scrollToTarget = (attempt: number) => {
        virtualizer.scrollToIndex(resolvedIndex, {
          align: "start",
          behavior: "auto",
        });

        if (attempt >= NAVIGATE_RETRY_LIMIT) {
          isNavigatingRef.current = false;
          return;
        }
        secondNavigationFrameRef.current = window.requestAnimationFrame(() => {
          secondNavigationFrameRef.current = undefined;
          const viewport = scrollViewportRef.current;
          // 用 dataset 比对而不是拼选择器：消息 ID 可能含特殊字符，jsdom 也没有 CSS.escape。
          const row = Array.from(messageListRef.current?.children ?? []).find(
            (element): element is HTMLElement =>
              element instanceof HTMLElement &&
              element.dataset.messageId === messageId,
          );
          if (!viewport || !row) {
            scrollToTarget(attempt + 1);
            return;
          }
          const offset =
            row.getBoundingClientRect().top -
            viewport.getBoundingClientRect().top;
          if (Math.abs(offset) > NAVIGATE_ALIGN_TOLERANCE) {
            scrollToTarget(attempt + 1);
            return;
          }
          isNavigatingRef.current = false;
        });
      };

      if (secondNavigationFrameRef.current !== undefined) {
        window.cancelAnimationFrame(secondNavigationFrameRef.current);
      }
      scrollToTarget(0);
    },
    [items, setActiveScrollGate, virtualizer],
  );

  // 响应外部一次性定位请求：复用带重试校验的 handleNavigate 将目标虚拟行滚入视口并挂载。
  const lastScrollRequestNonceRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (
      !scrollToMessageRequest ||
      scrollToMessageRequest.nonce === lastScrollRequestNonceRef.current
    ) {
      return;
    }
    lastScrollRequestNonceRef.current = scrollToMessageRequest.nonce;
    handleNavigate(scrollToMessageRequest.messageId, -1);
  }, [handleNavigate, scrollToMessageRequest]);

  return (
    <div
      className={cn(
        "relative flex size-full min-h-0 min-w-0 flex-col overflow-hidden",
        className,
      )}
      data-chat-container
    >
      <div
        ref={scrollViewportRef}
        aria-busy={isLoadingOlder || !isListReady}
        className={cn(
          "min-h-0 min-w-0 flex-1 overflow-y-auto",
          // 常驻预留滚动条槽位，避免内容从「不满一屏」变为「超过一屏」时宽度跳动。
          "[overscroll-behavior:contain] [scrollbar-gutter:stable]",
          // 虚拟列表的行由 transform 绝对定位，浏览器原生滚动锚定会按「内容变化」自行
          // 改写 scrollTop（不经过 JS），与虚拟器的补偿和贴底逻辑互相覆盖，必须关闭。
          "[overflow-anchor:none]",
        )}
      >
        <div
          data-chat-scroll
          className={cn(
            "min-w-0 p-4",
            contentClassName,
            // 首屏测量落定前隐藏真实内容（保留布局以便测量），由骨架占位。
            !isListReady && "invisible",
          )}
        >
          {hasOlderMessages && (
            // 常驻固定高度：避免加载指示出现/收起时把列表上下推移，文本提示统一由视口顶部浮层展示。
            <div
              aria-hidden="true"
              className="mx-auto flex h-9 w-full max-w-3xl items-center justify-center"
            />
          )}
          <div
            ref={messageListRef}
            data-chat-message-list
            className="relative mx-auto w-full max-w-3xl"
            style={{ height: `${listHeight}px` }}
          >
            {virtualItems.map((virtualItem) => {
              const item = items[virtualItem.index];
              if (!item) return null;

              // 非有限的 start 会让 `translateY(NaNpx)` 被浏览器丢弃，行全部叠到顶部，
              // 随后每帧都在「测量→改写位置」之间来回；用索引估算兜底保证位置确定。
              const start = Number.isFinite(virtualItem.start)
                ? toFinitePixels(virtualItem.start)
                : toFinitePixels(virtualItem.index * ESTIMATED_MESSAGE_HEIGHT);

              return (
                <div
                  key={virtualItem.key}
                  ref={virtualizer.measureElement}
                  data-index={virtualItem.index}
                  data-message-id={item.id}
                  className="absolute left-0 top-0 w-full"
                  style={{ transform: `translateY(${start}px)` }}
                >
                  {renderItem(item)}
                </div>
              );
            })}
          </div>
          {/* 动态尾部阅读跑道：位于虚拟列表容器外侧下方，不污染虚拟器行高测算，用于支撑最后消息置顶显示。 */}
          <div
            ref={runwayRef}
            aria-hidden="true"
            data-chat-scroll-runway
            className="pointer-events-none w-full shrink-0"
            style={{ height: "0px" }}
          />
        </div>
      </div>

      {!isListReady && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col justify-center overflow-hidden px-4 py-6"
        >
          <div className="mx-auto w-full max-w-3xl">
            <MessageListSkeleton />
          </div>
        </div>
      )}

      {((hasOlderMessages && isLoadingOlder) ||
        scrollGateState?.direction === "up") && (
        <div
          role="status"
          aria-live="polite"
          data-scroll-loading="up"
          className="pointer-events-none absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-background/95 px-3 py-1.5 text-xs text-muted-foreground shadow-sm"
        >
          <Loader2
            aria-hidden="true"
            className="size-3.5 animate-spin motion-reduce:animate-none"
          />
          <span>
            {hasOlderMessages && isLoadingOlder
              ? t.loadingOlderMessages.value
              : t.messageLoading.value}
          </span>
        </div>
      )}

      {(scrollGateState?.direction === "down" || !isAtBottom) && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2">
          {scrollGateState?.direction === "down" && (
            <div
              role="status"
              aria-live="polite"
              data-scroll-loading="down"
              className="flex items-center gap-2 rounded-full border border-border bg-background/95 px-3 py-1.5 text-xs text-muted-foreground shadow-sm"
            >
              <Loader2
                aria-hidden="true"
                className="size-3.5 animate-spin motion-reduce:animate-none"
              />
              <span>{t.messageLoading.value}</span>
            </div>
          )}

          {!isAtBottom && (
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="pointer-events-auto relative rounded-full"
              aria-label={t.scrollToBottom.value}
              onClick={handleScrollToBottom}
            >
              {isExecuting ? (
                <span
                  aria-hidden="true"
                  className="flex size-4 items-center justify-center gap-0.5"
                >
                  <span className="size-1 shrink-0 animate-bounce rounded-full bg-current motion-reduce:animate-none" />
                  <span className="size-1 shrink-0 animate-bounce rounded-full bg-current [animation-delay:150ms] motion-reduce:animate-none" />
                  <span className="size-1 shrink-0 animate-bounce rounded-full bg-current [animation-delay:300ms] motion-reduce:animate-none" />
                </span>
              ) : (
                <ArrowDownIcon aria-hidden="true" />
              )}
              {hasUnreadFinalReply && !isExecuting && (
                <span
                  aria-hidden="true"
                  data-unread-final-reply-dot
                  className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-brand-action ring-2 ring-background"
                />
              )}
            </Button>
          )}
        </div>
      )}

      {showMessageNavigator && (
        <MessageNavigator
          items={items}
          conversationRole={conversationRole}
          activeMessageId={activeMessageId}
          onNavigate={handleNavigate}
        />
      )}
    </div>
  );
}
