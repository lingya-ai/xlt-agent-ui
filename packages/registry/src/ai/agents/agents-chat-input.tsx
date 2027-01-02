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
  Loader2Icon,
  MessageSquareIcon,
  Minimize2Icon,
  XIcon,
  TargetIcon,
  PaperclipIcon,
  SquareIcon,
  SquarePenIcon,
} from "lucide-react";
import { useEventEmitter } from "ahooks";
import { useAgentMessages } from "../../i18n/runtime";
import { AiGeneratedLabel } from "../components/ai-generated-label";
import {
  AttachmentUploadTracker,
  PromptInputAttachmentsDisplay,
  type UploadResult,
} from "./chat-attachment-bar";
export type { UploadResult } from "./chat-attachment-bar";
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
} from "../components/prompt-input";
import { ChatStatusEnum } from "../components/types";
import { VoiceInputButton } from "../components/voice-input-button";
import { VoiceKeyboardButton } from "../components/voice-keyboard-button";
import { VoiceRecordingBar } from "../components/voice-recording-bar";
import {
  type ChatItem,
  type SendCallback,
  type UserChatQuery,
} from "../hooks/use-chat/types";
import type { ConversationMessageOutput } from "../hooks/use-chat/conversation-message";
import { AgentMessagePlacementIntent } from "../hooks/use-chat/agent-message-placement";
import {
  UserMessageTurnMode,
  type ElementAnnotation,
  type ElementAnnotationInput,
  type ImageEditIntentInput,
  type TaskProgressContent,
} from "../hooks/use-chat/schema";
import { countActiveSubagents } from "../hooks/use-chat/subagent-schema";
import type { AgentAsyncTask } from "../hooks/use-chat/use-agent-async-tasks";
import {
  type AgentsSpeechConfig,
  type AttachmentExt,
} from "../hooks/use-chat/use-agents-config";
import { useUploadChatAttachment } from "../hooks/use-chat/use-upload-chat-attachment";
import { useChatInputDraft } from "../hooks/use-chat/use-chat-input-draft";
import { useVoiceInput } from "../hooks/use-chat/use-voice-input";
import { transcribeSpeech } from "../hooks/use-chat/voice-transcribe-api";
import type {
  ChatInputDraftAttachment,
  ChatInputDraftImageEditIntent,
} from "../lib/chat-input-draft";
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
import {
  normalizeSelectedSkills,
  type SelectedSkillDraft,
  type SelectedSkillReference,
} from "../hooks/use-chat/selected-skill";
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
import {
  AgentModelSelector,
  type AgentModelSelection,
  type SelectedModel,
} from "./agent-model-selector";
import type { ThinkingLevel } from "../lib/thinking";
import { AgentsChatAsyncTasks } from "./agents-chat-async-tasks";
import { AgentsChatConversationSchedules } from "./agents-chat-conversation-schedules";
import { AgentsChatSubagents } from "./agents-chat-subagents";
import { useOptionalWorkspaceController } from "./workspace-controller";
import { AgentsChatQueue } from "./agents-chat-queue";
import { extractQueuedMessageDraftPayload } from "./chat-queue-edit";
import { getContextCompactionCommandState } from "./context-compaction-command";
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
} from "../../ui/components/popover";
import { toast } from "../../ui/components/sonner";
import { useAiChatContext } from "./context";
import { useAiChatConfigContext } from "./config";
import {
  type ChatInputImageEditIntentEvent,
  type ChatInputInsertTextOptions,
  useAiChatContextEvent,
} from "./events";
import { buildOptimisticUserMessage } from "./user-message-summary";
import { ImageEditIntentBar } from "./image-editor/image-edit-intent-bar";
import {
  TaskProgressPanel,
  type TaskProgressTurnStatus,
} from "./task-progress-panel";
import { PlanApprovalDock } from "./plan-approval-dock";
import { UserInputDock } from "./user-input-dock";
import type { PendingPlanApprovalInfo } from "./use-pending-plan-approval";
import type { PendingUserInputInfo } from "./use-pending-user-input";
import { buildAskUserQuestionAnswerFromChatInput } from "../lib/ask-user-question";
import type {
  PlanApprovalHandlerResult,
  PlanApprovalMessageParams,
  PlanApprovalOutput,
  UserInputAnswerMessageParams,
  UserInputAnswerOutput,
} from "../hooks/use-chat/use-hitl";
import { ChatInputMode, useChatInputMode } from "./use-chat-input-mode";
import { prepareChatAttachmentFiles } from "./chat-attachment-file-name";

/** 引用会话候选的防抖等待：避免每个按键都打一次候选接口。 */
const REFERENCE_CANDIDATE_DEBOUNCE_MS = 250;

/** 判断提交错误是否为服务端拒绝不可用技能（409 ai.chat.selected_skill_unavailable）。 */
function isSelectedSkillUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { businessCode?: unknown; code?: unknown };
  return (
    candidate.businessCode === "ai.chat.selected_skill_unavailable" ||
    candidate.code === "ai.chat.selected_skill_unavailable"
  );
}

/** 聊天配置：当前选中的模型与是否开启深度思考 */
export type AgentsChatConfig = {
  /** 选中的模型信息，未选时为 undefined */
  model?: SelectedModel | undefined;
  /** 是否开启深度思考（仅对支持 thinkingMode 的模型生效） */
  thinking: boolean;
  /** 思考等级（多档模型时生效，关闭或纯开关模型为 null） */
  thinkingLevel?: ThinkingLevel | null;
  /** 随本条用户消息提交的显式计划意图（null 表示不改写会话计划态，由服务端按投影态延续）。 */
  planMode?: boolean | null;
  /** 本条消息综合会话态与 planFirst 技能后的派生有效计划态（仅用于前端客户端工具只读过滤，不入网）。 */
  derivedPlanMode?: boolean;
  /** 随本条用户消息创建目标。 */
  goalMode?: boolean;
};

export type AgentsChatInputSubmit = (
  query: UserChatQuery,
  config: AgentsChatConfig,
  callbacks?: SendCallback,
) => Promise<void>;

export type { InputSuggestionTrigger } from "./input-syntax";

/** 向通用聊天输入框写入文本的配置选项。 */
export type AgentsChatInputInsertTextOptions = ChatInputInsertTextOptions;

/** 聊天输入框头部插槽 `renderHeader` 的回调上下文。 */
export type AgentsChatInputRenderHeaderOptions = {
  disabled: boolean;
  /** 当前输入框是否正处于计划审批或工具提问（HITL）接管态。 */
  hitlActive?: boolean;
  /** 通用文本写入能力：走受控文本与草稿同步唯一链路，不自动触发提交。 */
  insertText: (text: string, options?: AgentsChatInputInsertTextOptions) => void;
};

