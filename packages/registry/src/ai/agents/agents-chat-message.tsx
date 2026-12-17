"use client";

import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClockIcon,
  CopyIcon,
  CornerDownRightIcon,
  Loader2,
  PauseIcon,
  XCircleIcon,
} from "lucide-react";
import { useEventEmitter } from "ahooks";
import { useAgentMessages } from "../../i18n/runtime";
import { PermissionExplanation } from "../../integration/access";
import { useAiChatAccess } from "./use-ai-chat-access";

import { Button } from "../../ui/components/button";
import { toast } from "../../ui/components/sonner";
import { cn } from "../../ui/lib/utils";

import {
  Checkpoint,
  CheckpointIcon,
  CheckpointTrigger,
} from "../components/checkpoint";
import { CitationMessageResponse } from "../components/citation-message-response";
import { KnowledgeCitationSheet } from "../components/knowledge-citation-sheet";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "../components/message";
import { Shimmer } from "../components/shimmer";
import {
  CitationContext,
  type CitationKey,
  useCitationData,
} from "../hooks/use-chat/citation-context";
import { ConversationMessageStatus } from "../hooks/use-chat/conversation-message";
import {
  AgentMessagePlacement,
  AgentMessageSteerFailure,
  resolveAgentMessageSteerFailure,
} from "../hooks/use-chat/agent-message-placement";
import { isTerminalMessageStatus } from "../hooks/use-chat/conversation-message-status";
import { describeExecution } from "../hooks/use-chat/conversation-execution-type";
import type { ConversationExecutionContext } from "../hooks/use-chat/conversation-execution-type";
import {
  AiChatEventTypeEnum,
  CompactorWarningLevelEnum,
  type AiChatUserSteerEvent,
} from "../hooks/use-chat/schema";
import type { AssistantChatMessage, ChatItem } from "../hooks/use-chat/types";
import { useCitationMetadata } from "../hooks/use-chat/use-citation-metadata";
import type {
  PlanApprovalHandlerResult,
  PlanApprovalMessageParams,
  UserInputAnswerMessageParams,
  UserInputAnswerOutput,
} from "../hooks/use-chat/use-hitl";
import { formatMessageClock, formatWorkingDuration, MS_PER_SECOND } from "../lib/time";
import { AssistantMessageArtifacts } from "./assistant-message-artifacts";
import { useAiChatContext, useOptionalAiChatContext } from "./context";
import { ExecutionOriginNotice } from "./execution-origin-notice";
import {
  AiChatContextEventProvider,
  type ScrollToPlanApprovalEvent,
  useAiChatContextEvent,
  useAiChatContextEventValue,
  useOptionalAiChatContextEvent,
} from "./events";
import { useMessageViewController } from "./message-view-controller";
import { MessageViewSwitcher, MessageViewToggle } from "./message-view-switcher";
import {
  buildAssistantTurnProjection,
  type AgentsChatMessageViewMode,
  type AgentsChatMessageViewOptions,
  type AssistantTurnProjection,
  type AssistantWorkingState,
} from "./message-disclosure-policy";
import { AssistantTurnProcess } from "./assistant-turn-process";
import {
  DisclosureScope,
  useMessageDisclosureState,
  type MessageDisclosureState,
} from "./use-message-disclosure-state";
import type { PlanApprovalStateView } from "./use-plan-approval-state";
import { TurnExecutionStats } from "./turn-execution-stats";
import { UserMessageAttachments } from "./user-message-attachments";
import { UserMessageImageIntents } from "./image-editor/user-message-image-intents";
import { UserMessageReferences } from "./user-message-references";
import { VirtualizedMessageList } from "./virtualized-message-list";

/**
 * 智能体聊天消息组件属性
 */
export type AgentsChatMessageProps = {
  /** 聊天消息列表 */
  chatList: ChatItem[];

  /** 当前会话是否正在执行；未传时根据消息执行状态判断 */
  isExecuting?: boolean;

  /** 会话 ID */
  conversationId?: string;

  /**
   * 容器类名
   */
  className?: string;

  /**
   * 滚动内容区域类名（传递给 ConversationContent）
   */
  contentClassName?: string;

  /** 用户回答提问的回调 */
  onUserInputAnswer?: (
    params: UserInputAnswerMessageParams,
  ) => Promise<UserInputAnswerOutput>;

  /** 计划审批回调 */
  onPlanApproval?: (
    params: PlanApprovalMessageParams,
  ) => PlanApprovalHandlerResult;

  /** 会话级计划审批提交锁与本地决策回显状态 */
  planApprovalState?: PlanApprovalStateView;

  /** 是否还有更早的消息可加载 */
  hasOlderMessages?: boolean;

  /** 是否正在加载更早消息 */
  isLoadingOlder?: boolean;

  /** 加载更早消息回调 */
  onLoadOlderMessages?: () => void;

  /** 是否显示页面级消息导航器，嵌套聊天默认关闭 */
  showMessageNavigator?: boolean;

  /**
   * 当前视图的会话角色，默认 `root`（主聊天）。
   * 子会话视图（工作区子任务、协作子会话）必须传 `child`，否则协作消息方向会判反。
   */
  conversationRole?: ConversationExecutionContext;

  /** 是否显示消息执行中的状态提示，默认显示 */
  showWorkingIndicator?: boolean;

  /** 消息展示策略，默认使用重点模式；切换入口由 switchable 控制。 */
  messageView?: AgentsChatMessageViewOptions;

  /** 消息时间格式化；未提供时使用包内浏览器本地时区兜底。 */
  formatMessageTime?: (value: string) => string;

  /** 取消尚未开始执行的排队消息。 */
  onCancelQueuedMessage?: (messageId: string) => Promise<void>;

  /** 把尚未开始执行的排队消息插入当前正在执行的回合。 */
  onSteerQueuedMessage?: (messageId: string) => Promise<void>;

  /** 需要定位高亮的插队消息 ID；命中时该插话会滚动到可视区域并高亮。 */
  highlightSteerId?: string;

  /** 在每条助手消息内容末尾渲染业务扩展区域。 */
  renderAssistantMessageFooter?: (
    context: AgentsChatAssistantMessageFooterContext,
  ) => React.ReactNode;

  /** 在助手消息末尾统计行的复制按钮之后渲染业务扩展操作。 */
  renderAssistantMessageStatsActions?: (
    context: AgentsChatAssistantMessageFooterContext,
  ) => React.ReactNode;
};

