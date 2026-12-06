"use client";

import { ChatStopState } from "../hooks/use-chat/chat-control-policy";
import { AgentGoalBar } from "./agent-goal-bar";
import {
  AgentGoalPhase,
  type AgentGoalConfig,
} from "../hooks/use-chat/agent-goal-schema";
import type { AgentGoalController } from "../hooks/use-chat/use-agent-goal";

import { useAiChatAccess } from "./use-ai-chat-access";
import { PermissionExplanation } from "../../integration/access";

/**
 * 知识库/对话场景下的聊天输入组件
 *
 * 提供：多行文本输入、附件上传、语音输入、模型选择、深度思考开关，
 * 并统一通过 onSubmit 提交消息。
 */
import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BrainIcon,
  ClipboardListIcon,
  PlusIcon,
  FolderOpenIcon,
  ListIcon,
  ListFilterIcon,
  Loader2Icon,
  MessageSquareIcon,
  Minimize2Icon,
  XIcon,
  TargetIcon,
  PaperclipIcon,
  SquareIcon,
  SquarePenIcon,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";
import { AiGeneratedLabel } from "../components/ai-generated-label";
import {
  Attachment,
  AttachmentHoverCard,
  AttachmentHoverCardContent,
  AttachmentHoverCardTrigger,
  AttachmentInfo,
  AttachmentPreview,
  AttachmentRemove,
  Attachments,
  getMediaCategory,
} from "../components/attachments";
import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  type PromptInputExistingAttachment,
  type PromptInputHandle,
  PromptInputHeader,
  PromptInputMessage,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  usePromptInputAttachments,
} from "../components/prompt-input";
import { ChatStatusEnum, type FileUIPart } from "../components/types";
import { VoiceInputButton } from "../components/voice-input-button";
import { VoiceKeyboardButton } from "../components/voice-keyboard-button";
import { VoiceRecordingBar } from "../components/voice-recording-bar";
import {
  type ChatItem,
  type SendCallback,
  type UserChatQuery,
} from "../hooks/use-chat/types";
import { AgentMessagePlacementIntent } from "../hooks/use-chat/agent-message-placement";
import type { TaskProgressContent } from "../hooks/use-chat/schema";
import { countActiveSubagents } from "../hooks/use-chat/subagent-schema";
import type { AgentAsyncTask } from "../hooks/use-chat/use-agent-async-tasks";
import {
  getDefaultModelSelectionKey,
  type AgentsSpeechConfig,
  type AttachmentExt,
} from "../hooks/use-chat/use-agents-config";
import { useUploadChatAttachment } from "../hooks/use-chat/use-upload-chat-attachment";
import { useChatInputDraft } from "../hooks/use-chat/use-chat-input-draft";
import { useVoiceInput } from "../hooks/use-chat/use-voice-input";
import { transcribeSpeech } from "../hooks/use-chat/voice-transcribe-api";
import type { ChatInputDraftAttachment } from "../lib/chat-input-draft";
import {
  DEFAULT_CONVERSATION_REFERENCE_CANDIDATE_LIMIT,
  MAX_CONVERSATION_REFERENCES,
  fetchConversationReferenceCandidates,
  getConversationReferenceLabel,
  normalizeConversationReferences,
  toConversationReference,
  type ConversationReference,
  type ConversationReferenceCandidate,
} from "../hooks/use-chat/conversation-reference";
import { formatTokenRate } from "../lib/token-usage";
import { usePromptInputFooterLayout } from "./use-prompt-input-footer-layout";
import { InputSuggestionMenu } from "./input-suggestion-menu";
import {
  InputMenuSource,
  useInputSuggestionMenu,
} from "./use-input-suggestion-menu";
import { findActiveInputSyntax } from "./input-syntax";
import type {
  AgentsChatInputSuggestionGroup,
  AgentsChatInputSuggestions,
} from "./input-suggestion-types";
export type {
  AgentsChatInputSuggestionItem,
  AgentsChatInputSuggestionGroup,
  AgentsChatInputSuggestions,
} from "./input-suggestion-types";
import { AgentModelSelector, type SelectedModel } from "./agent-model-selector";
import { AgentsChatAsyncTasks } from "./agents-chat-async-tasks";
import { AgentsChatConversationSchedules } from "./agents-chat-conversation-schedules";
import { AgentsChatSubagents } from "./agents-chat-subagents";
import { useOptionalWorkspaceController } from "./workspace-controller";
import { AgentsChatQueue } from "./agents-chat-queue";
import { getContextCompactionCommandState } from "./context-compaction-command";
import type { AgentsChatMessageViewMode } from "./message-disclosure-policy";
import { MessageContextUsageRing } from "./message-context-usage-ring";
import { Button } from "../../ui/components/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../ui/components/alert-dialog";
import { Separator } from "../../ui/components/separator";
import { cn } from "../../ui/lib/utils";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "../../ui/components/popover";
import { toast } from "../../ui/components/sonner";
import { useAiChatContext } from "./context";
import { useAiChatConfigContext } from "./config";
import { useAiChatContextEvent } from "./events";
import { TaskProgressPanel } from "./task-progress-panel";
import { ChatInputMode, useChatInputMode } from "./use-chat-input-mode";
import { prepareChatAttachmentFiles } from "./chat-attachment-file-name";

/** 引用会话候选的防抖等待：避免每个按键都打一次候选接口。 */
const REFERENCE_CANDIDATE_DEBOUNCE_MS = 250;

/** 聊天配置：当前选中的模型与是否开启深度思考 */
export type AgentsChatConfig = {
  /** 选中的模型信息，未选时为 undefined */
  model?: SelectedModel | undefined;
  /** 是否开启深度思考（仅对支持 thinkingMode 的模型生效） */
  thinking: boolean;
  /** 随本条用户消息提交的模式。 */
  planMode?: boolean;
  /** 随本条用户消息创建目标。 */
  goalMode?: boolean;
};

export type AgentsChatInputSubmit = (
  query: UserChatQuery,
  config: AgentsChatConfig,
  callbacks?: SendCallback,
) => Promise<void>;

export type { InputSuggestionTrigger } from "./input-syntax";

