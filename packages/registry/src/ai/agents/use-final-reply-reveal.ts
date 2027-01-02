"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { ConversationMessageStatus } from "../hooks/use-chat/conversation-message";
import { isTerminalMessageStatus } from "../hooks/use-chat/conversation-message-status";
import { AiChatEventTypeEnum } from "../hooks/use-chat/schema";
import type { ChatItem } from "../hooks/use-chat/types";
import {
  AssistantTurnSegmentKind,
  buildAssistantTurnSegments,
} from "./assistant-turn-segments";
import { MAX_FINAL_REPLY_REVEAL_AGE_MS } from "./final-reply-curtain";
import { buildAssistantTurnProjection } from "./message-disclosure-policy";
import { FINAL_REPLY_STREAMING_CATCHUP_THRESHOLD } from "./message-scroll-constants";

export enum FinalReplyRevealPhase {
  Streaming = "streaming",
  Revealing = "revealing",
  Settled = "settled",
}

export type TailAnchorPinStrategy = "reply-top" | "card-visible";

/** 传给虚拟列表的末尾最后消息（或执行期阻塞待办交互卡片）锚点契约。 */
export interface TailReplyAnchor {
  /** 目标回合消息 ID（虚拟列表按此 ID 定位精确行索引，跳过挂尾排队项）。 */
  messageId: string;
  /** 目标消息内部锚点键（对应 DOM `[data-chat-reply-anchor]` 属性值）。 */
  segmentKey: string;
  /** 全局复合唯一键 `${messageId}:${segmentKey}`，用于 at-most-once 幂等判重。 */
  anchorKey: string;
  /** 是否为文本回复（false 表示 S5 无文本终态回退块或执行期 ProtectedTool 交互卡）。 */
  isTextReply: boolean;
  /**
   * 定位策略：
   * - `reply-top`（默认）：终态最后消息精确对齐视口顶边并撑开阅读跑道；
   * - `card-visible`：执行期待用户操作卡片（提问 / 计划审批）溢出视口底边时温和滚入可视区，不撑开跑道。
   */
  pinStrategy?: TailAnchorPinStrategy;
}

interface ResolvedTurnAnchorCandidate extends TailReplyAnchor {
  fullText: string;
  isStreamingReply: boolean;
}

interface ReplyRevealRecord {
  anchorKey: string;
  messageId: string;
  phase: FinalReplyRevealPhase;
  fullTextLength: number;
  startTimeMs: number;
  maxDurationMs: number;
  streamingUpdateCount: number;
}

/** 首帧提交前（`useLayoutEffect` 尚未写入 Record 时）用于消除全文闪现的纯只读提示。 */
export interface FirstRenderRevealHint {
  messageId: string;
  conversationId?: string;
  isTailReply: boolean;
  isStreaming: boolean;
  isInterrupted: boolean;
  isRebuilding: boolean;
  textLength: number;
}

/** 首帧提交前判定整条消息是否将进入柔性幕布揭示的纯只读提示。 */
export interface FirstRenderMessageRevealingHint {
  conversationId?: string;
  tailAnchorKey?: string;
  tailTextLength?: number;
  isStreaming: boolean;
  isInterrupted: boolean;
  isRebuilding: boolean;
}

interface FinalReplyRevealStoreOptions {
  now?: () => number;
  prefersReducedMotion?: () => boolean;
}

function defaultNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function defaultPrefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 判断单条消息的助手侧是否仍处于实时流式执行态。 */
export function isChatItemAssistantStreaming(item: ChatItem): boolean {
  const hasEndEvent = item.assistant.some(
    (event) => event.type === AiChatEventTypeEnum.End,
  );
  return (
    !hasEndEvent &&
    (Boolean(item.loading) ||
      item.status === ConversationMessageStatus.PENDING) &&
    (item.status === undefined || !isTerminalMessageStatus(item.status))
  );
}

/** 判断消息是否处于用户手动中断态。 */
export function isChatItemInterrupted(item: ChatItem): boolean {
  return (
    item.status === ConversationMessageStatus.INTERRUPTED ||
    item.assistant.some(
      (event) => event.type === AiChatEventTypeEnum.ManualInterrupt,
    )
  );
}

