"use client";

import { useEffect, useRef, useState } from "react";
import { useDocumentVisibility, useMemoizedFn } from "ahooks";
import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";
import { useApiRequest } from "../../../api/hooks/use-api-request";
import { ApiError } from "../../../api/types";
import {
  ConversationMessageStatus,
  hasReplayableMessageEvents,
  type ConversationMessageOutput,
} from "./conversation-message";
import { pickMessageStatistics } from "./message-metadata";
import type { AiChatEvent } from "./schema";
import type { ChatItem } from "./types";
import { BATCH_MAX_SIZE } from "./use-chat-events-batch";

const PAGE_SIZE = 30;
const SYNC_SIZE = 50;

type EventMap = Map<string, AiChatEvent[]>;

/** 单条公开消息映射为只读消息项；只有可回放终态才等待事件。 */
function toChatItem(
  message: ConversationMessageOutput,
  events: AiChatEvent[] | undefined,
): ChatItem {
  const replayable = hasReplayableMessageEvents(message.status);
  return {
    ...pickMessageStatistics(message),
    id: message.messageId,
    user: message.userMessage,
    status: message.status,
    executionType: message.executionType,
    parentMessageId: message.parentMessageId,
    assistant: replayable ? (events ?? []) : [],
    loading: message.status === ConversationMessageStatus.PENDING,
    loaded: replayable ? events !== undefined : true,
    startedAt: new Date(message.createdTime).getTime(),
    createdTime: message.createdTime.toISOString(),
    terminalTime: message.terminalTime?.toISOString() ?? null,
  };
}

/** 把事件合并回已加载消息项；未就绪的项保持 loaded=false 供下一轮轮询重试。 */
function mergeEvents(list: ChatItem[], events: EventMap): ChatItem[] {
  if (events.size === 0) return list;
  return list.map((item) => {
    const received = events.get(item.id);
    if (!received) return item;
    return { ...item, assistant: received, loaded: true, loading: false };
  });
}

/**
 * 协作子会话历史：首屏分页 + 事件回放 + 活跃期增量同步。
 *
 * 只读：不建立实时流、不提交消息；父会话 ID 仅用于服务端授权校验。
 */
