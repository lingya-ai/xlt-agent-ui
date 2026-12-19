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
  STICK_TO_BOTTOM_THRESHOLD,
  USER_GESTURE_WINDOW_MS,
} from "./message-scroll-constants";

const MESSAGE_GAP = 32;
const MESSAGE_OVERSCAN = 3;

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
  renderItem,
}: VirtualizedMessageListProps) {
  const t = useAgentMessages("agents-chat-message");
  const scrollViewportRef = useRef<HTMLDivElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const initialScrollCompletedRef = useRef(false);
  const secondNavigationFrameRef = useRef<number | undefined>(undefined);
  const scrollFrameRef = useRef<number | undefined>(undefined);
  const lastLoadOlderAtRef = useRef(0);
  const atBottomRef = useRef(true);
  /** 流式输出中标记：期间的贴底交给虚拟器 followOnAppend，自身不再写滚动位置。 */
  const isExecutingRef = useRef(isExecuting);
  /** 待提交的底部状态（稳定 {@link AT_BOTTOM_SETTLE_MS} 后才落到 state）。 */
  const pendingAtBottomRef = useRef<boolean | null>(null);
  const atBottomTimerRef = useRef<number | undefined>(undefined);
  const userScrolledRef = useRef(false);
  const lastUserGestureAtRef = useRef(0);
  const lastPinCorrectionAtRef = useRef(0);
  const correctionTimerRef = useRef<number | undefined>(undefined);
  /** 外部移动纠正的连续重试计数，命中上限后不再续期尾随定时器。 */
  const pinRetryCountRef = useRef(0);
  /** 贴底收敛链的单飞锁与硬超时句柄。 */
  const pinLockRef = useRef(false);
  const pinLockTimerRef = useRef<number | undefined>(undefined);
  /** 收敛链代号：新链启动后旧链的残留帧与释放动作全部失效。 */
  const pinGenerationRef = useRef(0);
  /**
   * 「应当贴底」的意图。
   *
   * 不能用 `atBottomRef` 代替：它由最近的 DOM 距离推导，贴底写入与状态同步之间存在一帧空窗，
   * 会导致外部移动被误判成「用户已离开底部」而放弃纠正。
   */
  const pinIntentRef = useRef(true);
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

  /**
   * 按 DOM 距离计算是否在底部。
   *
   * 两层过滤，都是为了流式输出时不抖：
   * 1. 滞回阈值：贴底后要超过 {@link AT_BOTTOM_LEAVE_EPSILON} 才算离开，
   *    已离开时回到 {@link AT_BOTTOM_EPSILON} 以内才算贴底；
   * 2. 稳定时长：目标状态要连续保持 {@link AT_BOTTOM_SETTLE_MS} 才提交。
   *
   * 否则虚拟器的 `followOnAppend` 每次把位置拉回底部、下一帧内容又长高，
   * 「回到底部」按钮会逐帧显隐。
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
      // 回到贴底位置时重新获得「应当贴底」的意图。
      if (next) pinIntentRef.current = true;
      setIsAtBottom(next);
    }, AT_BOTTOM_SETTLE_MS);
  }, []);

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
    // 无法返回（实测整页无响应）。首屏贴底改由初始 useLayoutEffect 的 pinToBottom 完成。
    anchorTo: "end",
    followOnAppend: "auto",
    scrollEndThreshold: STICK_TO_BOTTOM_THRESHOLD,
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
   * 精确贴底。
   *
   * 两条约束决定了实现方式：
   * 1. `virtualizer.scrollToEnd()` 用内部缓存的 `scrollRect.height` 计算目标偏移，
   *    视口高度刚变化（composer 长高、首帧尚未测量）时该缓存是旧值，会写到「旧视口的底部」；
   * 2. 直接改 DOM 而不通知虚拟器，会让它的内部 `scrollOffset` 落后，下一次测量补偿
   *    又用旧值把位置写回去。
   *
   * 所以这里按 DOM 真实高度算出最大偏移再交给 `scrollToOffset`：目标值始终是有限、
   * 有意义的像素数，不再靠虚拟器去夹取 `Number.MAX_SAFE_INTEGER` 这类非真实偏移。
   */
  const pinToBottom = useCallback(
    (options?: { force?: boolean }) => {
      const viewport = scrollViewportRef.current;
      if (!viewport) return;

      // 单飞：贴底有初始挂载、回底按钮、ResizeObserver settle、滚动看门狗四个入口，
      // 并发进来会互相改写 scrollTop，谁也收敛不了。同一时刻只允许一条收敛链。
      if (pinLockRef.current && !options?.force) return;

      // 抢占式调用（用户点「回到底部」）递增代号，旧链的后续帧与释放动作全部失效，
      // 避免旧链的 finish 把新链的锁提前解开。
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

      // 直接写 DOM 的真实最大偏移：不依赖内部 scrollRect 缓存，也不把
      // `Number.MAX_SAFE_INTEGER` 这类非真实偏移送进滚动静默期记账。
      //
      // 已经在底部时不再写 scrollTop：流式输出期间每 32ms 提交一次，
      // 虚拟器的 followOnAppend 本就把位置钉在底部，重复写入会让浏览器
      // 反复触发滚动事件、取消进行中的滚动，实测是流式卡顿的主要来源
      //（一次 26 秒的 900 字输出里 scrollTo 累计 1.06 秒）。
      const scrollToEnd = () => {
        const element = scrollViewportRef.current;
        if (!element) return;
        const maxOffset = getMaxScrollOffset(element);
        if (Math.abs(element.scrollTop - maxOffset) <= 1) return;
        writeScrollOffset(maxOffset);
      };

      scrollToEnd();

      // 行高可能在随后几帧继续回流（字体、图片、文本重排），单次对齐会被顶开，
      // 这里在有限帧内收敛，一旦贴住立即停止。
      let attempts = 0;
      const converge = () => {
        if (generation !== pinGenerationRef.current) return;
        const element = scrollViewportRef.current;
        if (!element || attempts >= PIN_RETRY_FRAMES) {
          finish();
          return;
        }
        attempts += 1;
        const distance =
          element.scrollHeight - element.scrollTop - element.clientHeight;
        if (distance <= 0) {
          finish();
          return;
        }
        scrollToEnd();
        window.requestAnimationFrame(converge);
      };
      window.requestAnimationFrame(converge);
    },
    [writeScrollOffset],
  );

  useLayoutEffect(() => {
    itemsRef.current = items;
    if (items.length === 0) {
      dismissedUnloadedIdsRef.current.clear();
      pendingResumeDeltaRef.current = 0;
      setActiveScrollGate(null);
    }
  }, [items, setActiveScrollGate]);

  useLayoutEffect(() => {
    isExecutingRef.current = isExecuting;
    // 流式刚结束时补一次贴底：输出期间把贴底交给 followOnAppend，
    // 结束时内容可能还差几像素，这里收口一次（已贴底时内部会跳过写入）。
    if (!isExecuting && pinIntentRef.current) {
      pinToBottom();
    }
  }, [isExecuting, pinToBottom]);

  useLayoutEffect(() => {
    if (items.length === 0 || initialScrollCompletedRef.current) return;
    pinToBottom();
    initialScrollCompletedRef.current = true;
    atBottomRef.current = true;
    setIsAtBottom(true);
  }, [items.length, pinToBottom]);

  /**
   * 外部移动的纠正入口（滚动看门狗）。
   *
   * 只处理「仍有贴底意图 + 非用户手势」的位移；命中节流窗口时**不丢弃**，
   * 安排一次尾随重试，否则连续打字这类紧凑节奏下纠正会被永久跳过。
   */
  const reconcilePin = useCallback(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;
    // 流式输出期间交给虚拟器的 followOnAppend：内容每 32–72ms 长高一次，
    // 这里再插一次贴底写会让浏览器反复重算滚动位置（实测每次 scrollTo 约 8ms）。
    if (isExecutingRef.current) return;
    if (!pinIntentRef.current) return;
    if (
      performance.now() - lastUserGestureAtRef.current <
      USER_GESTURE_WINDOW_MS
    ) {
      return;
    }
    const distance =
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    if (distance <= 0) return;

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
    pinToBottom();
  }, [pinToBottom]);

  /**
   * 视口高度变化或外部位移后的即时贴底。
   *
   * 输入框长高会让列表视口变矮，此时 scrollTop 不变就等于把底部消息裁掉；
   * 浏览器也可能在重排后按「旧视口的底部」改写 scrollTop。走
   * {@link SETTLE_QUIET_MS} 的静默期意味着这段裁切会保留到用户停手之后，
   * 表现为「每敲一行列表被压一下、停手再弹回去」。这里不做锁与重试：
   * 目标只是当前偏移的最大值，重复调用是幂等的。
   */
  const pinAfterViewportResize = useCallback(() => {
    if (!pinIntentRef.current) return;
    const element = scrollViewportRef.current;
    if (!element) return;
    const maxOffset = getMaxScrollOffset(element);
    if (Math.abs(element.scrollTop - maxOffset) <= 1) return;
    writeScrollOffset(maxOffset);
  }, [writeScrollOffset]);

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
      if (direction === "up") {
        pinIntentRef.current = false;
      }
      if (pinIntentRef.current || isNavigatingRef.current) return;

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
        pinIntentRef.current &&
        !isExecutingRef.current &&
        performance.now() - lastUserGestureAtRef.current >
          USER_GESTURE_WINDOW_MS &&
        element.scrollHeight - element.scrollTop - element.clientHeight > 1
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
        !pinIntentRef.current &&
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

  // 标记用户是否主动滚动过：首屏未交互前应始终贴底，
  // 因为首次 scrollToEnd 可能落在「测量尚未收敛」的较小总高上，之后内容长高会留下缺口。
  useEffect(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) return;

    const markUserScroll = () => {
      userScrolledRef.current = true;
      lastUserGestureAtRef.current = performance.now();
      // 用户主动滚动后放弃贴底意图，滚动看门狗不再纠正位置。
      pinIntentRef.current = false;
      if (correctionTimerRef.current !== undefined) {
        window.clearTimeout(correctionTimerRef.current);
        correctionTimerRef.current = undefined;
      }
    };
    viewport.addEventListener("wheel", markUserScroll, { passive: true });
    viewport.addEventListener("touchstart", markUserScroll, { passive: true });
    viewport.addEventListener("pointerdown", markUserScroll);
    viewport.addEventListener("keydown", markUserScroll);
    return () => {
      viewport.removeEventListener("wheel", markUserScroll);
      viewport.removeEventListener("touchstart", markUserScroll);
      viewport.removeEventListener("pointerdown", markUserScroll);
      viewport.removeEventListener("keydown", markUserScroll);
    };
  }, []);

  // 内容测量收敛、图片回流或 composer 出现都会改变视口高度/内容高度，
  // 这些变化不一定会触发滚动事件，需要独立重算底部状态。
  useEffect(() => {
    const viewport = scrollViewportRef.current;
    const messageList = messageListRef.current;
    if (!viewport || !messageList || typeof ResizeObserver === "undefined") {
      return;
    }

    // 视口高度变化（输入框长高、窗口缩放）与内容高度变化要分开处理：
    // 前者必须同帧贴底，后者仍走 settle，避免流式输出逐帧写滚动位置。
    let lastViewportHeight = viewport.clientHeight;
    let settleTimer: number | undefined;
    const observer = new ResizeObserver((entries) => {
      const viewportEntry = entries.find((entry) => entry.target === viewport);
      const nextViewportHeight =
        viewportEntry?.contentRect.height ?? viewport.clientHeight;
      const viewportHeightChanged =
        Math.abs(nextViewportHeight - lastViewportHeight) >= 1;
      lastViewportHeight = nextViewportHeight;

      if (viewportHeightChanged) pinAfterViewportResize();
      syncAtBottom();

      // 尺寸停稳后按「贴底意图」决定是否重新贴底：
      // - 首屏、正在输入、消息流式增长 → 意图为真，保持贴底；
      // - 用户已滚动离开、或点了导航跳转 → 意图为假，不动，尊重浏览位置。
      if (settleTimer !== undefined) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        settleTimer = undefined;
        if (!pinIntentRef.current) return;
        // 流式输出期间由虚拟器的 followOnAppend 负责贴底，这里不再重复写滚动位置。
        if (isExecutingRef.current) return;
        // 已经在收敛的贴底链会把位置写到位，这里再插一次只会和它互相改写。
        if (pinLockRef.current) return;
        const element = scrollViewportRef.current;
        if (!element) return;
        const distance =
          element.scrollHeight - element.scrollTop - element.clientHeight;
        if (distance > 0) {
          pinToBottom();
        }
      }, SETTLE_QUIET_MS);
    });
    observer.observe(viewport);
    observer.observe(messageList);
    return () => {
      observer.disconnect();
      if (settleTimer !== undefined) window.clearTimeout(settleTimer);
    };
  }, [pinAfterViewportResize, pinToBottom, syncAtBottom]);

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
      const distance = viewport
        ? viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight
        : Number.POSITIVE_INFINITY;
      const offsetStable = Math.abs(offset - previousOffset) <= 1;
      previousOffset = offset;

      // 仅「总高稳定」不够：首屏常出现短暂停顿后内容才到达。
      // 还必须满足：挂载窗口内没有待加载的行、已经贴底、位置不再变化，
      // 三者同时成立才认为「揭示后不会再有可见跳动」。
      const hasPendingRows = virtualizer
        .getVirtualItems()
        .some((item) => itemsRef.current[item.index]?.loaded === false);
      const settled =
        stableFrames >= SETTLE_STABLE_FRAMES &&
        !hasPendingRows &&
        distance <= 2 &&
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
  }, [items, revealList, virtualizer]);

  // 向上分页加载期间启用顶部加载门禁，避免未加载占位全部到达前直接滚穿到顶部。
  useLayoutEffect(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport || !isRevealedRef.current || pinIntentRef.current) return;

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
    pinIntentRef.current = true;
    pendingResumeDeltaRef.current = 0;
    pendingGateRestoreRef.current = null;
    setActiveScrollGate(null);
    // 用户显式回底优先于正在进行的收敛链，强制抢占一次。
    pinToBottom({ force: true });
  }, [pinToBottom, setActiveScrollGate]);

  const handleNavigate = useCallback(
    (messageId: string, index: number) => {
      const resolvedIndex =
        items[index]?.id === messageId
          ? index
          : items.findIndex((item) => item.id === messageId);
      if (resolvedIndex < 0) return;

      // 用户显式跳到某条消息，放弃贴底意图与当前滚动门禁，避免把跳转拉回原地。
      pinIntentRef.current = false;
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
              className="pointer-events-auto rounded-full"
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
