"use client";
import { useConversationLifecycle } from "../hooks/use-chat/use-conversation-lifecycle";
import {
  ConversationArchiveNotice,
  ConversationLifecycleUnavailable,
} from "./conversation-archive-controls";
import { useAgentGoal } from "../hooks/use-chat/use-agent-goal";
import { useConversationMessageSync } from "../hooks/use-chat/use-conversation-message-sync";
import { AgentGoalPhase } from "../hooks/use-chat/agent-goal-schema";

import {
  findPlanToolTargetByMessage,
  findRecoverablePlanApprovalTarget,
  resolvePlanSnapshotStateFromChatList,
  usePendingPlanApproval,
} from "./use-pending-plan-approval";
import { usePendingUserInput } from "./use-pending-user-input";
import { usePlanApprovalState } from "./use-plan-approval-state";
import {
  useUserInputDraftProgress,
  useUserInputState,
} from "./use-user-input-state";
import { buildAskUserQuestionAnswerFromChatInput } from "../lib/ask-user-question";
import { usePlanModeConfigRefresh } from "./use-plan-mode-config-refresh";
import { resolveTaskProgressTurnStatus } from "./task-progress-panel";

import { useAiChatAccess } from "./use-ai-chat-access";

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { ConversationEmptyState } from "../components/conversation";
import { Loader } from "../components/loader";
import { useChatStreamTransportPreference } from "../hooks/use-chat/chat-stream-transport";
import {
  AiChatEventTypeEnum,
  ToolCallStatusEnum,
} from "../hooks/use-chat/schema";
import {
  type ChatItem,
  type SendCallback,
  type UserChatQuery,
} from "../hooks/use-chat/types";
import { type AgentsConfig } from "../hooks/use-chat/use-agents-config";
import { useEffectiveAgentsConfig } from "../hooks/use-chat/use-effective-agents-config";
import { useChatClientCacheKey } from "../hooks/use-chat/use-chat-client-cache-key";
import { notifyChatSubmitError } from "../lib/chat-submit-error";
import { useChatReadiness } from "../hooks/use-chat/use-chat-readiness";
import { useChat } from "../hooks/use-chat/use-chat";
import { useSubagentTasks } from "../hooks/use-chat/use-subagent-tasks";
import { useConversationOperations } from "../hooks/use-chat/use-conversation-operations";
import {
  useSubmitPlanApproval,
  useSubmitUserInputAnswer,
  type PlanApprovalMessageParams,
  type PlanApprovalOutput,
  type UserInputAnswerMessageParams,
} from "../hooks/use-chat/use-hitl";
import {
  AgentsChatConfig,
  AgentsChatInput,
  type AgentsChatInputInsertTextOptions,
  type AgentsChatInputProps,
} from "./agents-chat-input";
import { ChatStreamStatusPanel } from "./chat-stream-status-panel";
import { shouldAutomaticallyLoadContextUsage } from "./context-compaction-command";
import {
  AgentsChatMessage,
  type AgentsChatAssistantMessageFooterContext,
} from "./agents-chat-message";
import { formatElementAnnotationsSummary } from "./user-message-element-annotations";

export type { AgentsChatAssistantMessageFooterContext } from "./agents-chat-message";
export type {
  AgentsChatInputInsertTextOptions,
  AgentsChatInputRenderHeaderOptions,
} from "./agents-chat-input";
import { AiChatConfigContextProvider } from "./config";
import { useAiChatContext } from "./context";
import { createMessageQueueView } from "./message-queue-view";
import { useRequest } from "../../api/hooks/use-request/index";
import { Button } from "../../ui/components/button";
import { Alert, AlertDescription } from "../../ui/components/alert";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../ui/components/empty";
import { MessageSquare, RefreshCw, TriangleAlert } from "lucide-react";
import { cn } from "../../ui/lib/utils";
import { toast } from "../../ui/components/sonner";
import { useAgentMessages } from "../../i18n/runtime";
import {
  AiChatContextEventProvider,
  type ChatInputImageEditIntentEvent,
  useAiChatContextEventValue,
} from "./events";
import {
  ImageMaskEditorDialog,
  type ImageMaskEditorResult,
  type ImageMaskEditorTarget,
} from "./image-editor/image-mask-editor-dialog";
import {
  AgentsChatWorkspaceLayout,
  type AgentsChatWorkspaceOptions,
} from "./agents-chat-workspace-layout";
import {
  WorkspaceControllerProvider,
  useWorkspaceController,
  type WorkspacePlanApprovalControls,
} from "./workspace-controller";
import {
  type AiChatEvent,
  type AiChatToolExecutionEvent,
  type Artifacts,
} from "../hooks/use-chat/schema";
import { findLatestTaskProgress } from "../hooks/use-chat/history-replay";
import type { WorkspaceNonFileArtifact } from "../hooks/use-chat/workspace-non-file-artifact-schema";

const CONTEXT_USAGE_POLLING_INTERVAL = 15_000;
const CONTEXT_USAGE_STALE_TIME = 1_000;

/** 获取最近一次正常结束消息的上下文窗口占用比例。 */
function getLatestMessageContextUsageRatio(
  chatList: readonly ChatItem[],
): number | null {
  for (
    let messageIndex = chatList.length - 1;
    messageIndex >= 0;
    messageIndex--
  ) {
    const assistantEvents = chatList[messageIndex]?.assistant;
    if (!assistantEvents) continue;

    for (
      let eventIndex = assistantEvents.length - 1;
      eventIndex >= 0;
      eventIndex--
    ) {
      const event = assistantEvents[eventIndex];
      if (event && !("rawJson" in event) && event.type === AiChatEventTypeEnum.End) {
        return event.messageContextUsageRatio ?? null;
      }
    }
  }

  return null;
}

function getTerminalWorkspaceArtifacts(event: AiChatEvent):
  | {
      terminalType: "end";
      artifacts: Artifacts[];
      nonFileArtifacts: WorkspaceNonFileArtifact[];
    }
  | undefined {
  if ("rawJson" in event || event.type !== AiChatEventTypeEnum.End) {
    return undefined;
  }

  return {
    terminalType: "end",
    artifacts: event.artifacts ?? [],
    nonFileArtifacts: event.nonFileArtifacts as WorkspaceNonFileArtifact[],
  };
}

/** 外部业务协作写锁（与 RBAC 权限及 `readOnly` 正交：保留实时 SSE 订阅与消息同步，仅锁定全部写操作入口）。 */
export type AgentsChatInteractionLock = {
  /** 是否处于协作只读锁定态。 */
  locked: boolean;
  /** 可选锁定原因文案，展示在输入框提示区，不伪装成 RBAC 缺权。 */
  reason?: string;
};

/**
 * 智能体聊天组件属性
 */