/** 聊天输入组件的 Props */
export type AgentsChatInputProps = {
  /** 目标控制面由共享聊天统一管理。 */
  goalController?: AgentGoalController;
  /** 后端声明的目标能力及预算限制。 */
  goalConfig?: AgentGoalConfig;
  /** 服务端已经生效的模式，用于初始化和空草稿同步。 */
  serverPlanMode?: boolean;
  /** 最近会话模型的思考模式，由 SDK ConversationConfig 提供 */
  initialThinking?: boolean;
  /** 最近会话或 Agent 默认的思考等级 */
  initialThinkingLevel?: ThinkingLevel | null;
  /** 服务端确认当前消息仍在等待计划审批（布尔兼容入口）。 */
  awaitingPlanApproval?: boolean;
  /** 服务端确认的待审批计划结构化上下文（用于底部常驻贴片与直达修改意见）。 */
  pendingPlanApproval?: PendingPlanApprovalInfo;
  /** 服务端确认当前消息仍在等待 `askUserQuestion` 回答时的结构化上下文。 */
  pendingUserInput?: PendingUserInputInfo;
  /** 当前待回答提问是否正在提交中（与提问卡片共享互斥锁）。 */
  userInputSubmitting?: boolean;
  /** 当前待回答提问在卡片中已确认（已查看且有效）的题数；尚无草稿时缺省。 */
  userInputConfirmedCount?: number;
  /** 底部输入框直达提交工具提问回答的回调。 */
  onUserInputAnswer?: (
    params: UserInputAnswerMessageParams,
  ) => Promise<UserInputAnswerOutput>;
  /** 点击底部提问贴片「定位到提问」时的回调。 */
  onLocateUserInput?: () => void;
  /** 当前待审批计划是否正在提交中（与计划卡片共享互斥锁）。 */
  planApprovalSubmitting?: boolean;
  /** 底部贴片与直达修改意见输入框复用的计划审批提交回调。 */
  onPlanApproval?: (
    params: PlanApprovalMessageParams,
  ) => PlanApprovalHandlerResult;
  /** 点击底部审批贴片「定位到计划」时的回调。 */
  onLocatePlanApproval?: () => void;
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
  /** 本条消息主动指定的单轮技能（不写入会话能力修订；含 `requiresPlanMode` 时单轮派生计划模式）。 */
  selectedSkills?: readonly SelectedSkillDraft[];
  /** 本条消息提交被后端接纳后回调，供宿主清空单轮技能草稿。 */
  onSelectedSkillsConsumed?: () => void;
  /** 取消并编辑一条排队消息时回调，供宿主还原该排队消息携带的单轮技能。 */
  onRestoreSelectedSkills?: (skills: SelectedSkillReference[]) => void;
  /** 提交因选定技能不可用（409 ai.chat.selected_skill_unavailable）被拒时回调，供宿主刷新技能目录。 */
  onSelectedSkillsUnavailable?: () => void;
  /** 是否在输入框内、发送按钮旁显示上下文窗口用量，默认不显示。 */
  showContextWindowUsage?: boolean;
  /** 是否在统一菜单中显示通用上下文压缩命令，默认显示。 */
  showContextCompactionCommand?: boolean;
  /** 是否在 `/` 菜单中显示「计划 / 目标」协作模式开关，默认显示。 */
  showMessageModes?: boolean;
  /** 是否启用 `@` 引用历史会话语法与候选查询，默认启用。 */
  showConversationReferences?: boolean;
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
  /** 渲染在文本输入框上方的业务状态摘要，并提供通用的 `insertText` 输入写入句柄。 */
  renderHeader?: (options: AgentsChatInputRenderHeaderOptions) => React.ReactNode;
  /** 当前受控挂载到输入框的页面元素批注（供灵坊工作台透传）。 */
  elementAnnotations?: readonly ElementAnnotationInput[];
  /** 编辑排队消息需要回填页面元素批注时的受控回调。 */
  onRestoreElementAnnotations?: (annotations: ElementAnnotation[]) => void;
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
  /** 取消一条仍在等待执行的消息；返回服务端权威消息供编辑回填复用。 */
  onCancelQueuedMessage?: (
    messageId: string,
  ) => Promise<ConversationMessageOutput | void | undefined>;
  /** 把一条仍在排队的消息插入当前正在执行的回合。 */
  onSteerQueuedMessage?: (messageId: string) => Promise<void>;
  /** 是否允许插入当前执行，默认关闭；打开后仍需后端存在活动回合。 */
  canSteer?: boolean;
  /** 当前会话的最新任务进度快照。 */
  taskProgress?: TaskProgressContent;
  /** 最新任务进度所属轮次的运行态。 */
  taskProgressTurnStatus?: TaskProgressTurnStatus;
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
  /** 输入框当前模型/深度思考/计划模式变更回调（供编程式 submitMessage 复用）。 */
  onConfigChange?: (config: AgentsChatConfig) => void;
  /** 外部协作只读锁（禁用全部写操作与提交，但保留观察流且不提示 RBAC 缺权）。 */
  interactionLock?: { locked: boolean; reason?: string };
};

/**
 * 聊天输入主组件：整合输入框、附件、语音、模型选择
 */