/**
 * 从消息列表尾部逆向查找最后一条非 `QUEUED`、非 `CANCELLED` 的真实回合消息。
 *
 * 跳过挂在 `visibleMessages` 末尾的 `STEERING` 插话气泡与不可排队的内部调度占位项，
 * 避免遮蔽正在执行或刚刚完成的助手回合。
 */
export function findLatestActiveOrSettledTurn(
  chatList: readonly ChatItem[],
): ChatItem | undefined {
  for (let index = chatList.length - 1; index >= 0; index -= 1) {
    const item = chatList[index];
    if (!item) continue;
    if (
      item.status === ConversationMessageStatus.QUEUED ||
      item.status === ConversationMessageStatus.CANCELLED
    ) {
      continue;
    }
    return item;
  }
  return undefined;
}

/** 构造用于 DOM `data-chat-reply-anchor` 与 Store 索引的稳定复合锚点键。 */
export function buildReplyAnchorKey(
  messageId: string,
  segmentKey: string,
): string {
  return `${messageId}:${segmentKey}`;
}

/** 从纯数据投影派生目标回合的末尾独立回复（或 S5 无文本终态）锚点。 */
export function resolveTurnTailAnchor(
  item: ChatItem,
): ResolvedTurnAnchorCandidate | null {
  if (!item.loaded) return null;
  if (item.streamRecoveryState === "rebuilding") return null;

  const interrupted = isChatItemInterrupted(item);
  if (interrupted) return null;

  const streaming = isChatItemAssistantStreaming(item);
  const projection = buildAssistantTurnProjection(
    item.assistant,
    Boolean(item.loading),
  );
  const segments = buildAssistantTurnSegments(projection, {
    executing: streaming,
    messageInterrupted: false,
  });

  if (streaming) {
    // 方案 3B：执行期不提前对文本触发置顶，仅当弹出待用户操作的 ProtectedTool（提问/计划审批）时确保卡片可见。
    for (let index = segments.length - 1; index >= 0; index -= 1) {
      const segment = segments[index];
      if (segment?.kind === AssistantTurnSegmentKind.ProtectedTool) {
        return {
          messageId: item.id,
          segmentKey: segment.key,
          anchorKey: buildReplyAnchorKey(item.id, segment.key),
          isTextReply: false,
          pinStrategy: "card-visible",
          fullText: "",
          isStreamingReply: false,
        };
      }
    }
    return null;
  }

  // S1/S3/S4：回合已完成，优先锁定末条非空独立 Reply。
  if (projection.lastNonEmptyReplyKey) {
    const finalReplySegment = segments.find(
      (segment) =>
        segment.kind === AssistantTurnSegmentKind.Reply &&
        segment.key === projection.lastNonEmptyReplyKey,
    );
    if (finalReplySegment?.kind === AssistantTurnSegmentKind.Reply) {
      const fullText = finalReplySegment.reply.events
        .map((event) => event.message)
        .join("");
      if (fullText.trim()) {
        return {
          messageId: item.id,
          segmentKey: finalReplySegment.key,
          anchorKey: buildReplyAnchorKey(item.id, finalReplySegment.key),
          isTextReply: true,
          fullText,
          isStreamingReply: false,
        };
      }
    }
  }

  // S5：无文本最终回答的回合正常结束（仅 SpecialRenderTool / Error / End），使用末尾终态段作为回退锚点。
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = segments[index];
    if (!segment) continue;
    if (
      segment.kind === AssistantTurnSegmentKind.SpecialRenderTool ||
      (segment.kind === AssistantTurnSegmentKind.Standalone &&
        (segment.event.type === AiChatEventTypeEnum.Error ||
          segment.event.type === AiChatEventTypeEnum.End))
    ) {
      return {
        messageId: item.id,
        segmentKey: segment.key,
        anchorKey: buildReplyAnchorKey(item.id, segment.key),
        isTextReply: false,
        fullText: "",
        isStreamingReply: false,
      };
    }
  }

  return null;
}

