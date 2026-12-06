"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useLatest, useMemoizedFn } from "ahooks";
import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";
import { useApiRequest } from "../../../api/hooks/use-api-request";
import { ApiError } from "@lingya-ai/agents-sdk/browser";

import { conversationScheduleApi } from "./conversation-schedule-api";
import {
  ConversationScheduleStatus,
  type ConversationSchedule,
  type ConversationScheduleListInput,
  type UpdateConversationScheduleInput,
} from "./conversation-schedule-schema";

/** 单页大小；后端单会话等待中的日程上限为 20。 */
const PAGE_SIZE = 20;
/** 存在激活日程时的轮询间隔；10 秒兼顾到点状态刷新与请求成本。 */
const POLLING_INTERVAL_MS = 10_000;

export interface UseConversationSchedulesOptions {
  httpClient: AgentsClient;
  conversationId?: string;
  /** 后端能力位：入口是否支持会话日程。 */
  supported: boolean;
  canRead: boolean;
  /** 外部刷新信号；日程工具调用数量变化时重新读取列表。 */
  refreshKey?: number | string;
  /** 写操作前的权限校验；与取消排队消息一致使用 execute。 */
  requireAccess: () => void;
  /** 路由返回 404 时通知宿主撤回能力位，避免入口与接口漂移。 */
  onUnsupported?: () => void;
}

