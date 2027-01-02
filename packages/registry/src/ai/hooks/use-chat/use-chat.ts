"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ConversationExecutionState } from "@lingya-ai/agents-sdk/browser";
import { useAgentMessages } from "../../../i18n/runtime";
import { toast } from "sonner";
import { produce } from "immer";
import {
  findLatestChatStreamRecoveryState,
  resolveChatStreamStatus,
  type ChatStreamAggregateStatus,
} from "./chat-stream-status";
import type {
  ChatItem,
  SendCallback,
  UseChatOptions,
  UserChatMessage,
  UserChatQuery,
} from "./types";
import { resolveConversationExecutionType } from "./conversation-execution-type";
import {
  ConversationMessageStatus,
  hasReplayableMessageEvents,
  type ConversationMessageOutput,
} from "./conversation-message";
import { readConversationReferences } from "./conversation-reference";
import {
  readSelectedSkills,
  toSelectedSkillInputs,
} from "./selected-skill";
import { BATCH_MAX_SIZE, useChatEventsBatch } from "./use-chat-events-batch";
import { useChatMessages } from "./use-chat-messages";
import {
  replaceStringWithValues,
  useCheckPromptVariables,
} from "./use-check-prompt-variables";
import { useConsumeEvent } from "./use-consume-event";
import { useConversationMessages } from "./use-conversation-messages";
import {
  AiChatEventTypeEnum,
  type AiChatBaseResponse,
} from "./schema";
import { MessageLoadCoordinator } from "./message-load-coordinator";
import { resolveMessageDispatchAction } from "./message-dispatch-state";
import { useAgentAsyncTasks } from "./use-agent-async-tasks";
import type { AgentAsyncTask } from "./use-agent-async-tasks";
import {useAiChatRequestSignal, useOptionalAiChatContext} from "../../agents/context";
import { useApiRequest } from "../../../api/hooks/use-api-request";
import { useChatStreamTransportPreference } from "./chat-stream-transport";
import { ChatSubmitBlockedError } from "../../lib/chat-submit-error";
import {
  pickMessageStatistics,
  type MessageStatistics,
} from "./message-metadata";

/** 消息列表分页大小 */
const MESSAGE_PAGE_SIZE = 30;

/** 每个处理步骤预估占用的像素高度 */
const STEP_HEIGHT_PX = 80;

/** 排队消息状态轮询间隔。 */
const QUEUED_MESSAGE_POLLING_INTERVAL = 1000;

export type SendOptions = {
  /** 在发送前已经由业务侧准备好的会话 ID。 */
  conversationId?: string;
};

export type SendFunction = (
  query: UserChatQuery,
  callbacks?: SendCallback,
  options?: SendOptions,
) => Promise<AiChatBaseResponse>;

/** 后端 `GET /chat/conversations/{id}/execution` 返回的只读执行租约快照。 */
export type ConversationExecutionStateOutput = ConversationExecutionState;

export type UseChatReturn = {
  /** 目标首次创建后接管会话，不伪造聊天提交回调。 */
  adoptConversation: (conversationId: string) => void;
  /** 公开消息同步的初始化游标。 */
  messageSyncAnchor: AsyncTaskSyncAnchor | null;
  /** 合并后台产生的公开消息，复用流与历史加载所有权。 */
  synchronizeMessages: (
    messages: ConversationMessageOutput[],
  ) => Promise<void | false>;
  /** 当前是否属于初始化状态 */
  isInit: boolean;
  /** 聊天记录列表 */
  chatList: ChatItem[];
  /** 当前会话的异步任务列表 */
  asyncTasks: AgentAsyncTask[];
  /** 设置聊天记录列表 */
  setChatList: (chatList: ChatItem[]) => void;
  /** 当前对话ID */
  conversationId: string | undefined;
  /** SSE 已连接或后端仍有 PENDING 消息 */
  isResponding: boolean;
  /** 当前会话是否还有等待执行的消息。 */
  hasQueuedMessages: boolean;
  /** 发送消息 */
  handleSend: SendFunction;
  /** 重新开始对话 */
  handleRestart: () => Promise<void>;
  /** 停止当前对话 */
  handleStop: () => Promise<void>;
  /** 取消一条尚未开始执行的排队消息；成功时返回服务端权威消息元数据。 */
  cancelQueuedMessage: (
    messageId: string,
  ) => Promise<ConversationMessageOutput | undefined>;
  /** 加载更早的历史消息 */
  loadOlderMessages: () => Promise<void>;
  /** 按需加载指定消息的事件内容 */
  loadMessageEvents: (messageId: string) => Promise<void>;
  /** 强制重新拉取指定非流式消息的事件列表（不因 loaded=true 短路） */
  reloadMessageEvents: (messageId: string) => Promise<void>;
  /** 是否正在加载更早消息 */
  isLoadingOlder: boolean;
  /** 是否还有更早的消息可加载 */
  hasOlderMessages: boolean;
  /** 聚合后的 AI 回复连接与恢复状态。 */
  streamStatus: ChatStreamAggregateStatus;
  /** 主动重新检测当前网络的流式响应能力。 */
  runStreamProbe: () => Promise<void>;
  /** 遭遇 409 awaiting_user_action 时通过 `/execution` 定位活跃消息并拉齐流状态。 */
  reconcileAwaitingUserAction: () => Promise<ConversationExecutionStateOutput | null>;
};

type QueuedMessageTask = {
  conversationId: string;
  callbacks: SendCallback;
};

type AsyncTaskSyncAnchor = {
  conversationId: string;
  messageId: string | null;
};

/**
 * 根据窗口高度和消息的 processingSteps 动态计算需要加载事件的消息数量
 * 从消息列表末尾向前累加 processingSteps，直到总高度超过窗口高度
 */
function calcInitialLoadCount(
  messages: ConversationMessageOutput[],
  windowHeight: number,
): number {
  let accumulatedHeight = 0;
  let count = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const steps = messages[i]?.processingSteps ?? 1;
    accumulatedHeight += steps * STEP_HEIGHT_PX;
    count++;
    if (accumulatedHeight >= windowHeight) break;
  }
  return Math.max(count, 1);
}

/**
 * 将 messageIds 按 maxSize 分批
 */
function chunkIds(ids: string[], maxSize: number): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += maxSize) {
    chunks.push(ids.slice(i, i + maxSize));
  }
  return chunks;
}

/**
 * useChat：管理对话生命周期与消息流的核心 Hook
 *
 * 特性：
 * - 维护 `conversationId`、响应状态、聊天列表
 * - 分层加载历史：先加载最新一页消息元数据占位，再根据 processingSteps 动态计算并批量加载事件
 * - 校验并替换提示词变量
 * - 通过 SSE 实时消费消息事件，增量更新助手内容
 */