/**
 * 会话级最后消息柔性幕布揭示外部存储。
 *
 * 设计不变量：
 * 1. 引用在单组件生命周期内恒定不变，避免击穿 `renderMessage` 与历史虚拟行 `React.memo`；
 * 2. 揭示期间由目标节点的直接 DOM `rAF` 幕布驱动（60/120fps），本存储仅管理生命周期态
 *    （`Streaming` → `Revealing` → `Settled`），揭示全程 0 次 React 重渲染、0 次 Markdown 重解析；
 * 3. 仅在存在活跃订阅者时挂载兜底超时定时器（覆盖隐藏标签页与无 `rAF` 测试环境），未挂载时零空转；
 * 4. 同一 `anchorKey` 的揭示严格 `at-most-once`，免疫终态统计多次回填；
 * 5. 快照读取返回原始 `boolean`，天然满足 `useSyncExternalStore` 的 `Object.is` 稳定性。
 */
export class FinalReplyRevealStore {
  private readonly now: () => number;
  private readonly prefersReducedMotion: () => boolean;
  private readonly liveTurnMessageIds = new Set<string>();
  private prevTailSnapshot: { id: string; wasLive: boolean } | null = null;
  private readonly records = new Map<string, ReplyRevealRecord>();
  private readonly anchorListeners = new Map<string, Set<() => void>>();
  private readonly messageRevealingListeners = new Map<
    string,
    Set<() => void>
  >();
  private readonly fallbackTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  private currentAnchor: TailReplyAnchor | null = null;
  private lastConversationId: string | undefined = undefined;
  private disposed = false;

  constructor(options?: FinalReplyRevealStoreOptions) {
    this.now = options?.now ?? defaultNow;
    this.prefersReducedMotion =
      options?.prefersReducedMotion ?? defaultPrefersReducedMotion;
  }

  /** 当前活跃的兜底定时任务数（供单测验证未挂载休眠与卸载清理）。 */
  get activeTimerCount(): number {
    return this.fallbackTimers.size;
  }

  /** 在布局提交阶段同步吸收最新 `chatList`，返回引用稳定的当前末尾锚点。 */
  ingestChatList(
    chatList: readonly ChatItem[],
    enabled: boolean,
    conversationId?: string,
  ): TailReplyAnchor | null {
    if (this.disposed) return null;
    this.lastConversationId = conversationId;
    if (!enabled) {
      if (
        this.currentAnchor !== null ||
        this.records.size > 0 ||
        this.liveTurnMessageIds.size > 0
      ) {
        this.reset();
      }
      return null;
    }

    // 1. 记录所有本代次实时处于流式执行的已加载消息
    for (const item of chatList) {
      if (item.loaded && isChatItemAssistantStreaming(item)) {
        this.liveTurnMessageIds.add(item.id);
      }
    }

    const activeTurn = findLatestActiveOrSettledTurn(chatList);

    // 2. 乐观占位同槽位晋升继承（如 `m-*` 原位替换为真实 `messageId` 且同帧直接带 End 结束）
    if (
      activeTurn &&
      activeTurn.loaded &&
      this.prevTailSnapshot !== null &&
      this.prevTailSnapshot.wasLive &&
      activeTurn.id !== this.prevTailSnapshot.id &&
      !chatList.some((item) => item.id === this.prevTailSnapshot?.id)
    ) {
      this.liveTurnMessageIds.add(activeTurn.id);
    }

    this.prevTailSnapshot = activeTurn
      ? {
          id: activeTurn.id,
          wasLive: this.liveTurnMessageIds.has(activeTurn.id),
        }
      : null;

    if (!activeTurn || !this.liveTurnMessageIds.has(activeTurn.id)) {
      this.currentAnchor = null;
      return null;
    }

    // S6：手动中断时立即静默收口，不置顶、不重播
    if (isChatItemInterrupted(activeTurn)) {
      this.settleMessageRecords(activeTurn.id);
      this.currentAnchor = null;
      return null;
    }

    // 断线重放期冻结新锚点发射
    if (activeTurn.streamRecoveryState === "rebuilding") {
      return this.currentAnchor;
    }

    const candidate = resolveTurnTailAnchor(activeTurn);
    if (!candidate) {
      this.currentAnchor = null;
      return null;
    }

    if (candidate.isTextReply) {
      this.reconcileTextRecord(candidate);
    }

    if (
      this.currentAnchor &&
      this.currentAnchor.messageId === candidate.messageId &&
      this.currentAnchor.segmentKey === candidate.segmentKey &&
      this.currentAnchor.anchorKey === candidate.anchorKey &&
      this.currentAnchor.isTextReply === candidate.isTextReply &&
      (this.currentAnchor.pinStrategy ?? "reply-top") ===
        (candidate.pinStrategy ?? "reply-top")
    ) {
      return this.currentAnchor;
    }

    this.currentAnchor = {
      messageId: candidate.messageId,
      segmentKey: candidate.segmentKey,
      anchorKey: candidate.anchorKey,
      isTextReply: candidate.isTextReply,
      pinStrategy: candidate.pinStrategy ?? "reply-top",
    };
    return this.currentAnchor;
  }