export const AgentsChatInput = ({
  submissionBlocked = false,
  onSubmit,
  initialThinking = false,
  initialThinkingLevel = null,
  serverPlanMode,
  awaitingPlanApproval = false,
  pendingPlanApproval,
  pendingUserInput,
  userInputSubmitting = false,
  userInputConfirmedCount,
  onUserInputAnswer,
  onLocateUserInput,
  planApprovalSubmitting = false,
  onPlanApproval,
  onLocatePlanApproval,
  goalController,
  goalConfig,
  isResponding = false,
  placeholder,
  inputSuggestions,
  selectedSkills,
  onSelectedSkillsConsumed,
  onRestoreSelectedSkills,
  onSelectedSkillsUnavailable,
  showContextWindowUsage = false,
  showContextCompactionCommand = true,
  showMessageModes = true,
  showConversationReferences = true,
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
  renderHeader,
  elementAnnotations,
  onRestoreElementAnnotations,
  queuedMessages = [],
  asyncTasks = [],
  conversationId,
  draftScopeKey,
  onCancelQueuedMessage,
  onSteerQueuedMessage,
  canSteer = false,
  taskProgress,
  taskProgressTurnStatus,
  showModelSelector = true,
  showThinkingToggle = true,
  showNewConversation = false,
  showAttachments = true,
  showWorkspace = true,
  workspaceLabel,
  onConfigChange,
  interactionLock,
}: AgentsChatInputProps) => {
  const interactionLocked = Boolean(interactionLock?.locked);
  const interactionLockReason = interactionLock?.reason?.trim();
  const t = useAgentMessages("agents-chat-input");
  const { httpClient } = useAiChatContext();
  const access = useAiChatAccess();
  const { config } = useAiChatConfigContext();
  const {
    chatInputTextInsertEvent,
    chatInputImageEditIntentEvent,
    planModeSyncEvent,
  } = useAiChatContextEvent();
  const fallbackPlanModeSyncEvent = useEventEmitter<{
    conversationId?: string;
    planMode: boolean;
  }>();
  const resolvedPlanModeSyncEvent =
    planModeSyncEvent ?? fallbackPlanModeSyncEvent;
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
  const defaultThinking =
    config.modelConfig.defaultModel?.thinking === true || initialThinking;
  const defaultThinkingLevel =
    config.modelConfig.defaultModel?.thinkingLevel ??
    initialThinkingLevel ??
    null;
  const hasModelOrThinkingControl = showModelSelector || showThinkingToggle;
  // 当前选中模型与思考状态（由统一组件 AgentModelSelector 原子同步更新）
  const [modelSelection, setModelSelection] = useState<AgentModelSelection>({
    model: undefined,
    thinking: defaultThinking,
    thinkingLevel: defaultThinking ? defaultThinkingLevel : null,
  });
  const selectedModel = hasModelOrThinkingControl
    ? modelSelection.model
    : undefined;
  const thinking = hasModelOrThinkingControl
    ? modelSelection.thinking
    : defaultThinking;
  const thinkingLevel = hasModelOrThinkingControl
    ? modelSelection.thinking
      ? modelSelection.thinkingLevel
      : null
    : defaultThinking
      ? defaultThinkingLevel
      : null;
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
  // 独立记录当前 POST 是否在途，避免上一条消息结束/排队消息启动的回调误清提交锁定。
  const [isSubmitting, setIsSubmitting] = useState(false);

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
  // 本条消息挂载的结构化图片编辑意图（引用工作区原图或待发图片，含矩形/蒙版选区）。
  const [imageEditIntents, setImageEditIntents] = useState<
    ChatInputDraftImageEditIntent[]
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

  const {
    mode,
    planMode,
    goalMode,
    planModeIntent,
    selectMode,
    clearGoalModeIfActive,
    clearPendingPlanMode,
    syncExternalPlanMode,
    captureSubmissionRevision,
    markSubmitted,
  } = useChatInputMode(conversationId, serverPlanMode);

  resolvedPlanModeSyncEvent.useSubscription((event) => {
    if (
      event.conversationId &&
      conversationId &&
      event.conversationId !== conversationId
    ) {
      return;
    }
    syncExternalPlanMode(event.planMode);
  });

  // 单轮技能派生的计划模式与手动模式彻底解耦：绝不污染 useChatInputMode.dirty，发送消费即刻归零。
  const hasPlanRequiredSkill = Boolean(
    selectedSkills?.some((skill) => skill.requiresPlanMode || skill.planFirst),
  );
  const effectivePlanMode = planMode || hasPlanRequiredSkill;
  const effectiveGoalMode = goalMode && !hasPlanRequiredSkill;

  useEffect(() => {
    if (hasPlanRequiredSkill && mode === ChatInputMode.GOAL) {
      if (clearGoalModeIfActive()) {
        toast.info(t.goalExitedByPlanSkill);
      }
    }
  }, [clearGoalModeIfActive, hasPlanRequiredSkill, mode, t.goalExitedByPlanSkill]);

  useEffect(() => {
    onConfigChange?.({
      model: selectedModel,
      thinking,
      thinkingLevel: thinking ? thinkingLevel : null,
      planMode: planModeIntent,
      derivedPlanMode: effectivePlanMode,
    });
  }, [
    effectivePlanMode,
    onConfigChange,
    planModeIntent,
    selectedModel,
    thinking,
    thinkingLevel,
  ]);

  // 输入框草稿缓存：切换会话或刷新后恢复未发送内容，发送成功后失效。
  const { clearDraft, flushDraft } = useChatInputDraft({
    conversationId,
    draftScope: draftScopeKey,
    text,
    attachments: draftAttachments,
    imageEditIntents,
    onRestore: (restored) => {
      setText(restored);
      setCursor({ start: restored.length, end: restored.length });
    },
    onRestoreAttachments: restoreDraftAttachments,
    onRestoreImageEditIntents: setImageEditIntents,
  });

  const inputContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const conversationIdRef = useRef(conversationId);
  conversationIdRef.current = conversationId;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const compactingContextRef = useRef(false);
  const { footerRef, toolsRef, showToolLabels } = usePromptInputFooterLayout();
  const isGenerating = isSubmitting || status === ChatStatusEnum.SUBMITTED;
  const capabilityControlsDisabled =
    isGenerating || !access.canWrite || interactionLocked;
  // 底部工具区的默认入口是否可见：决定模式按钮前是否需要分隔符分割。
  const hasDefaultToolActions =
    (showAttachments && Boolean(attachments?.length)) ||
    Boolean(showWorkspace && workspaceController);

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
  const referenceSyntax = showConversationReferences
    ? findActiveInputSyntax(text, cursor.start, cursor.end)
    : null;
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

  // 引用是逐条消息的意图：仅真正切换或重启会话时清空，首条消息分配 ID（undefined -> newId）时不误清下一条草稿引用。
  const previousReferenceConversationIdRef = useRef(conversationId);
  useEffect(() => {
    const previousId = previousReferenceConversationIdRef.current;
    previousReferenceConversationIdRef.current = conversationId;
    if (previousId === conversationId) return;
    if (previousId !== undefined || conversationId === undefined) {
      setReferencedConversations([]);
    }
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
    ...(showMessageModes
      ? [
          {
            id: "message-mode",
            label: t.modeForNextMessage,
            triggers: ["/" as const],
            items: [
              {
                id: "mode-plan",
                label: t.planMode,
                description: t.planModeDescription.value,
                searchText: `${t.planMode.value} plan mode`,
                icon: <ClipboardListIcon aria-hidden="true" />,
                selected: planMode,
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
                description: hasPlanRequiredSkill
                  ? t.goalDisabledByPlanSkill.value
                  : !goalAvailable
                    ? t.goalDisabledByActiveGoal.value
                    : undefined,
                searchText: `${t.goalMode.value} goal mode`,
                icon: <TargetIcon aria-hidden="true" />,
                selected: effectiveGoalMode,
                disabled:
                  !access.canWrite || !goalAvailable || hasPlanRequiredSkill,
                onSelect: () =>
                  selectMode(
                    mode === ChatInputMode.GOAL
                      ? ChatInputMode.NORMAL
                      : ChatInputMode.GOAL,
                  ),
              },
            ],
          },
        ]
      : []),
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
  ];
  const disabledMenuTriggers = useMemo(
    () => (showConversationReferences ? undefined : (["@"] as const)),
    [showConversationReferences],
  );
  const menu = useInputSuggestionMenu({
    groups: suggestionGroups,
    text,
    onTextChange: setText,
    cursor,
    onCursorChange: setCursor,
    textareaRef,
    conversationId,
    disabledTriggers: disabledMenuTriggers,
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

  const applyInsertedText = useCallback(
    (rawText: string, options?: AgentsChatInputInsertTextOptions) => {
      if (!access.canWrite || submissionBlocked) return;
      if (!rawText.trim()) return;
      const mode = options?.mode ?? "replace";
      const shouldFocus = options?.focus ?? true;
      let nextLength = rawText.length;

      setText((currentText) => {
        const nextText =
          mode === "append" && currentText.trim().length > 0
            ? `${currentText}\n\n${rawText}`
            : rawText;
        nextLength = nextText.length;
        return nextText;
      });
      setCursor({ start: nextLength, end: nextLength });

      if (!shouldFocus) return;
      requestAnimationFrame(() => {
        const textarea =
          textareaRef.current ?? inputContainerRef.current?.querySelector("textarea");
        if (!textarea) return;
        textarea.focus();
        const cursorPosition = textarea.value.length;
        textarea.setSelectionRange(cursorPosition, cursorPosition);
        setCursor({ start: cursorPosition, end: cursorPosition });
      });
    },
    [access.canWrite, submissionBlocked],
  );

  chatInputTextInsertEvent.useSubscription(({ text: insertedText, options }) => {
    applyInsertedText(insertedText, options ?? { mode: "append", focus: true });
  });

  const imageCapabilities = config.imageToolsetCapabilities;
  const maxReferenceImages = imageCapabilities?.maxReferenceImages ?? 0;
  const canRegionEditImage = Boolean(
    imageCapabilities?.canReferenceEdit &&
      (imageCapabilities.regionEditStrategy === "PIXEL_MASK" ||
        imageCapabilities.regionEditStrategy === "BOX_GUIDED_PROMPT"),
  );

  const fallbackImageEditIntentEvent =
    useEventEmitter<ChatInputImageEditIntentEvent>();
  const resolvedImageEditIntentEvent =
    chatInputImageEditIntentEvent ?? fallbackImageEditIntentEvent;

  resolvedImageEditIntentEvent.useSubscription((payload) => {
    if (payload.action === "OPEN_EDITOR") return;
    const effectiveLimit =
      payload.capabilitiesOverride?.maxReferenceImages ??
      (maxReferenceImages > 0 ? maxReferenceImages : 16);

    if (payload.action === "APPEND_REFERENCE") {
      setImageEditIntents((current) => {
        if (effectiveLimit > 0 && current.length >= effectiveLimit) {
          toast.warning(
            t.imageEditLimitReached({ count: effectiveLimit }).value,
          );
          return current;
        }
        const id =
          createVoiceRequestId() ??
          `intent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        return [
          ...current,
          {
            id,
            sourcePath: payload.sourcePath,
            sourceFileId: payload.sourceFileId,
            previewFileId: payload.previewFileId,
            fileName: payload.fileName,
            editMode: "REFERENCE_EDIT",
          },
        ];
      });
      return;
    }

    if (payload.action === "COMMIT_EDITOR_RESULT") {
      setImageEditIntents((current) => {
        const nextEntry: ChatInputDraftImageEditIntent = {
          id:
            payload.intentId ??
            createVoiceRequestId() ??
            `intent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          sourcePath: payload.sourcePath,
          sourceFileId: payload.sourceFileId,
          previewFileId: payload.previewFileId,
          fileName: payload.fileName,
          editMode: payload.initialEditMode ?? "REPAINT_SELECTED",
          maskBoxes: payload.initialMaskBoxes,
          maskFileId: payload.initialMaskFileId,
        };
        if (
          payload.intentId &&
          current.some((item) => item.id === payload.intentId)
        ) {
          return current.map((item) =>
            item.id === payload.intentId ? nextEntry : item,
          );
        }
        if (effectiveLimit > 0 && current.length >= effectiveLimit) {
          toast.warning(
            t.imageEditLimitReached({ count: effectiveLimit }).value,
          );
          return current;
        }
        return [...current, nextEntry];
      });
    }
  });

  const handleEditImageIntent = useCallback(
    (intent: ChatInputDraftImageEditIntent) => {
      resolvedImageEditIntentEvent.emit({
        action: "OPEN_EDITOR",
        intentId: intent.id,
        sourcePath: intent.sourcePath,
        sourceFileId: intent.sourceFileId,
        previewFileId: intent.previewFileId,
        fileName: intent.fileName,
        initialEditMode: intent.editMode,
        initialMaskBoxes: intent.maskBoxes,
        initialMaskFileId: intent.maskFileId,
      });
    },
    [resolvedImageEditIntentEvent],
  );

  const handleRemoveImageIntent = useCallback((id: string) => {
    setImageEditIntents((current) => current.filter((item) => item.id !== id));
  }, []);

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

  const effectiveAwaitingPlanApproval = Boolean(
    pendingPlanApproval?.pending ?? awaitingPlanApproval,
  );
  const effectiveAwaitingUserInput = Boolean(
    !effectiveAwaitingPlanApproval &&
      pendingUserInput?.pending &&
      pendingUserInput.questionId &&
      pendingUserInput.messageId,
  );
  const effectiveHitlComposerMode =
    effectiveAwaitingPlanApproval || effectiveAwaitingUserInput;
  // 计划修改意见独立草稿缓冲区：与常规对话 text 严格隔离，审批退出后无损恢复原有未发送草稿。
  const [planFeedbackDraft, setPlanFeedbackDraft] = useState("");
  const planFeedbackDraftRef = useRef("");
  planFeedbackDraftRef.current = planFeedbackDraft;
  const planApprovalScopeKey = `${conversationId ?? "__new__"}:${pendingPlanApproval?.messageId ?? ""}:${pendingPlanApproval?.toolId ?? ""}`;
  const prevPlanApprovalScopeRef = useRef(planApprovalScopeKey);
  const wasAwaitingApprovalRef = useRef(effectiveAwaitingPlanApproval);
  const approvalSubmittedCleanlyRef = useRef(false);

  // 工具提问回答独立草稿缓冲区：与常规对话 text、附件及引用严格隔离，避免清空或误拦未发草稿。
  const [userInputAnswerDraft, setUserInputAnswerDraft] = useState("");
  const userInputAnswerDraftRef = useRef("");
  userInputAnswerDraftRef.current = userInputAnswerDraft;
  const [localUserInputSubmitting, setLocalUserInputSubmitting] =
    useState(false);
  const effectiveUserInputSubmitting =
    userInputSubmitting || localUserInputSubmitting;
  const userInputScopeKey = `${conversationId ?? "__new__"}:${pendingUserInput?.messageId ?? ""}:${pendingUserInput?.questionId ?? ""}`;
  const prevUserInputScopeRef = useRef(userInputScopeKey);
  const wasAwaitingUserInputRef = useRef(effectiveAwaitingUserInput);
  const userInputSubmittedCleanlyRef = useRef(false);

  useEffect(() => {
    const wasAwaiting = wasAwaitingApprovalRef.current;
    wasAwaitingApprovalRef.current = effectiveAwaitingPlanApproval;

    if (prevPlanApprovalScopeRef.current !== planApprovalScopeKey) {
      prevPlanApprovalScopeRef.current = planApprovalScopeKey;
      if (effectiveAwaitingPlanApproval) {
        approvalSubmittedCleanlyRef.current = false;
        setPlanFeedbackDraft("");
      }
    }

    // 竞态容错：在审批态已输入未提交的修改意见时，若后端先行超时/中断退出审批，保留文本不丢字。
    if (wasAwaiting && !effectiveAwaitingPlanApproval) {
      const unsentFeedback = planFeedbackDraftRef.current.trim();
      const submittedCleanly = approvalSubmittedCleanlyRef.current;
      approvalSubmittedCleanlyRef.current = false;
      setPlanFeedbackDraft("");
      if (!submittedCleanly && unsentFeedback) {
        setText((prev) => (prev.trim() ? prev : unsentFeedback));
        toast.info(t.planApprovalEndedNotice);
      }
    }
  }, [effectiveAwaitingPlanApproval, planApprovalScopeKey, t.planApprovalEndedNotice]);

  useEffect(() => {
    const wasAwaiting = wasAwaitingUserInputRef.current;
    wasAwaitingUserInputRef.current = effectiveAwaitingUserInput;

    if (prevUserInputScopeRef.current !== userInputScopeKey) {
      prevUserInputScopeRef.current = userInputScopeKey;
      if (effectiveAwaitingUserInput) {
        userInputSubmittedCleanlyRef.current = false;
        setUserInputAnswerDraft("");
      }
    }

    // 竞态容错：在待回答态已输入未提交文本时，若后端超时/中断或已在上方卡片完成回答，保留文本不丢字。
    if (wasAwaiting && !effectiveAwaitingUserInput) {
      const unsentAnswer = userInputAnswerDraftRef.current.trim();
      const submittedCleanly = userInputSubmittedCleanlyRef.current;
      userInputSubmittedCleanlyRef.current = false;
      setUserInputAnswerDraft("");
      if (!submittedCleanly && unsentAnswer) {
        setText((prev) => (prev.trim() ? prev : unsentAnswer));
        toast.info(t.userInputEndedNotice);
      }
    }
  }, [effectiveAwaitingUserInput, t.userInputEndedNotice, userInputScopeKey]);

  const handleTextChange = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      if (effectiveAwaitingPlanApproval) {
        setPlanFeedbackDraft(event.currentTarget.value);
        updateCursor(event.currentTarget);
        return;
      }
      if (effectiveAwaitingUserInput) {
        setUserInputAnswerDraft(event.currentTarget.value);
        updateCursor(event.currentTarget);
        return;
      }
      setText(event.currentTarget.value);
      updateCursor(event.currentTarget);
    },
    [effectiveAwaitingPlanApproval, effectiveAwaitingUserInput, updateCursor],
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

  // 进入计划审批或待回答提问接管态时自动退出录音态，避免文本输入框保持隐藏。
  useEffect(() => {
    if (effectiveHitlComposerMode && voiceMode) {
      cancelVoice();
      releaseVoice();
      setVoiceMode(false);
    }
  }, [cancelVoice, effectiveHitlComposerMode, releaseVoice, voiceMode]);
  // 防重复提交标记（ref 同步读取，避免 React 批量更新期间多次触发）
  const submittingRef = useRef(false);
  /**
   * 本次提交是否要求「若进入排队则插入当前执行」。
   *
   * 只在真正触发提交时置位，并由 `handleSubmit` 首行消费，避免脏意图串到下一次发送。
   */
  const steerNextSubmitRef = useRef(false);

  // 提交消息：文本或附件至少一个；只有附件时 query 为空串，仍按合法消息提交。
  // 待审批态下显式分流为提交计划修改意见，严禁误发普通聊天消息。
  const handleSubmit = async (
    message: PromptInputMessage,
  ): Promise<void | false> => {
    // 意图必须最先消费：后续任何 early return 都不能把它留给下一次提交。
    const steerRequested = steerNextSubmitRef.current;
    steerNextSubmitRef.current = false;

    if (effectiveAwaitingPlanApproval) {
      if (interactionLocked) return false;
      access.requireAccess("execute");
      const feedbackText = planFeedbackDraft.trim();
      const targetMessageId = pendingPlanApproval?.messageId;
      if (
        !feedbackText ||
        !onPlanApproval ||
        !targetMessageId ||
        planApprovalSubmitting ||
        submittingRef.current
      ) {
        return false;
      }
      submittingRef.current = true;
      try {
        const raw = await Promise.resolve(
          onPlanApproval({
            messageId: targetMessageId,
            toolId: pendingPlanApproval?.toolId,
            approved: false,
            feedback: feedbackText,
          }),
        );
        const normalized: PlanApprovalOutput =
          raw === undefined ? { success: true } : raw;
        if (normalized.success) {
          approvalSubmittedCleanlyRef.current = true;
          setPlanFeedbackDraft("");
          if (textareaRef.current) {
            textareaRef.current.value = "";
          }
        }
      } finally {
        submittingRef.current = false;
      }
      return false;
    }

    if (effectiveAwaitingUserInput) {
      if (interactionLocked) return false;
      access.requireAccess("execute");
      const answerText = userInputAnswerDraft.trim();
      const targetQuestionId = pendingUserInput?.questionId;
      const targetMessageId = pendingUserInput?.messageId;
      if (
        !answerText ||
        !onUserInputAnswer ||
        !targetQuestionId ||
        !targetMessageId ||
        effectiveUserInputSubmitting ||
        submittingRef.current
      ) {
        return false;
      }
      submittingRef.current = true;
      setLocalUserInputSubmitting(true);
      try {
        const answer = buildAskUserQuestionAnswerFromChatInput(
          answerText,
          pendingUserInput?.questions ?? pendingUserInput?.options ?? [],
        );
        const result = await onUserInputAnswer({
          questionId: targetQuestionId,
          messageId: targetMessageId,
          selectedOptions: answer.selectedOptions,
          customInput: answer.customInput,
          ...(answer.answers ? { answers: answer.answers } : {}),
        });
        if (result.success) {
          userInputSubmittedCleanlyRef.current = true;
          setUserInputAnswerDraft("");
          if (textareaRef.current) {
            textareaRef.current.value = "";
          }
        } else if (result.message?.trim()) {
          toast.warning(result.message);
        }
      } catch (error) {
        const errorMessage =
          error instanceof Error && error.message.trim()
            ? error.message
            : t.userInputSubmitFailed.value;
        toast.error(errorMessage);
      } finally {
        submittingRef.current = false;
        setLocalUserInputSubmitting(false);
      }
      return false;
    }

    if (interactionLocked) return false;
    access.requireAccess("submit");
    if (submissionBlocked) return false;
    if (submittingRef.current) return;
    if ((message.files?.length ?? 0) > config.maxAttachmentCount) {
      toast.warning(
        t.attachmentCountLimit({ count: config.maxAttachmentCount }).value,
      );
      return;
    }

    const query = message.text.trim();
    const hasAttachments = Boolean(message.files?.length);
    const hasImageEditIntents = imageEditIntents.length > 0;
    const submittedElementAnnotations =
      elementAnnotations && elementAnnotations.length > 0
        ? [...elementAnnotations]
        : undefined;
    const hasSubmittableAnnotations = Boolean(
      submittedElementAnnotations?.some((item) => Boolean(item.note?.trim())),
    );

    if (
      !query &&
      !hasAttachments &&
      !hasImageEditIntents &&
      !hasSubmittableAnnotations
    ) {
      return;
    }

    // 确保无附件正在上传
    if (activeUploadsRef.current.size > 0) return;

    submittingRef.current = true;
    setIsSubmitting(true);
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
      setIsSubmitting(false);
      setStatus(ChatStatusEnum.READY);
      toast.error(t.fileUploadError);
      return;
    }

    const submittedImageEditIntents: ImageEditIntentInput[] | undefined =
      hasImageEditIntents
        ? imageEditIntents.map((intent) => ({
            ...(intent.sourcePath
              ? { sourcePath: intent.sourcePath }
              : { sourceFileId: intent.sourceFileId }),
            editMode: intent.editMode,
            ...(intent.maskBoxes && intent.maskBoxes.length > 0
              ? { maskBoxes: intent.maskBoxes }
              : {}),
            ...(intent.maskFileId ? { maskFileId: intent.maskFileId } : {}),
          }))
        : undefined;

    const normalizedSelectedSkills = normalizeSelectedSkills(selectedSkills);
    const submittedReferenceConversations =
      referencedConversations.length > 0
        ? normalizeConversationReferences(referencedConversations)
        : undefined;
    const optimisticAttachments = Array.from(uploadResultsRef.current.values())
      .filter((r) => r.status === "success" && r.fileId != null)
      .map((r) => ({
        fileId: r.fileId!,
        fileName: r.filename ?? "",
        mimeType: r.mediaType ?? "application/octet-stream",
        ...(r.fileSize != null ? { fileSize: r.fileSize } : {}),
      }));
    const optimisticTurnMode =
      effectiveGoalMode && goalAvailable
        ? UserMessageTurnMode.GOAL
        : planMode
          ? UserMessageTurnMode.PLAN
          : null;
    const optimisticPreview = buildOptimisticUserMessage({
      text: query,
      attachments: optimisticAttachments,
      imageEditIntents: hasImageEditIntents
        ? imageEditIntents.map((intent) => ({
            sourcePath: intent.sourcePath,
            sourceFileId: intent.sourceFileId,
            previewFileId: intent.previewFileId,
            fileName: intent.fileName,
            editMode: intent.editMode,
            maskBoxes: intent.maskBoxes,
            maskFileId: intent.maskFileId,
          }))
        : undefined,
      referenceConversations: submittedReferenceConversations,
      selectedSkills: normalizedSelectedSkills,
      elementAnnotations: submittedElementAnnotations,
      turnMode: optimisticTurnMode,
    });
    const submissionRevision = captureSubmissionRevision();

    try {
      await onSubmit(
        {
          query,
          files,
          ...(submittedImageEditIntents
            ? { imageEditIntents: submittedImageEditIntents }
            : {}),
          ...(submittedReferenceConversations
            ? {
                referenceConversations: submittedReferenceConversations,
              }
            : {}),
          ...(normalizedSelectedSkills.length > 0
            ? { selectedSkills: normalizedSelectedSkills }
            : {}),
          ...(submittedElementAnnotations
            ? { elementAnnotations: submittedElementAnnotations }
            : {}),
          // 缺省不发送该字段，普通发送的请求体保持与改造前一致。
          ...(steerRequested
            ? { placement: AgentMessagePlacementIntent.STEER }
            : {}),
          ...(optimisticPreview ? { preview: optimisticPreview } : {}),
        },
        {
          model: selectedModel,
          thinking,
          thinkingLevel: thinking ? thinkingLevel : null,
          planMode: planModeIntent,
          derivedPlanMode: effectivePlanMode,
          goalMode: effectiveGoalMode && goalAvailable,
        },
        {
          onConversationStart: () => {
            if (!submittingRef.current) {
              setStatus(ChatStatusEnum.STREAMING);
            }
          },
          onConversationComplete: (hasError) => {
            if (!submittingRef.current) {
              setStatus(hasError ? ChatStatusEnum.ERROR : ChatStatusEnum.READY);
            }
          },
        },
      );

      markSubmitted(submissionRevision);
      // 后端已接纳本条消息：先让草稿缓存失效，再清空输入快照与单轮技能选择。
      // 排队和流式执行继续由 useChat 在后台管理。
      clearDraft();
      // 同步清空底层 DOM textarea，避免 React 提交 setText("") 前的微任务窗口被快速回车再次读取旧正文。
      if (textareaRef.current) {
        textareaRef.current.value = "";
      }
      setText("");
      setCursor({ start: 0, end: 0 });
      uploadResultsRef.current.clear();
      activeUploadsRef.current.clear();
      setUploadResults(new Map());
      setReferencedConversations([]);
      setImageEditIntents([]);
      onSelectedSkillsConsumed?.();
      promptInputRef.current?.clear();
      setStatus(ChatStatusEnum.READY);
    } catch (error) {
      setStatus(ChatStatusEnum.READY);
      // 发送失败保留输入，并立即回写草稿，切走再回来仍可继续编辑。
      flushDraft();
      if (isSelectedSkillUnavailableError(error)) {
        onSelectedSkillsUnavailable?.();
      }
      throw error;
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // 提交状态只覆盖当前 POST；Agent 执行期间仍保留正常发送能力。
  const effectiveStatus = isSubmitting ? ChatStatusEnum.SUBMITTED : status;
  // 草稿内容 = 非空白文本、已上传附件、图片编辑意图或至少一条含说明的页面批注：四者有其一即可发送。
  const hasSubmittableAnnotations = Boolean(
    elementAnnotations?.some((item) => Boolean(item.note?.trim())),
  );
  const hasDraftContent =
    Boolean(text.trim()) ||
    uploadResults.size > 0 ||
    imageEditIntents.length > 0 ||
    hasSubmittableAnnotations;
  const shouldShowStop = isResponding && !hasDraftContent && Boolean(onStop);
  const isSubmitDisabled = useMemo(
    () =>
      interactionLocked ||
      submissionBlocked ||
      !access.canSubmit ||
      isGenerating ||
      !hasDraftContent ||
      isUploading,
    [
      interactionLocked,
      submissionBlocked,
      access.canSubmit,
      isGenerating,
      hasDraftContent,
      isUploading,
    ],
  );

  // 插队属于 execute 动作；宿主可用 canSteer 关闭。HITL 接管态下禁用插队快捷键。
  const canSteerSubmitted =
    canSteer &&
    access.canExecute &&
    !interactionLocked &&
    !effectiveHitlComposerMode;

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
    if (isSubmitDisabled || submittingRef.current || event.repeat) return;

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
    if (!access.canUpload || interactionLocked || effectiveHitlComposerMode) {
      return [];
    }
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
    effectiveAwaitingPlanApproval ||
    effectiveAwaitingUserInput ||
    hasSchedules ||
    hasQueuedMessages ||
    hasAsyncTasks ||
    hasSubagents ||
    Boolean(taskProgress) ||
    hasGoalBar ||
    Boolean(goalController?.error);

  const hasNonApprovalStatusPanel =
    hasSchedules ||
    hasQueuedMessages ||
    hasAsyncTasks ||
    hasSubagents ||
    Boolean(taskProgress) ||
    hasGoalBar ||
    Boolean(goalController?.error);

  const canEditQueuedMessage =
    access.canExecute &&
    access.canWrite &&
    !interactionLocked &&
    !submissionBlocked &&
    !effectiveHitlComposerMode;

  const handleCancelQueuedMessage = useCallback(
    async (messageId: string) => {
      if (!onCancelQueuedMessage) return;
      await onCancelQueuedMessage(messageId);
      clearPendingPlanMode();
    },
    [clearPendingPlanMode, onCancelQueuedMessage],
  );

  const handleEditQueuedMessage = useCallback(
    async (message: ChatItem) => {
      if (!onCancelQueuedMessage || !canEditQueuedMessage) return;
      const originConversationId = conversationIdRef.current;
      // 先等待服务端权威取消成功，再回填输入框，避免取消失败时内容重复或覆盖草稿。
      const cancelled = await onCancelQueuedMessage(message.id);
      if (
        !mountedRef.current ||
        conversationIdRef.current !== originConversationId
      ) {
        return;
      }
      clearPendingPlanMode();

      const payload = extractQueuedMessageDraftPayload(
        message,
        cancelled?.userMessage,
      );

      if (voiceMode) {
        cancelVoice();
        releaseVoice();
        setVoiceMode(false);
      }

      if (payload.attachments.length > 0) {
        const existingFileIds = new Set<number>();
        for (const result of uploadResultsRef.current.values()) {
          if (result.fileId != null) existingFileIds.add(result.fileId);
        }
        const remainingSlots = Math.max(
          0,
          config.maxAttachmentCount - uploadResultsRef.current.size,
        );
        const entries: PromptInputExistingAttachment[] = [];
        let skippedByLimit = false;
        for (const attachment of payload.attachments) {
          if (existingFileIds.has(attachment.fileId)) continue;
          if (entries.length >= remainingSlots) {
            skippedByLimit = true;
            break;
          }
          const id = `queued:${attachment.fileId}`;
          existingFileIds.add(attachment.fileId);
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
        if (entries.length > 0) {
          setUploadResults(new Map(uploadResultsRef.current));
          promptInputRef.current?.addExistingAttachments(entries);
        }
        if (skippedByLimit) {
          toast.warning(
            t.attachmentCountLimit({ count: config.maxAttachmentCount }).value,
          );
        }
      }

      if (payload.imageEditIntents.length > 0) {
        const effectiveLimit =
          maxReferenceImages > 0 ? maxReferenceImages : 16;
        setImageEditIntents((current) => {
          const next = [...current];
          for (const intent of payload.imageEditIntents) {
            if (next.length >= effectiveLimit) break;
            next.push(intent);
          }
          return next;
        });
      }

      if (payload.referenceConversations.length > 0) {
        setReferencedConversations((current) => {
          const seen = new Set(current.map((item) => item.id));
          const next = [...current];
          for (const reference of payload.referenceConversations) {
            if (seen.has(reference.id)) continue;
            if (next.length >= MAX_CONVERSATION_REFERENCES) break;
            seen.add(reference.id);
            next.push(reference);
          }
          return next;
        });
      }

      if (payload.selectedSkills.length > 0) {
        onRestoreSelectedSkills?.(payload.selectedSkills);
      }

      if (payload.elementAnnotations.length > 0) {
        onRestoreElementAnnotations?.(payload.elementAnnotations);
      }

      if (payload.turnMode === UserMessageTurnMode.PLAN) {
        selectMode(ChatInputMode.PLAN);
      } else if (payload.turnMode === UserMessageTurnMode.GOAL) {
        if (goalController?.refresh) {
          await goalController.refresh().catch(() => undefined);
        }
        if (
          mountedRef.current &&
          conversationIdRef.current === originConversationId
        ) {
          selectMode(ChatInputMode.GOAL);
        }
      }

      if (payload.text.trim()) {
        applyInsertedText(payload.text, { mode: "append", focus: true });
      } else {
        requestAnimationFrame(() => {
          const textarea =
            textareaRef.current ??
            inputContainerRef.current?.querySelector("textarea");
          if (!textarea) return;
          textarea.focus();
          const cursorPosition = textarea.value.length;
          textarea.setSelectionRange(cursorPosition, cursorPosition);
          setCursor({ start: cursorPosition, end: cursorPosition });
        });
      }
    },
    [
      applyInsertedText,
      canEditQueuedMessage,
      cancelVoice,
      clearPendingPlanMode,
      config.maxAttachmentCount,
      goalController,
      maxReferenceImages,
      onCancelQueuedMessage,
      onRestoreElementAnnotations,
      onRestoreSelectedSkills,
      releaseVoice,
      selectMode,
      t,
      voiceMode,
    ],
  );

  const handleDockApprove = useCallback(() => {
    access.requireAccess("execute");
    const targetMessageId = pendingPlanApproval?.messageId;
    if (!onPlanApproval || !targetMessageId || planApprovalSubmitting) return;
    const trimmedNote = planFeedbackDraft.trim() || undefined;
    void Promise.resolve(
      onPlanApproval({
        messageId: targetMessageId,
        toolId: pendingPlanApproval?.toolId,
        approved: true,
        ...(trimmedNote ? { feedback: trimmedNote } : {}),
      }),
    ).then((raw) => {
      const normalized: PlanApprovalOutput =
        raw === undefined ? { success: true } : raw;
      if (normalized.success) {
        approvalSubmittedCleanlyRef.current = true;
        setPlanFeedbackDraft("");
        if (textareaRef.current) {
          textareaRef.current.value = "";
        }
      }
    });
  }, [
    access,
    onPlanApproval,
    pendingPlanApproval?.messageId,
    pendingPlanApproval?.toolId,
    planApprovalSubmitting,
    planFeedbackDraft,
  ]);

  const effectivePlaceholder =
    interactionLocked && interactionLockReason
      ? interactionLockReason
      : effectiveAwaitingPlanApproval
        ? t.planApprovalFeedbackPlaceholder.value
        : effectiveAwaitingUserInput
          ? (pendingUserInput?.questions?.length ?? 0) >= 2
            ? t.userInputMultiAnswerPlaceholder.value
            : t.userInputAnswerPlaceholder.value
          : effectivePlanMode
            ? t.planModePlaceholder.value
            : placeholder;

  const isPlanFeedbackSubmitDisabled =
    interactionLocked ||
    !access.canExecute ||
    planApprovalSubmitting ||
    !planFeedbackDraft.trim() ||
    !onPlanApproval ||
    !pendingPlanApproval?.messageId;

  const isUserInputSubmitDisabled =
    interactionLocked ||
    !access.canExecute ||
    effectiveUserInputSubmitting ||
    !userInputAnswerDraft.trim() ||
    !onUserInputAnswer ||
    !pendingUserInput?.questionId ||
    !pendingUserInput?.messageId;

  return (
    <div ref={inputContainerRef} className="min-w-0 w-full">
      <div
        hidden={!hasStatusPanel}
        className="mx-2 rounded-t-lg border border-b-0 border-input bg-background pb-2"
      >
        {effectiveAwaitingPlanApproval && (
          <PlanApprovalDock
            serverNow={pendingPlanApproval?.serverNow}
            approvalTimeoutAt={pendingPlanApproval?.approvalTimeoutAt}
            submitting={planApprovalSubmitting}
            canExecute={access.canExecute}
            onLocate={onLocatePlanApproval}
            onApprove={
              onPlanApproval && pendingPlanApproval?.messageId
                ? handleDockApprove
                : undefined
            }
            hasFeedbackDraft={Boolean(planFeedbackDraft.trim())}
            isResponding={isResponding}
            stopPending={stopPending}
            onStop={onStop}
          />
        )}
        {effectiveAwaitingPlanApproval && hasNonApprovalStatusPanel && (
          <Separator />
        )}
        {effectiveAwaitingUserInput && (
          <UserInputDock
            question={pendingUserInput?.question}
            questionCount={pendingUserInput?.questions?.length}
            confirmedCount={userInputConfirmedCount}
            serverNow={pendingUserInput?.serverNow}
            timeoutSeconds={pendingUserInput?.timeoutSeconds}
            canExecute={access.canExecute}
            interactionLocked={interactionLocked}
            onLocate={onLocateUserInput}
            isResponding={isResponding}
            stopPending={stopPending}
            onStop={onStop}
          />
        )}
        {effectiveAwaitingUserInput && hasNonApprovalStatusPanel && (
          <Separator />
        )}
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
          <TaskProgressPanel
            progress={taskProgress}
            turnStatus={taskProgressTurnStatus}
            variant="embedded"
          />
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
          canCancel={access.canExecute && !interactionLocked}
          onCancel={onCancelQueuedMessage ? handleCancelQueuedMessage : undefined}
          canEdit={canEditQueuedMessage}
          onEdit={onCancelQueuedMessage ? handleEditQueuedMessage : undefined}
          canSteer={canSteer && !interactionLocked}
          onSteer={onSteerQueuedMessage}
          variant="embedded"
        />
      </div>
      <div>
        <Popover
          modal={false}
          open={menu.open && !effectiveHitlComposerMode}
          onOpenChange={(nextOpen, eventDetails) => {
            if (nextOpen) return;
            if (eventDetails.reason === "escape-key") {
              eventDetails.cancel();
              menu.dismiss();
              return;
            }
            if (
              eventDetails.reason === "outside-press" ||
              eventDetails.reason === "focus-out"
            ) {
              const target = eventDetails.event?.target;
              if (
                target instanceof Node &&
                inputContainerRef.current?.contains(target)
              ) {
                eventDetails.cancel();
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
            }
          }}
        >
          <PopoverAnchor render={<div className="min-w-0" />}>
              <PromptInput
                ref={promptInputRef}
                className={cn(
                  hasStatusPanel && "relative -mt-2 rounded-md bg-background",
                  effectiveHitlComposerMode && "ring-1 ring-primary/50",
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
                    canRegionEditImage={canRegionEditImage}
                    onEditAttachmentImage={(fileId, fileName) =>
                      resolvedImageEditIntentEvent.emit({
                        action: "OPEN_EDITOR",
                        sourceFileId: fileId,
                        previewFileId: fileId,
                        fileName,
                      })
                    }
                  />
                </Suspense>
                <ImageEditIntentBar
                  intents={imageEditIntents}
                  canRegionEdit={canRegionEditImage}
                  disabled={capabilityControlsDisabled}
                  onEdit={handleEditImageIntent}
                  onRemove={handleRemoveImageIntent}
                />
                <PromptInputReferencesDisplay
                  references={referencedConversations}
                  onRemove={removeReferencedConversation}
                  disabled={capabilityControlsDisabled}
                />
                {renderHeader?.({
                  disabled: isGenerating || !access.canWrite || interactionLocked,
                  hitlActive: effectiveHitlComposerMode,
                  insertText: applyInsertedText,
                })}
                {interactionLocked && (
                  <div
                    role="status"
                    data-testid="agents-chat-interaction-lock-banner"
                    className="mx-3 mt-2 rounded-md border border-warning/30 bg-warning-soft px-2.5 py-1.5 text-xs text-warning"
                  >
                    {interactionLockReason || "当前处于协作只读模式"}
                  </div>
                )}
                <PromptInputBody>
                  <PromptInputTextarea
                    maxHeight={200}
                    maxLength={effectiveAwaitingPlanApproval ? 4000 : undefined}
                    placeholder={effectivePlaceholder}
                    ref={textareaRef}
                    hidden={voiceMode}
                    disabled={interactionLocked}
                    onChange={handleTextChange}
                    onClick={handleTextSelection}
                    onKeyDown={handleTextareaKeyDown}
                    onKeyUp={handleTextSelection}
                    onSelect={handleTextSelection}
                    value={
                      effectiveAwaitingPlanApproval
                        ? planFeedbackDraft
                        : effectiveAwaitingUserInput
                          ? userInputAnswerDraft
                          : text
                    }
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
                        aria-expanded={
                          menu.open && !effectiveHitlComposerMode
                        }
                        aria-controls={menu.open ? menu.listId : undefined}
                        data-input-menu-trigger
                        disabled={effectiveHitlComposerMode || interactionLocked}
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
                          disabled={
                            effectiveHitlComposerMode ||
                            !access.canUpload ||
                            interactionLocked
                          }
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
                      {(planMode || effectiveGoalMode) && (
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
                            variant="outline"
                            aria-pressed="true"
                            aria-label={
                              planMode
                                ? t.disablePlanMode.value
                                : t.disableGoalMode.value
                            }
                            title={
                              planMode
                                ? t.disablePlanMode.value
                                : t.disableGoalMode.value
                            }
                            className="border-primary/50 bg-muted text-primary hover:bg-muted/80 hover:text-primary"
                            onClick={() => selectMode(ChatInputMode.NORMAL)}
                          >
                            {planMode ? (
                              <ClipboardListIcon aria-hidden="true" />
                            ) : (
                              <TargetIcon aria-hidden="true" />
                            )}
                            {showToolLabels && (
                              <span>
                                {planMode ? t.planMode : t.goalMode}
                              </span>
                            )}
                            <XIcon
                              aria-hidden="true"
                              className="size-3.5 opacity-80"
                            />
                          </PromptInputButton>
                        </>
                      )}
                    </PromptInputTools>
                    <div className="flex min-w-fit flex-1 items-center justify-end gap-1">
                      {hasModelOrThinkingControl && (
                        <AgentModelSelector
                          onSelectionChange={setModelSelection}
                          showModelSelection={showModelSelector}
                          showThinkingControl={showThinkingToggle}
                          disabled={capabilityControlsDisabled}
                          className="max-w-60 shrink-0"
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
                      {effectiveAwaitingPlanApproval ? (
                        <Button
                          type="submit"
                          size="sm"
                          variant="secondary"
                          disabled={isPlanFeedbackSubmitDisabled}
                          aria-label={t.planApprovalSendFeedback.value}
                        >
                          {planApprovalSubmitting && (
                            <Loader2Icon
                              className="size-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          )}
                          <span>{t.planApprovalSendFeedback}</span>
                        </Button>
                      ) : effectiveAwaitingUserInput ? (
                        <Button
                          type="submit"
                          size="sm"
                          variant="secondary"
                          disabled={isUserInputSubmitDisabled}
                          aria-label={t.userInputSendAnswer.value}
                        >
                          {effectiveUserInputSubmitting && (
                            <Loader2Icon
                              className="size-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          )}
                          <span>{t.userInputSendAnswer}</span>
                        </Button>
                      ) : voiceMode ? (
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
                          disabled={
                            !access.canExecute ||
                            stopPending ||
                            interactionLocked
                          }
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
                          disabled={!access.canExecute || interactionLocked}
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
          </PopoverAnchor>
          {menu.open && (
            <PopoverContent
              align="start"
              collisionPadding={8}
              className="w-96 max-w-[calc(100vw-1rem)] p-1"
              finalFocus={false}
              initialFocus={() =>
                menu.source === InputMenuSource.Syntax ? false : undefined
              }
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

function summarizeAttachmentName(name: string): string {
  const characters = Array.from(name);
  return characters.length > 64 ? `${characters.slice(0, 64).join("")}…` : name;
}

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

/**
 * 生成转写幂等键；仅在浏览器支持时提供。
 */
function createVoiceRequestId(): string | undefined {
  if (typeof crypto === "undefined" || !("randomUUID" in crypto)) {
    return undefined;
  }
  return crypto.randomUUID();
}
