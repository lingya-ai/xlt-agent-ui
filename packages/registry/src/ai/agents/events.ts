"use client"

import {createContext, useContext, useMemo} from "react";
import {useEventEmitter} from "ahooks";
import type {EventEmitter} from "ahooks/lib/useEventEmitter";

import {type ChatItem} from "../hooks/use-chat/types";

import type {
  AiChatToolExecutionEvent,
  Artifacts,
  ImageEditIntentMode,
  ImageToolsetFrontendCapabilities,
  NormalizedMaskBox,
} from "../hooks/use-chat/schema";
import type {WorkspaceNonFileArtifact} from "../hooks/use-chat/workspace-non-file-artifact-schema";

/** 对话开始事件 */
export type ConversationStartEvent = { conversationId: string, messageId: string }

/** 对话完成事件 */
export type ConversationCompleteEvent = {
  hasError: boolean,
  conversationId: string,
  messageId: string,
  errorMessage?: string
}

/** 聊天结束事件返回的本轮工作区制品，用于列表对账和刷新当前命中的预览。 */
export type TerminalWorkspaceArtifactsEvent = {
  terminalType: "end",
  conversationId: string,
  messageId: string,
  artifacts: Artifacts[],
  nonFileArtifacts: WorkspaceNonFileArtifact[]
}

/** 用户回答工具提问事件 */
export type UserInputAnswerEvent = import("@lingya-ai/agents-sdk/browser").UserInputAnswerInput;

/** 计划审批事件 */
export type PlanApprovalEvent = import("@lingya-ai/agents-sdk/browser").PlanApprovalInput & {
  toolId?: string;
};

/** 外部流程（如断线计划续接）提交后同步底部输入框计划模式的事件。 */
export type ChatInputPlanModeSyncEvent = {
  conversationId?: string,
  planMode: boolean
}

/** 从底部审批贴片定位到对应计划审批卡片的事件。 */
export type ScrollToPlanApprovalEvent = {
  conversationId?: string,
  messageId: string,
  toolId?: string
}

/** 从底部提问贴片定位到对应待回答提问卡片的事件。 */
export type ScrollToUserInputEvent = {
  conversationId?: string,
  messageId: string,
  toolId?: string,
  questionId?: string
}

/** conversationId 变更事件 */
export type ConversationIdChangeEvent = { conversationId: string | undefined }

/** chatList 变更事件 */
export type ChatListChangeEvent = { chatList: ChatItem[] }

/** 按需加载消息事件请求（导航器点击未加载消息时触发） */
export type MessageLoadRequestEvent = { conversationId: string, messageId: string }

/** 加载更早消息请求 */
export type LoadOlderMessagesRequestEvent = { conversationId: string }

/** 工具调用事件（每条 ToolExecution SSE 事件触发一次） */
export type ToolCallEvent = { event: AiChatToolExecutionEvent }

/** 向通用聊天输入框写入文本的配置选项。 */
export type ChatInputInsertTextOptions = {
  /** 写入模式：replace 替换当前文本，append 在非空文本后换行追加，默认 replace。 */
  mode?: "replace" | "append";
  /** 写入后是否自动聚焦输入框并将光标定位至末尾，默认 true。 */
  focus?: boolean;
};

/** 向当前聊天输入框插入文本。 */
export type ChatInputTextInsertEvent = {
  text: string;
  options?: ChatInputInsertTextOptions;
};

/** 打开图像选区画布或向输入框追加/回写图片编辑意图事件。 */
export type ChatInputImageEditIntentEvent = {
  action: "OPEN_EDITOR" | "APPEND_REFERENCE" | "COMMIT_EDITOR_RESULT"
  /** 编辑已有意图时的稳定标识；为空表示新增意图。 */
  intentId?: string
  /** 工作区原位引用路径（与 sourceFileId 互斥）。 */
  sourcePath?: string
  /** 待发新上传图片的文件 ID（与 sourcePath 互斥）。 */
  sourceFileId?: number
  /** 用于在前端预览原图的文件 ID。 */
  previewFileId: number
  /** 源图文件名。 */
  fileName: string
  /** 打开已有意图继续编辑或回写结果时的编辑模式。 */
  initialEditMode?: ImageEditIntentMode
  /** 打开已有意图继续编辑或回写结果时的选区框。 */
  initialMaskBoxes?: NormalizedMaskBox[]
  /** 打开已有意图继续编辑或回写结果时的蒙版文件 ID。 */
  initialMaskFileId?: number
  /** 单张生图卡片快照能力，兜底会话中途激活场景。 */
  capabilitiesOverride?: ImageToolsetFrontendCapabilities | null
}

/**
 * AI 聊天 Context 中支持的事件处理
 */
export interface AiChatContextEventOptions {

  /** 当前对话 ID */
  conversationId: string | undefined

  /** 对话开始回调（POST /chat 响应后触发） */
  conversationStartEvent: EventEmitter<ConversationStartEvent>

  /** 对话完成回调（SSE 流结束后触发） */
  conversationCompleteEvent: EventEmitter<ConversationCompleteEvent>

  /** 发送消息前回调（可用于自动保存等操作） */
  beforeSubmitEvent: EventEmitter<void>