  /** 读取指定回复锚点是否正处于柔性幕布揭示期（原始 boolean，Object.is 稳定）。 */
  getIsAnchorRevealingSnapshot(
    anchorKey: string,
    firstRenderHint?: FirstRenderRevealHint,
  ): boolean {
    const record = this.records.get(anchorKey);
    if (!record) {
      return this.shouldStartFirstRenderCurtain(firstRenderHint);
    }
    if (record.phase !== FinalReplyRevealPhase.Revealing) {
      return false;
    }
    if (this.now() - record.startTimeMs >= record.maxDurationMs) {
      record.phase = FinalReplyRevealPhase.Settled;
      this.clearFallbackTimer(anchorKey);
      return false;
    }
    return true;
  }

  /** 读取指定消息是否正处于最终回复柔性幕布揭示期（原始 boolean，Object.is 稳定）。 */
  getIsMessageRevealingSnapshot(
    messageId: string,
    firstRenderHint?: FirstRenderMessageRevealingHint,
  ): boolean {
    for (const record of this.records.values()) {
      if (
        record.messageId === messageId &&
        record.phase === FinalReplyRevealPhase.Revealing
      ) {
        if (this.now() - record.startTimeMs >= record.maxDurationMs) {
          record.phase = FinalReplyRevealPhase.Settled;
          this.clearFallbackTimer(record.anchorKey);
          continue;
        }
        return true;
      }
    }
    if (
      firstRenderHint &&
      firstRenderHint.tailAnchorKey &&
      (firstRenderHint.tailTextLength ?? 0) > 0 &&
      !this.records.has(firstRenderHint.tailAnchorKey)
    ) {
      return this.shouldStartFirstRenderCurtain({
        messageId,
        conversationId: firstRenderHint.conversationId,
        isTailReply: true,
        isStreaming: firstRenderHint.isStreaming,
        isInterrupted: firstRenderHint.isInterrupted,
        isRebuilding: firstRenderHint.isRebuilding,
        textLength: firstRenderHint.tailTextLength ?? 0,
      });
    }
    return false;
  }

  /** 订阅指定回复锚点的幕布揭示态；挂载时按需武装兜底超时定时器，卸载时休眠。 */
  subscribeAnchor(anchorKey: string, listener: () => void): () => void {
    let listeners = this.anchorListeners.get(anchorKey);
    if (!listeners) {
      listeners = new Set();
      this.anchorListeners.set(anchorKey, listeners);
    }
    listeners.add(listener);

    const record = this.records.get(anchorKey);
    if (record && record.phase === FinalReplyRevealPhase.Revealing) {
      this.checkAndArmFallbackTimer(record, false);
    }

    return () => {
      const current = this.anchorListeners.get(anchorKey);
      if (current) {
        current.delete(listener);
        if (current.size === 0) {
          this.anchorListeners.delete(anchorKey);
        }
      }
      const targetRecord = this.records.get(anchorKey);
      if (targetRecord && !this.hasActiveSubscribers(targetRecord)) {
        this.clearFallbackTimer(anchorKey);
      }
    };
  }