/** 会话日程控制面状态；读接口与写操作共享同一份列表。 */
export function useConversationSchedules(
  options: UseConversationSchedulesOptions,
) {
  const { httpClient, conversationId, supported, canRead } = options;
  const refreshKey = options.refreshKey;
  const api = useMemo(() => conversationScheduleApi(httpClient), [httpClient]);
  const [includeTerminal, setIncludeTerminalState] = useState(false);
  const [items, setItems] = useState<ConversationSchedule[]>([]);
  const [itemsKey, setItemsKey] = useState<string>();
  const [hasNext, setHasNext] = useState(false);
  const [page, setPage] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const [mutating, setMutating] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const flight = useRef(false);

  const available = supported && !unsupported;
  const enabled = available && canRead && Boolean(conversationId);
  const activeKey =
    enabled && conversationId
      ? `${conversationId}:${includeTerminal}`
      : undefined;
  const loaded = Boolean(activeKey) && itemsKey === activeKey;
  /** 会话或筛选切换后，旧列表在首屏返回前不可见，避免串会话。 */
  const visibleItems = loaded ? items : [];

  const conversationRef = useLatest(conversationId);
  const includeTerminalRef = useLatest(includeTerminal);
  const itemsRef = useLatest(items);
  const optionsRef = useLatest(options);

  const enabledCount = visibleItems.filter(
    (item) => item.status === ConversationScheduleStatus.ENABLED,
  ).length;
  const pausedCount = visibleItems.filter(
    (item) => item.status === ConversationScheduleStatus.PAUSED,
  ).length;
  const waitingCount = enabledCount + pausedCount;
  const hasEnabled = enabledCount > 0;

  /** 第一页读取；返回请求上下文，避免切换会话后旧响应覆盖新会话。 */
  const fetchFirstPage = useCallback(async () => {
    const target = conversationId;
    if (!enabled || !target) return null;
    const response = await api.list(target, {
      page: 0,
      size: PAGE_SIZE,
      includeTerminal,
    } satisfies ConversationScheduleListInput);
    return { conversationId: target, includeTerminal, response };
  }, [api, conversationId, enabled, includeTerminal]);

  const queryErrorHandler = useMemoizedFn((failure: ApiError) => {
    if (failure.status === 404) {
      setUnsupported(true);
      optionsRef.current.onUnsupported?.();
      return;
    }
    setError(failure);
  });

  const query = useApiRequest(fetchFirstPage, {
    refreshDeps: [enabled, conversationId, includeTerminal, refreshKey],
    pollingInterval: hasEnabled ? POLLING_INTERVAL_MS : undefined,
    pollingWhenHidden: false,
    pollingSilentLoading: true,
    disableErrorNotification: true,
    onSuccess: (data) => {
      if (!data || data.conversationId !== conversationRef.current) return;
      setItems(data.response.items);
      setHasNext(data.response.hasNext);
      setPage(data.response.page);
      setItemsKey(`${data.conversationId}:${data.includeTerminal}`);
      setError(null);
    },
    onError: (error) => queryErrorHandler(error),
  });

  const loadMoreRequest = useApiRequest(
    async (input: {
      conversationId: string;
      page: number;
      includeTerminal: boolean;
    }) => {
      const response = await api.list(input.conversationId, {
        page: input.page,
        size: PAGE_SIZE,
        includeTerminal: input.includeTerminal,
      });
      return { input, response };
    },
    {
      manual: true,
      disableErrorNotification: true,
      onSuccess: (data) => {
        if (!data) return;
        const { input, response } = data;
        if (
          input.conversationId !== conversationRef.current ||
          input.includeTerminal !== includeTerminalRef.current
        )
          return;
        setItems((previous) => {
          const seen = new Set(previous.map((item) => item.scheduleUk));
          return [
            ...previous,
            ...response.items.filter((item) => !seen.has(item.scheduleUk)),
          ];
        });
        setHasNext(response.hasNext);
        setPage(response.page);
      },
      onError: (failure) => {
        if (failure instanceof ApiError) queryErrorHandler(failure);
      },
    },
  );

  const refresh = useMemoizedFn(() => query.refreshAsync());

  const loadMore = useMemoizedFn(() => {
    if (!conversationId || !hasNext || loadMoreRequest.loading) return;
    void loadMoreRequest.run({
      conversationId,
      page: page + 1,
      includeTerminal,
    });
  });

  const mutate = useMemoizedFn(
    async (
      operation: (target: string) => Promise<ConversationSchedule>,
    ): Promise<ConversationSchedule> => {
      if (!conversationId) throw new Error("conversationId is required");
      if (flight.current)
        throw new Error("conversation schedule mutation is running");
      flight.current = true;
      setMutating(true);
      try {
        optionsRef.current.requireAccess();
        const updated = await operation(conversationId);
        setItems((previous) =>
          previous.map((item) =>
            item.scheduleUk === updated.scheduleUk ? updated : item,
          ),
        );
        return updated;
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 404) {
          setUnsupported(true);
          optionsRef.current.onUnsupported?.();
        }
        throw failure;
      } finally {
        flight.current = false;
        setMutating(false);
      }
    },
  );

  const requireItem = useMemoizedFn((scheduleUk: string) => {
    const item = itemsRef.current.find(
      (candidate) => candidate.scheduleUk === scheduleUk,
    );
    if (!item) throw new Error("conversation schedule not found");
    return item;
  });

  const pause = useMemoizedFn((scheduleUk: string) => {
    const item = requireItem(scheduleUk);
    return mutate((target) =>
      api.pause(target, scheduleUk, { expectedRevision: item.revision }),
    );
  });

  const resume = useMemoizedFn((scheduleUk: string) => {
    const item = requireItem(scheduleUk);
    return mutate((target) =>
      api.resume(target, scheduleUk, { expectedRevision: item.revision }),
    );
  });

  const update = useMemoizedFn(
    (scheduleUk: string, input: UpdateConversationScheduleInput) => {
      const item = requireItem(scheduleUk);
      return mutate((target) =>
        api.update(target, scheduleUk, {
          ...input,
          expectedRevision: item.revision,
        }),
      );
    },
  );

  const cancel = useMemoizedFn((scheduleUk: string) => {
    const item = requireItem(scheduleUk);
    return mutate((target) =>
      api.cancel(target, scheduleUk, { expectedRevision: item.revision }),
    );
  });

  const setIncludeTerminal = useCallback((value: boolean) => {
    setIncludeTerminalState(value);
    setItemsKey(undefined);
    setError(null);
  }, []);

  return {
    /** 入口是否可用（能力位 + 未收到 404）。 */
    available,
    items: visibleItems,
    enabledCount,
    pausedCount,
    waitingCount,
    loading: enabled && !loaded && query.loading,
    refreshing: query.loading,
    mutating,
    error,
    includeTerminal,
    hasNext,
    loaded,
    page,
    refresh,
    loadMore,
    setIncludeTerminal,
    pause,
    resume,
    update,
    cancel,
  };
}

export type ConversationScheduleController = ReturnType<
  typeof useConversationSchedules
>;