  /** 终态事件中的本轮工作区制品 */
  terminalWorkspaceArtifactsEvent: EventEmitter<TerminalWorkspaceArtifactsEvent>

  /** 用户回答工具提问的回调 */
  userInputAnswerEvent: EventEmitter<UserInputAnswerEvent>

  /** 计划审批回调 */
  planApprovalEvent: EventEmitter<PlanApprovalEvent>

  /** 同步底部输入框计划模式事件 */
  planModeSyncEvent: EventEmitter<ChatInputPlanModeSyncEvent>

  /** 定位到待审批计划卡片事件 */
  scrollToPlanApprovalEvent: EventEmitter<ScrollToPlanApprovalEvent>

  /** 定位到待回答提问卡片事件 */
  scrollToUserInputEvent: EventEmitter<ScrollToUserInputEvent>

  /** conversationId 变更回调 */
  conversationIdChangeEvent: EventEmitter<ConversationIdChangeEvent>

  /** chatList 变更回调 */
  chatListChangeEvent: EventEmitter<ChatListChangeEvent>

  /** 按需加载消息事件请求（导航器点击未加载消息时触发） */
  messageLoadRequestEvent: EventEmitter<MessageLoadRequestEvent>

  /** 加载更早消息请求 */
  loadOlderMessagesRequestEvent: EventEmitter<LoadOlderMessagesRequestEvent>

  /** 工具调用事件（每条 ToolExecution SSE 事件触发一次） */
  toolCallEvent: EventEmitter<ToolCallEvent>

  /** 向当前聊天输入框插入文本。 */
  chatInputTextInsertEvent: EventEmitter<ChatInputTextInsertEvent>

  /** 向全局图片编辑画布或当前聊天输入框派发图片编辑意图。 */
  chatInputImageEditIntentEvent: EventEmitter<ChatInputImageEditIntentEvent>

}

/**
 * 事件值
 */
export function useAiChatContextEventValue(conversationId: string | undefined): AiChatContextEventOptions {
  const conversationStartEvent = useEventEmitter<ConversationStartEvent>();
  const conversationCompleteEvent = useEventEmitter<ConversationCompleteEvent>();
  const beforeSubmitEvent = useEventEmitter<void>();
  const terminalWorkspaceArtifactsEvent = useEventEmitter<TerminalWorkspaceArtifactsEvent>();
  const userInputAnswerEvent = useEventEmitter<UserInputAnswerEvent>();
  const planApprovalEvent = useEventEmitter<PlanApprovalEvent>();
  const planModeSyncEvent = useEventEmitter<ChatInputPlanModeSyncEvent>();
  const scrollToPlanApprovalEvent = useEventEmitter<ScrollToPlanApprovalEvent>();
  const scrollToUserInputEvent = useEventEmitter<ScrollToUserInputEvent>();
  const conversationIdChangeEvent = useEventEmitter<ConversationIdChangeEvent>();
  const chatListChangeEvent = useEventEmitter<ChatListChangeEvent>();
  const messageLoadRequestEvent = useEventEmitter<MessageLoadRequestEvent>();
  const loadOlderMessagesRequestEvent = useEventEmitter<LoadOlderMessagesRequestEvent>();
  const toolCallEvent = useEventEmitter<ToolCallEvent>();
  const chatInputTextInsertEvent = useEventEmitter<ChatInputTextInsertEvent>();
  const chatInputImageEditIntentEvent = useEventEmitter<ChatInputImageEditIntentEvent>();

  return useMemo(() => ({
    conversationId,
    conversationStartEvent,
    conversationCompleteEvent,
    beforeSubmitEvent,
    terminalWorkspaceArtifactsEvent,
    userInputAnswerEvent,
    planApprovalEvent,
    planModeSyncEvent,
    scrollToPlanApprovalEvent,
    scrollToUserInputEvent,
    conversationIdChangeEvent,
    chatListChangeEvent,
    messageLoadRequestEvent,
    loadOlderMessagesRequestEvent,
    toolCallEvent,
    chatInputTextInsertEvent,
    chatInputImageEditIntentEvent,
  }), [
    beforeSubmitEvent,
    chatInputImageEditIntentEvent,
    chatInputTextInsertEvent,
    chatListChangeEvent,
    conversationCompleteEvent,
    conversationId,
    conversationIdChangeEvent,
    conversationStartEvent,
    loadOlderMessagesRequestEvent,
    messageLoadRequestEvent,
    planApprovalEvent,
    planModeSyncEvent,
    scrollToPlanApprovalEvent,
    scrollToUserInputEvent,
    terminalWorkspaceArtifactsEvent,
    toolCallEvent,
    userInputAnswerEvent,
  ])
}

const AiChatContextEvent = createContext<AiChatContextEventOptions | null>(null)

/** Context Provider，由 AgentsChat 注入 */
export const AiChatContextEventProvider = AiChatContextEvent.Provider

/** 获取可选事件上下文，供可独立渲染的组件提供 fallback。 */
export function useOptionalAiChatContextEvent(): AiChatContextEventOptions | null {
  return useContext(AiChatContextEvent)
}

export function useAiChatContextEvent(): AiChatContextEventOptions {
  const context = useContext(AiChatContextEvent)
  if (!context) {
    throw new Error(`useAiChatContextEvent must be used inside a AiChatContextEventProvider`)
  }
  return context;
}