  /** 订阅指定消息的幕布进行态（供终态统计与产物区平滑淡入）。 */
  subscribeMessageRevealing(
    messageId: string,
    listener: () => void,
  ): () => void {
    let listeners = this.messageRevealingListeners.get(messageId);
    if (!listeners) {
      listeners = new Set();
      this.messageRevealingListeners.set(messageId, listeners);
    }
    listeners.add(listener);

    for (const record of this.records.values()) {
      if (
        record.messageId === messageId &&
        record.phase === FinalReplyRevealPhase.Revealing
      ) {
        this.checkAndArmFallbackTimer(record, false);
      }
    }

    return () => {
      const current = this.messageRevealingListeners.get(messageId);
      if (current) {
        current.delete(listener);
        if (current.size === 0) {
          this.messageRevealingListeners.delete(messageId);
        }
      }
      for (const record of this.records.values()) {
        if (
          record.messageId === messageId &&
          !this.hasActiveSubscribers(record)
        ) {
          this.clearFallbackTimer(record.anchorKey);
        }
      }
    };
  }

  /** 由目标节点的 60fps `rAF` 幕布动画在扫过可见区后调用，立即将记录落定为 `Settled`。 */
  completeAnchor(anchorKey: string): void {
    const record = this.records.get(anchorKey);
    if (!record || record.phase !== FinalReplyRevealPhase.Revealing) return;
    record.phase = FinalReplyRevealPhase.Settled;
    this.clearFallbackTimer(anchorKey);
    this.notifyAnchor(anchorKey);
    this.notifyMessageRevealing(record.messageId);
  }

  /** 立即将全部进行中的幕布揭示落定（供点击回底按钮联动）。 */
  completeAllImmediately(): void {
    const affectedAnchors: string[] = [];
    const affectedMessages = new Set<string>();

    for (const record of this.records.values()) {
      if (record.phase !== FinalReplyRevealPhase.Revealing) continue;
      record.phase = FinalReplyRevealPhase.Settled;
      this.clearFallbackTimer(record.anchorKey);
      affectedAnchors.push(record.anchorKey);
      affectedMessages.add(record.messageId);
    }

    for (const anchorKey of affectedAnchors) {
      this.notifyAnchor(anchorKey);
    }
    for (const messageId of affectedMessages) {
      this.notifyMessageRevealing(messageId);
    }
  }

  /** 重置当前会话代次的所有状态与定时器（跨会话切换或清空时调用）。 */
  reset(): void {
    const affectedAnchors = Array.from(this.records.keys());
    const affectedMessages = new Set<string>();
    for (const record of this.records.values()) {
      affectedMessages.add(record.messageId);
    }

    this.stopTimers();
    this.liveTurnMessageIds.clear();
    this.prevTailSnapshot = null;
    this.records.clear();
    this.currentAnchor = null;
    this.lastConversationId = undefined;

    for (const anchorKey of affectedAnchors) {
      this.notifyAnchor(anchorKey);
    }
    for (const messageId of affectedMessages) {
      this.notifyMessageRevealing(messageId);
    }
  }

  /** 停止全部待触发兜底定时器（非破坏性暂停，兼容 React StrictMode 双重 effect 与 Activity 挂起）。 */
  stopTimers(): void {
    for (const timer of this.fallbackTimers.values()) {
      clearTimeout(timer);
    }
    this.fallbackTimers.clear();
  }

  /** 恢复所有存在活跃订阅者的进行中幕布兜底定时器。 */
  resumeTimers(): void {
    if (this.disposed) return;
    for (const record of this.records.values()) {
      if (
        record.phase === FinalReplyRevealPhase.Revealing &&
        this.hasActiveSubscribers(record)
      ) {
        this.checkAndArmFallbackTimer(record, true);
      }
    }
  }

  /** 组件显式销毁时释放所有定时器与监听集合。 */
  dispose(): void {
    this.disposed = true;
    this.stopTimers();
    this.anchorListeners.clear();
    this.messageRevealingListeners.clear();
    this.records.clear();
    this.liveTurnMessageIds.clear();
    this.currentAnchor = null;
    this.lastConversationId = undefined;
  }