/** 聊天输入组件的 Props */
export type AgentsChatInputProps = {
  /** 是否展示重新开始入口；宿主未提供回调时不渲染。 */
  showRestart?: boolean;
  /** 点击重新开始时的回调。 */
  onRestart?: () => void;
  /** 目标控制面由共享聊天统一管理。 */
  goalController?: AgentGoalController;
  /** 后端声明的目标能力及预算限制。 */
  goalConfig?: AgentGoalConfig;
  /** 服务端已经生效的模式，用于初始化和空草稿同步。 */
  serverPlanMode?: boolean;
  /** 最近会话模型的思考模式，由 SDK ConversationConfig 提供 */
  initialThinking?: boolean;
  /** 服务端确认当前消息仍在等待计划审批。 */
  awaitingPlanApproval?: boolean;
  /** 提交消息的回调 */
  onSubmit: AgentsChatInputSubmit;
  /** 当前是否仍有消息在后端处理；恢复订阅断开时也用于保持停止按钮 */
  isResponding?: boolean;
  /** 输入框占位文案 */
  placeholder?: string;
  /** 依赖配置尚未完整时仅阻止提交，保留能力配置入口。 */
  submissionBlocked?: boolean;
  /** 输入框能力语法建议配置 */
  inputSuggestions?: AgentsChatInputSuggestions;
  /** 是否在输入框内、发送按钮旁显示上下文窗口用量，默认不显示。 */
  showContextWindowUsage?: boolean;
  /** 是否在统一菜单中显示通用上下文压缩命令，默认显示。 */
  showContextCompactionCommand?: boolean;
  /** 停止生成时的回调 */
  onStop?: () => void | Promise<void>;
  stopPending?: boolean;
  stopState?: ChatStopState;
  /**
   * 菜单「新对话」的动作；缺省时回退实例内部重置（由 `AgentsChat` 注入）。
   *
   * 生成中会先调用 `onStop` 再执行本回调，避免只丢弃本地流而后端继续执行。
   */
  onNewConversation?: () => void | Promise<void>;
  /** 是否启用语音输入 */
  enableSpeech?: boolean;
  /** 语音输入能力；包含 ASR 配置 ID 与录音上限 */
  speechConfig?: AgentsSpeechConfig | null;
  /** 支持的附件上传格式 */
  attachments?: Array<AttachmentExt>;
  /** 当前消息上下文占模型上下文窗口的比例。 */
  messageContextUsageRatio?: number | null;
  /** 当前是否正在读取上下文窗口用量。 */
  contextUsageLoading?: boolean;
  /** 主动刷新当前会话的上下文用量。 */
  onRefreshContext?: () => Promise<void>;
  /** 立即压缩当前会话上下文。 */
  onCompactContext?: () => Promise<void>;
  /** 输入框内展示的消息视图切换配置。 */
  messageView?: {
    mode: AgentsChatMessageViewMode;
    onModeChange: (mode: AgentsChatMessageViewMode) => void;
  };
  /** 渲染在文本输入框上方的业务状态摘要。 */
  renderHeader?: (options: { disabled: boolean }) => React.ReactNode;
  /** 当前会话中仍在等待执行的消息。 */
  queuedMessages?: readonly ChatItem[];
  /** 当前会话的完整异步任务列表，仅在展示时过滤已结束任务。 */
  asyncTasks?: readonly AgentAsyncTask[];
  /** 用于在切换会话时重置异步任务贴片的展开状态。 */
  conversationId?: string;
  /**
   * 新会话输入框的草稿作用域。
   *
   * 新会话没有会话标识，同一个 origin 下若存在多个聊天入口，必须给出能区分入口的稳定值，
   * 否则不同入口会共用同一份未发送内容。缺省不缓存新会话草稿。
   */
  draftScopeKey?: string;
  /** 取消一条仍在等待执行的消息。 */
  onCancelQueuedMessage?: (messageId: string) => Promise<void>;
  /** 把一条仍在排队的消息插入当前正在执行的回合。 */
  onSteerQueuedMessage?: (messageId: string) => Promise<void>;
  /** 是否允许插入当前执行，默认关闭；打开后仍需后端存在活动回合。 */
  canSteer?: boolean;
  /** 当前会话的最新任务进度快照。 */
  taskProgress?: TaskProgressContent;
  /** 是否显示模型选择器，默认显示。 */
  showModelSelector?: boolean;
  /** 是否显示深度思考开关，默认显示。 */
  showThinkingToggle?: boolean;
  /**
   * 是否在 `/` 菜单暴露「新对话」，默认关闭。
   *
   * 会话级动作应只有一个实现：宿主通过 `onNewConversation` 注入与标题栏按钮相同的处理。
   * 只有确实没有其他新建入口的页面（例如知识库检索调试）才开启并沿用内部重置。
   */
  showNewConversation?: boolean;
  /** 是否显示附件入口，默认显示。 */
  showAttachments?: boolean;
  /** 是否显示工作区入口，默认显示。 */
  showWorkspace?: boolean;
  /** 自定义工作区入口文案。 */
  workspaceLabel?: string;
};

/** 单个附件的上传结果 */
export type UploadResult = {
  status: "uploading" | "success" | "error" | "removed";
  fileId?: number;
  /** 上传成功时一并记录的名称与类型，草稿恢复时用于重建附件条目。 */
  filename?: string;
  mediaType?: string;
};

/**
 * 聊天输入主组件：整合输入框、附件、语音、模型选择
 */