/** 助手消息末尾扩展区域的渲染上下文。 */
export interface AgentsChatAssistantMessageFooterContext {
  chatItem: ChatItem;
  conversationId?: string;
}

/**
 * 将文本写入剪贴板，并给出统一的成功/失败提示。
 *
 * 复制属于纯前端行为，不进入业务请求链路，因此这里直接使用 Clipboard API。
 */
async function copyMessageText(
  text: string,
  labels: { success: React.ReactNode; failure: React.ReactNode },
): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(labels.success);
  } catch {
    toast.error(labels.failure);
  }
}

/**
 * 对话结束统计信息组件
 * 显示执行耗时和 token 总用量，以及复制回复的按钮
 */
function ChatEndMetrics({
  copyText,
  executionStats,
  viewAction,
  actions,
}: {
  copyText?: string;
  executionStats?: React.ReactNode;
  viewAction?: React.ReactNode;
  actions?: React.ReactNode;
}): React.ReactElement {
  const t = useAgentMessages("agents-chat-message");

  const handleCopy = async () => {
    if (!copyText) return;
    await copyMessageText(copyText, {
      success: t.copied,
      failure: t.copyFailed,
    });
  };

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground",
      )}
    >
      {executionStats}
      {copyText && (
        <button
          type="button"
          onClick={handleCopy}
          aria-label={t.copyReply.value}
          className="ml-1 rounded p-0.5 transition-colors hover:text-foreground"
        >
          <CopyIcon size={12} />
        </button>
      )}
      {copyText && viewAction}
      {actions}
    </div>
  );
}

/**
 * 智能体聊天消息组件
 *
 * 负责渲染聊天消息列表，支持用户消息、助手消息、工具调用等多种类型
 * 包含工具事件的合并渲染逻辑，避免工具相关事件的重复渲染
 *
 * @author 思追(shaco)
 */
export function AgentsChatMessage(props: AgentsChatMessageProps) {
  const existingEventContext = useOptionalAiChatContextEvent();

  if (existingEventContext) {
    return <AgentsChatMessageContent {...props} />;
  }

  return <AgentsChatMessageWithFallbackEventContext {...props} />;
}

function AgentsChatMessageWithFallbackEventContext(
  props: AgentsChatMessageProps,
) {
  const fallbackEventContext = useAiChatContextEventValue(props.conversationId);

  return (
    <AiChatContextEventProvider value={fallbackEventContext}>
      <AgentsChatMessageContent {...props} />
    </AiChatContextEventProvider>
  );
}