  private isLiveTurnMessage(
    messageId: string,
    conversationId?: string,
  ): boolean {
    if (this.disposed) return false;
    if (this.liveTurnMessageIds.has(messageId)) return true;
    const sameLogicalSession =
      this.lastConversationId === undefined ||
      conversationId === this.lastConversationId;
    return (
      sameLogicalSession &&
      this.prevTailSnapshot !== null &&
      this.prevTailSnapshot.wasLive &&
      this.prevTailSnapshot.id.startsWith("m-") &&
      messageId !== this.prevTailSnapshot.id
    );
  }

  private shouldStartFirstRenderCurtain(
    hint: FirstRenderRevealHint | undefined,
  ): boolean {
    if (!hint || this.prefersReducedMotion()) return false;
    if (!hint.isTailReply || hint.isInterrupted || hint.isRebuilding) {
      return false;
    }
    if (hint.textLength <= 0) return false;
    if (!this.isLiveTurnMessage(hint.messageId, hint.conversationId)) {
      return false;
    }
    return (
      !hint.isStreaming ||
      hint.textLength > FINAL_REPLY_STREAMING_CATCHUP_THRESHOLD
    );
  }

  private reconcileTextRecord(candidate: ResolvedTurnAnchorCandidate): void {
    const { anchorKey, messageId, fullText, isStreamingReply } = candidate;
    const existing = this.records.get(anchorKey);

    if (!existing) {
      if (isStreamingReply) {
        // S2 正常多帧流式直接透传；若首帧单批涌入超长文本（S3 代理缓冲），启用柔性幕布揭示。
        if (
          fullText.length > FINAL_REPLY_STREAMING_CATCHUP_THRESHOLD &&
          !this.prefersReducedMotion()
        ) {
          this.startCurtainRecord(anchorKey, messageId, fullText.length);
          return;
        }
        this.records.set(anchorKey, {
          anchorKey,
          messageId,
          phase: FinalReplyRevealPhase.Streaming,
          fullTextLength: fullText.length,
          startTimeMs: this.now(),
          maxDurationMs: MAX_FINAL_REPLY_REVEAL_AGE_MS,
          streamingUpdateCount: 1,
        });
        return;
      }

      // S1/S3：End 到达时该回复首次独立挂载于主界面，启动 60fps 柔性幕布揭示
      this.startCurtainRecord(anchorKey, messageId, fullText.length);
      return;
    }

    // 已有记录：严格遵守 at-most-once 幂等
    if (existing.phase === FinalReplyRevealPhase.Settled) {
      existing.fullTextLength = fullText.length;
      return;
    }

    if (existing.phase === FinalReplyRevealPhase.Streaming) {
      if (isStreamingReply) {
        if (existing.fullTextLength !== fullText.length) {
          existing.fullTextLength = fullText.length;
          existing.streamingUpdateCount += 1;
        }
        return;
      }

      // 流式转终态：正常流式（>=2 帧或后缀增量较小）直接收口不重播；单批缓冲突增则走幕布揭示。
      const appendedDelta = fullText.length - existing.fullTextLength;
      if (
        existing.streamingUpdateCount >= 2 ||
        appendedDelta <= FINAL_REPLY_STREAMING_CATCHUP_THRESHOLD ||
        this.prefersReducedMotion()
      ) {
        existing.phase = FinalReplyRevealPhase.Settled;
        existing.fullTextLength = fullText.length;
        this.notifyAnchor(anchorKey);
        this.notifyMessageRevealing(messageId);
        return;
      }

      this.startCurtainRecord(anchorKey, messageId, fullText.length);
      return;
    }

    // existing.phase === Revealing：
    // 终态统计回填或微小文本修正完全幂等，绝不重置幕布起点。
    existing.fullTextLength = fullText.length;
  }