export type AgentsChatProps = {
  /** 标准目标控制面默认启用，宿主可显式关闭。 */
  goal?: { enabled?: boolean };

  /**
   * 对话id
   */
  conversationId?: string;

  /**
   * 输入框相关属性
   */
  input: Pick<
    AgentsChatInputProps,
    | "placeholder"
    | "draftScopeKey"
    | "inputSuggestions"
    | "selectedSkills"
    | "onSelectedSkillsConsumed"
    | "onRestoreSelectedSkills"
    | "onSelectedSkillsUnavailable"
    | "submissionBlocked"
    | "showContextWindowUsage"
    | "showContextCompactionCommand"
    | "renderHeader"
    | "elementAnnotations"
    | "onRestoreElementAnnotations"
    | "showModelSelector"
    | "showNewConversation"
    | "onNewConversation"
    | "showThinkingToggle"
    | "showAttachments"
    | "showWorkspace"
    | "workspaceLabel"
  >;

  /**
   * 是否为只读模式。只读模式仅展示历史消息，不显示输入框或待处理交互操作
   */
  readOnly?: boolean;

  /**
   * 空状态配置（可选）
   */
  emptyState?: {
    /** 空状态标题 */
    title?: string;
    /** 空状态描述 */
    description?: string;
    /** 空状态图标 */
    icon?: React.ReactNode;
    /** 空状态补充内容，例如任务建议和最近工作。 */
    content?: React.ReactNode;
    /** centered-composer 会把输入框放在首屏任务入口内。 */
    layout?: "default" | "centered-composer";
  };

  /** 配置已加载且无可用模型时替代聊天区，不影响加载和错误状态。 */
  noModelsFallback?: React.ReactNode;

  /** 按业务场景定制配置加载失败说明；未返回内容时展示接口错误消息。 */
  renderConfigErrorDescription?: (error: Error) => React.ReactNode;

  /** 指定场景配置缺失时保留历史和执行控制，并禁用新消息输入。 */
  allowHistoryOnConfigNotInitialized?: { errorMessage: string };

  /**
   * 容器类名（可选）
   */
  className?: string;

  /** 工作区展示配置；不传时使用 auto，根据聊天容器宽度在 split 与 Sheet 间切换。 */
  workspace?: AgentsChatWorkspaceOptions;

  /** 可选覆盖工作区持久化作用域身份键。 */
  workspaceStateIdentity?: string;

  /** 可选工作区持久化作用域键（默认 `chat`，悬浮顾问等独立容器可传独立键防止串扰）。 */
  workspaceStateKey?: string;

  /** 工作区持久化模式（默认 `auto`）。 */
  workspaceStateMode?: "auto" | "off";

  /** 在每条助手消息的末尾渲染业务扩展区域。 */
  renderAssistantMessageFooter?: (
    context: AgentsChatAssistantMessageFooterContext,
  ) => React.ReactNode;

  /** 在助手消息末尾统计行的复制按钮之后渲染业务扩展操作。 */
  renderAssistantMessageStatsActions?: (
    context: AgentsChatAssistantMessageFooterContext,
  ) => React.ReactNode;

  /**
   * 外部业务协作交互锁（例如多人协作时由他人持有写锁）：
   * 保留实时 SSE 订阅、历史消息与同步观察能力，但禁止提交、停止、审批、回执写操作与图片编辑。
   */
  interactionLock?: AgentsChatInteractionLock;

  /**
   * 当前活跃会话的服务端计划模式状态变更通知（只读投影）：
   * 供外部宿主同步感知会话是否仍处于 PlanMode，消除宿主输入门禁盲区。
   */
  onPlanModeChange?: (planMode: boolean) => void;
};

export type AgentsChatInstance = {
  /** 重新开始对话 */
  onRestart: () => Promise<void>;
  /** 停止当前对话 */
  onStop: () => Promise<void>;
  /** 刷新智能体配置 */
  refreshConfig: () => void;
  /** 刷新当前会话运行配置（例如 Portal 切换修订版后同步生图能力）。 */
  refreshConversationConfig: () => void;
  /** 打开当前会话的工作区。 */
  openWorkspace: () => void;
  /** 使用当前配置提交一条宿主提供的消息。 */
  submitMessage: (text: string) => Promise<void>;
  /** 向输入框插入文本并聚焦（不自动发送），便于用户补充说明后提交。 */
  insertInputText: (
    text: string,
    options?: AgentsChatInputInsertTextOptions,
  ) => void;
};

type AgentsChatInstanceControllerProps = {
  chatRef: React.ForwardedRef<AgentsChatInstance>;
  configProvided: boolean;
  onRestart: () => Promise<void>;
  onStop: () => Promise<void>;
  refreshConfig: () => void;
  refreshConversationConfig: () => void;
  submitMessage: (text: string) => Promise<void>;
  insertInputText: (
    text: string,
    options?: AgentsChatInputInsertTextOptions,
  ) => void;
};

/**
 * 将工作区的布局决策保留在 AgentsChat 内部，并向外暴露统一的实例方法。
 */
function AgentsChatInstanceController({
  chatRef,
  configProvided,
  onRestart,
  onStop,
  refreshConfig,
  refreshConversationConfig,
  submitMessage,
  insertInputText,
}: AgentsChatInstanceControllerProps) {
  const { openWorkspace: handleOpenWorkspace } = useWorkspaceController();

  useImperativeHandle(
    chatRef,
    () => ({
      onRestart,
      onStop,
      refreshConfig: configProvided ? () => undefined : refreshConfig,
      refreshConversationConfig: configProvided
        ? () => undefined
        : refreshConversationConfig,
      openWorkspace: handleOpenWorkspace,
      submitMessage,
      insertInputText,
    }),
    [
      configProvided,
      handleOpenWorkspace,
      insertInputText,
      onRestart,
      onStop,
      refreshConfig,
      refreshConversationConfig,
      submitMessage,
    ],
  );

  return null;
}

const readOnlyChatConfig = {
  modelConfig: {
    defaultModel: null,
    modelKeyGroups: [],
  },
  supportAttachmentExt: [],
  maxAttachmentCount: 0,
  imageToolsetCapabilities: null,
} satisfies AgentsConfig;

/**
 * 智能体聊天组件
 *
 * 整合了消息列表和输入框，提供完整的聊天界面
 *
 * @param props - 组件属性
 * @returns 聊天界面 JSX
 * @author 思追(shaco)
 */