function AgentsChatMessageContent({
  chatList,
  isExecuting = chatList.some((item) => item.status === ConversationMessageStatus.PENDING),
  className,
  contentClassName,
  conversationId,
  onUserInputAnswer,
  onPlanApproval,
  planApprovalState,
  hasOlderMessages,
  isLoadingOlder,
  onLoadOlderMessages,
  showMessageNavigator = false,
  conversationRole = "root",
  showWorkingIndicator = true,
  messageView,
  formatMessageTime,
  onCancelQueuedMessage,
  onSteerQueuedMessage,
  highlightSteerId,
  renderAssistantMessageFooter,
  renderAssistantMessageStatsActions,
}: AgentsChatMessageProps) {
  const chatContext = useOptionalAiChatContext();
  const resolvedFormatMessageTime =
    formatMessageTime ?? chatContext?.formatMessageTime;
  const {
    mode: viewMode,
    canSwitch: canSwitchMessageView,
    changeMode: handleViewModeChange,
    scrollRootRef,
    preferenceError,
    clearPreferenceError,
  } = useMessageViewController(messageView);
  const messageViewScope = conversationId ?? "local";
  const [messageViewOverrides, setMessageViewOverrides] = useState<{
    scope: string;
    globalMode: AgentsChatMessageViewMode;
    values: Map<string, AgentsChatMessageViewMode>;
  }>(() => ({
    scope: messageViewScope,
    globalMode: viewMode,
    values: new Map(),
  }));
  const activeMessageViewOverrides =
    messageViewOverrides.scope === messageViewScope &&
    messageViewOverrides.globalMode === viewMode
      ? messageViewOverrides.values
      : undefined;
  const disclosure = useMessageDisclosureState(
    messageViewScope,
    chatList.map((item) => item.id),
    scrollRootRef,
    viewMode,
  );
  useLayoutEffect(() => {
    setMessageViewOverrides((previous) => {
      if (
        previous.scope === messageViewScope &&
        previous.globalMode === viewMode
      )
        return previous;
      return {
        scope: messageViewScope,
        globalMode: viewMode,
        values: new Map(),
      };
    });
  }, [messageViewScope, viewMode]);
  const handleMessageViewModeChange = useCallback(
    (messageId: string, nextMode: AgentsChatMessageViewMode) => {
      if (nextMode === "full") disclosure.resetFull(messageId);
      setMessageViewOverrides((previous) => {
        const values =
          previous.scope === messageViewScope &&
          previous.globalMode === viewMode
            ? new Map(previous.values)
            : new Map<string, AgentsChatMessageViewMode>();
        if (nextMode === viewMode) values.delete(messageId);
        else values.set(messageId, nextMode);
        return {
          scope: messageViewScope,
          globalMode: viewMode,
          values,
        };
      });
    },
    [disclosure, messageViewScope, viewMode],
  );
  const modeText = useAgentMessages("agents-chat-message");
  useEffect(() => {
    if (!preferenceError) return;
    toast.error(modeText.storageError.value, {
      description: modeText.storageErrorDescription.value,
    });
    clearPreferenceError();
  }, [preferenceError, clearPreferenceError, modeText]);

  const { scrollToPlanApprovalEvent } = useAiChatContextEvent();
  const fallbackScrollToPlanEvent = useEventEmitter<ScrollToPlanApprovalEvent>();
  const resolvedScrollToPlanEvent =
    scrollToPlanApprovalEvent ?? fallbackScrollToPlanEvent;
  const focusNonceRef = useRef(0);
  const [focusedPlanTarget, setFocusedPlanTarget] = useState<{
    messageId: string;
    toolId?: string;
    nonce: number;
  } | null>(null);
  const [scrollToMessageRequest, setScrollToMessageRequest] = useState<{
    messageId: string;
    nonce: number;
  } | null>(null);

  resolvedScrollToPlanEvent.useSubscription((event) => {
    if (
      event.conversationId &&
      conversationId &&
      event.conversationId !== conversationId
    ) {
      return;
    }
    focusNonceRef.current += 1;
    const nonce = focusNonceRef.current;
    const rowMode =
      (messageViewOverrides.scope === messageViewScope &&
      messageViewOverrides.globalMode === viewMode
        ? messageViewOverrides.values.get(event.messageId)
        : undefined) ?? viewMode;
    if (event.toolId) {
      disclosure.set(
        event.messageId,
        DisclosureScope.Tool,
        event.toolId,
        true,
        rowMode,
      );
    }
    setScrollToMessageRequest({ messageId: event.messageId, nonce });
    setFocusedPlanTarget({
      messageId: event.messageId,
      toolId: event.toolId,
      nonce,
    });
  });

  const renderMessage = useCallback(
    (item: ChatItem) => (
      <ChatMessageRow
        item={item}
        conversationId={conversationId}
        conversationRole={conversationRole}
        onUserInputAnswer={onUserInputAnswer}
        onPlanApproval={onPlanApproval}
        planApprovalState={planApprovalState}
        focusedPlanTool={
          focusedPlanTarget && focusedPlanTarget.messageId === item.id
            ? {
                toolId: focusedPlanTarget.toolId,
                nonce: focusedPlanTarget.nonce,
              }
            : undefined
        }
        showWorkingIndicator={showWorkingIndicator}
        viewMode={activeMessageViewOverrides?.get(item.id) ?? viewMode}
        onMessageViewModeChange={handleMessageViewModeChange}
        disclosure={disclosure}
        formatMessageTime={resolvedFormatMessageTime}
        onCancelQueuedMessage={onCancelQueuedMessage}
        onSteerQueuedMessage={onSteerQueuedMessage}
        canSteer={isExecuting}
        highlightSteerId={highlightSteerId}
        renderAssistantMessageFooter={renderAssistantMessageFooter}
        renderAssistantMessageStatsActions={renderAssistantMessageStatsActions}
      />
    ),
    [
      conversationId,
      conversationRole,
      onCancelQueuedMessage,
      onSteerQueuedMessage,
      isExecuting,
      highlightSteerId,
      onPlanApproval,
      planApprovalState,
      focusedPlanTarget,
      onUserInputAnswer,
      showWorkingIndicator,
      viewMode,
      activeMessageViewOverrides,
      handleMessageViewModeChange,
      resolvedFormatMessageTime,
      renderAssistantMessageFooter,
      renderAssistantMessageStatsActions,
      disclosure,
    ],
  );

  return (
    <div
      ref={scrollRootRef}
      className={cn(
        "relative flex size-full min-h-0 min-w-0 flex-col overflow-hidden",
        className,
      )}
    >
      {canSwitchMessageView && (
        <div className="pointer-events-none absolute right-3 top-2 z-10 sm:right-8">
          <MessageViewSwitcher
            className="pointer-events-auto border bg-background/95 shadow-xs"
            value={viewMode}
            onValueChange={handleViewModeChange}
          />
        </div>
      )}
      <VirtualizedMessageList
        items={chatList}
        isExecuting={isExecuting}
        className="relative min-h-0 min-w-0 flex-1"
        contentClassName={contentClassName}
        hasOlderMessages={hasOlderMessages}
        isLoadingOlder={isLoadingOlder}
        onLoadOlderMessages={onLoadOlderMessages}
        showMessageNavigator={showMessageNavigator}
        conversationRole={conversationRole}
        scrollToMessageRequest={scrollToMessageRequest}
        renderItem={renderMessage}
      />
    </div>
  );
}