  private startCurtainRecord(
    anchorKey: string,
    messageId: string,
    fullTextLength: number,
  ): void {
    if (this.prefersReducedMotion() || fullTextLength <= 0) {
      this.clearFallbackTimer(anchorKey);
      this.records.set(anchorKey, {
        anchorKey,
        messageId,
        phase: FinalReplyRevealPhase.Settled,
        fullTextLength,
        startTimeMs: this.now(),
        maxDurationMs: 0,
        streamingUpdateCount: 0,
      });
      this.notifyAnchor(anchorKey);
      this.notifyMessageRevealing(messageId);
      return;
    }

    const record: ReplyRevealRecord = {
      anchorKey,
      messageId,
      phase: FinalReplyRevealPhase.Revealing,
      fullTextLength,
      startTimeMs: this.now(),
      maxDurationMs: MAX_FINAL_REPLY_REVEAL_AGE_MS,
      streamingUpdateCount: 0,
    };
    this.records.set(anchorKey, record);

    if (this.hasActiveSubscribers(record)) {
      this.checkAndArmFallbackTimer(record, false);
    }
    this.notifyAnchor(anchorKey);
    this.notifyMessageRevealing(messageId);
  }

  private settleMessageRecords(messageId: string): void {
    const settledAnchors: string[] = [];
    for (const record of this.records.values()) {
      if (
        record.messageId === messageId &&
        record.phase !== FinalReplyRevealPhase.Settled
      ) {
        record.phase = FinalReplyRevealPhase.Settled;
        this.clearFallbackTimer(record.anchorKey);
        settledAnchors.push(record.anchorKey);
      }
    }
    for (const anchorKey of settledAnchors) {
      this.notifyAnchor(anchorKey);
    }
    if (settledAnchors.length > 0) {
      this.notifyMessageRevealing(messageId);
    }
  }

  private hasActiveSubscribers(record: ReplyRevealRecord): boolean {
    const anchorCount = this.anchorListeners.get(record.anchorKey)?.size ?? 0;
    const messageCount =
      this.messageRevealingListeners.get(record.messageId)?.size ?? 0;
    return anchorCount > 0 || messageCount > 0;
  }

  private checkAndArmFallbackTimer(
    record: ReplyRevealRecord,
    notifyOnExpire: boolean,
  ): void {
    if (this.disposed || record.phase !== FinalReplyRevealPhase.Revealing) {
      return;
    }
    const remainingMs =
      record.maxDurationMs - (this.now() - record.startTimeMs);
    if (remainingMs <= 0) {
      record.phase = FinalReplyRevealPhase.Settled;
      this.clearFallbackTimer(record.anchorKey);
      if (notifyOnExpire) {
        this.notifyAnchor(record.anchorKey);
        this.notifyMessageRevealing(record.messageId);
      }
      return;
    }
    if (this.fallbackTimers.has(record.anchorKey)) return;
    if (!this.hasActiveSubscribers(record)) return;

    const timer = setTimeout(() => {
      this.fallbackTimers.delete(record.anchorKey);
      if (this.disposed) return;
      const current = this.records.get(record.anchorKey);
      if (!current || current.phase !== FinalReplyRevealPhase.Revealing) return;
      current.phase = FinalReplyRevealPhase.Settled;
      this.notifyAnchor(current.anchorKey);
      this.notifyMessageRevealing(current.messageId);
    }, Math.ceil(remainingMs));

    this.fallbackTimers.set(record.anchorKey, timer);
  }

  private clearFallbackTimer(anchorKey: string): void {
    const timer = this.fallbackTimers.get(anchorKey);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.fallbackTimers.delete(anchorKey);
    }
  }

  private notifyAnchor(anchorKey: string): void {
    const listeners = this.anchorListeners.get(anchorKey);
    if (!listeners) return;
    for (const listener of listeners) {
      listener();
    }
  }

  private notifyMessageRevealing(messageId: string): void {
    const listeners = this.messageRevealingListeners.get(messageId);
    if (!listeners) return;
    for (const listener of listeners) {
      listener();
    }
  }
}

export interface UseFinalReplyRevealControllerOptions {
  enabled: boolean;
  conversationId?: string;
  chatList: readonly ChatItem[];
}