export const AgentsChat = forwardRef<AgentsChatInstance, AgentsChatProps>(
  (
    {
      conversationId,
      emptyState,
      noModelsFallback,
      input,
      className,
      readOnly: requestedReadOnly = false,
      goal: goalOptions,
      renderConfigErrorDescription,
      allowHistoryOnConfigNotInitialized,
      workspace,
      workspaceStateIdentity,
      workspaceStateKey,
      workspaceStateMode,
      renderAssistantMessageFooter,
      renderAssistantMessageStatsActions,
      interactionLock,
      onPlanModeChange,
    },
    ref,
  ) => {
    const access = useAiChatAccess();
    const requireChatAccess = access.requireAccess;
    const t = useAgentMessages("agents-chat");

    const {
      httpClient,
      streamTransport: configuredStreamTransport,
      enableStreamProbe,
      onConversationSubmitted: parentOnConversationSubmitted,
      onReadinessChange,
      onConfigReadyChange,
      onConversationStart: parentOnConversationStart,
      onConversationComplete: parentOnConversationComplete,
      onBeforeSubmit,
      onBeforeGoalCreate,
      onConversationCreated: parentOnConversationCreated,
      clearPendingConversationGroupId,
      onUserInputAnswer: externalOnUserInputAnswer,
      onPlanApproval: externalOnPlanApproval,
      onConversationIdChange,
      onChatListChange,
      onToolCall: externalOnToolCall,
    } = useAiChatContext();
    const {
      transport: preferredStreamTransport,
      setTransport: setPreferredStreamTransport,
      error: streamTransportPreferenceError,
      clearError: clearStreamTransportPreferenceError,
    } = useChatStreamTransportPreference();
    const streamTransport =
      configuredStreamTransport ?? preferredStreamTransport;
    const [dismissedBufferedDetection, setDismissedBufferedDetection] =
      useState<number>();

    useEffect(() => {
      if (!streamTransportPreferenceError) return;
      toast.error(t.streamTransportPreferenceSaveFailed.value);
      clearStreamTransportPreferenceError();
    }, [
      clearStreamTransportPreferenceError,
      streamTransportPreferenceError,
      t.streamTransportPreferenceSaveFailed.value,
    ]);

    // 历史 PENDING 重连时的兜底事件发射桥接（避免在 useChat 调用前引用尚未初始化的 eventValue/subagents）。
    const reconnectBridgeRef = useRef<{
      emitStart: (cId: string, mId: string) => void;
      emitComplete: (
        hasError: boolean,
        cId: string,
        mId: string,
        errorMessage?: string,
      ) => void;
      emitEvent: (cId: string, mId: string, event: AiChatEvent) => void;
    }>({
      emitStart: () => undefined,
      emitComplete: () => undefined,
      emitEvent: () => undefined,
    });

    const defaultStreamCallbacks = useMemo(
      () => ({
        onConversationStart: async (cId: string, mId: string) => {
          // 历史 PENDING 重连不含用户输入与新模型选择，严格传合法空 info 且不覆盖已记忆模型。
          await parentOnConversationStart?.(cId, mId, {
            firstUserMessage: "",
            isFirstMessage: false,
          });
          reconnectBridgeRef.current.emitStart(cId, mId);
        },
        onConversationComplete: async (
          hasError: boolean,
          cId: string,
          mId: string,
          errorMessage?: string,
        ) => {
          await parentOnConversationComplete?.(hasError, cId, mId, errorMessage);
          reconnectBridgeRef.current.emitComplete(
            hasError,
            cId,
            mId,
            errorMessage,
          );
        },
        onConsumeEvent: async (
          cId: string,
          mId: string,
          event: AiChatEvent,
        ) => {
          reconnectBridgeRef.current.emitEvent(cId, mId, event);
        },
      }),
      [parentOnConversationComplete, parentOnConversationStart],
    );

    const {
      isInit,
      chatList,
      asyncTasks,
      conversationId: currentConversationId,
      handleSend,
      handleRestart,
      handleStop,
      cancelQueuedMessage,
      isResponding,
      loadOlderMessages,
      loadMessageEvents,
      reloadMessageEvents,
      isLoadingOlder,
      hasOlderMessages,
      streamStatus,
      runStreamProbe,
      reconcileAwaitingUserAction,
      messageSyncAnchor,
      synchronizeMessages,
    } = useChat({
      conversationId: conversationId,
      readEnabled: access.canRead,
      httpClient: httpClient,
      streamTransport: configuredStreamTransport,
      enableStreamProbe,
      defaultStreamCallbacks,
    });

    const lifecycle = useConversationLifecycle({
      httpClient,
      conversationId: currentConversationId,
      enabled:
        !requestedReadOnly &&
        access.canRead &&
        Boolean(conversationId || (!isResponding && chatList.length)),
      allowMissing: !conversationId,
    });
    const readOnly = requestedReadOnly || lifecycle.blocked;
    const interactionLocked = Boolean(interactionLock?.locked);
    const writeDisabled = readOnly || interactionLocked;

    const subagents = useSubagentTasks({
      httpClient,
      conversationId: currentConversationId,
      ready: access.canRead && !isInit,
      executionActive: isResponding,
    });

    const visibleStreamStatus =
      streamTransport === "ws" &&
      (streamStatus.kind === "checking" || streamStatus.kind === "degraded")
        ? ({ kind: "hidden" } as const)
        : streamStatus;
    const bufferedDetection =
      visibleStreamStatus.kind !== "hidden" &&
      visibleStreamStatus.healthStatus === "buffered"
        ? visibleStreamStatus.detectedAt
        : undefined;
    const showTransportSwitch =
      configuredStreamTransport === undefined &&
      streamTransport === "sse" &&
      bufferedDetection !== undefined &&
      dismissedBufferedDetection !== bufferedDetection;
    const handleSwitchToWebSocket = useCallback(() => {
      if (setPreferredStreamTransport("ws")) {
        setDismissedBufferedDetection(bufferedDetection);
      }
    }, [bufferedDetection, setPreferredStreamTransport]);
    const handleContinueSse = useCallback(() => {
      if (setPreferredStreamTransport("sse")) {
        setDismissedBufferedDetection(bufferedDetection);
      }
    }, [bufferedDetection, setPreferredStreamTransport]);

    // 新会话使用 Agent 配置；历史会话额外恢复最近一次使用的模型和思考模式。
    const {
      config: fetchedAgentsConfig,
      loading: configLoading,
      error: configError,
      refreshConfig,
      rememberConversationModel,
      planMode: serverPlanMode,
      thinking: serverThinking,
      thinkingLevel: serverThinkingLevel,
      refreshConversationConfig,
    } = useEffectiveAgentsConfig({
      httpClient,
      conversationId: currentConversationId,
      enabled: !readOnly && access.canRead,
    });
    const agentsConfig = fetchedAgentsConfig || readOnlyChatConfig;
    const effectiveServerPlanMode = Boolean(serverPlanMode);
    useEffect(() => {
      onPlanModeChange?.(effectiveServerPlanMode);
    }, [effectiveServerPlanMode, onPlanModeChange]);
    const goalEnabled =
      !readOnly &&
      access.canRead &&
      access.canExecute &&
      goalOptions?.enabled !== false &&
      Boolean(fetchedAgentsConfig?.goal?.supported);
    const goalController = useAgentGoal({
      httpClient,
      conversationId: currentConversationId,
      enabled: goalEnabled,
      executionActive: isResponding,
      requireAccess: () => requireChatAccess("execute"),
    });
    const goalMessageSync = useConversationMessageSync({
      httpClient,
      conversationId: currentConversationId,
      ready:
        goalEnabled &&
        !isInit &&
        messageSyncAnchor?.conversationId === currentConversationId,
      initialCursorMessageId: messageSyncAnchor?.messageId,
      fast:
        isResponding || goalController.goal?.phase === AgentGoalPhase.Active,
      refreshKey: goalController.invalidated,
      onSynchronize: synchronizeMessages,
    });
    const chatGoalController = goalEnabled
      ? {
          ...goalController,
          error: goalController.error ?? goalMessageSync.error ?? null,
          refresh: async () => {
            await goalController.refresh();
            await goalMessageSync.refreshAsync();
          },
        }
      : undefined;
    const configContextValue = useMemo(
      () => ({ config: agentsConfig }),
      [agentsConfig],
    );
    const renderedConfigErrorDescription = configError
      ? renderConfigErrorDescription?.(configError)
      : undefined;
    const configErrorDescription = configError
      ? (renderedConfigErrorDescription ??
        (configError.message.trim() || t.configUnavailableDescription.value))
      : undefined;
    const canKeepHistoryWithoutConfig = Boolean(
      configError &&
        !fetchedAgentsConfig &&
        allowHistoryOnConfigNotInitialized?.errorMessage ===
          configError.message,
    );

    const eventValue = useAiChatContextEventValue(currentConversationId);
    reconnectBridgeRef.current = {
      emitStart: (cId, mId) => {
        eventValue.conversationStartEvent.emit({
          conversationId: cId,
          messageId: mId,
        });
      },
      emitComplete: (hasError, cId, mId, errorMessage) => {
        eventValue.conversationCompleteEvent.emit({
          hasError,
          conversationId: cId,
          messageId: mId,
          errorMessage,
        });
      },
      emitEvent: (cId, mId, event) => {
        if (event.type === AiChatEventTypeEnum.ToolExecution) {
          const toolEvent = event as AiChatToolExecutionEvent;
          externalOnToolCall?.(toolEvent, {
            conversationId: cId,
            messageId: mId,
          });
          eventValue.toolCallEvent.emit({ event: toolEvent });
          if (
            toolEvent.toolName === "subagent" &&
            toolEvent.status === ToolCallStatusEnum.Success
          ) {
            void subagents.refresh();
          }
        }
        const terminalWorkspaceArtifacts = getTerminalWorkspaceArtifacts(event);
        if (terminalWorkspaceArtifacts) {
          eventValue.terminalWorkspaceArtifactsEvent.emit({
            conversationId: cId,
            messageId: mId,
            ...terminalWorkspaceArtifacts,
          });
        }
      },
    };
    const showContextWindowUsage = input.showContextWindowUsage ?? false;
    const {
      compactConversation,
      getConversationContextUsage,
      moveConversation,
    } = useConversationOperations({ httpClient });
    const contextUsageCacheKey=useChatClientCacheKey(httpClient,"conversation-context-usage",currentConversationId??null);
    const fetchConversationContextUsage = useCallback(async () => {
      if (!currentConversationId || !access.canRead || readOnly) return null;

      return {
        conversationId: currentConversationId,
        usage: await getConversationContextUsage(currentConversationId),
      };
    }, [
      currentConversationId,
      getConversationContextUsage,
      access.canRead,
      readOnly,
    ]);
    const {
      data: conversationContextUsageResult,
      loading: conversationContextUsageLoading,
      refreshAsync: refreshConversationContextUsage,
    } = useRequest(fetchConversationContextUsage, {
      ready:
        access.canRead &&
        shouldAutomaticallyLoadContextUsage({
          conversationId: currentConversationId,
          readOnly,
          showContextWindowUsage,
        }),
      cacheKey: currentConversationId
        ? contextUsageCacheKey
        : undefined,
      cacheTime: CONTEXT_USAGE_POLLING_INTERVAL,
      staleTime: CONTEXT_USAGE_STALE_TIME,
      refreshDeps: [currentConversationId, httpClient],
      pollingInterval:
        showContextWindowUsage && isResponding
          ? CONTEXT_USAGE_POLLING_INTERVAL
          : undefined,
      pollingWhenHidden: false,
    });
    const wasRespondingRef = useRef(isResponding);

    // 对话结束后立即同步服务端的最终上下文用量，补齐流式结束事件与实际会话视图之间的时间差。
    useEffect(() => {
      if (
        showContextWindowUsage &&
        wasRespondingRef.current &&
        !isResponding &&
        currentConversationId
      ) {
        void refreshConversationContextUsage().catch(() => {
          // 上下文用量刷新失败不影响已完成的对话；下次轮询或用户手动刷新会再次尝试。
        });
      }
      wasRespondingRef.current = isResponding;
    }, [
      currentConversationId,
      isResponding,
      refreshConversationContextUsage,
      showContextWindowUsage,
    ]);

    // HITL hooks — 通过 httpClient 直接调用后端 API
    const submitUserInputAnswer = useSubmitUserInputAnswer(httpClient);
    const submitPlanApproval = useSubmitPlanApproval(httpClient);

    // 同步当前 conversationId 到聊天上下文，并通知外部监听方
    useEffect(() => {
      onConversationIdChange?.(currentConversationId);
      eventValue.conversationIdChangeEvent.emit({
        conversationId: currentConversationId,
      });
    }, [
      currentConversationId,
      eventValue.conversationIdChangeEvent,
      onConversationIdChange,
    ]);

    useEffect(() => {
      onChatListChange?.(chatList);
      eventValue.chatListChangeEvent.emit({ chatList });
    }, [chatList, onChatListChange]);

    // 订阅导航器按需加载请求
    eventValue.messageLoadRequestEvent.useSubscription(
      (e) => void loadMessageEvents(e.messageId),
    );

    // 订阅加载更早消息请求
    eventValue.loadOlderMessagesRequestEvent.useSubscription(() => {
      if (access.canRead) void loadOlderMessages();
    });

    /**
     * 从 chatList 中查找当前轮次的任务进度扩展
     *
     * 后端 taskProgress 携带的是当前轮次的完整任务快照，任务计划在用户发来新消息时作废，
     * 因此只看最后一条消息的事件，取其中最后一次快照即可，无需增量合并，也不会回溯上一轮。
     *
     * 历史回放时 useChat.batchLoadEvents 会把历史 ToolExecution 事件填入 chatItem.assistant，
     * 因此刷新页面后此函数仍能取到正确的当前状态。
     */
    const latestTaskProgress = useMemo(
      () => findLatestTaskProgress(chatList),
      [chatList],
    );
    const latestTaskProgressTurnStatus = useMemo(
      () => resolveTaskProgressTurnStatus(chatList),
      [chatList],
    );
    const messageQueueView = useMemo(
      () => createMessageQueueView(chatList),
      [chatList],
    );
    const pendingPlanApproval = usePendingPlanApproval({
      httpClient,
      conversationId: currentConversationId,
      chatList,
      enabled: !readOnly && access.canRead,
    });
    const awaitingPlanApproval = pendingPlanApproval.pending;
    const planApprovalState = usePlanApprovalState(currentConversationId);
    const userInputState = useUserInputState(currentConversationId);
    const pendingUserInput = usePendingUserInput({
      httpClient,
      conversationId: currentConversationId,
      chatList,
      enabled: !readOnly && access.canRead,
      userInputState,
      userInputAnswerEvent: eventValue.userInputAnswerEvent,
    });
    const userInputConfirmedCount = useUserInputDraftProgress(
      userInputState,
      pendingUserInput.pending ? pendingUserInput.questionId : undefined,
    );
    const prevPendingMessageIdRef = useRef<string | undefined>(undefined);
    useEffect(() => {
      const prevMessageId = prevPendingMessageIdRef.current;
      const nextMessageId = pendingPlanApproval.pending
        ? pendingPlanApproval.messageId
        : undefined;
      prevPendingMessageIdRef.current = nextMessageId;
      if (prevMessageId && prevMessageId !== nextMessageId) {
        planApprovalState.releaseSubmitting(prevMessageId);
      }
    }, [
      pendingPlanApproval.messageId,
      pendingPlanApproval.pending,
      planApprovalState,
    ]);
    const prevPendingQuestionIdRef = useRef<string | undefined>(undefined);
    useEffect(() => {
      const prevQuestionId = prevPendingQuestionIdRef.current;
      const nextQuestionId = pendingUserInput.pending
        ? pendingUserInput.questionId
        : undefined;
      prevPendingQuestionIdRef.current = nextQuestionId;
      if (prevQuestionId && prevQuestionId !== nextQuestionId) {
        userInputState.releaseSubmitting(prevQuestionId);
      }
    }, [pendingUserInput.pending, pendingUserInput.questionId, userInputState]);
    usePlanModeConfigRefresh({
      conversationId: currentConversationId,
      chatList,
      isResponding,
      awaitingPlanApproval,
      refreshConversationConfig,
    });
    const renderedChatList = readOnly
      ? chatList
      : messageQueueView.visibleMessages;
    const queuedMessages = readOnly ? [] : messageQueueView.queuedMessages;
    const currentConversationContextUsage =
      currentConversationId &&
      conversationContextUsageResult?.conversationId === currentConversationId
        ? conversationContextUsageResult.usage
        : undefined;
    const messageContextUsageRatio = currentConversationContextUsage
      ? currentConversationContextUsage.activeUsageRatio
      : getLatestMessageContextUsageRatio(chatList);

    const isChatSubmitReady = Boolean(
      !isInit && !configLoading && fetchedAgentsConfig && !canKeepHistoryWithoutConfig,
    );
    useEffect(() => {
      onConfigReadyChange?.(isChatSubmitReady);
    }, [isChatSubmitReady, onConfigReadyChange]);

    useChatReadiness(
      currentConversationId,
      chatList,
      isInit ||
        (!readOnly &&
          (configLoading || Boolean(configError && !fetchedAgentsConfig))),
      onReadinessChange,
    );

    /**
     * 发送消息
     * @param query - 用户查询内容
     * @param config - 聊天配置（模型等）
     * @param callbacks - 回调函数（来自输入组件）
     */
    const onSubmit = async (
      query: UserChatQuery,
      config: AgentsChatConfig,
      callbacks?: SendCallback,
    ) => {
      try {
        if (readOnly) return;
        requireChatAccess("submit");
        const conversationStartInfo = {
          firstUserMessage:
            query.query?.trim() ||
            formatElementAnnotationsSummary(query.elementAnnotations) ||
            "",
          isFirstMessage: chatList.length === 0,
        };
        const prepared = query.goalMode
          ? await (onBeforeGoalCreate ?? onBeforeSubmit)?.(
              currentConversationId,
            )
          : await onBeforeSubmit?.(currentConversationId);
        if (
          prepared?.conversationId &&
          prepared.conversationId !== currentConversationId
        ) {
          parentOnConversationCreated?.(prepared.conversationId);
        }
        requireChatAccess("submit");
        eventValue.beforeSubmitEvent.emit();

        // 拼装后端 chatModelSpec（ChatModelSpec）：keyGroupId + model + thinking + thinkingLevel
        const chatModelSpec = config.model
          ? {
              keyGroupId: config.model.keyGroupId,
              model: config.model.model,
              thinking: config.thinking,
              ...(config.thinking && config.thinkingLevel
                ? { thinkingLevel: config.thinkingLevel }
                : {}),
            }
          : undefined;
        const mergedCallbacks: SendCallback = {
          onConversationSubmitted: async (cId, mId) => {
            let assignedGroupId: number | undefined;
            if (prepared?.conversationGroupId !== undefined) {
              try {
                await moveConversation(cId, prepared.conversationGroupId);
                assignedGroupId = prepared.conversationGroupId;
              } catch (error) {
                // 消息已被后端接受；归组失败不能阻断已开始的聊天流程。
                console.error("新会话归组失败:", error);
              } finally {
                clearPendingConversationGroupId(prepared.conversationGroupId);
              }
            }
            await callbacks?.onConversationSubmitted?.(
              cId,
              mId,
              assignedGroupId,
            );
            await parentOnConversationSubmitted?.(cId, mId, assignedGroupId);
          },
          onConversationStart: async (cId, mId) => {
            const optimisticPlanMode = config.goalMode
              ? false
              : (config.derivedPlanMode ??
                config.planMode ??
                serverPlanMode ??
                false);
            rememberConversationModel(cId, chatModelSpec, optimisticPlanMode);
            await callbacks?.onConversationStart?.(cId, mId);
            await parentOnConversationStart?.(cId, mId, conversationStartInfo);
            eventValue.conversationStartEvent.emit({
              conversationId: cId,
              messageId: mId,
            });
          },
          onConversationComplete: async (hasError, cId, mId, errorMessage) => {
            await callbacks?.onConversationComplete?.(
              hasError,
              cId,
              mId,
              errorMessage,
            );
            await parentOnConversationComplete?.(
              hasError,
              cId,
              mId,
              errorMessage,
            );
            eventValue.conversationCompleteEvent.emit({
              hasError,
              conversationId: cId,
              messageId: mId,
              errorMessage,
            });
          },
          onConsumeEvent: async (conversationId, messageId, event) => {
            await callbacks?.onConsumeEvent?.(conversationId, messageId, event);
            // 保留既有工具调用通知，并向使用方透传事件所属消息。
            if (event.type === AiChatEventTypeEnum.ToolExecution) {
              const toolEvent = event as AiChatToolExecutionEvent;
              externalOnToolCall?.(toolEvent, { conversationId, messageId });
              eventValue.toolCallEvent.emit({ event: toolEvent });
              if (
                toolEvent.toolName === "subagent" &&
                toolEvent.status === ToolCallStatusEnum.Success
              ) {
                void subagents.refresh();
              }
            }

            const terminalWorkspaceArtifacts =
              getTerminalWorkspaceArtifacts(event);
            if (terminalWorkspaceArtifacts) {
              eventValue.terminalWorkspaceArtifactsEvent.emit({
                conversationId,
                messageId,
                ...terminalWorkspaceArtifacts,
              });
            }
          },
        };
        await handleSend(
          {
            ...query,
            chatModelSpec,
            planMode:
              config.planMode !== undefined ? config.planMode : query.planMode,
            ...(config.derivedPlanMode !== undefined
              ? { derivedPlanMode: config.derivedPlanMode }
              : {}),
            goalMode: config.goalMode ?? query.goalMode ?? false,
          },
          mergedCallbacks,
          {
            conversationId: prepared?.conversationId,
          },
        );
      } catch (error) {
        notifyChatSubmitError(error, {
          fallbackMessage: t.sendMessageFailed,
          onWarning: (message) => {
            toast.warning(message);
          },
          onAwaitingUserAction: () => {
            // 同步即时双语 warning + 后台异步通过 /execution 自愈拉齐并点亮 Dock。
            toast.warning(
              awaitingPlanApproval
                ? t.awaitingPlanApprovalWarning
                : pendingUserInput.pending
                  ? t.awaitingUserInputWarning
                  : t.awaitingUserActionWarning,
            );
            void reconcileAwaitingUserAction().finally(() => {
              pendingUserInput.refresh?.();
              pendingPlanApproval.refresh?.();
            });
          },
          onBusinessRejection: (rejectionError) => {
            if (
              rejectionError.statusCode === 404 ||
              rejectionError.statusCode === 409 ||
              rejectionError.statusCode === 410
            ) {
              void lifecycle.refresh();
            }
          },
          onError: (message) => {
            toast.error(message);
          },
          onUnexpectedFailure: (unexpectedError) => {
            void lifecycle.refresh();
            console.error("发送消息失败:", unexpectedError);
          },
        });
        // POST 尚未被后端接纳时没有产生一次 Agent 执行，不能伪造完成回调。
        throw error;
      }
    };

    const composerConfigRef = useRef<AgentsChatConfig>({ thinking: false });
    const handleComposerConfigChange = useCallback(
      (nextConfig: AgentsChatConfig) => {
        composerConfigRef.current = nextConfig;
      },
      [],
    );

    const cid = currentConversationId ?? "";
    const handleLoadOlderMessages = useCallback(() => {
      if (!currentConversationId) return;
      eventValue.loadOlderMessagesRequestEvent.emit({
        conversationId: currentConversationId,
      });
    }, [currentConversationId, eventValue.loadOlderMessagesRequestEvent]);
    const handleUserInputAnswer = useCallback(
      async (params: UserInputAnswerMessageParams) => {
        requireChatAccess("execute");
        const fullParams = { ...params, conversationId: cid };
        const result = await userInputState.submit(params, async () =>
          externalOnUserInputAnswer
            ? externalOnUserInputAnswer(fullParams)
            : submitUserInputAnswer(fullParams),
        );
        if (result.success) {
          eventValue.userInputAnswerEvent.emit(fullParams);
        }
        return result;
      },
      [
        cid,
        eventValue.userInputAnswerEvent,
        externalOnUserInputAnswer,
        submitUserInputAnswer,
        requireChatAccess,
        userInputState,
      ],
    );

    const submitMessage = useCallback(
      async (text: string) => {
        if (writeDisabled) return;
        if (!fetchedAgentsConfig || canKeepHistoryWithoutConfig) {
          toast.error(configErrorDescription ?? t.configUnavailableTitle.value);
          return;
        }
        const trimmed = text.trim();
        if (!trimmed) return;
        if (
          !awaitingPlanApproval &&
          pendingUserInput.pending &&
          pendingUserInput.questionId &&
          pendingUserInput.messageId
        ) {
          const answer = buildAskUserQuestionAnswerFromChatInput(
            trimmed,
            pendingUserInput.questions ?? pendingUserInput.options ?? [],
          );
          const result = await handleUserInputAnswer({
            questionId: pendingUserInput.questionId,
            messageId: pendingUserInput.messageId,
            selectedOptions: answer.selectedOptions,
            customInput: answer.customInput,
            ...(answer.answers ? { answers: answer.answers } : {}),
          });
          if (!result.success && result.message?.trim()) {
            toast.warning(result.message);
          }
          return;
        }
        await onSubmit({ query: text }, composerConfigRef.current);
      },
      [
        awaitingPlanApproval,
        writeDisabled,
        canKeepHistoryWithoutConfig,
        configErrorDescription,
        fetchedAgentsConfig,
        handleUserInputAnswer,
        onSubmit,
        pendingUserInput.messageId,
        pendingUserInput.options,
        pendingUserInput.pending,
        pendingUserInput.questionId,
        pendingUserInput.questions,
        t.configUnavailableTitle.value,
      ],
    );

    const insertInputText = useCallback(
      (text: string, options?: AgentsChatInputInsertTextOptions) => {
        if (writeDisabled || !text) return;
        eventValue.chatInputTextInsertEvent.emit({ text, options });
      },
      [eventValue.chatInputTextInsertEvent, writeDisabled],
    );
    const continueDisconnectedPlanApproval = useCallback(
      async (params: {
        messageId: string;
        toolId: string;
        previewFileId: number;
        approved: boolean;
        feedback?: string;
      }): Promise<PlanApprovalOutput> => {
        const trimmedFeedback = params.feedback?.trim() || undefined;
        const resumeQuery = params.approved
          ? trimmedFeedback
            ? t.resumePlanApprovedWithNoteQuery({ feedback: trimmedFeedback })
                .value
            : t.resumePlanApprovedQuery.value
          : trimmedFeedback
            ? t.resumePlanRevisionWithFeedbackQuery({
                feedback: trimmedFeedback,
              }).value
            : t.resumePlanRevisionQuery.value;
        const nextPlanMode = !params.approved;
        const currentComposerConfig = composerConfigRef.current;
        const resumeConfig: AgentsChatConfig = {
          model: currentComposerConfig.model,
          thinking: currentComposerConfig.thinking,
          thinkingLevel: currentComposerConfig.thinkingLevel,
          planMode: nextPlanMode,
          derivedPlanMode: nextPlanMode,
          goalMode: false,
        };
        try {
          await onSubmit(
            {
              query: resumeQuery,
              planMode: nextPlanMode,
              derivedPlanMode: nextPlanMode,
              goalMode: false,
              planApprovalResume: {
                sourceMessageId: params.messageId,
                toolId: params.toolId,
                previewFileId: params.previewFileId,
                approved: params.approved,
                ...(trimmedFeedback ? { feedback: trimmedFeedback } : {}),
              },
            },
            resumeConfig,
            {
              onConversationSubmitted: async (cId) => {
                eventValue.planModeSyncEvent.emit({
                  conversationId: cId,
                  planMode: nextPlanMode,
                });
                void refreshConversationConfig();
                void reloadMessageEvents(params.messageId);
              },
            },
          );
          return { success: true };
        } catch {
          // onSubmit 内部已通过 notifyChatSubmitError 统一展示错误提示，此处不重复弹 Toast。
          return { success: false };
        }
      },
      [
        eventValue.planModeSyncEvent,
        onSubmit,
        refreshConversationConfig,
        reloadMessageEvents,
        t,
      ],
    );

    const handlePlanApproval = useCallback(
      async (params: PlanApprovalMessageParams): Promise<PlanApprovalOutput> => {
        requireChatAccess("execute");
        const resolveContinuationTarget = () => {
          if (params.toolId && params.previewFileId !== undefined) {
            return {
              toolId: params.toolId,
              previewFileId: params.previewFileId,
            };
          }
          const matched = findPlanToolTargetByMessage(
            chatList,
            params.messageId,
            params.toolId,
          );
          if (!matched) return undefined;
          return {
            toolId: params.toolId ?? matched.toolId,
            previewFileId: params.previewFileId ?? matched.previewFileId,
          };
        };
        const resolvedForLock = resolveContinuationTarget();
        const lockParams: PlanApprovalMessageParams = {
          ...params,
          toolId: params.toolId ?? resolvedForLock?.toolId,
          previewFileId: params.previewFileId ?? resolvedForLock?.previewFileId,
        };
        const requestParams = {
          approved: params.approved,
          feedback: params.feedback,
          messageId: params.messageId,
          conversationId: cid,
        };
        try {
          let handledContinuation = false;
          const result = await planApprovalState.submit(lockParams, async () => {
            if (params.disconnected) {
              if (!resolvedForLock) {
                return {
                  success: false,
                  message: t.resumePlanContinuationUnavailable.value,
                };
              }
              handledContinuation = true;
              return await continueDisconnectedPlanApproval({
                messageId: params.messageId,
                toolId: resolvedForLock.toolId,
                previewFileId: resolvedForLock.previewFileId,
                approved: params.approved,
                feedback: params.feedback,
              });
            }
            const liveRaw = await Promise.resolve(
              externalOnPlanApproval
                ? externalOnPlanApproval({
                    ...requestParams,
                    toolId: lockParams.toolId,
                  })
                : submitPlanApproval(requestParams),
            );
            const liveResult: PlanApprovalOutput =
              liveRaw === undefined ? { success: true } : liveRaw;
            if (!liveResult.success && liveResult.requiresContinuation) {
              if (!resolvedForLock) {
                return {
                  success: false,
                  message:
                    liveResult.message ??
                    t.resumePlanContinuationUnavailable.value,
                };
              }
              handledContinuation = true;
              return await continueDisconnectedPlanApproval({
                messageId: params.messageId,
                toolId: resolvedForLock.toolId,
                previewFileId: resolvedForLock.previewFileId,
                approved: params.approved,
                feedback: params.feedback,
              });
            }
            return liveResult;
          });
          if (result.success) {
            eventValue.planApprovalEvent.emit({
              ...requestParams,
              toolId: lockParams.toolId,
            });
          } else if (!handledContinuation && result.message?.trim()) {
            toast.warning(result.message);
          }
          return result;
        } catch (error) {
          const message =
            error instanceof Error && error.message.trim()
              ? error.message
              : t.planApprovalFailed.value;
          toast.error(message);
          return { success: false, message };
        }
      },
      [
        chatList,
        cid,
        continueDisconnectedPlanApproval,
        eventValue.planApprovalEvent,
        externalOnPlanApproval,
        planApprovalState,
        requireChatAccess,
        submitPlanApproval,
        t.planApprovalFailed,
        t.resumePlanContinuationUnavailable,
      ],
    );
    const handleLocatePlanApproval = useCallback(() => {
      if (!pendingPlanApproval.pending || !pendingPlanApproval.messageId) return;
      eventValue.scrollToPlanApprovalEvent.emit({
        conversationId: currentConversationId,
        messageId: pendingPlanApproval.messageId,
        toolId: pendingPlanApproval.toolId,
      });
    }, [
      currentConversationId,
      eventValue.scrollToPlanApprovalEvent,
      pendingPlanApproval.messageId,
      pendingPlanApproval.pending,
      pendingPlanApproval.toolId,
    ]);
    const recoverablePlanTarget = useMemo(() => {
      if (
        writeDisabled ||
        !access.canExecute ||
        isResponding ||
        queuedMessages.length > 0 ||
        pendingPlanApproval.pending
      ) {
        return undefined;
      }
      return findRecoverablePlanApprovalTarget(chatList, planApprovalState);
    }, [
      access.canExecute,
      chatList,
      isResponding,
      pendingPlanApproval.pending,
      planApprovalState,
      queuedMessages.length,
      writeDisabled,
    ]);
    const activePendingDecision =
      pendingPlanApproval.pending && pendingPlanApproval.messageId
        ? planApprovalState.getDecision(
            pendingPlanApproval.messageId,
            pendingPlanApproval.toolId,
          )
        : undefined;
    const recoverablePlanDecision = recoverablePlanTarget
      ? planApprovalState.getDecision(
          recoverablePlanTarget.messageId,
          recoverablePlanTarget.toolId,
        )
      : undefined;
    const workspacePlanApprovalControls = useMemo<
      WorkspacePlanApprovalControls | undefined
    >(() => {
      if (writeDisabled || !access.canExecute) {
        return undefined;
      }
      if (
        pendingPlanApproval.pending &&
        pendingPlanApproval.messageId &&
        pendingPlanApproval.previewFileId !== undefined
      ) {
        return {
          pending: true,
          mode: "live",
          messageId: pendingPlanApproval.messageId,
          toolId: pendingPlanApproval.toolId,
          previewFileId: pendingPlanApproval.previewFileId,
          serverNow: pendingPlanApproval.serverNow,
          approvalTimeoutAt: pendingPlanApproval.approvalTimeoutAt,
          submitting: planApprovalState.isSubmitting(
            pendingPlanApproval.messageId,
          ),
          decision: activePendingDecision,
          onApprove: handlePlanApproval,
          onReturnToModify: handleLocatePlanApproval,
        };
      }
      if (recoverablePlanTarget) {
        return {
          pending: true,
          mode: "disconnected",
          disconnectedReason: recoverablePlanTarget.reason,
          messageId: recoverablePlanTarget.messageId,
          toolId: recoverablePlanTarget.toolId,
          previewFileId: recoverablePlanTarget.previewFileId,
          submitting: planApprovalState.isSubmitting(
            recoverablePlanTarget.messageId,
          ),
          decision: recoverablePlanDecision,
          onApprove: handlePlanApproval,
        };
      }
      return undefined;
    }, [
      access.canExecute,
      activePendingDecision,
      handleLocatePlanApproval,
      handlePlanApproval,
      pendingPlanApproval.approvalTimeoutAt,
      pendingPlanApproval.messageId,
      pendingPlanApproval.pending,
      pendingPlanApproval.previewFileId,
      pendingPlanApproval.serverNow,
      pendingPlanApproval.toolId,
      planApprovalState,
      recoverablePlanDecision,
      recoverablePlanTarget,
      writeDisabled,
    ]);
    const resolveWorkspacePlanSnapshotState = useCallback(
      (messageId: string, previewFileId: number) =>
        resolvePlanSnapshotStateFromChatList(
          chatList,
          messageId,
          previewFileId,
          planApprovalState,
        ),
      [chatList, planApprovalState],
    );
    const handleLocateUserInput = useCallback(() => {
      if (!pendingUserInput.pending || !pendingUserInput.messageId) return;
      eventValue.scrollToUserInputEvent.emit({
        conversationId: currentConversationId,
        messageId: pendingUserInput.messageId,
        toolId: pendingUserInput.toolId,
        questionId: pendingUserInput.questionId,
      });
    }, [
      currentConversationId,
      eventValue.scrollToUserInputEvent,
      pendingUserInput.messageId,
      pendingUserInput.pending,
      pendingUserInput.questionId,
      pendingUserInput.toolId,
    ]);


    const [imageEditorState, setImageEditorState] = useState<{
      open: boolean;
      target: ImageMaskEditorTarget | null;
      capabilitiesOverride?: AgentsConfig["imageToolsetCapabilities"];
    }>({ open: false, target: null });

    eventValue.chatInputImageEditIntentEvent.useSubscription(
      (payload: ChatInputImageEditIntentEvent) => {
        if (writeDisabled || payload.action !== "OPEN_EDITOR") return;
        setImageEditorState({
          open: true,
          target: {
            intentId: payload.intentId,
            sourcePath: payload.sourcePath,
            sourceFileId: payload.sourceFileId,
            previewFileId: payload.previewFileId,
            fileName: payload.fileName,
            initialEditMode: payload.initialEditMode,
            initialMaskBoxes: payload.initialMaskBoxes,
            initialMaskFileId: payload.initialMaskFileId,
          },
          capabilitiesOverride: payload.capabilitiesOverride,
        });
      },
    );

    const handleConfirmImageEditor = useCallback(
      (result: ImageMaskEditorResult) => {
        eventValue.chatInputImageEditIntentEvent.emit({
          action: "COMMIT_EDITOR_RESULT",
          intentId: result.intentId,
          sourcePath: result.sourcePath,
          sourceFileId: result.sourceFileId,
          previewFileId: result.previewFileId,
          fileName: result.fileName,
          initialEditMode: result.editMode,
          initialMaskBoxes: result.maskBoxes,
          initialMaskFileId: result.maskFileId,
        });
      },
      [eventValue.chatInputImageEditIntentEvent],
    );

    const activeEditorCapabilities =
      agentsConfig.imageToolsetCapabilities ??
      imageEditorState.capabilitiesOverride ??
      null;
    const editorStrategy =
      activeEditorCapabilities?.regionEditStrategy === "PIXEL_MASK"
        ? "PIXEL_MASK"
        : "BOX_GUIDED_PROMPT";
    const editorSupportsLock = Boolean(
      activeEditorCapabilities?.supportsLockRegion,
    );

    // 等待配置加载完成；已经渲染出消息时不再整块卸载，避免重挂后滚回底部。
    if (
      !readOnly &&
      configLoading &&
      !fetchedAgentsConfig &&
      chatList.length === 0
    ) {
      return (
        <div
          className={cn(
            "flex flex-col flex-1 overflow-hidden min-w-0",
            className,
          )}
        >
          <div className="flex flex-1 items-center justify-center">
            <Loader />
          </div>
        </div>
      );
    }

    // 首次配置加载失败时不挂载会话和输入框，避免用户误以为仍可发送消息。
    // 已经持有配置的后台刷新失败则继续使用旧配置，不中断正在进行的会话。
    if (
      !readOnly &&
      configError &&
      !fetchedAgentsConfig &&
      !canKeepHistoryWithoutConfig
    ) {
      return (
        <div className={cn("flex min-w-0 flex-1 overflow-hidden", className)}>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon" className="text-destructive">
                <TriangleAlert />
              </EmptyMedia>
              <EmptyTitle>{t.configUnavailableTitle}</EmptyTitle>
              <EmptyDescription>{configErrorDescription}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" onClick={refreshConfig}>
                <RefreshCw data-icon="inline-start" />
                {t.retryConfig}
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      );
    }

    if (
      !readOnly &&
      fetchedAgentsConfig &&
      noModelsFallback !== undefined &&
      !fetchedAgentsConfig.modelConfig.modelKeyGroups.some(
        (group) => group.models.length > 0,
      )
    ) {
      return (
        <div
          className={cn("flex min-h-0 min-w-0 flex-1 overflow-auto", className)}
        >
          {noModelsFallback}
        </div>
      );
    }

    const centeredComposer =
      !readOnly &&
      !isInit &&
      chatList.length === 0 &&
      emptyState?.layout === "centered-composer";

    return (
      <AiChatConfigContextProvider value={configContextValue}>
        <AiChatContextEventProvider value={eventValue}>
          <WorkspaceControllerProvider
            enabled={input.showWorkspace !== false}
            subagents={access.canRead ? subagents : undefined}
            goal={
              chatGoalController && fetchedAgentsConfig?.goal
                ? {
                    controller: chatGoalController,
                    config: fetchedAgentsConfig.goal,
                  }
                : undefined
            }
            planApprovalControls={workspacePlanApprovalControls}
            resolvePlanSnapshotState={resolveWorkspacePlanSnapshotState}
            readOnly={writeDisabled}
            workspaceStateIdentity={workspaceStateIdentity}
            workspaceStateKey={workspaceStateKey}
            workspaceStateMode={workspaceStateMode}
          >
            <AgentsChatWorkspaceLayout
              workspace={workspace}
              className={className}
            >
              <AgentsChatInstanceController
                chatRef={ref}
                configProvided={readOnly}
                onRestart={async () => {
                  if (writeDisabled) return;
                  requireChatAccess("submit");
                  await handleRestart();
                }}
                onStop={async () => {
                  if (interactionLocked) return;
                  requireChatAccess("execute");
                  await handleStop();
                }}
                refreshConfig={refreshConfig}
                refreshConversationConfig={refreshConversationConfig}
                submitMessage={submitMessage}
                insertInputText={insertInputText}
              />
              <div
                className={cn(
                  "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
                  centeredComposer &&
                    "justify-center overflow-y-auto py-8 sm:py-12",
                )}
              >
                {lifecycle.unavailable && (
                  <ConversationLifecycleUnavailable
                    onRetry={() => void lifecycle.refresh()}
                  />
                )}
                {lifecycle.archived && (
                  <ConversationArchiveNotice
                    canRestore={
                      access.canWrite &&
                      access.canExecute &&
                      !requestedReadOnly &&
                      !interactionLocked
                    }
                    restoring={lifecycle.restoring}
                    onRestore={() =>
                      void lifecycle.restore().catch(() => undefined)
                    }
                  />
                )}
                {canKeepHistoryWithoutConfig && configError && (
                  <div className="px-3 pt-3 sm:px-8">
                    <Alert variant="destructive">
                      <AlertDescription className="flex items-center justify-between gap-3">
                        <span>{configErrorDescription}</span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={refreshConfig}
                        >
                          {t.retryConfig}
                        </Button>
                      </AlertDescription>
                    </Alert>
                  </div>
                )}
                {isInit ? (
                  <div className="flex flex-1 items-center justify-center">
                    <Loader />
                  </div>
                ) : chatList.length === 0 ? (
                  <ConversationEmptyState
                    className={cn(
                      "flex-1",
                      centeredComposer && "h-auto flex-none p-0 pb-7",
                    )}
                    icon={
                      emptyState?.icon ?? <MessageSquare className="size-12" />
                    }
                    title={emptyState?.title ?? t.startConversation.value}
                    description={
                      emptyState?.description ?? t.startConversationDesc.value
                    }
                  />
                ) : renderedChatList.length > 0 ? (
                  <AgentsChatMessage
                    chatList={renderedChatList}
                    isExecuting={isResponding}
                    enableFinalReplyReveal={!readOnly}
                    contentClassName="px-3 sm:px-8 pt-2 pb-6"
                    conversationId={currentConversationId}
                    showMessageNavigator
                    hasOlderMessages={hasOlderMessages}
                    isLoadingOlder={isLoadingOlder}
                    onLoadOlderMessages={handleLoadOlderMessages}
                    onUserInputAnswer={
                      writeDisabled || !access.canExecute
                        ? undefined
                        : handleUserInputAnswer
                    }
                    onPlanApproval={
                      writeDisabled || !access.canExecute
                        ? undefined
                        : handlePlanApproval
                    }
                    planApprovalState={planApprovalState}
                    recoverablePlanTarget={recoverablePlanTarget}
                    userInputState={userInputState}
                    renderAssistantMessageFooter={renderAssistantMessageFooter}
                    renderAssistantMessageStatsActions={
                      renderAssistantMessageStatsActions
                    }
                  />
                ) : (
                  <div className="min-h-0 flex-1" />
                )}

                {!readOnly && (
                  <div className="px-3 py-1 sm:px-8">
                    <div className="mx-auto w-full max-w-3xl">
                      <ChatStreamStatusPanel
                        status={visibleStreamStatus}
                        onProbe={runStreamProbe}
                        showTransportSwitch={showTransportSwitch}
                        onSwitchToWebSocket={handleSwitchToWebSocket}
                        onContinueSse={handleContinueSse}
                        className="mb-2"
                      />
                      <AgentsChatInput
                        initialThinking={serverThinking}
                        initialThinkingLevel={serverThinkingLevel}
                        {...input}
                        interactionLock={interactionLock}
                        submissionBlocked={
                          input.submissionBlocked ||
                          canKeepHistoryWithoutConfig ||
                          interactionLocked
                        }
                        serverPlanMode={serverPlanMode}
                        awaitingPlanApproval={awaitingPlanApproval}
                        pendingPlanApproval={pendingPlanApproval}
                        pendingUserInput={pendingUserInput}
                        userInputConfirmedCount={userInputConfirmedCount}
                        userInputSubmitting={
                          pendingUserInput.questionId
                            ? userInputState.isSubmitting(
                                pendingUserInput.questionId,
                              )
                            : false
                        }
                        onUserInputAnswer={
                          writeDisabled || !access.canExecute
                            ? undefined
                            : handleUserInputAnswer
                        }
                        onLocateUserInput={
                          pendingUserInput.pending && pendingUserInput.messageId
                            ? handleLocateUserInput
                            : undefined
                        }
                        planApprovalSubmitting={
                          pendingPlanApproval.messageId
                            ? planApprovalState.isSubmitting(
                                pendingPlanApproval.messageId,
                              )
                            : false
                        }
                        onPlanApproval={
                          writeDisabled || !access.canExecute
                            ? undefined
                            : handlePlanApproval
                        }
                        onLocatePlanApproval={
                          pendingPlanApproval.pending &&
                          pendingPlanApproval.messageId
                            ? handleLocatePlanApproval
                            : undefined
                        }
                        goalController={chatGoalController}
                        goalConfig={
                          goalEnabled
                            ? (fetchedAgentsConfig?.goal ?? undefined)
                            : undefined
                        }
                        isResponding={isResponding}
                        onStop={
                          interactionLocked
                            ? undefined
                            : async () => {
                                requireChatAccess("execute");
                                await handleStop();
                              }
                        }
                        // 菜单「新对话」默认复用宿主实现；未注入时回退实例内部重置。
                        onNewConversation={
                          interactionLocked
                            ? undefined
                            : (input.onNewConversation ??
                              (async () => {
                                await handleRestart();
                              }))
                        }
                        onSubmit={onSubmit}
                        onConfigChange={handleComposerConfigChange}
                        queuedMessages={queuedMessages}
                        asyncTasks={asyncTasks}
                        conversationId={currentConversationId}
                        onCancelQueuedMessage={
                          interactionLocked
                            ? undefined
                            : async (id) => {
                                requireChatAccess("execute");
                                return await cancelQueuedMessage(id);
                              }
                        }
                        taskProgress={latestTaskProgress}
                        taskProgressTurnStatus={latestTaskProgressTurnStatus}
                        enableSpeech={false}
                        attachments={agentsConfig.supportAttachmentExt}
                        messageContextUsageRatio={messageContextUsageRatio}
                        contextUsageLoading={conversationContextUsageLoading}
                        onRefreshContext={
                          currentConversationId
                            ? async () => {
                                await refreshConversationContextUsage();
                              }
                            : undefined
                        }
                        onCompactContext={
                          currentConversationId && !interactionLocked
                            ? async () => {
                                requireChatAccess("execute");
                                await compactConversation(
                                  currentConversationId,
                                );
                                await refreshConversationContextUsage().catch(
                                  () => {
                                    // 压缩已完成；刷新失败不应将压缩操作误报为失败。
                                  },
                                );
                              }
                            : undefined
                        }
                      />
                      {centeredComposer && emptyState?.content && (
                        <div className="mt-7">{emptyState.content}</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </AgentsChatWorkspaceLayout>
            {!writeDisabled && (
              <ImageMaskEditorDialog
                open={imageEditorState.open}
                onOpenChange={(open) =>
                  setImageEditorState((prev) => ({ ...prev, open }))
                }
                strategy={editorStrategy}
                supportsLockRegion={editorSupportsLock}
                target={imageEditorState.target}
                onConfirm={handleConfirmImageEditor}
              />
            )}
          </WorkspaceControllerProvider>
        </AiChatContextEventProvider>
      </AiChatConfigContextProvider>
    );
  },
);