export const useChat = ({
  httpClient,
  readEnabled = true,
  conversationId: defaultConversationId,
  promptVariablesConfig,
  streamTransport: configuredStreamTransport,
  enableStreamProbe = true,
  defaultStreamCallbacks,
}: UseChatOptions): UseChatReturn => {
  const defaultStreamCallbacksRef = useRef(defaultStreamCallbacks);
  defaultStreamCallbacksRef.current = defaultStreamCallbacks;
  const t = useAgentMessages("use-chat");
  const signal = useAiChatRequestSignal(httpClient);
  const { transport: preferredStreamTransport } =
    useChatStreamTransportPreference();
  const streamTransport = configuredStreamTransport ?? preferredStreamTransport;

  // 当前是否在初始化状态
  const isInitRef = useRef(false);
  const [isInit, setIsInit] = useState<boolean>(false);
  const optionalAiChatContext = useOptionalAiChatContext();
  const resolveClientInteractionRef = useRef(optionalAiChatContext?.resolveClientInteraction);
  resolveClientInteractionRef.current = optionalAiChatContext?.resolveClientInteraction;

  // 聊天列表与 SSE 流（由 useChatSseStream 管理）
  const {
    chatList,
    chatListRef,
    updateChatList,
    prependChatList,
    isResponding: isStreamResponding,
    isRespondingRef,
    isStreamConnectedRef,
    runStream,
    resubscribeStream,
    abortStream,
    abortAllStreams,
    flushPendingUpdates,
    resetSettledMessageMetadata,
    streamHealth,
    isOnline,
    runStreamProbe,
  } = useChatMessages({
    httpClient,
    streamTransport,
    enableStreamProbe,
  });
  const streamStatus = resolveChatStreamStatus({
    recoveryState: findLatestChatStreamRecoveryState(chatList),
    health: streamHealth,
    isOnline,
  });

  // 对话id
  const conversationIdRef = useRef<string | undefined>(defaultConversationId);
  const [conversationId, setConversationId] = useState<string | undefined>(
    defaultConversationId,
  );
  const [asyncTaskSyncAnchor, setAsyncTaskSyncAnchor] =
    useState<AsyncTaskSyncAnchor | null>(null);

  // 历史数据加载 hooks
  const getConversationMessages = useConversationMessages({ httpClient });
  const getChatEventsBatch = useChatEventsBatch({ httpClient });

  // 消息加载所有权与会话代次，防止旧请求或历史结果覆盖实时流。
  const messageLoadCoordinatorRef = useRef(new MessageLoadCoordinator());
  const conversationGenerationRef = useRef(0);
  const activeMessageIdRef = useRef<string | null>(null);
  const pendingLoadMessageIdsRef = useRef<Set<string>>(new Set());
  const pendingLoadScheduledRef = useRef(false);
  const pendingLoadResolversRef = useRef<Array<() => void>>([]);

  // 分页状态
  const messagePageInfoRef = useRef({ current: 0, total: 0, hasMore: false });
  const [hasOlderMessages, setHasOlderMessages] = useState(false);

  // 加载更早消息状态
  const loadingOlderRef = useRef(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);

  /** 后端仍处于 PENDING 的消息即使本地 SSE 暂时断开，也必须保持可中断。 */
  const hasPendingMessage = useCallback(
    () =>
      chatListRef.current.some(
        (item) => item.status === ConversationMessageStatus.PENDING,
      ),
    [chatListRef],
  );
  const isResponding =
    isStreamResponding ||
    chatList.some((item) => item.status === ConversationMessageStatus.PENDING);
  const hasQueuedMessages = chatList.some(
    (item) =>
      item.status === ConversationMessageStatus.QUEUED &&
      resolveConversationExecutionType(item.user, item.executionType) !==
        "ASYNC_TASK_NOTIFICATION",
  );

  type HistoryMessageMetadata = Pick<
    ConversationMessageOutput,
    "messageId" | "status"
  > & {userMessage: ChatItem["user"]} &
    MessageStatistics;

  type HistoryMessagePatch = MessageStatistics & {
    messageId: string;
    user: ChatItem["user"];
    assistant: ChatItem["assistant"];
    status: string;
  };

  const batchLoadEventsRef = useRef<
    | ((
        cid: string,
        messages: HistoryMessageMetadata[],
        generation: number,
      ) => Promise<void>)
    | null
  >(null);

  /** 仅按 messageId 合并历史补丁，不替换请求发起时捕获的整张列表。 */
  const applyHistoryPatches = useCallback(
    (patches: HistoryMessagePatch[], generation: number) => {
      if (
        generation !== conversationGenerationRef.current ||
        patches.length === 0
      )
        return;

      const coordinator = messageLoadCoordinatorRef.current;
      const patchById = new Map(
        patches.map((patch) => [patch.messageId, patch]),
      );
      let changed = false;
      const nextList = chatListRef.current.map((item) => {
        const patch = patchById.get(item.id);
        if (!patch || coordinator.isStreaming(item.id)) return item;
        changed = true;
        coordinator.markHistoryLoaded(item.id);
        return {
          ...item,
          ...pickMessageStatistics(patch),
          loading: false,
          loaded: true,
          user: patch.user,
          assistant: patch.assistant,
          status: patch.status,
        };
      });
      if (changed) updateChatList(nextList);
    },
    [chatListRef, updateChatList],
  );

  // 若 messages/sync 先于 handleSend 建流，这里承接后续到达的业务回调，避免丢失工具/完成通知。
  const attachedStreamCallbacksRef = useRef(
    new Map<
      string,
      Pick<SendCallback, "onConsumeEvent" | "onConversationComplete">
    >(),
  );

  // 本地提交的排队消息需要保留回调和流参数，直到后端真正把它提升为 PENDING。
  const queuedTasksRef = useRef(new Map<string, QueuedMessageTask>());
  const promotingMessageIdsRef = useRef(new Set<string>());
  const startedMessageIdsRef = useRef(new Set<string>());

  /** 保证业务开始回调在当前会话生命周期内对同一消息至多执行一次。 */
  const notifyConversationStartOnce = useCallback(
    async (
      cid: string,
      messageId: string,
      callback?: SendCallback["onConversationStart"],
    ) => {
      if (startedMessageIdsRef.current.has(messageId)) return;
      startedMessageIdsRef.current.add(messageId);
      await callback?.(cid, messageId);
    },
    [],
  );

  /** 将消息交给 SSE；同一 messageId 已有 owner 时不会重复订阅。 */
  const startMessageStream = useCallback(
    (cid: string, messageId: string, generation: number) => {
      if (generation !== conversationGenerationRef.current) return;

      const coordinator = messageLoadCoordinatorRef.current;
      if (!coordinator.startStreaming(messageId)) return;
      activeMessageIdRef.current = messageId;

      const started = resubscribeStream({
        conversationId: cid,
        messageId,
        onConsumeEvent: async (...args) => {
          const attached = attachedStreamCallbacksRef.current.get(messageId);
          if (attached?.onConsumeEvent) {
            await attached.onConsumeEvent(...args);
          } else {
            await defaultStreamCallbacksRef.current?.onConsumeEvent?.(...args);
          }
        },
        onConversationComplete: async (...args) => {
          const attached = attachedStreamCallbacksRef.current.get(messageId);
          attachedStreamCallbacksRef.current.delete(messageId);
          if (generation === conversationGenerationRef.current) {
            coordinator.finishStreaming(messageId);
            if (activeMessageIdRef.current === messageId)
              activeMessageIdRef.current = null;
          }
          if (attached?.onConversationComplete) {
            await attached.onConversationComplete(...args);
          } else {
            await defaultStreamCallbacksRef.current?.onConversationComplete?.(
              ...args,
            );
          }
        },
      });
      if (!started) {
        attachedStreamCallbacksRef.current.delete(messageId);
        coordinator.finishStreaming(messageId);
        return;
      }
      if (!attachedStreamCallbacksRef.current.has(messageId)) {
        const fallbackStart =
          defaultStreamCallbacksRef.current?.onConversationStart;
        if (fallbackStart) {
          void notifyConversationStartOnce(cid, messageId, fallbackStart);
        }
      }
    },
    [notifyConversationStartOnce, resubscribeStream],
  );

  /** 将服务端单消息状态合并到当前列表，不覆盖已经消费的助手事件。 */
  const applyMessageStatus = useCallback(
    (message: ConversationMessageOutput) => {
      const action = resolveMessageDispatchAction(message.status);
      const nextList = chatListRef.current.map((item) =>
        item.id === message.messageId
          ? {
              ...item,
              ...pickMessageStatistics(message),
              user: message.userMessage,
              executionType: message.executionType,
              parentMessageId: message.parentMessageId,
              status: message.status,
              loading: action === "STREAM",
              loaded:
                action === "POLL" || action === "SETTLE" ? true : item.loaded,
              startedAt:
                action === "STREAM"
                  ? (item.startedAt ?? Date.now())
                  : item.startedAt,
            }
          : item,
      );
      updateChatList(nextList);
    },
    [chatListRef, updateChatList],
  );

  /** 排队消息变为 PENDING 后建立 SSE，并保持开始/完成回调严格配对。 */
  const promoteQueuedMessage = useCallback(
    async (message: ConversationMessageOutput) => {
      if (promotingMessageIdsRef.current.has(message.messageId)) return;
      promotingMessageIdsRef.current.add(message.messageId);
      activeMessageIdRef.current = message.messageId;
      applyMessageStatus(message);

      const task = queuedTasksRef.current.get(message.messageId);
      try {
        await notifyConversationStartOnce(
          task?.conversationId ?? conversationIdRef.current ?? "",
          message.messageId,
          task?.callbacks.onConversationStart,
        );
      } catch (error) {
        console.error("排队消息开始回调失败", error);
      }

      const coordinator = messageLoadCoordinatorRef.current;
      if (!coordinator.startStreaming(message.messageId)) {
        promotingMessageIdsRef.current.delete(message.messageId);
        return;
      }
      const started = resubscribeStream({
        conversationId: task?.conversationId ?? conversationIdRef.current ?? "",
        messageId: message.messageId,
        rebuildOnFirstOpen: false,
        onConsumeEvent: task?.callbacks.onConsumeEvent,
        onConversationComplete: async (...args) => {
          coordinator.finishStreaming(message.messageId);
          queuedTasksRef.current.delete(message.messageId);
          promotingMessageIdsRef.current.delete(message.messageId);
          if (activeMessageIdRef.current === message.messageId)
            activeMessageIdRef.current = null;
          await task?.callbacks.onConversationComplete?.(...args);
        },
      });
      if (!started) {
        coordinator.finishStreaming(message.messageId);
        promotingMessageIdsRef.current.delete(message.messageId);
      }
    },
    [applyMessageStatus, notifyConversationStartOnce, resubscribeStream],
  );

  /** 每次只查询当前列表中最早的一条排队消息。 */
  const pollQueuedMessage =
    useCallback(async (): Promise<ConversationMessageOutput | null> => {
      const cid = conversationIdRef.current;
      const head = chatListRef.current.find(
        (item) => item.status === ConversationMessageStatus.QUEUED,
      );
      if (!cid || !head) return null;
      return httpClient.messages.getConversationMessage(cid, head.id, {signal});
    }, [chatListRef, httpClient, signal]);

  const queuedMessageRequest = useApiRequest(pollQueuedMessage, {
    manual: true,
    pollingInterval: QUEUED_MESSAGE_POLLING_INTERVAL,
    pollingWhenHidden: false,
    pollingSilentLoading: true,
    disableErrorNotification: true,
    onSuccess: (message) => {
      if (!message) return;
      const action = resolveMessageDispatchAction(message.status);
      if (action === "POLL") return;
      if (action === "STREAM") {
        void promoteQueuedMessage(message);
        return;
      }

      applyMessageStatus(message);
      queuedTasksRef.current.delete(message.messageId);
      if (activeMessageIdRef.current === message.messageId)
        activeMessageIdRef.current = null;
      if (action === "LOAD_EVENTS" && conversationIdRef.current) {
        void batchLoadEventsRef.current?.(
          conversationIdRef.current,
          [message],
          conversationGenerationRef.current,
        );
      }
    },
  });
  const queuedHeadId = chatList.find(
    (item) => item.status === ConversationMessageStatus.QUEUED,
  )?.id;
  const { run: runQueuedMessagePolling, cancel: cancelQueuedMessagePolling } =
    queuedMessageRequest;

  useEffect(() => {
    if (readEnabled && queuedHeadId) runQueuedMessagePolling();
    else cancelQueuedMessagePolling();
  }, [
    cancelQueuedMessagePolling,
    queuedHeadId,
    runQueuedMessagePolling,
    readEnabled,
  ]);

  /**
   * 批量尝试加载完整历史；服务端返回 skipped 或旧后端漏回的 ID 会立即转交 SSE。
   */
  const batchLoadEvents = useCallback(
    async (
      cid: string,
      messages: HistoryMessageMetadata[],
      generation: number,
    ) => {
      if (typeof cid !== "string" || cid.trim().length === 0) {
        throw new Error("批量加载历史事件缺少有效 conversationId");
      }
      const coordinator = messageLoadCoordinatorRef.current;
      const candidates = messages.filter((message) =>
        coordinator.tryStartHistory(message.messageId),
      );
      if (candidates.length === 0) return;

      const messageById = new Map(
        candidates.map((message) => [message.messageId, message]),
      );
      const patches: HistoryMessagePatch[] = [];
      const skippedIds = new Set<string>();

      try {
        const chunks = chunkIds(
          candidates.map((message) => message.messageId),
          BATCH_MAX_SIZE,
        );
        for (const chunk of chunks) {
          const { records, skipped } = await getChatEventsBatch(cid, chunk);
          if (generation !== conversationGenerationRef.current) return;

          const returnedIds = new Set<string>();
          for (const item of records) {
            returnedIds.add(item.messageId);
            const message = messageById.get(item.messageId);
            if (!message) continue;
            patches.push({
              ...pickMessageStatistics(message),
              messageId: item.messageId,
              user: message.userMessage,
              assistant: item.events,
              status: message.status,
            });
          }
          for (const item of skipped) {
            returnedIds.add(item.messageId);
            skippedIds.add(item.messageId);
          }
          // 兼容旧后端：未返回 records 的活动消息按 HISTORY_NOT_READY 处理。
          for (const messageId of chunk) {
            if (!returnedIds.has(messageId)) skippedIds.add(messageId);
          }
        }

        applyHistoryPatches(patches, generation);
        for (const messageId of skippedIds) {
          startMessageStream(cid, messageId, generation);
        }
      } finally {
        for (const message of candidates) {
          coordinator.finishHistory(message.messageId);
        }
      }
    },
    [applyHistoryPatches, getChatEventsBatch, startMessageStream],
  );
  batchLoadEventsRef.current = batchLoadEvents;

  // 初始化：加载历史对话记录
  useEffect(() => {
    let aborted = false;
    const cid = defaultConversationId ?? conversationIdRef.current;
    const generation = conversationGenerationRef.current + 1;
    resetSettledMessageMetadata();
    conversationGenerationRef.current = generation;
    messageLoadCoordinatorRef.current.reset();
    activeMessageIdRef.current = null;
    setAsyncTaskSyncAnchor(null);
    attachedStreamCallbacksRef.current.clear();
    queuedTasksRef.current.clear();
    promotingMessageIdsRef.current.clear();
    startedMessageIdsRef.current.clear();
    pendingLoadMessageIdsRef.current.clear();
    pendingLoadScheduledRef.current = false;
    const staleResolvers = pendingLoadResolversRef.current;
    pendingLoadResolversRef.current = [];
    for (const resolve of staleResolvers) resolve();

    if (!readEnabled) {
      abortAllStreams();
      setIsInit(false);
      return;
    }

    // 先加载最新一页消息元数据，具体消息事件仍按视口需要分批加载。
    if (cid) {
      const initHistory = async (): Promise<void> => {
        isInitRef.current = true;
        setIsInit(true);
        try {
          // 1. 只加载最新一页元数据；更早内容由消息列表接近顶部时继续分页。
          const { records: messages, page } = await getConversationMessages(
            cid,
            {
              current: 0,
              size: MESSAGE_PAGE_SIZE,
            },
          );
          if (aborted) return;
          setAsyncTaskSyncAnchor({
            conversationId: cid,
            messageId: messages[messages.length - 1]?.messageId ?? null,
          });

          // 2. 构建占位 ChatItem 列表；未知/活动状态保守交给实时流。
          const placeholderItems: ChatItem[] = messages.map((msg) => {
            const action = resolveMessageDispatchAction(msg.status);
            return {
              id: msg.messageId,
              ...pickMessageStatistics(msg),
              loading: action === "STREAM",
              loaded: action === "POLL" || action === "SETTLE",
              startedAt:
                action === "STREAM"
                  ? new Date(msg.createdTime).getTime()
                  : undefined,
              user: msg.userMessage,
              executionType: msg.executionType,
              parentMessageId: msg.parentMessageId,
              assistant: [],
              status: msg.status,
            };
          });
          updateChatList(placeholderItems);
          activeMessageIdRef.current =
            messages.find(
              (message) => message.status === ConversationMessageStatus.PENDING,
            )?.messageId ?? null;

          // 3. 动态计算需要加载的消息数量
          const windowHeight = window.innerHeight;
          const loadCount = calcInitialLoadCount(messages, windowHeight);
          const recentMessages = messages.slice(-loadCount);

          // 4. 实时消息先建立 SSE，历史候选随后并行加载。
          const streamingMessages = recentMessages.filter(
            (message) =>
              resolveMessageDispatchAction(message.status) === "STREAM",
          );
          const historyMessages = recentMessages.filter(
            (message) =>
              resolveMessageDispatchAction(message.status) === "LOAD_EVENTS",
          );
          for (const message of streamingMessages) {
            startMessageStream(cid, message.messageId, generation);
          }
          if (historyMessages.length > 0) {
            await batchLoadEvents(cid, historyMessages, generation);
            if (aborted || generation !== conversationGenerationRef.current)
              return;
          }

          // 5. 根据分页总数判断是否还需继续向上请求历史。
          const total = page?.total ?? messages.length;
          messagePageInfoRef.current = {
            current: 0,
            total,
            hasMore: total > messages.length,
          };
          setHasOlderMessages(total > messages.length);
        } catch (e) {
          if (aborted) return;
          console.error(`初始化对话id ${cid} 历史对话记录发生例外！`, e);
          toast.error(t.initConversationError);
        } finally {
          if (!aborted) {
            isInitRef.current = false;
            setIsInit(false);
          }
        }
      };
      initHistory().catch(console.error);
    }

    return () => {
      aborted = true;
      if (conversationGenerationRef.current === generation) {
        conversationGenerationRef.current += 1;
        messageLoadCoordinatorRef.current.reset();
      }
    };
  }, [readEnabled]);

  /** 合并新增公开轮次，保留现有流与历史加载所有权。 */
  const synchronizeMessages = useCallback(
    async (messages: ConversationMessageOutput[]): Promise<void | false> => {
      const cid = conversationIdRef.current;
      const generation = conversationGenerationRef.current;
      if (!cid || isInitRef.current) return false;
      if (messages.length === 0) return;
      if (
        cid !== conversationIdRef.current ||
        generation !== conversationGenerationRef.current
      )
        return false;
      const existing = new Set(chatListRef.current.map((item) => item.id));
      const additions: ChatItem[] = [];
      for (const message of messages) {
        if (existing.has(message.messageId)) continue;
        existing.add(message.messageId);
        additions.push({
          ...pickMessageStatistics(message),
          id: message.messageId,
          user: message.userMessage,
          assistant: [],
          executionType: message.executionType,
          parentMessageId: message.parentMessageId,
          status: message.status,
          loading: false,
          loaded: message.status === ConversationMessageStatus.QUEUED,
          startedAt: new Date(message.createdTime).getTime(),
        });
      }
      if (additions.length) {
        updateChatList([...chatListRef.current, ...additions]);
      }
      for (const message of messages) {
        applyMessageStatus(message);
        if (message.status === ConversationMessageStatus.PENDING)
          startMessageStream(cid, message.messageId, generation);
      }
      await batchLoadEvents(
        cid,
        messages.filter((message) =>
          hasReplayableMessageEvents(message.status),
        ),
        generation,
      );
    },
    [
      chatListRef,
      updateChatList,
      applyMessageStatus,
      startMessageStream,
      batchLoadEvents,
    ],
  );

  /** 异步通知仍维持原有来源校验，目标同步使用公开消息合并器。 */
  const synchronizeAsyncReplies = useCallback(
    (messages: ConversationMessageOutput[]) => {
      if (
        messages.some(
          (message) =>
            resolveConversationExecutionType(
              message.userMessage,
              message.executionType,
            ) !== "ASYNC_TASK_NOTIFICATION",
        )
      ) {
        throw new Error("异步任务增量同步接口返回了非异步通知消息");
      }
      return synchronizeMessages(messages);
    },
    [synchronizeMessages],
  );

  /** 只有当前没有会话或目标会话一致时才接管，避免覆盖已存在的流。 */
  const adoptConversation = useCallback((id: string) => {
    if (conversationIdRef.current && conversationIdRef.current !== id)
      throw new Error("当前会话已经改变");
    if (conversationIdRef.current === id) return;
    conversationIdRef.current = id;
    setConversationId(id);
    setAsyncTaskSyncAnchor({ conversationId: id, messageId: null });
  }, []);

  const asyncTaskSyncReady =
    readEnabled &&
    !isInit &&
    asyncTaskSyncAnchor?.conversationId === conversationId;
  const executionActive = chatList.some(
    (item) => item.status === ConversationMessageStatus.PENDING,
  );
  const { tasks: asyncTasks } = useAgentAsyncTasks({
    httpClient,
    conversationId,
    onSynchronize: synchronizeAsyncReplies,
    initialCursorMessageId: asyncTaskSyncAnchor?.messageId,
    ready: asyncTaskSyncReady,
    executionActive,
  });

  // 提示词变量检查
  const checkPromptVariables = useCheckPromptVariables();

  // 仅用于 handleStop 中追加本地手动中断事件并更新列表
  const consumeEvent = useConsumeEvent();

  /**
   * 对外 setChatList：初始化中禁止更新，其余委托给 useChatSseStream 的 updateChatList
   */
  const handleUpdateChatList = useCallback(
    (newChatList: ChatItem[]) => {
      if (isInitRef.current) {
        throw new ChatSubmitBlockedError(`当前对话正在初始化历史记录，请稍后！`);
      }
      updateChatList(newChatList);
    },
    [updateChatList],
  );

  /**
   * 将提示词模板中的变量替换为输入值
   */
  const getIntroduction = useCallback(
    (str: string) => {
      return replaceStringWithValues(
        str,
        promptVariablesConfig?.promptVariables || [],
        promptVariablesConfig?.inputs || {},
      );
    },
    [promptVariablesConfig?.inputs, promptVariablesConfig?.promptVariables],
  );

  /**
   * 停止当前对话
   */
  const handleStop = useCallback(
    async (force?: boolean | undefined) => {
      if (isInitRef.current) {
        throw new ChatSubmitBlockedError(`当前对话正在初始化历史记录，请稍后！`);
      }

      if (!isRespondingRef.current && !hasPendingMessage()) return;

      let interruptedRemotely = false;
      if (conversationIdRef.current && force !== true) {
        const cid = conversationIdRef.current;
        const generation = conversationGenerationRef.current;
        try {
          await httpClient.chat.interruptConversation(cid, {signal});
          interruptedRemotely = true;
        } catch {
          // 保持静默：弱网下保留 PENDING 状态和停止按钮，允许用户再次尝试。
        }

        if (
          cid !== conversationIdRef.current ||
          generation !== conversationGenerationRef.current
        ) {
          return;
        }

        if (interruptedRemotely) {
          const pendingMsg = chatListRef.current.find(
            (item) => item.status === ConversationMessageStatus.PENDING,
          );
          if (pendingMsg) {
            try {
              const settled = await httpClient.messages.getConversationMessage(
                cid,
                pendingMsg.id,
                {signal},
              );
              if (
                cid !== conversationIdRef.current ||
                generation !== conversationGenerationRef.current
              ) {
                return;
              }
              if (settled.status !== ConversationMessageStatus.PENDING) {
                // 严守单所有权交接顺序：先释放本地流，再交由历史加载回放终态事件，避免 applyHistoryPatches 因 isStreaming 跳过。
                flushPendingUpdates();
                abortStream(pendingMsg.id);
                attachedStreamCallbacksRef.current.delete(pendingMsg.id);
                if (activeMessageIdRef.current === pendingMsg.id) {
                  activeMessageIdRef.current = null;
                }
                messageLoadCoordinatorRef.current.finishStreaming(pendingMsg.id);
                applyMessageStatus(settled);
                if (hasReplayableMessageEvents(settled.status)) {
                  await batchLoadEvents(cid, [settled], generation);
                }
                return;
              }

              const execution =
                await httpClient.conversations.getConversationExecution(cid, {
                  signal,
                });
              if (
                cid !== conversationIdRef.current ||
                generation !== conversationGenerationRef.current
              ) {
                return;
              }
              if (execution.state === "RECOVERING") {
                toast.info(t.executionRecovering);
              }
            } catch {
              // 复核或探查失败不破坏既有停止流程，交由原有 SSE 重连与轮询兜底。
            }
          }
        }
      }

      // 恢复订阅已经断开时，后端中断成功后需在本地结束 PENDING 状态。
      if (
        !conversationIdRef.current ||
        force === true ||
        (interruptedRemotely && !isStreamConnectedRef.current)
      ) {
        const currentChatList = flushPendingUpdates();
        abortAllStreams();

        const activeMessageId = activeMessageIdRef.current;
        const interruptTargetIndex = activeMessageId
          ? currentChatList.findIndex(
              (item) =>
                item.id === activeMessageId &&
                item.status === ConversationMessageStatus.PENDING,
            )
          : -1;

        const interruptTarget = currentChatList[interruptTargetIndex];
        if (interruptTarget) {
          const interruptedItem = {
            ...consumeEvent(interruptTarget, {
              type: AiChatEventTypeEnum.ManualInterrupt,
            }),
            loading: false,
            status: ConversationMessageStatus.INTERRUPTED,
          };
          const nextList = produce(currentChatList, (draft) => {
            draft[interruptTargetIndex] = interruptedItem;
          });
          updateChatList(nextList);
        }
      }
    },
    [
      abortAllStreams,
      abortStream,
      applyMessageStatus,
      batchLoadEvents,
      chatListRef,
      consumeEvent,
      flushPendingUpdates,
      hasPendingMessage,
      httpClient,
      isRespondingRef,
      isStreamConnectedRef,
      signal,
      t.executionRecovering,
      updateChatList,
    ],
  );

  /** 取消一条服务端仍处于 QUEUED 的消息，返回服务端权威消息供编辑回填复用。 */
  const cancelQueuedMessage = useCallback(
    async (
      messageId: string,
    ): Promise<ConversationMessageOutput | undefined> => {
      const cid = conversationIdRef.current;
      if (!cid) return undefined;
      try {
        const message = await httpClient.messages.cancelQueuedMessage(cid, messageId, {signal});
        queuedTasksRef.current.delete(messageId);
        promotingMessageIdsRef.current.delete(messageId);
        applyMessageStatus(message);
        return message;
      } catch (error) {
        // 取消和后端认领并发时，先刷新权威状态再向调用方保留原错误。
        await queuedMessageRequest.runAsync().catch(() => undefined);
        throw error;
      }
    },
    [applyMessageStatus, httpClient, queuedMessageRequest, signal],
  );

  /**
   * 收到 409 `conversation.execution.awaiting_user_action` 后，通过只读执行状态接口自愈：
   * - 目标 `messageId` 不在列表时，O(1) 直查单条消息并交由 `synchronizeMessages([message])` 插入并挂流；
   * - 目标 `messageId` 已在列表但未持流时，调用 `startMessageStream` 严守流单所有权回放事件；
   * - `/execution` 404 或失败时静默返回 `null`，不引发二次报错。
   */
  const reconcileAwaitingUserAction =
    useCallback(async (): Promise<ConversationExecutionStateOutput | null> => {
      const cid = conversationIdRef.current;
      const generation = conversationGenerationRef.current;
      if (!cid || isInitRef.current) return null;
      let execution: ConversationExecutionStateOutput;
      try {
        execution = await httpClient.conversations.getConversationExecution(
          cid,
          { signal },
        );
      } catch {
        return null;
      }
      if (
        cid !== conversationIdRef.current ||
        generation !== conversationGenerationRef.current
      ) {
        return null;
      }
      if (!execution.userActionRequired || !execution.messageId) {
        return execution;
      }
      const targetMessageId = execution.messageId;
      const existing = chatListRef.current.find(
        (item) => item.id === targetMessageId,
      );
      if (!existing) {
        try {
          const message = await httpClient.messages.getConversationMessage(
            cid,
            targetMessageId,
            { signal },
          );
          if (
            cid === conversationIdRef.current &&
            generation === conversationGenerationRef.current
          ) {
            await synchronizeMessages([message]);
          }
        } catch {
          // 单条消息拉取失败不影响外层继续执行 pending 状态复核。
        }
        return execution;
      }
      // 严守 MessageLoadCoordinator 对 PENDING 流的单所有权：已有活跃流时自动跳过，无流时重连回放。
      startMessageStream(cid, targetMessageId, generation);
      return execution;
    }, [chatListRef, httpClient, signal, startMessageStream, synchronizeMessages]);

  /**
   * 重新开始对话
   */
  const handleRestart = useCallback(async () => {
    if (isInitRef.current) {
      throw new Error(`当前对话正在初始化历史记录，请稍后！`);
    }

    conversationGenerationRef.current += 1;
    messageLoadCoordinatorRef.current.reset();
    attachedStreamCallbacksRef.current.clear();
    conversationIdRef.current = undefined;
    setConversationId(undefined);
    setAsyncTaskSyncAnchor(null);
    await handleStop(true);
    updateChatList([]);

    messagePageInfoRef.current = { current: 0, total: 0, hasMore: false };
    setHasOlderMessages(false);
  }, [handleStop, updateChatList]);

  /**
   * 发送消息并建立对话流
   */
  const handleSend = useCallback(
    async (
      data?: UserChatQuery,
      {
        onConversationSubmitted,
        onConversationStart,
        onConversationComplete,
        onConsumeEvent,
      }: SendCallback = {},
      options: SendOptions = {},
    ) => {
      if (isInitRef.current) {
        throw new ChatSubmitBlockedError(`当前对话正在初始化历史记录，请稍后！`);
      }

      if (
        promptVariablesConfig?.inputs &&
        promptVariablesConfig?.promptVariables
      ) {
        checkPromptVariables(promptVariablesConfig);
      }

      const queryText = data?.query;
      // 只上传附件时没有正文：显式发送空串，后端按"文本或附件至少一个"校验。
      const query = queryText ? getIntroduction(queryText) : "";
      const referenceConversations = readConversationReferences(
        data?.referenceConversations,
      );
      const selectedSkills = readSelectedSkills(data?.selectedSkills);
      const selectedSkillInputs = toSelectedSkillInputs(selectedSkills);
      const submittedElementAnnotations = data?.elementAnnotations ?? [];
      const optimisticPreview = data?.preview;

      const existingCid = options.conversationId ?? conversationIdRef.current;
      const {
        conversationId: _requestedConversationId,
        selectedSkills: _localSelectedSkills,
        preview: _localPreview,
        derivedPlanMode,
        clientTools: explicitClientTools,
        clientContext: explicitClientContext,
        ...restFields
      } = data ?? {};
      const isSteerRequest = (restFields as { placement?: unknown }).placement === "STEER";
      const isGoalMode = restFields.goalMode === true;
      const isPlanMode = derivedPlanMode ?? restFields.planMode === true;
      const resolvedClientInteraction =
        !isSteerRequest && !isGoalMode
          ? resolveClientInteractionRef.current?.({
              planMode: isPlanMode,
              goalMode: isGoalMode,
            })
          : undefined;
      const resolvedTools = resolvedClientInteraction?.clientTools?.filter(
        (tool) => (!isPlanMode ? true : tool.readOnly === true),
      );
      const filteredExplicitTools =
        !isSteerRequest && !isGoalMode
          ? explicitClientTools?.filter((tool) => (!isPlanMode ? true : tool.readOnly === true))
          : undefined;
      const effectiveClientTools =
        filteredExplicitTools && filteredExplicitTools.length > 0
          ? filteredExplicitTools
          : resolvedTools;
      const effectiveClientContext =
        !isSteerRequest && !isGoalMode
          ? explicitClientContext ?? resolvedClientInteraction?.clientContext ?? undefined
          : undefined;
      const input = {
        ...restFields,
        ...(effectiveClientTools?.length ? { clientTools: effectiveClientTools } : {}),
        ...(effectiveClientContext ? { clientContext: effectiveClientContext } : {}),
        ...(selectedSkillInputs.length ? { selectedSkills: selectedSkillInputs } : {}),
        query,
      };
      const submission = existingCid
        ? await httpClient.chat.continueChat(existingCid, input, {signal})
        : await httpClient.chat.createChat(input, {signal});
      const { conversationId, messageId } = submission;
      try {
        await onConversationSubmitted?.(conversationId, messageId);
      } catch (error) {
        console.error("消息提交后的摘要同步失败", error);
      }
      const messageStatus = submission.status;
      conversationIdRef.current = conversationId;
      setConversationId(conversationId);
      setAsyncTaskSyncAnchor((current) =>
        current?.conversationId === conversationId
          ? current
          : { conversationId, messageId },
      );

      const coordinator = messageLoadCoordinatorRef.current;
      const existingIndex = chatListRef.current.findIndex(
        (item) => item.id === messageId,
      );
      const existingItem =
        existingIndex >= 0 ? chatListRef.current[existingIndex] : undefined;
      const startPendingStream = () => {
        if (!coordinator.startStreaming(messageId)) {
          // 同步轮询已先为该 messageId 建立实时流，承接回调并补发一次开始通知即可。
          attachedStreamCallbacksRef.current.set(messageId, {
            onConsumeEvent,
            onConversationComplete,
          });
          void notifyConversationStartOnce(
            conversationId,
            messageId,
            onConversationStart,
          );
          return;
        }
        activeMessageIdRef.current = messageId;
        void runStream({
          conversationId,
          messageId,
          query,
          referenceConversations,
          elementAnnotations: submittedElementAnnotations,
          selectedSkills,
          preview: optimisticPreview,
          onConversationStart: (cid, mid) =>
            notifyConversationStartOnce(cid, mid, onConversationStart),
          onConversationComplete: async (...args) => {
            if (activeMessageIdRef.current === messageId)
              activeMessageIdRef.current = null;
            await onConversationComplete?.(...args);
          },
          onConsumeEvent,
        })
          .catch((error) => {
            console.error("消息流执行失败", error);
          })
          .finally(() => {
            coordinator.finishStreaming(messageId);
          });
      };

      if (messageStatus === ConversationMessageStatus.PENDING) {
        if (
          existingItem?.status &&
          resolveMessageDispatchAction(existingItem.status) !== "STREAM"
        ) {
          // 同步轮询已经拿到终态，不能回退为 PENDING 或再追加重复占位。
          void notifyConversationStartOnce(
            conversationId,
            messageId,
            onConversationStart,
          );
        } else {
          startPendingStream();
        }
      } else {
        const action = resolveMessageDispatchAction(messageStatus);
        const submittedAttachmentCount = data?.files?.length ?? 0;
        const hasUserPayload =
          Boolean(optimisticPreview) ||
          Boolean(query) ||
          referenceConversations.length > 0 ||
          submittedElementAnnotations.length > 0 ||
          selectedSkills.length > 0;
        const optimisticUser: UserChatMessage | undefined = optimisticPreview
          ? {
              ...optimisticPreview,
              ...(query && !optimisticPreview.text ? { text: query } : {}),
              ...(referenceConversations.length &&
              !optimisticPreview.referenceConversations?.length
                ? { referenceConversations }
                : {}),
              ...(submittedElementAnnotations.length &&
              !optimisticPreview.elementAnnotations?.length
                ? { elementAnnotations: [...submittedElementAnnotations] }
                : {}),
              ...(selectedSkills.length && !optimisticPreview.selectedSkills?.length
                ? { selectedSkills }
                : {}),
            }
          : hasUserPayload
            ? {
                text: query || null,
                ...(referenceConversations.length
                  ? { referenceConversations }
                  : {}),
                ...(submittedElementAnnotations.length
                  ? { elementAnnotations: [...submittedElementAnnotations] }
                  : {}),
                ...(selectedSkills.length ? { selectedSkills } : {}),
              }
            : undefined;
        if (!existingItem) {
          updateChatList([
            ...chatListRef.current,
            {
              id: messageId,
              loading: false,
              loaded: action !== "LOAD_EVENTS",
              createdTime: new Date().toISOString(),
              terminalTime: null,
              user: optimisticUser,
              submittedAttachmentCount:
                submittedAttachmentCount > 0
                  ? submittedAttachmentCount
                  : undefined,
              assistant: [],
              status: messageStatus,
            },
          ]);
        } else if (existingItem.status === ConversationMessageStatus.QUEUED) {
          const nextList = [...chatListRef.current];
          nextList[existingIndex] = {
            ...existingItem,
            submittedAttachmentCount:
              existingItem.submittedAttachmentCount ??
              (submittedAttachmentCount > 0
                ? submittedAttachmentCount
                : undefined),
          };
          updateChatList(nextList);
        }

        const effectiveStatus = existingItem?.status ?? messageStatus;
        const effectiveAction = resolveMessageDispatchAction(effectiveStatus);

        if (effectiveStatus === ConversationMessageStatus.PENDING) {
          startPendingStream();
        } else {
          if (effectiveAction === "POLL") {
            queuedTasksRef.current.set(messageId, {
              conversationId,
              callbacks: {
                onConversationStart,
                onConversationComplete,
                onConsumeEvent,
              },
            });
          } else if (effectiveAction === "LOAD_EVENTS" && !existingItem?.loaded) {
            const generation = conversationGenerationRef.current;
            void httpClient.messages.getConversationMessage(conversationId, messageId, {signal})
              .then((message) =>
                batchLoadEvents(conversationId, [message], generation),
              )
              .catch((error) => {
                console.error("加载已结束消息事件失败", error);
              });
          }
        }
      }
      return submission;
    },
    [
      checkPromptVariables,
      promptVariablesConfig,
      getIntroduction,
      httpClient,
      runStream,
      batchLoadEvents,
      chatListRef,
      notifyConversationStartOnce,
      signal,
      updateChatList,
    ],
  );

  /**
   * 加载更早的历史消息（向上分页）
   */
  const loadOlderMessages = useCallback(async () => {
    if (!readEnabled || !conversationIdRef.current || loadingOlderRef.current)
      return;
    if (!messagePageInfoRef.current.hasMore) return;

    loadingOlderRef.current = true;
    setIsLoadingOlder(true);
    try {
      const nextPage = messagePageInfoRef.current.current + 1;
      const { records: messages, page } = await getConversationMessages(
        conversationIdRef.current,
        { current: nextPage, size: MESSAGE_PAGE_SIZE },
      );

      const generation = conversationGenerationRef.current;
      const cid = conversationIdRef.current;

      // 构建占位项并前置到列表；服务端分页为 DESC，hook 已恢复为页内 ASC。
      const placeholderItems: ChatItem[] = messages.map((msg) => {
        const action = resolveMessageDispatchAction(msg.status);
        return {
          id: msg.messageId,
          ...pickMessageStatistics(msg),
          loading: action === "STREAM",
          loaded: action === "POLL" || action === "SETTLE",
          startedAt:
            action === "STREAM"
              ? new Date(msg.createdTime).getTime()
              : undefined,
          user: msg.userMessage,
          executionType: msg.executionType,
          parentMessageId: msg.parentMessageId,
          assistant: [],
          status: msg.status,
        };
      });
      prependChatList(placeholderItems);

      // 动态计算需要加载的消息数量并先建立实时流，再请求完整历史。
      const windowHeight = window.innerHeight;
      const loadCount = calcInitialLoadCount(messages, windowHeight);
      const recentOfNew = messages.slice(-loadCount);
      const streamingMessages = recentOfNew.filter(
        (message) => resolveMessageDispatchAction(message.status) === "STREAM",
      );
      const historyMessages = recentOfNew.filter(
        (message) =>
          resolveMessageDispatchAction(message.status) === "LOAD_EVENTS",
      );

      for (const message of streamingMessages) {
        startMessageStream(cid, message.messageId, generation);
      }
      if (historyMessages.length > 0) {
        await batchLoadEvents(cid, historyMessages, generation);
      }
      if (generation !== conversationGenerationRef.current) return;

      const total = page?.total ?? messages.length;
      messagePageInfoRef.current = {
        current: nextPage,
        total,
        hasMore: total > (nextPage + 1) * MESSAGE_PAGE_SIZE,
      };
      setHasOlderMessages(total > (nextPage + 1) * MESSAGE_PAGE_SIZE);
    } catch (e) {
      console.error("加载更早消息失败:", e);
    } finally {
      loadingOlderRef.current = false;
      setIsLoadingOlder(false);
    }
  }, [
    batchLoadEvents,
    getConversationMessages,
    prependChatList,
    startMessageStream,
    readEnabled,
  ]);

  const flushPendingMessageLoads = useCallback(async () => {
    pendingLoadScheduledRef.current = false;
    const ids = Array.from(pendingLoadMessageIdsRef.current);
    const resolvers = pendingLoadResolversRef.current;
    pendingLoadMessageIdsRef.current.clear();
    pendingLoadResolversRef.current = [];

    const cid = conversationIdRef.current;
    const generation = conversationGenerationRef.current;
    try {
      if (!cid || ids.length === 0) return;

      const historyTargets: HistoryMessageMetadata[] = [];
      for (const messageId of ids) {
        const existing = chatListRef.current.find(
          (item) => item.id === messageId,
        );
        if (!existing || existing.loaded) continue;
        if (
          !existing.status ||
          resolveMessageDispatchAction(existing.status) === "STREAM"
        ) {
          startMessageStream(cid, messageId, generation);
          continue;
        }
        if (!hasReplayableMessageEvents(existing.status)) continue;
        historyTargets.push({
          ...pickMessageStatistics(existing),
          messageId,
          userMessage: {
            ...existing.user,
            text: existing.user?.text ?? "",
            executionType: resolveConversationExecutionType(
              existing.user,
              existing.executionType,
            ),
          },
          status: existing.status,
        });
      }

      if (historyTargets.length > 0) {
        try {
          await batchLoadEvents(cid, historyTargets, generation);
        } catch (e) {
          console.error(
            `批量加载消息事件失败 (${historyTargets.map((item) => item.messageId).join(",")}):`,
            e,
          );
        }
      }
    } finally {
      for (const resolve of resolvers) resolve();
    }
  }, [batchLoadEvents, chatListRef, startMessageStream]);

  /**
   * 按需加载单条或多条消息的事件内容（同一微任务内自动合批）
   */
  const loadMessageEvents = useCallback(
    (messageId: string): Promise<void> => {
      if (!conversationIdRef.current) return Promise.resolve();
      const existing = chatListRef.current.find(
        (item) => item.id === messageId,
      );
      if (!existing || existing.loaded) return Promise.resolve();

      pendingLoadMessageIdsRef.current.add(messageId);
      return new Promise<void>((resolve) => {
        pendingLoadResolversRef.current.push(resolve);
        if (!pendingLoadScheduledRef.current) {
          pendingLoadScheduledRef.current = true;
          queueMicrotask(() => {
            void flushPendingMessageLoads();
          });
        }
      });
    },
    [chatListRef, flushPendingMessageLoads],
  );

  /**
   * 强制重新拉取指定非流式消息的事件列表，用于断线计划续接落盘后即时同步原消息审批决策事件。
   */
  const reloadMessageEvents = useCallback(
    async (messageId: string): Promise<void> => {
      const cid = conversationIdRef.current;
      if (!cid) return;
      const generation = conversationGenerationRef.current;
      const existing = chatListRef.current.find(
        (item) => item.id === messageId,
      );
      if (!existing || messageLoadCoordinatorRef.current.isStreaming(messageId)) {
        return;
      }
      try {
        const { records } = await getChatEventsBatch(cid, [messageId]);
        if (generation !== conversationGenerationRef.current) return;
        const matched = records.find((record) => record.messageId === messageId);
        if (!matched) return;
        applyHistoryPatches(
          [
            {
              ...pickMessageStatistics(existing),
              messageId,
              user: existing.user,
              assistant: matched.events,
              status: existing.status ?? ConversationMessageStatus.COMPLETED,
            },
          ],
          generation,
        );
      } catch (error) {
        console.error(`重新加载消息事件失败 (${messageId}):`, error);
      }
    },
    [applyHistoryPatches, chatListRef, getChatEventsBatch],
  );

  return {
    adoptConversation,
    messageSyncAnchor: asyncTaskSyncAnchor,
    synchronizeMessages,
    isInit,
    chatList,
    asyncTasks,
    setChatList: handleUpdateChatList,
    conversationId,
    isResponding,
    hasQueuedMessages,
    handleSend,
    handleRestart,
    handleStop,
    cancelQueuedMessage,
    loadOlderMessages,
    loadMessageEvents,
    reloadMessageEvents,
    isLoadingOlder,
    hasOlderMessages,
    streamStatus,
    runStreamProbe,
    reconcileAwaitingUserAction,
  };
};