/**
 * 单条聊天消息行
 *
 * 对未加载事件内容的占位项（loaded=false）挂 IntersectionObserver，
 * 进入视口时通过 messageLoadRequestEvent 触发按需加载（复用 useChat.loadMessageEvents）。
 *
 * 覆盖以下场景：
 * 1. 初始化时 calcInitialLoadCount 只覆盖视口附近的消息，更早的占位项需要按需加载
 * 2. loadOlderMessages 加载新一页元数据后只批量加载尾部 loadCount 条，
 *    剩余占位项在用户继续向上滚动时按需加载
 *
 * @author 思追(shaco)
 */
const ChatMessageRow = memo(function ChatMessageRow({
  item,
  conversationId,
  conversationRole,
  onUserInputAnswer,
  onPlanApproval,
  planApprovalState,
  focusedPlanTool,
  showWorkingIndicator,
  viewMode,
  onMessageViewModeChange,
  disclosure,
  onCancelQueuedMessage,
  onSteerQueuedMessage,
  canSteer,
  highlightSteerId,
  formatMessageTime,
  renderAssistantMessageFooter,
  renderAssistantMessageStatsActions,
}: {
  item: ChatItem;
  conversationId?: string;
  /** 当前视图的会话角色，决定协作消息的渲染方向。 */
  conversationRole: ConversationExecutionContext;
  onUserInputAnswer?: (
    params: UserInputAnswerMessageParams,
  ) => Promise<UserInputAnswerOutput>;
  onPlanApproval?: (
    params: PlanApprovalMessageParams,
  ) => PlanApprovalHandlerResult;
  planApprovalState?: PlanApprovalStateView;
  focusedPlanTool?: { toolId?: string; nonce: number };
  showWorkingIndicator: boolean;
  viewMode: AgentsChatMessageViewMode;
  onMessageViewModeChange: (
    messageId: string,
    mode: AgentsChatMessageViewMode,
  ) => void;
  disclosure: MessageDisclosureState;
  onCancelQueuedMessage?: (messageId: string) => Promise<void>;
  onSteerQueuedMessage?: (messageId: string) => Promise<void>;
  /** 当前是否存在活动回合；插入当前执行只在这种情况下可用。 */
  canSteer: boolean;
  /** 需要定位高亮的插队消息 ID。 */
  highlightSteerId?: string;
  formatMessageTime?: (value: string) => string;
  renderAssistantMessageFooter?: (
    context: AgentsChatAssistantMessageFooterContext,
  ) => React.ReactNode;
  renderAssistantMessageStatsActions?: (
    context: AgentsChatAssistantMessageFooterContext,
  ) => React.ReactNode;
}) {
  const access = useAiChatAccess();
  const t = useAgentMessages("agents-chat-message");
  const formatTime: (value: string) => string =
    formatMessageTime ?? ((value) => formatMessageClock(value));
  const ref = useRef<HTMLDivElement>(null);
  const { messageLoadRequestEvent } = useAiChatContextEvent();
  const {
    id,
    loading,
    loaded,
    user,
    assistant,
    status,
    streamRecoveryState,
    renderVersion,
    createdTime,
    placement,
  } = item;
  const projection = buildAssistantTurnProjection(assistant, loading);
  const presentation = describeExecution(
    user,
    item.executionType,
    conversationRole,
  );
  const badgeLabel = presentation.badge
    ? {
        "parent-turn": t.parentTurn,
        "parent-steer": t.parentSteer,
      }[presentation.badge]
    : undefined;
  const [cancellingQueue, setCancellingQueue] = useState(false);
  const [steeringQueue, setSteeringQueue] = useState(false);
  const statsViewAction = (
    <MessageViewToggle
      value={viewMode}
      onValueChange={(mode) => onMessageViewModeChange(id, mode)}
    />
  );

  const cancelQueue = async () => {
    if (!onCancelQueuedMessage || cancellingQueue) return;
    access.requireAccess("execute");
    setCancellingQueue(true);
    try {
      await onCancelQueuedMessage(id);
    } catch (error) {
      console.error("取消排队消息失败", error);
      toast.error(t.cancelQueuedFailed);
    } finally {
      setCancellingQueue(false);
    }
  };

  /** 失败原因由后端业务码决定，拿不到业务码时退回通用文案。 */
  const steerFailureMessage = (error: unknown) => {
    switch (resolveAgentMessageSteerFailure(error)) {
      case AgentMessageSteerFailure.NOT_RUNNING:
        return t.notRunning;
      case AgentMessageSteerFailure.NOT_STEERABLE:
        return t.steerNotSteerable;
      default:
        return t.steerFailed;
    }
  };

  const steerQueue = async () => {
    if (!onSteerQueuedMessage || steeringQueue) return;
    access.requireAccess("execute");
    setSteeringQueue(true);
    try {
      await onSteerQueuedMessage(id);
    } catch (error) {
      console.error("插入排队消息失败", error);
      toast.error(steerFailureMessage(error));
    } finally {
      setSteeringQueue(false);
    }
  };

  useEffect(() => {
    if (loaded) return;
    const el = ref.current;
    if (!el || !conversationId) return;
    const chatContainer = el.closest<HTMLElement>("[data-chat-container]");
    const scrollContent =
      chatContainer?.querySelector<HTMLElement>("[data-chat-scroll]");
    const scrollContainer = scrollContent?.parentElement;
    if (!scrollContainer) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          messageLoadRequestEvent.emit({ conversationId, messageId: id });
          io.disconnect();
        }
      },
      { root: scrollContainer, rootMargin: "600px 0px", threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [loaded, id, conversationId, messageLoadRequestEvent]);

  // 内部来源消息在排队阶段没有可展示内容（用户也无法操作），整行隐藏，避免空标签块。
  if (
    status === ConversationMessageStatus.QUEUED &&
    !presentation.queueable
  ) {
    return null;
  }

  const badgeNode = badgeLabel ? (
    <span className="mb-1.5 flex items-center gap-1 text-xs text-muted-foreground">
      <CornerDownRightIcon className="size-3 shrink-0" aria-hidden="true" />
      {badgeLabel}
    </span>
  ) : null;

  // 仅当存在可见正文时才提供复制入口；纯附件消息没有可复制内容。
  const copyableUserText =
    user?.text && user.text.trim() ? user.text : undefined;

  const messageContent = (
    <div className="flex flex-col gap-4">
      {presentation.label && (
        <ExecutionOriginNotice label={presentation.label} />
      )}
      {presentation.surface === "user-bubble" && user && (
        <Message from="user" className="items-end">
          {/* 附件与图片编辑意图放在正文上方，并随消息整体右对齐。 */}
          <UserMessageAttachments attachments={user.attachments ?? []} />
          <UserMessageImageIntents
            intents={user.imageEditIntents ?? []}
            conversationId={conversationId}
          />
          <UserMessageReferences references={user.referenceConversations ?? []} />
          {(copyableUserText || badgeNode) && (
            <MessageContent>
              {badgeNode}
              <UserMessageText text={copyableUserText} />
            </MessageContent>
          )}
          {/* 时间与复制入口共用 hover 行，时间在按钮之前。 */}
          {(createdTime || copyableUserText) && (
            <div className="-mt-1 flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1 self-end opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-sm:opacity-100">
              {createdTime ? (
                <time
                  dateTime={createdTime}
                  className="px-1 text-[11px] leading-none text-muted-foreground tabular-nums whitespace-nowrap"
                >
                  {formatTime(createdTime)}
                </time>
              ) : null}
              {copyableUserText ? (
                <button
                  type="button"
                  onClick={() =>
                    void copyMessageText(copyableUserText, {
                      success: t.copied,
                      failure: t.copyFailed,
                    })
                  }
                  aria-label={t.copyUserMessage.value}
                  title={t.copyUserMessage.value}
                  className="rounded p-1 text-muted-foreground transition-opacity hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <CopyIcon size={14} />
                </button>
              ) : null}
            </div>
          )}
        </Message>
      )}
      {/* 等待插入当前回合的消息只以用户气泡出现在正文末尾，不叠加排队标签与操作。 */}
      {status === ConversationMessageStatus.QUEUED &&
        presentation.queueable &&
        placement !== AgentMessagePlacement.STEERING && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ClockIcon className="size-3.5" />
            <span>{t.queued}</span>
            {access.decisionFor("execute") && (
              <PermissionExplanation
                decision={access.decisionFor("execute")!}
                subject={t.cancelQueued.value}
              />
            )}
            {onSteerQueuedMessage && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={
                  steeringQueue ||
                  cancellingQueue ||
                  !access.canExecute ||
                  !canSteer
                }
                aria-label={t.steerQueued.value}
                onClick={() => void steerQueue()}
              >
                {steeringQueue ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  t.steerQueued
                )}
              </Button>
            )}
            {onCancelQueuedMessage && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={cancellingQueue || !access.canExecute}
                aria-label={t.cancelQueued.value}
                onClick={() => void cancelQueue()}
              >
                {cancellingQueue ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  t.cancelQueued
                )}
              </Button>
            )}
          </div>
        )}
      {status === ConversationMessageStatus.CANCELLED && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <XCircleIcon className="size-3.5" />
          <span>{t.cancelled}</span>
        </div>
      )}
      {loaded ? (
        assistant.length > 0 && (
          <AssistantMessageBlock
            key={`${id}-${renderVersion ?? 0}`}
            assistant={assistant}
            projection={projection}
            status={status}
            conversationId={conversationId}
            messageId={id}
            onUserInputAnswer={onUserInputAnswer}
            onPlanApproval={onPlanApproval}
            planApprovalState={planApprovalState}
            focusedPlanTool={focusedPlanTool}
            viewMode={viewMode}
            statsViewAction={statsViewAction}
            chatItem={item}
            disclosure={disclosure}
            formatMessageTime={formatMessageTime}
            highlightSteerId={highlightSteerId}
            footer={renderAssistantMessageFooter?.({
              chatItem: item,
              conversationId,
            })}
            statsActions={renderAssistantMessageStatsActions?.({
              chatItem: item,
              conversationId,
            })}
          />
        )
      ) : (
        <Message from="assistant">
          <MessageContent>
            {/* 未加载事件的行按最终布局渲染骨架，避免单行 spinner 展开成整段回答时的二次跳变。 */}
            <div
              aria-hidden="true"
              className="flex w-full max-w-xl flex-col gap-2 py-1"
            >
              <span className="h-3 w-2/5 rounded bg-muted/60" />
              <span className="h-3 w-4/5 rounded bg-muted/60" />
              <span className="h-3 w-3/5 rounded bg-muted/60" />
            </div>
            <span className="sr-only">{t.messageLoading}</span>
          </MessageContent>
        </Message>
      )}
      {loading &&
        status === ConversationMessageStatus.PENDING &&
        showWorkingIndicator &&
        !streamRecoveryState && (
          <ChatWorkingIndicator
            startedAt={item.startedAt}
            viewMode={viewMode}
            state={projection.workingState}
          />
        )}
    </div>
  );

  return (
    <div ref={ref} data-message-id={id}>
      {messageContent}
    </div>
  );
});