export const AgentsChatInput = ({
  submissionBlocked = false,
  onSubmit,
  initialThinking = false,
  serverPlanMode,
  awaitingPlanApproval = false,
  goalController,
  goalConfig,
  isResponding = false,
  placeholder,
  inputSuggestions,
  showContextWindowUsage = false,
  showContextCompactionCommand = true,
  onStop,
  stopPending = false,
  stopState = ChatStopState.Idle,
  onNewConversation,
  enableSpeech = false,
  speechConfig = null,
  attachments,
  messageContextUsageRatio,
  contextUsageLoading = false,
  onRefreshContext,
  onCompactContext,
  messageView,
  renderHeader,
  queuedMessages = [],
  asyncTasks = [],
  conversationId,
  draftScopeKey,
  onCancelQueuedMessage,
  onSteerQueuedMessage,
  canSteer = false,
  taskProgress,
  showModelSelector = true,
  showThinkingToggle = true,
  showNewConversation = false,
  showAttachments = true,
  showWorkspace = true,
  workspaceLabel,
}: AgentsChatInputProps) => {
  const t = useAgentMessages("agents-chat-input");
  const { httpClient } = useAiChatContext();
  const access = useAiChatAccess();
  const { config } = useAiChatConfigContext();
  const { chatInputTextInsertEvent } = useAiChatContextEvent();
  const workspaceController = useOptionalWorkspaceController();
  const subagents = workspaceController?.subagents;
  const schedules = workspaceController?.schedules;
  const handleOpenSubagents = () => {
    workspaceController?.showSubagents();
    void subagents?.refresh();
    workspaceController?.openWorkspace();
  };
  const uploadFileAttachment = useUploadChatAttachment(httpClient, () =>
    access.requireAccess("attachmentWrite"),
  );
  // 当前选中模型信息（通过 AgentModelSelector 的 onModelChange 回调更新）
  const [selectedModel, setSelectedModel] = useState<
    SelectedModel | undefined
  >();
  const defaultModelSelectionKey = getDefaultModelSelectionKey(
    config.modelConfig.defaultModel,
  );
  const defaultThinking = initialThinking;
  // 是否开启深度思考
  const [thinking, setThinking] = useState<boolean>(defaultThinking);
  // 输入框文本内容
  const [text, setText] = useState<string>("");
  const goalAvailable = Boolean(
    goalController && goalConfig?.supported && access.canExecute,
  );
  const [cursor, setCursor] = useState({ start: 0, end: 0 });
  const [requestedContextRefreshKey, setRequestedContextRefreshKey] = useState<
    string | null
  >(null);
  const [compactConfirmOpen, setCompactConfirmOpen] = useState(false);
  const [isCompactingContext, setIsCompactingContext] = useState(false);
  // 对话状态：ready | submitted | streaming | error
  const [status, setStatus] = useState<ChatStatusEnum>(ChatStatusEnum.READY);

  useEffect(() => {
    setThinking(defaultThinking);
  }, [defaultModelSelectionKey, defaultThinking]);

  // 切换到不支持思考模式的模型时，自动重置 thinking 开关，避免遗留状态
  useEffect(() => {
    if (selectedModel && !selectedModel.thinkingMode) {
      setThinking(false);
    }
  }, [selectedModel]);

  // 附件上传状态：attachmentId → UploadResult
  const uploadResultsRef = useRef<Map<string, UploadResult>>(new Map());
  const activeUploadsRef = useRef<Set<string>>(new Set());
  const [isUploading, setIsUploading] = useState(false);
  const [uploadResults, setUploadResults] = useState<Map<string, UploadResult>>(
    new Map(),
  );

  // 本条消息要引用的历史会话：只影响提交字段，不授予读取权限。
  const [referencedConversations, setReferencedConversations] = useState<
    ConversationReference[]
  >([]);

  // PromptInput 的命令式句柄，用于在 onConversationStart 中清空附件
  const promptInputRef = useRef<PromptInputHandle>(null);

  // 草稿里的附件引用：只有上传成功的附件才能在不重新上传的情况下恢复。
  const draftAttachments = Array.from(uploadResults.values()).flatMap(
    (result): ChatInputDraftAttachment[] =>
      result.status === "success" && result.fileId != null && result.filename
        ? [
            {
              fileId: result.fileId,
              filename: result.filename,
              mediaType: result.mediaType ?? "",
            },
          ]
        : [],
  );

  /**
   * 恢复草稿附件：先移除当前附件，再把服务端文件引用补回输入框。
   *
   * 切换会话时同样走这里，目标会话没有附件草稿就清空，避免上一个会话的附件串台。
   */
  const restoreDraftAttachments = useCallback(
    (restored: readonly ChatInputDraftAttachment[]) => {
      promptInputRef.current?.clear();
      uploadResultsRef.current.clear();
      activeUploadsRef.current.clear();
      setIsUploading(false);
      const entries: PromptInputExistingAttachment[] = [];
      for (const attachment of restored) {
        const id = `draft:${attachment.fileId}`;
        entries.push({
          id,
          fileId: attachment.fileId,
          filename: attachment.filename,
          mediaType: attachment.mediaType,
        });
        uploadResultsRef.current.set(id, {
          status: "success",
          fileId: attachment.fileId,
          filename: attachment.filename,
          mediaType: attachment.mediaType,
        });
      }
      setUploadResults(new Map(uploadResultsRef.current));
      promptInputRef.current?.addExistingAttachments(entries);
    },
    [],
  );

  const { mode, planMode, goalMode, selectMode, markSubmitted } =
    useChatInputMode(
      conversationId,
      serverPlanMode,
      Boolean(text.trim()) || uploadResults.size > 0,
    );

  // 输入框草稿缓存：切换会话或刷新后恢复未发送内容，发送成功后失效。
  const { clearDraft, flushDraft } = useChatInputDraft({
    conversationId,
    draftScope: draftScopeKey,
    text,
    attachments: draftAttachments,
    onRestore: (restored) => {
      setText(restored);
      setCursor({ start: restored.length, end: restored.length });
    },
    onRestoreAttachments: restoreDraftAttachments,
  });

  const inputContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const compactingContextRef = useRef(false);
  const { footerRef, toolsRef, showToolLabels } = usePromptInputFooterLayout();
  const isGenerating = status === ChatStatusEnum.SUBMITTED;
  const capabilityControlsDisabled = isGenerating || !access.canWrite;
  // 底部工具区的默认入口是否可见：决定模式按钮前是否需要分隔符分割。
  const hasDefaultToolActions =
    (showAttachments && Boolean(attachments?.length)) ||
    Boolean(showWorkspace && workspaceController) ||
    Boolean(showThinkingToggle && selectedModel?.thinkingMode);

  const handleOpenWorkspace = () => {
    if (!workspaceController) return;
    if (!workspaceController.listLoaded && !workspaceController.listLoading) {
      void workspaceController.refreshFiles();
    }
    workspaceController?.openWorkspace();
  };

  const hasContextUsage =
    messageContextUsageRatio != null &&
    Number.isFinite(messageContextUsageRatio);
  // 直接展示后端返回的比例，不做归一化：上下文超出模型窗口时会大于 100%。
  const contextUsagePercentage = hasContextUsage
    ? (formatTokenRate(messageContextUsageRatio) ?? "0%")
    : null;
  const contextUsagePending = !hasContextUsage && contextUsageLoading;
  const contextCommandState = getContextCompactionCommandState({
    conversationId,
    isResponding,
    usagePending: contextUsagePending,
    canCompact: Boolean(onCompactContext) && access.canExecute,
  });
  const contextCommandStatus =
    contextCommandState.status === "NO_CONTEXT"
      ? t.noContext
      : contextCommandState.status === "RESPONDING"
        ? t.waitForGeneration
        : contextCommandState.status === "LOADING"
          ? t.contextUsageLoading
          : (contextUsagePercentage ?? t.contextUnavailable);
  const contextSuggestionGroups: AgentsChatInputSuggestionGroup[] =
    showContextCompactionCommand
      ? [
          {
            id: "context-actions",
            label: t.contextGroup,
            triggers: ["/"],
            items: [
              {
                id: "compact-context",
                label: t.compactContext,
                searchText: `${t.compactContext.value} compact context`,
                disabled: contextCommandState.disabled,
                icon: <Minimize2Icon aria-hidden="true" />,
                trailing: contextCommandStatus,
                focusInputAfterSelect: false,
                onSelect: () => setCompactConfirmOpen(true),
              },
            ],
          },
        ]
      : [];

  // `@` 独占引用会话：触发符之外的 query 一律不查询候选接口。
  const referenceSyntax = findActiveInputSyntax(text, cursor.start, cursor.end);
  const referenceQuery =
    referenceSyntax?.trigger === "@" ? referenceSyntax.query : null;
  const referenceKeyword = referenceQuery?.trim() ?? "";
  const [referenceCandidates, setReferenceCandidates] = useState<
    ConversationReferenceCandidate[]
  >([]);

  useEffect(() => {
    if (referenceQuery === null || !access.canWrite) {
      // 保留同一引用，避免无候选时因空数组身份变化触发多余渲染。
      setReferenceCandidates((current) => (current.length === 0 ? current : []));
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      void fetchConversationReferenceCandidates(httpClient, {
        ...(conversationId ? { currentConversationId: conversationId } : {}),
        ...(referenceKeyword ? { query: referenceKeyword } : {}),
        limit: DEFAULT_CONVERSATION_REFERENCE_CANDIDATE_LIMIT,
      })
        .then((response) => {
          if (!cancelled) setReferenceCandidates(response.records);
        })
        .catch(() => {
          // 候选读取失败时保持空列表，输入框与既有关闭态不受影响。
          if (!cancelled) setReferenceCandidates([]);
        });
    }, REFERENCE_CANDIDATE_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [referenceQuery, referenceKeyword, conversationId, httpClient, access.canWrite]);

  const toggleReferencedConversation = useCallback(
    (candidate: ConversationReferenceCandidate) => {
      const reference = toConversationReference(candidate);
      setReferencedConversations((current) => {
        if (current.some((item) => item.id === reference.id)) {
          return current.filter((item) => item.id !== reference.id);
        }
        if (current.length >= MAX_CONVERSATION_REFERENCES) return current;
        return [...current, reference];
      });
    },
    [],
  );

  const removeReferencedConversation = useCallback((id: string) => {
    setReferencedConversations((current) =>
      current.filter((item) => item.id !== id),
    );
  }, []);

  // 引用是逐条消息的意图，切换会话后不保留上一条消息的选择。
  useEffect(() => {
    setReferencedConversations([]);
  }, [conversationId]);

  const referenceSuggestionGroup: AgentsChatInputSuggestionGroup | null =
    referenceQuery === null
      ? null
      : {
          id: "conversation-references",
          label: t.referenceGroup,
          triggers: ["@"],
          items: referenceCandidates.map((candidate) => {
            const selected = referencedConversations.some(
              (item) => item.id === candidate.conversationId,
            );
            const reachLimit =
              !selected &&
              referencedConversations.length >= MAX_CONVERSATION_REFERENCES;
            const label =
              candidate.title.trim() || candidate.conversationId;
            return {
              id: `conversation:${candidate.conversationId}`,
              label,
              description: candidate.conversationId,
              searchTitle: label,
              searchDescription: candidate.conversationId,
              // 服务端已按 query 过滤过，把原词并入关键词可避免本地搜索二次误筛。
              searchKeywords: referenceKeyword ? [referenceKeyword] : undefined,
              searchText: `${candidate.title} ${candidate.conversationId}`,
              selected,
              disabled: isGenerating || !access.canWrite || reachLimit,
              onSelect: () => toggleReferencedConversation(candidate),
            };
          }),
        };

  const suggestionGroups: AgentsChatInputSuggestionGroup[] = [
    ...(referenceSuggestionGroup ? [referenceSuggestionGroup] : []),
    {
      id: "message-mode",
      label: t.modeForNextMessage,
      triggers: ["/"],
      items: [
        {
          id: "mode-plan",
          label: t.planMode,
          searchText: `${t.planMode.value} plan mode`,
          icon: <ClipboardListIcon aria-hidden="true" />,
          selected: mode === ChatInputMode.PLAN,
          disabled: !access.canWrite,
          onSelect: () =>
            selectMode(
              mode === ChatInputMode.PLAN
                ? ChatInputMode.NORMAL
                : ChatInputMode.PLAN,
            ),
        },
        {
          id: "mode-goal",
          label: t.goalMode,
          searchText: `${t.goalMode.value} goal mode`,
          icon: <TargetIcon aria-hidden="true" />,
          selected: mode === ChatInputMode.GOAL,
          disabled: !access.canWrite || !goalAvailable,
          onSelect: () =>
            selectMode(
              mode === ChatInputMode.GOAL
                ? ChatInputMode.NORMAL
                : ChatInputMode.GOAL,
            ),
        },
      ],
    },
    ...contextSuggestionGroups,
    ...(showNewConversation && onNewConversation
      ? [
          {
            id: "conversation-actions",
            label: t.conversationGroup,
            triggers: ["/" as const],
            items: [
              {
                id: "new-conversation",
                label: t.newConversation,
                searchText: `${t.newConversation.value} new conversation restart`,
                icon: <SquarePenIcon aria-hidden="true" />,
                disabled: !access.canSubmit,
                focusInputAfterSelect: false,
                onSelect: () => {
                  access.requireAccess("submit");
                  // 生成中先发停止请求，避免只丢弃本地流而后端继续执行同一条回复。
                  void (async () => {
                    if (isResponding && onStop) await onStop();
                    await onNewConversation();
                  })().catch((error: unknown) => {
                    toast.error(
                      error instanceof Error && error.message
                        ? error.message
                        : t.newConversationFailed.value,
                    );
                  });
                },
              },
            ],
          },
        ]
      : []),
    ...(inputSuggestions?.groups ?? []).map((group) => ({
      ...group,
      items: group.items.map((item) => ({
        ...item,
        disabled: item.disabled || capabilityControlsDisabled,
      })),
    })),
    ...(messageView
      ? [
          {
            id: "message-view",
            label: t.viewGroup,
            triggers: ["/" as const],
            items: [
              {
                id: "view-compact",
                label: t.compactView,
                searchText: `${t.compactView.value} compact view`,
                icon: <ListFilterIcon aria-hidden="true" />,
                selected: messageView.mode === "compact",
                onSelect: () => messageView.onModeChange("compact"),
              },
              {
                id: "view-full",
                label: t.fullView,
                searchText: `${t.fullView.value} full view`,
                icon: <ListIcon aria-hidden="true" />,
                selected: messageView.mode === "full",
                onSelect: () => messageView.onModeChange("full"),
              },
            ],
          },
        ]
      : []),
  ];
  const menu = useInputSuggestionMenu({
    groups: suggestionGroups,
    text,
    onTextChange: setText,
    cursor,
    onCursorChange: setCursor,
    textareaRef,
    conversationId,
  });
  const contextRefreshKey =
    menu.open && menu.trigger === "/" && conversationId
      ? `${conversationId}:${menu.source}:${menu.activeSyntax?.start ?? 0}`
      : null;

  useEffect(() => {
    if (!showContextCompactionCommand || !menu.open || menu.trigger !== "/") {
      setRequestedContextRefreshKey(null);
      return;
    }

    if (
      !contextRefreshKey ||
      !conversationId ||
      isResponding ||
      !onRefreshContext ||
      requestedContextRefreshKey === contextRefreshKey
    ) {
      return;
    }

    setRequestedContextRefreshKey(contextRefreshKey);
    void onRefreshContext().catch(() => {
      // 斜杠菜单保留缓存值或不可用状态，用户仍可继续执行压缩。
    });
  }, [
    menu.trigger,
    conversationId,
    contextRefreshKey,
    isResponding,
    onRefreshContext,
    requestedContextRefreshKey,
    showContextCompactionCommand,
    menu.open,
  ]);

  useEffect(() => {
    setCompactConfirmOpen(false);
  }, [conversationId]);

  chatInputTextInsertEvent.useSubscription(({ text: insertedText }) => {
    setText((currentText) =>
      currentText ? `${currentText}\n\n${insertedText}` : insertedText,
    );

    requestAnimationFrame(() => {
      const textarea = inputContainerRef.current?.querySelector("textarea");
      if (!textarea) return;

      textarea.focus();
      const cursorPosition = textarea.value.length;
      textarea.setSelectionRange(cursorPosition, cursorPosition);
      setCursor({ start: cursorPosition, end: cursorPosition });
    });
  });

  /**
   * 附件上传状态变更回调（由 AttachmentUploadTracker 调用）
   */
  const handleUploadStateChange = useCallback(
    (id: string, result: UploadResult) => {
      if (result.status === "removed") {
        uploadResultsRef.current.delete(id);
        activeUploadsRef.current.delete(id);
      } else {
        uploadResultsRef.current.set(id, result);
        if (result.status === "uploading") {
          activeUploadsRef.current.add(id);
        } else {
          activeUploadsRef.current.delete(id);
        }
      }
      setIsUploading(activeUploadsRef.current.size > 0);
      setUploadResults(new Map(uploadResultsRef.current));
    },
    [],
  );

  const updateCursor = useCallback((textarea: HTMLTextAreaElement) => {
    setCursor({
      start: textarea.selectionStart,
      end: textarea.selectionEnd,
    });
  }, []);

  const handleTextChange = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      setText(event.currentTarget.value);
      updateCursor(event.currentTarget);
    },
    [updateCursor],
  );

  const handleTextSelection = useCallback(
    (event: React.SyntheticEvent<HTMLTextAreaElement>) => {
      updateCursor(event.currentTarget);
    },
    [updateCursor],
  );

  const handleCompactConfirmOpenChange = (nextOpen: boolean) => {
    if (isCompactingContext) return;
    setCompactConfirmOpen(nextOpen);
    if (!nextOpen) {
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  };

  const handleCompactContext = async () => {
    access.requireAccess("execute");
    if (!onCompactContext || compactingContextRef.current) return;

    compactingContextRef.current = true;
    setIsCompactingContext(true);
    try {
      await onCompactContext();
      toast.success(t.compactContextSucceeded);
      setCompactConfirmOpen(false);
    } catch {
      // 保留确认弹窗与当前会话，允许用户原地重试。
      toast.error(t.compactContextFailed);
    } finally {
      compactingContextRef.current = false;
      setIsCompactingContext(false);
    }
  };

  // 语音转写结果追加到输入框（有已有内容时用空格拼接）
  const handleTranscriptionChange = useCallback((transcript: string) => {
    setText((prev) => (prev ? `${prev} ${transcript}` : transcript));
  }, []);

  // 录音转文字：资源在手势内准备，长按开始、松手提交；成功后回填输入框并退出录音态。
  const uploadVoiceFile = useUploadChatAttachment(
    httpClient,
    () => access.requireAccess("attachmentWrite"),
  );
  const [voiceMode, setVoiceMode] = useState(false);
  const speechAvailable = enableSpeech && Boolean(speechConfig);
  const voice = useVoiceInput({
    maxDurationMillis: speechConfig?.maxDurationMillis ?? 60_000,
    upload: uploadVoiceFile,
    transcribe: async ({ fileId, audio }) => {
      const output = await transcribeSpeech(httpClient, {
        fileId,
        asrConfigId: speechConfig?.asrConfigId ?? null,
        audio,
        clientRequestId: createVoiceRequestId(),
      });
      return output.text ?? "";
    },
    onResult: (transcript) => {
      handleTranscriptionChange(transcript);
      setVoiceMode(false);
    },
  });
  const {
    release: releaseVoice,
    prepare: prepareVoice,
    cancel: cancelVoice,
  } = voice;
  useEffect(() => {
    if (!voiceMode) releaseVoice();
  }, [voiceMode, releaseVoice]);
  const handleEnterVoiceMode = useCallback(async () => {
    access.requireAccess("execute");
    const prepared = await prepareVoice();
    if (prepared) setVoiceMode(true);
  }, [access, prepareVoice]);
  const handleExitVoiceMode = useCallback(() => {
    cancelVoice();
    releaseVoice();
    setVoiceMode(false);
    // 切回键盘后由输入框接管焦点，用户不必再点一次才能打字。
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, [cancelVoice, releaseVoice]);
  // 防重复提交标记（ref 同步读取，避免 React 批量更新期间多次触发）
  const submittingRef = useRef(false);
  /**
   * 本次提交是否要求「若进入排队则插入当前执行」。
   *
   * 只在真正触发提交时置位，并由 `handleSubmit` 首行消费，避免脏意图串到下一次发送。
   */
  const steerNextSubmitRef = useRef(false);

  // 提交消息：文本或附件至少一个；只有附件时 query 为空串，仍按合法消息提交。
  const handleSubmit = async (
    message: PromptInputMessage,
  ): Promise<void | false> => {
    // 意图必须最先消费：后续任何 early return 都不能把它留给下一次提交。
    const steerRequested = steerNextSubmitRef.current;
    steerNextSubmitRef.current = false;
    access.requireAccess("submit");
    if (submissionBlocked) return false;
    if (submittingRef.current || awaitingPlanApproval) return;
    if ((message.files?.length ?? 0) > config.maxAttachmentCount) {
      toast.warning(
        t.attachmentCountLimit({ count: config.maxAttachmentCount }).value,
      );
      return;
    }

    const query = message.text.trim();
    const hasAttachments = Boolean(message.files?.length);

    if (!query && !hasAttachments) return;

    // 确保无附件正在上传
    if (activeUploadsRef.current.size > 0) return;

    submittingRef.current = true;
    setStatus(ChatStatusEnum.SUBMITTED);

    // 构建附件数据：仅包含上传成功的文件
    let files: { id: number }[] | undefined;
    if (hasAttachments) {
      files = Array.from(uploadResultsRef.current.values())
        .filter((r) => r.status === "success" && r.fileId != null)
        .map((r) => ({ id: r.fileId! }));
    }

    // 存在失败附件时阻止提交，提示用户移除后重试
    const hasFailedAttachments = Array.from(
      uploadResultsRef.current.values(),
    ).some((r) => r.status === "error");
    if (hasFailedAttachments) {
      submittingRef.current = false;
      setStatus(ChatStatusEnum.READY);
      toast.error(t.fileUploadError);
      return;
    }

    try {
      await onSubmit(
        {
          query,
          files,
          ...(referencedConversations.length > 0
            ? {
                referenceConversations: normalizeConversationReferences(
                  referencedConversations,
                ),
              }
            : {}),
          // 缺省不发送该字段，普通发送的请求体保持与改造前一致。
          ...(steerRequested
            ? { placement: AgentMessagePlacementIntent.STEER }
            : {}),
        },
        {
          model: selectedModel,
          thinking,
          planMode,
          goalMode: goalMode && goalAvailable,
        },
        {
          onConversationStart: () => {
            setStatus(ChatStatusEnum.STREAMING);
          },
          onConversationComplete: (hasError) => {
            setStatus(hasError ? ChatStatusEnum.ERROR : ChatStatusEnum.READY);
          },
        },
      );

      markSubmitted();
      // 后端已接纳本条消息：先让草稿缓存失效，再清空输入快照。
      // 排队和流式执行继续由 useChat 在后台管理。
      clearDraft();
      setText("");
      setCursor({ start: 0, end: 0 });
      uploadResultsRef.current.clear();
      activeUploadsRef.current.clear();
      setUploadResults(new Map());
      setReferencedConversations([]);
      promptInputRef.current?.clear();
      setStatus(ChatStatusEnum.READY);
    } catch (error) {
      setStatus(ChatStatusEnum.READY);
      // 发送失败保留输入，并立即回写草稿，切走再回来仍可继续编辑。
      flushDraft();
      throw error;
    } finally {
      submittingRef.current = false;
    }
  };

  // 提交状态只覆盖当前 POST；Agent 执行期间仍保留正常发送能力。
  const effectiveStatus = status;
  // 草稿内容 = 非空白文本或已上传附件：只有附件时也允许发送。
  const hasDraftContent = Boolean(text.trim()) || uploadResults.size > 0;
  const shouldShowStop = isResponding && !hasDraftContent && Boolean(onStop);
  const isSubmitDisabled = useMemo(
    () =>
      submissionBlocked ||
      !access.canSubmit ||
      isGenerating ||
      !hasDraftContent ||
      isUploading,
    [submissionBlocked, access.canSubmit, isGenerating, hasDraftContent, isUploading],
  );

  // 插队属于 execute 动作；宿主可用 canSteer 关闭。
  const canSteerSubmitted = canSteer && access.canExecute;

  /**
   * 输入框键盘入口：菜单优先，其次处理「Ctrl/Cmd+Enter 发送并请求插入当前执行」。
   *
   * 只接管按键，不复制发送逻辑：置位意图后仍走 `form.requestSubmit()` 的同一条提交链路，
   * 附件转换、清空草稿等行为保持不变。
   */
  const handleTextareaKeyDown: React.KeyboardEventHandler<
    HTMLTextAreaElement
  > = (event) => {
    menu.handleKeyDown(event);
    // 菜单已处理（含 Enter 选中候选项）时不再触发发送。
    if (event.defaultPrevented) return;

    if (!canSteerSubmitted) return;
    if (event.key !== "Enter" || event.shiftKey) return;
    if (!(event.metaKey || event.ctrlKey)) return;
    // 输入法组字中的回车用于确认候选，不能当作提交。
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    // 与发送按钮共用同一套禁用判定，避免出现第二套门禁。
    if (isSubmitDisabled) return;

    event.preventDefault();
    steerNextSubmitRef.current = true;
    event.currentTarget.form?.requestSubmit();
  };

  // 附件类型限制：将 AttachmentExt[] 转为 HTML accept 属性格式（MIME 类型列表）
  const accept = useMemo(
    () => attachments?.map((a) => a.media).join(",") || undefined,
    [attachments],
  );

  const handlePrepareAttachmentFiles: NonNullable<
    React.ComponentProps<typeof PromptInput>["prepareFiles"]
  > = (files, source) => {
    if (!access.canUpload) return [];
    const prepared = prepareChatAttachmentFiles(files, source);
    for (const file of prepared.rejected) {
      toast.warning(t.attachmentFileNameTooLong, {
        description: summarizeAttachmentName(file.name),
      });
    }
    for (const file of prepared.renamed) {
      toast.warning(t.pastedImageFileNameShortened, {
        description: summarizeAttachmentName(file.newName),
      });
    }
    return prepared.files;
  };

  // 拖拽、粘贴或文件选择包含不支持的文件时，明确提示用户而不是静默忽略
  const handleAttachmentError = ({
    code,
    message,
  }: {
    code: string;
    message: string;
  }) => {
    toast.warning(
      code === "max_files"
        ? t.attachmentCountLimit({ count: config.maxAttachmentCount }).value
        : message,
    );
  };

  const hasQueuedMessages = queuedMessages.length > 0;
  const hasAsyncTasks = asyncTasks.length > 0;
  const hasSchedules = Boolean(schedules?.available && schedules.waitingCount > 0);
  // 只有存在仍在执行（含等待）的子智能体或协作子会话时才显示贴片；
  // 全部结束后贴片隐藏，终态历史仍可在工作区中查看。
  const hasSubagents =
    countActiveSubagents(
      subagents?.tasks ?? [],
      subagents?.collaborationChildren ?? [],
    ) > 0;
  const hasGoalBar = Boolean(
    goalAvailable &&
      goalController?.goal &&
      goalController.goal.phase !== AgentGoalPhase.Complete,
  );
  const hasStatusPanel =
    hasSchedules ||
    hasQueuedMessages ||
    hasAsyncTasks ||
    hasSubagents ||
    Boolean(taskProgress) ||
    hasGoalBar ||
    Boolean(goalController?.error);

  return (
    <div ref={inputContainerRef} className="min-w-0 w-full">
      <div
        hidden={!hasStatusPanel}
        className="mx-2 rounded-t-lg border border-b-0 border-input bg-background pb-2"
      >
        <AgentsChatConversationSchedules />
        {hasSchedules &&
          (hasAsyncTasks ||
            hasSubagents ||
            Boolean(taskProgress) ||
            hasGoalBar ||
            Boolean(goalController?.error) ||
            hasQueuedMessages) && <Separator />}
        <AgentsChatAsyncTasks
          key={`async-tasks:${conversationId ?? "new"}`}
          tasks={asyncTasks}
        />
        {hasAsyncTasks && hasSubagents && <Separator />}
        {hasSubagents && subagents && (
          <AgentsChatSubagents state={subagents} onOpen={handleOpenSubagents} />
        )}
        {(hasAsyncTasks || hasSubagents) && taskProgress && <Separator />}
        {taskProgress && (
          <TaskProgressPanel progress={taskProgress} variant="embedded" />
        )}
        {(hasAsyncTasks || hasSubagents || taskProgress) && hasGoalBar && (
          <Separator />
        )}
        {goalAvailable && goalController && goalConfig && (
          <AgentGoalBar
            key={`goal:${conversationId ?? "new"}`}
            controller={goalController}
          />
        )}
        {goalController?.error && (
          <div className="flex items-center gap-2 p-3 text-sm">
            <span>{t.goalLoadFailed}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void goalController.refresh().catch(() => {
                  /* 读取失败保留目标错误区域。 */
                });
              }}
            >
              {t.goalRetry}
            </Button>
          </div>
        )}
        {(hasGoalBar || hasAsyncTasks || hasSubagents || taskProgress) &&
          hasQueuedMessages && <Separator />}
        <AgentsChatQueue
          messages={queuedMessages}
          canCancel={access.canExecute}
          onCancel={onCancelQueuedMessage}
          canSteer={canSteer}
          onSteer={onSteerQueuedMessage}
          variant="embedded"
        />
      </div>
      {awaitingPlanApproval && isResponding && onStop && (
        <div className="flex justify-end py-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!access.canExecute || stopPending}
            onClick={() => {
              void Promise.resolve(onStop()).catch(() => undefined);
            }}
          >
            <SquareIcon aria-hidden="true" />
            {t.stopGeneration}
          </Button>
        </div>
      )}
      <div hidden={awaitingPlanApproval}>
        <Popover modal={false} open={menu.open && !awaitingPlanApproval}>
          <PopoverAnchor asChild>
            <div className="min-w-0">
              <PromptInput
                ref={promptInputRef}
                className={cn(
                  hasStatusPanel && "relative -mt-2 rounded-md bg-background",
                )}
                globalDrop
                multiple
                accept={accept}
                maxFiles={config.maxAttachmentCount}
                prepareFiles={handlePrepareAttachmentFiles}
                onError={handleAttachmentError}
                onSubmit={handleSubmit}
              >
                {/* 附件上传追踪器：监听文件选择，立即触发上传 */}
                <AttachmentUploadTracker
                  uploadFileAttachment={uploadFileAttachment}
                  onStateChange={handleUploadStateChange}
                />
                {/*
                 * 附件组件内部使用动态 Intlayer 字典。首次挂载若发生挂起，必须限制在输入框头部，
                 * 避免向上冒泡到 Next.js 路由 loading 边界，导致整个对话区域闪屏。
                 */}
                <Suspense fallback={null}>
                  <PromptInputAttachmentsDisplay
                    uploadResults={uploadResults}
                  />
                </Suspense>
                <PromptInputReferencesDisplay
                  references={referencedConversations}
                  onRemove={removeReferencedConversation}
                  disabled={capabilityControlsDisabled}
                />
                {renderHeader?.({ disabled: isGenerating || !access.canWrite })}
                <PromptInputBody>
                  <PromptInputTextarea
                    maxHeight={200}
                    placeholder={placeholder}
                    ref={textareaRef}
                    hidden={voiceMode}
                    onChange={handleTextChange}
                    onClick={handleTextSelection}
                    onKeyDown={handleTextareaKeyDown}
                    onKeyUp={handleTextSelection}
                    onSelect={handleTextSelection}
                    value={text}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={
                      menu.open && menu.source === InputMenuSource.Syntax
                    }
                    aria-controls={menu.open ? menu.listId : undefined}
                    aria-activedescendant={
                      menu.open &&
                      menu.source === InputMenuSource.Syntax &&
                      menu.activeItem
                        ? menu.activeItemId
                        : undefined
                    }
                  />
                  {voiceMode && (
                    <VoiceRecordingBar
                      state={voice.state}
                      elapsedMillis={voice.elapsedMillis}
                      maxDurationMillis={speechConfig?.maxDurationMillis ?? 60_000}
                      error={voice.error}
                      onStart={voice.start}
                      onEnd={() => {
                        void voice.stop();
                      }}
                      onAbort={voice.cancel}
                    />
                  )}
                </PromptInputBody>
                <PromptInputFooter
                  ref={footerRef}
                  className="flex-nowrap gap-2"
                >
                  <div
                    ref={toolsRef}
                    className="flex min-w-0 flex-1 items-center gap-2"
                  >
                    <PromptInputTools className="shrink-0 flex-nowrap">
                      <PromptInputButton
                        type="button"
                        size="icon-sm"
                        aria-label={t.openMenu.value}
                        title={t.openMenu.value}
                        aria-haspopup="listbox"
                        aria-expanded={menu.open}
                        aria-controls={menu.open ? menu.listId : undefined}
                        data-input-menu-trigger
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={menu.toggle}
                      >
                        <PlusIcon aria-hidden="true" />
                      </PromptInputButton>
                      {showAttachments && Boolean(attachments?.length) && (
                        <PromptInputButton
                          type="button"
                          size={showToolLabels ? "sm" : "icon-sm"}
                          aria-label={t.addAttachment.value}
                          title={t.addAttachment.value}
                          disabled={!access.canUpload}
                          onClick={() => {
                            access.requireAccess("attachmentWrite");
                            promptInputRef.current?.openFileDialog();
                          }}
                        >
                          <PaperclipIcon aria-hidden="true" />
                          {showToolLabels && <span>{t.addAttachment}</span>}
                        </PromptInputButton>
                      )}
                      {showWorkspace && workspaceController && (
                        <PromptInputButton
                          type="button"
                          size={showToolLabels ? "sm" : "icon-sm"}
                          aria-label={workspaceLabel ?? t.workspace.value}
                          title={workspaceLabel ?? t.workspace.value}
                          aria-expanded={workspaceController?.workspaceOpen}
                          onClick={handleOpenWorkspace}
                        >
                          <FolderOpenIcon aria-hidden="true" />
                          {showToolLabels && (
                            <span>{workspaceLabel ?? t.workspace}</span>
                          )}
                        </PromptInputButton>
                      )}
                      {showThinkingToggle && selectedModel?.thinkingMode && (
                        <PromptInputButton
                          aria-label={t.thinking.value}
                          aria-pressed={thinking}
                          onClick={() => setThinking((prev) => !prev)}
                          size={showToolLabels ? "sm" : "icon-sm"}
                          title={t.thinking.value}
                          variant={thinking ? "default" : "ghost"}
                        >
                          <BrainIcon aria-hidden="true" />
                          {showToolLabels && <span>{t.thinking}</span>}
                        </PromptInputButton>
                      )}
                      {mode !== ChatInputMode.NORMAL && (
                        <>
                          {hasDefaultToolActions && (
                            <Separator
                              orientation="vertical"
                              // Separator 默认的 data-[orientation=vertical]:h-full 会在同层级的
                              // Tailwind 工具类中胜出，使百分比高度解析为 0；这里用同一变体声明固定高度。
                              className="mx-1 data-[orientation=vertical]:h-5 data-[orientation=vertical]:w-px"
                            />
                          )}
                          <PromptInputButton
                            type="button"
                            size={showToolLabels ? "sm" : "icon-sm"}
                            variant="ghost"
                            aria-pressed="true"
                            aria-label={
                              mode === ChatInputMode.PLAN
                                ? t.disablePlanMode.value
                                : t.disableGoalMode.value
                            }
                            title={
                              mode === ChatInputMode.PLAN
                                ? t.disablePlanMode.value
                                : t.disableGoalMode.value
                            }
                            className="group"
                            onClick={() => selectMode(ChatInputMode.NORMAL)}
                          >
                            <span className="group-hover:hidden group-focus-visible:hidden">
                              {mode === ChatInputMode.PLAN ? (
                                <ClipboardListIcon aria-hidden="true" />
                              ) : (
                                <TargetIcon aria-hidden="true" />
                              )}
                            </span>
                            <XIcon
                              aria-hidden="true"
                              className="hidden group-hover:block group-focus-visible:block"
                            />
                            {showToolLabels && (
                              <span>
                                {mode === ChatInputMode.PLAN
                                  ? t.planMode
                                  : t.goalMode}
                              </span>
                            )}
                          </PromptInputButton>
                        </>
                      )}
                    </PromptInputTools>
                    <div className="flex min-w-fit flex-1 items-center justify-end gap-1">
                      {showModelSelector && (
                        <AgentModelSelector
                          onModelChange={setSelectedModel}
                          className="min-w-28 max-w-40 shrink-0"
                        />
                      )}
                      {showContextWindowUsage && hasContextUsage && (
                        <MessageContextUsageRing
                          isResponding={isResponding}
                          ratio={messageContextUsageRatio}
                          onRefresh={onRefreshContext}
                          onCompact={
                            access.canExecute ? onCompactContext : undefined
                          }
                        />
                      )}
                      {voiceMode ? (
                        // 录音态占住原语音入口的位置：点这里的键盘按钮即退出录音态回到文字输入。
                        <VoiceKeyboardButton
                          label={t.voiceSwitchToKeyboard.value}
                          onClick={handleExitVoiceMode}
                        />
                      ) : shouldShowStop ? (
                        <PromptInputButton
                          type="button"
                          aria-label={
                            stopState === ChatStopState.Requesting
                              ? t.stopRequesting.value
                              : stopState === ChatStopState.AwaitingTerminal
                                ? t.stopSubmitted.value
                                : t.stopGeneration.value
                          }
                          title={
                            stopState === ChatStopState.Requesting
                              ? t.stopRequesting.value
                              : stopState === ChatStopState.AwaitingTerminal
                                ? t.stopSubmitted.value
                                : t.stopGeneration.value
                          }
                          disabled={!access.canExecute || stopPending}
                          aria-busy={stopPending}
                          onClick={() => {
                            access.requireAccess("execute");
                            void Promise.resolve(onStop?.()).catch(
                              () => undefined,
                            );
                          }}
                          size="icon-sm"
                          variant="outline"
                        >
                          {stopPending ? (
                            <Loader2Icon className="size-4 animate-spin" />
                          ) : (
                            <SquareIcon className="size-4" />
                          )}
                        </PromptInputButton>
                      ) : !hasDraftContent && speechAvailable ? (
                        <VoiceInputButton
                          label={t.voiceInput.value}
                          disabled={!access.canExecute}
                          onClick={() => {
                            void handleEnterVoiceMode();
                          }}
                        />
                      ) : (
                        <PromptInputSubmit
                          disabled={isSubmitDisabled}
                          status={effectiveStatus}
                          variant="brand"
                          // 只有插队能力可用时才提示组合键，避免出现按了也没效果的说明。
                          title={
                            canSteerSubmitted
                              ? t.submitWithSteer.value
                              : undefined
                          }
                        />
                      )}
                    </div>
                  </div>
                  {access.decisionFor("submit") && (
                    <PermissionExplanation
                      decision={access.decisionFor("submit")!}
                      subject={placeholder ?? t.newConversation.value}
                    />
                  )}
                  {access.decisionFor("attachmentWrite") && (
                    <PermissionExplanation
                      decision={access.decisionFor("attachmentWrite")!}
                      subject={t.addAttachment.value}
                    />
                  )}
                  {access.decisionFor("execute") && (
                    <PermissionExplanation
                      decision={access.decisionFor("execute")!}
                      subject={t.stopGeneration.value}
                    />
                  )}
                </PromptInputFooter>
              </PromptInput>
            </div>
          </PopoverAnchor>
          {menu.open && (
            <PopoverContent
              align="start"
              collisionPadding={8}
              className="w-96 max-w-[calc(100vw-1rem)] p-1"
              onCloseAutoFocus={(event) => event.preventDefault()}
              onEscapeKeyDown={(event) => {
                event.preventDefault();
                menu.dismiss();
              }}
              onInteractOutside={(event) => {
                const target = event.target;
                if (
                  target instanceof Node &&
                  inputContainerRef.current?.contains(target)
                ) {
                  event.preventDefault();
                  if (
                    target instanceof Element &&
                    target.closest("[data-input-menu-trigger]")
                  )
                    return;
                  if (
                    textareaRef.current?.contains(target) &&
                    menu.source === InputMenuSource.Syntax
                  )
                    return;
                  menu.dismiss(false);
                  return;
                }
                menu.dismiss(false);
              }}
              onOpenAutoFocus={(event) => {
                if (menu.source === InputMenuSource.Syntax)
                  event.preventDefault();
              }}
              side="top"
              sideOffset={8}
            >
              <InputSuggestionMenu menu={menu} />
            </PopoverContent>
          )}
        </Popover>
      </div>
      {/*
        GB 45438—2025 交互场景界面显式标识：放在输入框底部、且不受「等待计划审批时隐藏输入框」影响，
        保证对话界面持续可见。不提供关闭入口，也不随生成状态切换。
      */}
      <AiGeneratedLabel />
      <AlertDialog
        open={compactConfirmOpen}
        onOpenChange={handleCompactConfirmOpenChange}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.compactContextTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {t.compactContextDescription({
                percentage: contextUsagePercentage ?? "--",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isCompactingContext}>
              {t.compactContextCancel}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isCompactingContext || !access.canExecute}
              onClick={(event) => {
                event.preventDefault();
                void handleCompactContext();
              }}
            >
              {isCompactingContext && (
                <Loader2Icon className="size-4 animate-spin" />
              )}
              {isCompactingContext
                ? t.compactingContext
                : t.compactContextConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

/**
 * 附件上传追踪器（不可见组件）
 *
 * 监听 PromptInput 中新添加的附件，立即触发文件上传，
 * 通过回调通知父组件上传进度和结果
 *
 * @param uploadFileAttachment - 上传函数
 * @param onStateChange - 上传状态变更回调
 */
function AttachmentUploadTracker({
  uploadFileAttachment,
  onStateChange,
}: {
  uploadFileAttachment: (file: File) => Promise<number>;
  onStateChange: (id: string, result: UploadResult) => void;
}) {
  const t = useAgentMessages("agents-chat-input");
  const attachments = usePromptInputAttachments();
  const seenRef = useRef(new Set<string>());
  // 上传期间附件可能被移除：异步结果只在附件仍然存在时回写
  const currentIdsRef = useRef<Set<string>>(new Set());
  currentIdsRef.current = new Set(attachments.files.map((file) => file.id));

  useEffect(() => {
    if (!uploadFileAttachment) {
      throw new Error(
        "uploadFileAttachment is required when attachments are enabled, please inject it via AiChatContextProvider",
      );
    }

    const currentIds = new Set(attachments.files.map((f) => f.id));

    // 检测新添加的文件，触发上传
    for (const file of attachments.files) {
      if (seenRef.current.has(file.id)) continue;
      seenRef.current.add(file.id);

      // 草稿恢复的附件已经在服务端，直接沿用文件 ID，不再重复上传
      if (file.fileId != null) {
        onStateChange(file.id, {
          status: "success",
          fileId: file.fileId,
          filename: file.filename,
          mediaType: file.mediaType,
        });
        continue;
      }

      onStateChange(file.id, { status: "uploading" });

      // 从 blob URL 恢复 File 对象并上传
      fetch(file.url)
        .then((r) => r.blob())
        .then(
          (blob) =>
            new File([blob], file.filename ?? "file", { type: file.mediaType }),
        )
        .then((fileObj) => uploadFileAttachment(fileObj))
        .then((fileId) => {
          if (!currentIdsRef.current.has(file.id)) return;
          onStateChange(file.id, {
            status: "success",
            fileId,
            filename: file.filename,
            mediaType: file.mediaType,
          });
        })
        .catch((error) => {
          // 附件已被移除时不再提示失败，避免为已放弃的文件弹错误
          if (!currentIdsRef.current.has(file.id)) return;
          console.error("文件上传失败:", error);
          toast.error(t.fileUploadError);
          onStateChange(file.id, { status: "error" });
        });
    }

    // 清理已移除的附件的上传状态
    for (const id of seenRef.current) {
      if (!currentIds.has(id)) {
        seenRef.current.delete(id);
        onStateChange(id, { status: "removed" });
      }
    }
  }, [attachments.files]);

  return null;
}

function summarizeAttachmentName(name: string): string {
  const characters = Array.from(name);
  return characters.length > 64 ? `${characters.slice(0, 64).join("")}…` : name;
}

const VISIBLE_ATTACHMENT_COUNT = 3;

/** 在输入框头部展示已添加的附件列表，支持单个移除 */
const PromptInputAttachmentsDisplay = ({
  uploadResults,
}: {
  uploadResults: Map<string, UploadResult>;
}) => {
  const t = useAgentMessages("agents-chat-input");
  // 组件始终挂载，即使当前没有附件也提前加载附件字典，避免用户选择文件后才触发动态字典请求。
  const attachmentT = useAgentMessages("attachments");
  const attachments = usePromptInputAttachments();

  const handleRemove = useCallback(
    (id: string) => {
      attachments.remove(id);
    },
    [attachments],
  );

  if (attachments.files.length === 0) {
    return null;
  }

  const visibleAttachments = attachments.files.slice(
    0,
    VISIBLE_ATTACHMENT_COUNT,
  );
  const hiddenAttachmentCount =
    attachments.files.length - visibleAttachments.length;

  return (
    <PromptInputHeader className="items-start gap-2 pb-0">
      <Attachments variant="inline">
        {visibleAttachments.map((attachment) => (
          <AttachmentItem
            attachment={attachment}
            className="max-w-48 shrink-0"
            key={attachment.id}
            onRemove={handleRemove}
            removeLabel={attachmentT.remove.value}
            uploadStatus={uploadResults.get(attachment.id)?.status}
          />
        ))}
        {hiddenAttachmentCount > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                aria-label={
                  t.viewAllAttachments({ count: attachments.files.length })
                    .value
                }
                className="shrink-0"
                size="sm"
                type="button"
                variant="outline"
              >
                {t.moreAttachments({ count: hiddenAttachmentCount })}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              className="w-96 max-w-[calc(100vw-2rem)] p-2"
              collisionPadding={8}
              side="top"
            >
              <p className="px-1 pb-2 text-sm font-medium">
                {t.allAttachments({ count: attachments.files.length })}
              </p>
              <Attachments
                className="max-h-72 overflow-y-auto pr-1"
                variant="list"
              >
                {attachments.files.map((attachment) => (
                  <AttachmentItem
                    attachment={attachment}
                    key={attachment.id}
                    onRemove={handleRemove}
                    removeLabel={attachmentT.remove.value}
                    uploadStatus={uploadResults.get(attachment.id)?.status}
                  />
                ))}
              </Attachments>
            </PopoverContent>
          </Popover>
        )}
      </Attachments>
    </PromptInputHeader>
  );
};

/** 在输入框头部展示本条消息引用的历史会话，支持单个移除 */
const PromptInputReferencesDisplay = ({
  references,
  onRemove,
  disabled,
}: {
  references: readonly ConversationReference[];
  onRemove: (id: string) => void;
  disabled: boolean;
}) => {
  const t = useAgentMessages("agents-chat-input");

  if (references.length === 0) {
    return null;
  }

  return (
    <PromptInputHeader className="items-start gap-2 pb-0">
      <div
        aria-label={t.referenceGroup.value}
        className="flex flex-wrap items-center gap-1"
        role="group"
      >
        {references.map((reference) => {
          const label = getConversationReferenceLabel(reference);
          return (
            <span
              className="inline-flex max-w-48 items-center gap-1 rounded-md border border-border bg-muted px-2 py-1 text-xs text-foreground"
              key={reference.id}
              title={label}
            >
              <MessageSquareIcon
                aria-hidden="true"
                className="size-3 shrink-0"
              />
              <span className="truncate">{label}</span>
              <button
                aria-label={t.removeReference.value}
                className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                disabled={disabled}
                onClick={() => onRemove(reference.id)}
                title={t.removeReference.value}
                type="button"
              >
                <XIcon aria-hidden="true" className="size-3" />
              </button>
            </span>
          );
        })}
      </div>
    </PromptInputHeader>
  );
};

/** 单个附件项：预览 + 上传状态 + 删除按钮，图片/视频支持 HoverCard 悬停预览 */
const AttachmentItem = ({
  attachment,
  className,
  onRemove,
  removeLabel,
  uploadStatus,
}: {
  attachment: FileUIPart & { id: string };
  className?: string;
  onRemove: (id: string) => void;
  removeLabel: string;
  uploadStatus?: "uploading" | "success" | "error" | "removed";
}) => {
  const handleRemove = useCallback(() => {
    onRemove(attachment.id);
  }, [onRemove, attachment.id]);

  const isUploading = uploadStatus === "uploading";
  const isError = uploadStatus === "error";
  const mediaCategory = getMediaCategory(attachment);
  // 草稿恢复的附件只有服务端引用，没有本地预览地址，不再提供悬停预览
  const isPreviewable =
    (mediaCategory === "image" || mediaCategory === "video") &&
    !isError &&
    Boolean(attachment.url);

  const content = (
    <Attachment
      data={attachment}
      onRemove={handleRemove}
      className={cn(
        className,
        isError && "border-destructive/50 bg-muted",
        isUploading && "opacity-70",
      )}
    >
      <AttachmentPreview className={cn(isError && "opacity-50")} />
      <AttachmentInfo />
      {isUploading && (
        <Loader2Icon className="size-3 animate-spin shrink-0 text-muted-foreground" />
      )}
      {!isUploading && (
        <AttachmentRemove
          className={cn(isError && "opacity-100 text-destructive")}
          label={removeLabel}
        />
      )}
    </Attachment>
  );

  if (!isPreviewable) return content;

  return (
    <AttachmentHoverCard>
      <AttachmentHoverCardTrigger>{content}</AttachmentHoverCardTrigger>
      <AttachmentHoverCardContent>
        {mediaCategory === "image" && (
          <img
            src={attachment.url}
            alt={attachment.filename}
            className="max-w-[300px] max-h-[300px] rounded object-contain"
          />
        )}
        {mediaCategory === "video" && (
          <video
            src={attachment.url}
            className="max-w-[300px] max-h-[300px] rounded"
            controls
            muted
          />
        )}
      </AttachmentHoverCardContent>
    </AttachmentHoverCard>
  );
};

/**
 * 生成转写幂等键；仅在浏览器支持时提供。
 */
function createVoiceRequestId(): string | undefined {
  if (typeof crypto === "undefined" || !("randomUUID" in crypto)) {
    return undefined;
  }
  return crypto.randomUUID();
}