export function useCollaborationConversation({
  httpClient,
  parentConversationId,
  childAgentId,
  active,
}: {
  httpClient: AgentsClient;
  parentConversationId?: string;
  childAgentId: string;
  active: boolean;
}) {
  const visibility = useDocumentVisibility();
  const [chatList, setChatList] = useState<ChatItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<Error>();
  const generation = useRef(0);
  const cursor = useRef<string | null>(null);
  const pageIndex = useRef(0);
  const loadedRef = useRef(false);
  const abort = useRef<AbortController | undefined>(undefined);
  const flight = useRef<Promise<void> | null>(null);
  const latestList = useRef<ChatItem[]>([]);
  latestList.current = chatList;

  const readEvents = useMemoizedFn(
    async (messageIds: string[], signal: AbortSignal): Promise<EventMap> => {
      const events: EventMap = new Map();
      if (!parentConversationId || messageIds.length === 0) return events;
      for (let index = 0; index < messageIds.length; index += BATCH_MAX_SIZE) {
        const batch = messageIds.slice(index, index + BATCH_MAX_SIZE);
        const response = await httpClient.messages.getCollaborationChildEventsBatch(
          parentConversationId,
          childAgentId,
          { conversationId: childAgentId, messageIds: batch },
          { signal },
        );
        for (const record of response.records)
          events.set(record.messageId, record.events);
      }
      return events;
    },
  );

  const loadInitial = useMemoizedFn(
    async (current: () => boolean, signal: AbortSignal) => {
      if (!parentConversationId) return;
      const response = await httpClient.messages.getCollaborationChildConversation(
        parentConversationId,
        childAgentId,
        {
          current: 0,
          size: PAGE_SIZE,
          orderBy: ["createdTime"],
          orderDirection: "DESC",
          signal,
        },
      );
      const ascending = [...response.messages.records].reverse();
      const replayable = ascending.filter((message) =>
        hasReplayableMessageEvents(message.status),
      );
      const events = await readEvents(
        replayable.map((message) => message.messageId),
        signal,
      );
      if (!current()) return;
      cursor.current = ascending.at(-1)?.messageId ?? null;
      pageIndex.current = 0;
      loadedRef.current = true;
      setChatList(
        ascending.map((message) =>
          toChatItem(message, events.get(message.messageId)),
        ),
      );
      setHasOlder(
        response.messages.page.current + 1 <
          Math.ceil(
            response.messages.page.total /
              Math.max(1, response.messages.page.size),
          ),
      );
      setLoaded(true);
    },
  );

  const appendNew = useMemoizedFn(
    async (current: () => boolean, signal: AbortSignal) => {
      if (!parentConversationId) return;
      let after = cursor.current;
      const fresh: ConversationMessageOutput[] = [];
      for (;;) {
        const page = await httpClient.messages.syncCollaborationChildMessages(
          parentConversationId,
          childAgentId,
          { afterMessageId: after ?? undefined, size: SYNC_SIZE, signal },
        );
        if (!current()) return;
        fresh.push(...page.messages);
        if (!page.hasMore) {
          after = page.nextMessageId;
          break;
        }
        if (!page.nextMessageId || page.nextMessageId === after) break;
        after = page.nextMessageId;
      }
      if (!current()) return;
      cursor.current = after;
      const pendingIds = latestList.current
        .filter((item) => !item.loaded)
        .map((item) => item.id);
      const freshEvents = await readEvents(
        fresh
          .filter((message) => hasReplayableMessageEvents(message.status))
          .map((message) => message.messageId),
        signal,
      );
      const retryEvents = await readEvents(pendingIds, signal);
      if (!current()) return;
      if (fresh.length > 0) {
        setChatList((previous) => {
          const known = new Set(previous.map((item) => item.id));
          const additions = fresh
            .map((message) =>
              toChatItem(message, freshEvents.get(message.messageId)),
            )
            .filter((item) => !known.has(item.id));
          return additions.length > 0 ? [...previous, ...additions] : previous;
        });
      }
      const merged: EventMap = new Map([...retryEvents, ...freshEvents]);
      if (merged.size > 0)
        setChatList((previous) => mergeEvents(previous, merged));
    },
  );

  const synchronize = useMemoizedFn(async () => {
    if (!parentConversationId || visibility !== "visible") return;
    if (flight.current) return flight.current;
    const capturedGeneration = generation.current;
    const controller = new AbortController();
    abort.current?.abort();
    abort.current = controller;
    const current = () =>
      capturedGeneration === generation.current &&
      !controller.signal.aborted &&
      visibility === "visible";
    const operation = (async () => {
      try {
        if (!loadedRef.current) await loadInitial(current, controller.signal);
        else await appendNew(current, controller.signal);
        if (!current()) return;
        setError(undefined);
      } catch (caught) {
        if (!current()) return;
        if (caught instanceof ApiError && caught.statusCode === 404) {
          setError(caught);
          return;
        }
        setError(
          caught instanceof Error ? caught : new Error("协作子会话加载失败"),
        );
        throw caught;
      }
    })();
    flight.current = operation;
    try {
      await operation;
    } finally {
      if (flight.current === operation) flight.current = null;
    }
  });

  const request = useApiRequest(synchronize, {
    manual: true,
    pollingInterval:
      loaded && active && visibility === "visible" ? 3000 : undefined,
    pollingWhenHidden: false,
    pollingSilentLoading: true,
    disableErrorNotification: true,
  });
  const { runAsync, cancel } = request;

  const reload = useMemoizedFn(async () => {
    try {
      await runAsync();
    } catch {
      // 详情区域展示错误与重试入口，不重复弹通知。
    }
  });

  const loadOlder = useMemoizedFn(async () => {
    if (
      !parentConversationId ||
      !hasOlder ||
      loadingOlder ||
      visibility !== "visible"
    )
      return;
    setLoadingOlder(true);
    const capturedGeneration = generation.current;
    const nextPage = pageIndex.current + 1;
    const controller = new AbortController();
    try {
      const response = await httpClient.messages.getCollaborationChildConversation(
        parentConversationId,
        childAgentId,
        {
          current: nextPage,
          size: PAGE_SIZE,
          orderBy: ["createdTime"],
          orderDirection: "DESC",
          signal: controller.signal,
        },
      );
      const ascending = [...response.messages.records].reverse();
      const events = await readEvents(
        ascending
          .filter((message) => hasReplayableMessageEvents(message.status))
          .map((message) => message.messageId),
        controller.signal,
      );
      if (capturedGeneration !== generation.current) return;
      pageIndex.current = nextPage;
      setHasOlder(
        (nextPage + 1) * Math.max(1, response.messages.page.size) <
          response.messages.page.total,
      );
      setChatList((previous) => [
        ...ascending.map((message) =>
          toChatItem(message, events.get(message.messageId)),
        ),
        ...previous,
      ]);
    } catch (caught) {
      if (capturedGeneration === generation.current)
        setError(
          caught instanceof Error ? caught : new Error("协作子会话加载失败"),
        );
    } finally {
      if (capturedGeneration === generation.current) setLoadingOlder(false);
    }
  });

  useEffect(() => {
    generation.current += 1;
    abort.current?.abort();
    flight.current = null;
    cursor.current = null;
    pageIndex.current = 0;
    loadedRef.current = false;
    setChatList([]);
    setLoaded(false);
    setHasOlder(false);
    setLoadingOlder(false);
    setError(undefined);
    return () => {
      generation.current += 1;
      abort.current?.abort();
      flight.current = null;
      cancel();
    };
  }, [httpClient, parentConversationId, childAgentId, cancel]);

  useEffect(() => {
    let mounted = true;
    if (parentConversationId && visibility === "visible") {
      void Promise.resolve().then(() => {
        if (mounted) void reload();
      });
    } else {
      abort.current?.abort();
      flight.current = null;
      cancel();
    }
    return () => {
      mounted = false;
    };
  }, [parentConversationId, childAgentId, visibility, reload, cancel]);

  return {
    chatList,
    loaded,
    hasOlder,
    loadingOlder,
    error,
    reload,
    loadOlder,
  };
}