interface UserMessageTextProps {
  text?: string;
}

/**
 * 用户正文按原文保留换行。
 *
 * Markdown 把段内单个换行当作软换行，只输出一个 `\n` 文本节点；Streamdown 根节点
 * 默认带 `whitespace-normal`，浏览器会把它折叠成空格，用户按 Shift+Enter 输入的换行
 * 就全部挤成一行。用户气泡追加 `whitespace-pre-wrap`（覆盖 Streamdown 该默认值），
 * 助手回复仍保持 Markdown 软换行语义不变。
 */
function UserMessageText({ text }: UserMessageTextProps) {
  const t = useAgentMessages("agents-chat-message");
  const contentRef = useRef<HTMLDivElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const updateOverflowState = useCallback(() => {
    if (isExpanded) return;

    const content = contentRef.current;
    if (!content) return;

    setIsOverflowing(content.scrollHeight > content.clientHeight + 1);
  }, [isExpanded]);

  useLayoutEffect(() => {
    updateOverflowState();
  }, [text, updateOverflowState]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    const resizeObserver = new ResizeObserver(updateOverflowState);
    resizeObserver.observe(content);

    return () => resizeObserver.disconnect();
  }, [updateOverflowState]);

  const handleToggle = () => {
    setIsExpanded((expanded) => !expanded);
  };

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <div
        ref={contentRef}
        className={cn(
          "min-w-0 max-w-full leading-5 [overflow-wrap:anywhere]",
          !isExpanded && "max-h-40 overflow-hidden",
        )}
      >
        <MessageResponse className="whitespace-pre-wrap">{text}</MessageResponse>
      </div>
      {isOverflowing && (
        <div
          className={cn(
            "relative flex w-full items-center",
            !isExpanded &&
              "-mt-6 bg-gradient-to-t from-secondary via-secondary/95 to-secondary/0 pt-6",
          )}
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2.5 self-start bg-transparent hover:bg-foreground/10"
            aria-expanded={isExpanded}
            aria-label={
              isExpanded
                ? t.collapseUserMessage.value
                : t.expandUserMessage.value
            }
            onClick={handleToggle}
          >
            {isExpanded ? t.collapseUserMessage : t.expandUserMessage}
            {isExpanded ? (
              <ChevronUpIcon data-icon="inline-end" />
            ) : (
              <ChevronDownIcon data-icon="inline-end" />
            )}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * 执行中插入的用户消息气泡。
 *
 * 事件自带正文、附件、引用与时间，因此不按 steerMessageId 回查消息，避免逐条消息的事件请求。
 */
function UserSteerMessage({
  event,
  formatTime,
  highlighted = false,
}: {
  event: AiChatUserSteerEvent;
  formatTime: (value: string) => string;
  highlighted?: boolean;
}) {
  const text = event.query.trim() ? event.query : undefined;
  const rootRef = useRef<HTMLDivElement>(null);

  // 从消息详情或回放跳转过来时，把命中的插话滚动到可视区域。
  useEffect(() => {
    if (!highlighted) return;
    rootRef.current?.scrollIntoView({ block: "center" });
  }, [highlighted]);

  return (
    <div
      ref={rootRef}
      id={`steer-${event.steerMessageId}`}
      className={cn(
        "flex flex-col gap-4 rounded-xl transition-shadow",
        highlighted && "ring-2 ring-primary/60",
      )}
    >
      <Message from="user" className="items-end">
        <UserMessageAttachments attachments={event.attachments ?? []} />
        <UserMessageImageIntents intents={event.imageEditIntents ?? []} />
        <UserMessageReferences
          references={event.referenceConversations ?? []}
        />
        {text && (
          <MessageContent>
            <UserMessageText text={text} />
          </MessageContent>
        )}
        {event.createdTime && (
          <div className="-mt-1 flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1 self-end opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-sm:opacity-100">
            <time
              dateTime={event.createdTime.toISOString()}
              className="px-1 text-[11px] leading-none text-muted-foreground tabular-nums whitespace-nowrap"
            >
              {formatTime(event.createdTime.toISOString())}
            </time>
          </div>
        )}
      </Message>
    </div>
  );
}

/**
 * 对话执行中提示。
 *
 * 仅在消息尚未结束时挂载，通过每秒刷新当前时间实时展示已执行时长。
 */
function ChatWorkingIndicator({
  startedAt,
  viewMode,
  state,
}: {
  startedAt?: number;
  viewMode: AgentsChatMessageViewMode;
  state?: AssistantWorkingState;
}) {
  const t = useAgentMessages("agents-chat-message");
  const initialStartedAtRef = useRef(startedAt ?? Date.now());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, MS_PER_SECOND);

    return () => window.clearInterval(timer);
  }, []);

  const duration = formatWorkingDuration(initialStartedAtRef.current, now);
  const workingText =
    viewMode === "full"
      ? t.working.value
      : getCompactWorkingText(state, {
          thinking: t.workingThinking.value,
          executingTools: t.workingExecutingTools.value,
          compressingContext: t.workingCompressingContext.value,
        });

  return (
    <span className="text-xs text-muted-foreground">
      <Shimmer as="span">{workingText}</Shimmer>
      &nbsp;&nbsp;
      <span>(&nbsp;{duration}&nbsp;)</span>
    </span>
  );
}