export interface FinalReplyRevealControllerResult {
  /** 引用恒定不变的外部揭示存储（透传至子组件不破坏 memo）。 */
  revealStore: FinalReplyRevealStore;
  /** 单调逻辑会话代次（草稿转正不变，跨会话切换/清空递增）。 */
  sessionGeneration: number;
  /** 当前应置顶锚定的最后消息（锚点身份不变时引用恒定）。 */
  tailReplyAnchor: TailReplyAnchor | null;
}

/**
 * 列表级最后消息柔性幕布揭示与逻辑会话代次控制器。
 *
 * 所有 Store 写入、代次切换与定时器调度严格在 `useLayoutEffect`（commit 阶段）执行，
 * 满足 React 19 Compiler 渲染纯度约束。
 */
export function useFinalReplyRevealController({
  enabled,
  conversationId,
  chatList,
}: UseFinalReplyRevealControllerOptions): FinalReplyRevealControllerResult {
  const [revealStore] = useState(() => new FinalReplyRevealStore());
  const [sessionGeneration, setSessionGeneration] = useState(0);
  const [tailReplyAnchor, setTailReplyAnchor] =
    useState<TailReplyAnchor | null>(null);
  const prevConversationIdRef = useRef<string | undefined>(conversationId);
  const hadMessagesRef = useRef(chatList.length > 0);

  useLayoutEffect(() => {
    const prevConversationId = prevConversationIdRef.current;
    const isRealSessionSwitch =
      prevConversationId !== undefined &&
      conversationId !== prevConversationId;
    const isClearedReset = hadMessagesRef.current && chatList.length === 0;

    prevConversationIdRef.current = conversationId;
    hadMessagesRef.current = chatList.length > 0;

    if (isRealSessionSwitch || isClearedReset) {
      revealStore.reset();
      setSessionGeneration((gen) => gen + 1);
    }

    const nextAnchor = revealStore.ingestChatList(
      chatList,
      enabled,
      conversationId,
    );
    setTailReplyAnchor((previous) => {
      if (previous === nextAnchor) return previous;
      if (
        previous &&
        nextAnchor &&
        previous.messageId === nextAnchor.messageId &&
        previous.segmentKey === nextAnchor.segmentKey &&
        previous.anchorKey === nextAnchor.anchorKey &&
        previous.isTextReply === nextAnchor.isTextReply &&
        (previous.pinStrategy ?? "reply-top") ===
          (nextAnchor.pinStrategy ?? "reply-top")
      ) {
        return previous;
      }
      return nextAnchor;
    });
  }, [chatList, conversationId, enabled, revealStore]);

  // React 19 StrictMode / Activity 挂起后会复用同一 useState Store 实例并重跑 effect，
  // 清理期仅停止定时器、重挂时恢复，禁止永久置 disposed 导致后续回合全部静默失效。
  useEffect(() => {
    revealStore.resumeTimers();
    return () => {
      revealStore.stopTimers();
    };
  }, [revealStore]);

  return {
    revealStore,
    sessionGeneration,
    tailReplyAnchor,
  };
}

/** 节点级订阅：仅目标末尾 Reply 订阅幕布激活态，其余历史消息行 0 次重渲染。 */
export function useIsReplyAnchorRevealing(
  revealStore: FinalReplyRevealStore | undefined,
  anchorKey: string | undefined,
  firstRenderHint?: FirstRenderRevealHint,
): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (!revealStore || !anchorKey) return () => undefined;
      return revealStore.subscribeAnchor(anchorKey, onStoreChange);
    },
    () => {
      if (!revealStore || !anchorKey) return false;
      return revealStore.getIsAnchorRevealingSnapshot(
        anchorKey,
        firstRenderHint,
      );
    },
    () => false,
  );
}

/** 节点级订阅：订阅单条消息是否仍处于最终回复柔性幕布揭示期。 */
export function useIsReplyRevealing(
  revealStore: FinalReplyRevealStore | undefined,
  messageId: string,
  firstRenderHint?: FirstRenderMessageRevealingHint,
): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (!revealStore) return () => undefined;
      return revealStore.subscribeMessageRevealing(messageId, onStoreChange);
    },
    () => {
      if (!revealStore) return false;
      return revealStore.getIsMessageRevealingSnapshot(
        messageId,
        firstRenderHint,
      );
    },
    () => false,
  );
}