function getCompactWorkingText(
  state: AssistantWorkingState | undefined,
  text: {
    thinking: string;
    executingTools: string;
    compressingContext: string;
  },
): string {
  switch (state) {
    case "executing-tools":
      return text.executingTools;
    case "compressing-context":
      return text.compressingContext;
    case "thinking":
    default:
      return text.thinking;
  }
}

/**
 * 助手消息块组件
 *
 * 包裹 CitationContext.Provider，为引用渲染提供数据
 *
 * @author 思追(shaco)
 */
function AssistantMessageBlock({
  assistant,
  projection,
  status,
  conversationId,
  messageId,
  onUserInputAnswer,
  onPlanApproval,
  planApprovalState,
  focusedPlanTool,
  viewMode,
  statsViewAction,
  footer,
  statsActions,
  chatItem,
  disclosure,
  formatMessageTime,
  highlightSteerId,
}: {
  assistant: AssistantChatMessage[];
  projection: AssistantTurnProjection;
  status?: string;
  conversationId?: string;
  messageId: string;
  onUserInputAnswer?: (
    params: UserInputAnswerMessageParams,
  ) => Promise<UserInputAnswerOutput>;
  onPlanApproval?: (
    params: PlanApprovalMessageParams,
  ) => PlanApprovalHandlerResult;
  planApprovalState?: PlanApprovalStateView;
  focusedPlanTool?: { toolId?: string; nonce: number };
  viewMode: AgentsChatMessageViewMode;
  statsViewAction?: React.ReactNode;
  footer?: React.ReactNode;
  statsActions?: React.ReactNode;
  chatItem: ChatItem;
  disclosure: MessageDisclosureState;
  formatMessageTime?: (value: string) => string;
  /** 需要定位高亮的插队消息 ID。 */
  highlightSteerId?: string;
}) {
  const t = useAgentMessages("agents-chat-message");
  const { httpClient } = useAiChatContext();
  const fetchMetadata = useCitationMetadata(httpClient);
  const formatTime: (value: string) => string =
    formatMessageTime ?? ((value) => formatMessageClock(value));
  const [citationSheetOpen, setCitationSheetOpen] = useState(false);
  const [activeCitationKeys, setActiveCitationKeys] = useState<CitationKey[]>(
    [],
  );

  const openCitationSheet = (keys: CitationKey[]) => {
    setActiveCitationKeys(keys);
    setCitationSheetOpen(true);
  };

  const citationValue = useCitationData(
    assistant,
    fetchMetadata,
    openCitationSheet,
  );
  const assistantText = projection.items
    .flatMap((item) =>
      item.kind === "reply"
        ? [item.events.map((event) => event.message).join("")]
        : [],
    )
    .join("\n\n");
  const hasManualInterruptEvent = assistant.some(
    (event) => event.type === AiChatEventTypeEnum.ManualInterrupt,
  );
  const messageInterrupted =
    status === ConversationMessageStatus.INTERRUPTED || hasManualInterruptEvent;
  const showInterruptIndicator =
    status === ConversationMessageStatus.INTERRUPTED &&
    !hasManualInterruptEvent;
  const endEvent = [...assistant]
    .reverse()
    .find((event): event is import("@lingya-ai/agents-sdk/browser").AiChatEndBriefEvent => !("rawJson" in event) && event.type === AiChatEventTypeEnum.End);
  const executionStats = (
    <TurnExecutionStats
      item={chatItem}
      endDuration={endEvent?.executionTimeMillis}
      usage={endEvent?.totalUsage}
      terminalTime={chatItem.terminalTime}
      formatMessageTime={formatMessageTime}
    />
  );

  return (
    <CitationContext.Provider value={citationValue}>
      <Message from="assistant" className="gap-3">
        <AssistantTurnProcess
          projection={projection}
          executing={
            !endEvent &&
            (chatItem.loading ||
              status === ConversationMessageStatus.PENDING) &&
            (status === undefined || !isTerminalMessageStatus(status))
          }
          viewMode={viewMode}
          messageId={messageId}
          disclosure={disclosure}
          toolProps={{
            conversationId,
            messageId,
            messageInterrupted,
            onUserInputAnswer,
            onPlanApproval,
            planApprovalState,
            focusedPlanTool,
          }}
          renderStandalone={(event) => (
            <AssistantMessageContent
              item={event}
              conversationId={conversationId}
              copyText={
                event.type === AiChatEventTypeEnum.End
                  ? assistantText
                  : undefined
              }
              executionStats={event === endEvent ? executionStats : undefined}
              viewAction={event === endEvent ? statsViewAction : undefined}
              statsActions={event === endEvent ? statsActions : undefined}
            />
          )}
          renderSteer={(event) => (
            <UserSteerMessage
              event={event}
              formatTime={formatTime}
              highlighted={event.steerMessageId === highlightSteerId}
            />
          )}
        />
        {showInterruptIndicator && (
          <div className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
            <PauseIcon className="size-3" />
            <span>{t.interrupted}</span>
            <span className="opacity-50">·</span>
            <span>{t.interruptedDescription}</span>
            {assistantText && (
              <button
                type="button"
                onClick={() =>
                  copyMessageText(assistantText, {
                    success: t.copied,
                    failure: t.copyFailed,
                  })
                }
                aria-label={t.copyReply.value}
                className="ml-1 rounded p-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CopyIcon size={12} />
              </button>
            )}
          </div>
        )}
        {!endEvent && executionStats}
        {footer}
      </Message>
      <KnowledgeCitationSheet
        open={citationSheetOpen}
        activeKeys={activeCitationKeys}
        onOpenChange={setCitationSheetOpen}
      />
    </CitationContext.Provider>
  );
}

/**
 * 渲染助手消息内容
 * 仅处理非工具类事件，工具事件由 ToolEventsBlock 统一渲染
 *
 * @param props - 组件属性
 * @param props.item - 助手消息事件
 * @param props.copyText - 整条回复的完整文本，用于复制按钮
 * @returns 消息内容 JSX
 * @author 思追(shaco)
 */
function AssistantMessageContent({
  item,
  conversationId,
  copyText,
  executionStats,
  viewAction,
  statsActions,
}: {
  item: AssistantChatMessage;
  conversationId?: string;
  copyText?: string;
  executionStats?: React.ReactNode;
  viewAction?: React.ReactNode;
  statsActions?: React.ReactNode;
}) {
  const t = useAgentMessages("agents-chat-message");

  if ('rawJson' in item) return <pre className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{item.rawJson}</pre>;
  switch (item.type) {
    case AiChatEventTypeEnum.CompressorContextStart:
      return (
        <div className="flex items-center gap-2 text-muted-foreground text-sm">
          <Loader2 className="size-4 animate-spin" />
          <span>{t.compressingContext}</span>
        </div>
      );

    case AiChatEventTypeEnum.CompressorContextEnd:
      return (
        <Checkpoint>
          <CheckpointIcon />
          <CheckpointTrigger>{t.compressContext}</CheckpointTrigger>
        </Checkpoint>
      );

    case AiChatEventTypeEnum.Message:
      return (
        <MessageContent>
          <CitationMessageResponse>{item.message}</CitationMessageResponse>
        </MessageContent>
      );

    case AiChatEventTypeEnum.End:
      return (
        <div className="flex flex-col">
          {((item.artifacts?.length ?? 0) > 0 ||
            (item.nonFileArtifacts?.length ?? 0) > 0) && (
            <AssistantMessageArtifacts
              artifacts={item.artifacts ?? []}
              nonFileArtifacts={item.nonFileArtifacts}
              conversationId={conversationId}
            />
          )}
          <ChatEndMetrics
            copyText={copyText}
            executionStats={executionStats}
            viewAction={viewAction}
            actions={statsActions}
          />
        </div>
      );

    case AiChatEventTypeEnum.ManualInterrupt:
      return (
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
            <PauseIcon className="size-3" />
            <span>{t.interrupted}</span>
            <span className="opacity-50">·</span>
            <span>{t.interruptedDescription}</span>
          </div>
        </div>
      );

    case AiChatEventTypeEnum.Error:
      return (
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5 pt-1 text-xs text-destructive">
            <XCircleIcon className="size-3" />
            <span>{item.message}</span>
          </div>
        </div>
      );

    case AiChatEventTypeEnum.CompactorWarning:
      return (
        <div
          className={cn(
            "flex items-center gap-1.5 pt-1 text-xs",
            item.level === CompactorWarningLevelEnum.LOCKED
              ? "text-destructive"
              : "text-warning",
          )}
        >
          <AlertTriangleIcon className="size-3 shrink-0" />
          <span className="font-medium">
            {item.level === CompactorWarningLevelEnum.LOCKED
              ? t.compactorWarningLockedTitle.value
              : t.compactorWarningDegradeTitle.value}
          </span>
          <span className="opacity-70">·</span>
          <span>{item.warning}</span>
        </div>
      );

    default:
      return null;
  }
}
