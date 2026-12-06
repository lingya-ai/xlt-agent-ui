"use client";

import {useCallback, useEffect, useRef, useState} from "react";
import type {BaseListInput, PageRespMsg, RespPage} from "../schemas/common";
import {
  type UseApiRequestOptions,
  type UseApiRequestResult,
  useApiRequest,
} from "./use-api-request";

/**
 * service 上下文：暴露给调用方的"上一次"状态。
 *
 * 调用方据此自行决定本次返回是 replace 还是 append（或其他自定义合并）。
 * 类比 useState 的 `SetStateAction<S> = S | ((prevState: S) => S)`：
 * - 当 service 忽略 `ctx.prev`，返回新数据 → 等价于 `setState(value)`（replace）
 * - 当 service 基于 `ctx.prev` 计算返回 → 等价于 `setState(prev => ...)`（基于前值）
 */
export interface PagedServiceCtx<TItem, TExtra extends Record<string, unknown>> {
  /** 上一次请求完成后的累积状态；首次请求或 reset 后为 undefined */
  prev?: {
    records: TItem[];
    page?: RespPage;
    /** 上一次请求的 input（含 current / size / extra） */
    input?: TExtra & BaseListInput;
  };
}

/**
 * 分页查询 service 签名。
 *
 * - 第一个参数：本次请求的 input（`TExtra & BaseListInput`）
 * - 第二个参数：上下文 {@link PagedServiceCtx}，暴露 prev 状态
 *
 * service 返回的 `PageRespMsg.records` 将作为最终的 records state（不再由 hook 内部做 replace/append 合并）。
 */
export type PagedService<TItem, TExtra extends Record<string, unknown> = Record<string, unknown>> = (
  input: TExtra & BaseListInput,
  ctx: PagedServiceCtx<TItem, TExtra>,
) => Promise<PageRespMsg<TItem>>;

/**
 * 自定义"还有更多数据"判断（用于"加载更多"按钮的显隐）
 *
 * 仅在调用方提供时生效，hook 不会做默认判断。
 */
export type HasMoreDetector<TItem> = (
  accumulated: TItem[],
  lastPage: RespPage | undefined,
  lastResponseRecords: TItem[],
  size: number,
) => boolean;

export type UsePagedApiRequestOptions<
  TItem,
  TExtra extends Record<string, unknown> = Record<string, unknown>,
> = Omit<
  UseApiRequestOptions<PageRespMsg<TItem>, [(TExtra & BaseListInput)?]>,
  "manual"
> & {
  /** 默认页码（从 0 开始），默认 0 */
  defaultCurrent?: number;
  /** 默认页大小，默认 30（与后端 BaseListInput 默认值一致） */
  defaultSize?: number;
  /** 请求防抖等待时间（毫秒），默认 300；用于过滤条件快速切换时合并请求 */
  debounceWait?: number;
  /** 初始额外查询参数（如 keyword、status 等业务过滤字段） */
  initialExtra?: TExtra;
  /** 是否在挂载时自动发起首次请求，默认 true */
  autoRun?: boolean;
  /** 根据响应总数自动回退越界页码并重新请求，默认 true；累计追加列表可关闭 */
  autoCorrectPage?: boolean;
  /** "还有更多"判断函数，用于无限滚动/加载更多场景 */
  hasMoreDetector?: HasMoreDetector<TItem>;
};

export interface UsePagedApiRequestResult<
  TItem,
  TExtra extends Record<string, unknown> = Record<string, unknown>,
> extends Omit<
    UseApiRequestResult<PageRespMsg<TItem>, [(TExtra & BaseListInput)?]>,
    "run" | "runAsync" | "refresh" | "refreshAsync"
  > {
  /** 当前页码（从 0 开始） */
  current: number;
  /** 当前页大小 */
  size: number;
  /** 额外查询参数（最新值） */
  extra: TExtra;
  /** 累积的列表数据（由 service 决定何时 replace / append） */
  records: TItem[];
  /** 最近一次响应的分页元信息 */
  page: RespPage | undefined;
  /** 总条数（来自 `page.total`） */
  total: number | undefined;
  /** 总页数（基于 size 计算，至少为 1） */
  totalPages: number;
  /** 切换到指定页码（自动 clamp 到 [0, ∞)） */
  setPageIndex: (current: number) => void;
  /** 修改页大小（自动重置到第 0 页 + 清空累积） */
  setPageSize: (size: number) => void;
  /** 合并更新额外查询参数（清空累积 + 重置到第 0 页） */
  setExtra: (patch: Partial<TExtra>) => void;
  /** 替换额外查询参数（清空累积 + 重置到第 0 页） */
  resetExtra: (extra: TExtra) => void;
  /** 重新发起当前请求（清空累积，等价于 replace 当前页） */
  reload: () => void;
  /** 重新发起当前请求并返回 Promise */
  reloadAsync: () => Promise<PageRespMsg<TItem> | undefined>;
  /** 是否还有更多数据（仅当 `hasMoreDetector` 提供时有值） */
  hasMore: boolean | undefined;
}

/**
 * 分页查询请求 Hook（service 决定合并模式版）。
 *
 * **设计哲学**（参考 useState 的 `SetStateAction`）：
 *
 * - service 接收 `(input, ctx)`，`ctx.prev` 暴露上一次的累积状态
 * - service 返回的 `records` 就是最终的 records state，hook 不再做 replace/append 合并
 * - 调用方根据 `input` 与 `ctx.prev.input` 自行决定本次如何合并
 *
 * **常见模式**：
 *
 * - 切换 conversationId / filter → service 返回新数据（replace）
 * - 同一 conversationId 翻页 → service 追加（append）
 * - 这些决策完全由 service 内部完成，hook 不再感知"模式"
 *
 * **强制 replace 的场景**（hook 自动清空 `ctx.prev`）：
 *
 * - `setExtra` / `resetExtra` / `setPageSize` / `reload` 调用后会清空 `ctx.prev`，
 *   下次 service 调用一定走 replace 分支
 * - `setPageIndex` 不会清空 `ctx.prev`，让 service 根据 input 判断是否 append
 * - 自动回退越界页码时清空 `ctx.prev`，避免重复追加已经加载过的页
 *
 * 请求成功后默认以响应总数校正越界页码；无数据时回到第 0 页。
 * 累计追加或自行管理页码的场景可配置 `autoCorrectPage: false`。
 *
 * @param service 列表查询请求函数（接收 input + ctx）
 * @param options 配置项
 *
 * @example 切换对话时 replace、同对话翻页时 append
 * ```tsx
 * type MsgItem = {id: string; text: string};
 * type MsgExtra = {conversationId?: string};
 *
 * const {
 *   records, loading, hasMore, current, setPageIndex, resetExtra,
 * } = usePagedApiRequest<MsgItem, MsgExtra>(
 *   async (input, ctx) => {
 *     const response = await getMessages(input.conversationId!, {
 *       current: input.current ?? 0,
 *       size: input.size ?? 30,
 *     });
 *     // conversationId 相同 → append；不同 → replace
 *     if (ctx.prev && input.conversationId === ctx.prev.input?.conversationId) {
 *       return {records: [...ctx.prev.records, ...response.records], page: response.page};
 *     }
 *     return response;
 *   },
 *   {
 *     defaultSize: 30,
 *     autoCorrectPage: false,
 *     initialExtra: {conversationId},
 *     hasMoreDetector: (acc, page, last, size) =>
 *       last.length >= size && (page?.total === undefined || acc.length < page.total),
 *   },
 * );
 *
 * // 切换对话
 * useEffect(() => {
 *   resetExtra({conversationId});
 * }, [conversationId, resetExtra]);
 *
 * // 加载更多
 * <button onClick={() => setPageIndex(current + 1)}>加载更多</button>
 * ```
 */
export function usePagedApiRequest<
  TItem,
  TExtra extends Record<string, unknown> = Record<string, unknown>,
>(
  service: PagedService<TItem, TExtra>,
  options: UsePagedApiRequestOptions<TItem, TExtra> = {},
): UsePagedApiRequestResult<TItem, TExtra> {
  const {
    defaultCurrent = 0,
    defaultSize = 30,
    debounceWait = 300,
    initialExtra,
    autoRun = true,
    autoCorrectPage = true,
    ready = true,
    hasMoreDetector,
    onSuccess,
    ...rest
  } = options;

  const [current, setCurrent] = useState<number>(Math.max(0, defaultCurrent));
  const [size, setSize] = useState<number>(Math.max(1, defaultSize));
  const [extra, setExtraState] = useState<TExtra | undefined>(initialExtra);

  // service 返回的最终 records / page state
  const [records, setRecords] = useState<TItem[]>([]);
  const [page, setPage] = useState<RespPage | undefined>(undefined);
  const lastResponseRecordsRef = useRef<TItem[]>([]);

  // 传给 service 的 prev ctx（强制 replace 时清空）
  const prevCtxRef = useRef<{
    records: TItem[];
    page?: RespPage;
    input?: TExtra & BaseListInput;
  } | undefined>(undefined);

  // 包装 service：注入 ctx，并更新 records / prevCtx
  const wrappedService = useCallback(
    async (input?: TExtra & BaseListInput): Promise<PageRespMsg<TItem>> => {
      const safeInput = (input ?? ({} as TExtra & BaseListInput)) as TExtra & BaseListInput;
      const response = await service(safeInput, {prev: prevCtxRef.current});
      return response;
    },
    [service],
  );

  const {data, loading, error, params, run, runAsync, cancel, mutate} =
    useApiRequest<PageRespMsg<TItem>, [(TExtra & BaseListInput)?]>(wrappedService, {
      ...rest,
      manual: true,
      ready,
      debounceWait,
      onSuccess: (responseData, requestParams) => {
        onSuccess?.(responseData, requestParams);
        const inputParam = requestParams[0];
        const responsePage = responseData.page;
        const requestedCurrent = inputParam?.current;

        // 删除末页最后一条或并发删除后，总页数可能减少，原页码会越界。
        // 以服务端总数回退到最后有效页；无数据时回到第 0 页，非分页请求不做回退。
        if (
          autoCorrectPage && ready &&
          typeof requestedCurrent === "number" &&
          requestedCurrent === current && inputParam?.size === size &&
          responsePage.size > 0 && responsePage.total >= 0
        ) {
          const lastPage = Math.max(0, Math.ceil(responsePage.total / responsePage.size) - 1);
          if (requestedCurrent > lastPage) {
            // 保留已展示内容，清空累计上下文，避免回退请求重复追加旧页。
            prevCtxRef.current = undefined;
            setCurrent(lastPage);
            // 手动模式没有依赖刷新，由本次成功请求继续加载校正后的页。
            if (!autoRun) run({...inputParam, current: lastPage});
            return;
          }
        }
        setRecords(responseData.records);
        setPage(responseData.page);
        lastResponseRecordsRef.current = responseData.records.slice();
        prevCtxRef.current = {
          records: responseData.records,
          page: responseData.page,
          input: inputParam,
        };
      },
    });

  // 依赖变化时自动触发请求。
  useEffect(() => {
    if (!autoRun || !ready) {
      return;
    }
    run({current, size, ...(extra ?? ({} as TExtra))} as TExtra & BaseListInput);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, ready, current, size, extra]);

  const setPageIndex = useCallback((next: number) => {
    // 不清空 prevCtx：让 service 根据 input 自行决定 replace/append
    setCurrent((prev) => {
      const safe = Math.max(0, Math.floor(next));
      return safe === prev ? prev : safe;
    });
  }, []);

  const setPageSize = useCallback((next: number) => {
    const safe = Math.max(1, Math.floor(next));
    setSize((prev) => (safe === prev ? prev : safe));
    setCurrent(0);
    prevCtxRef.current = undefined;
  }, []);

  const setExtra = useCallback((patch: Partial<TExtra>) => {
    setExtraState((prev) => ({...(prev ?? ({} as TExtra)), ...patch}));
    setCurrent(0);
    prevCtxRef.current = undefined;
  }, []);

  const resetExtra = useCallback((next: TExtra) => {
    setExtraState(next);
    setCurrent(0);
    prevCtxRef.current = undefined;
  }, []);

  const reload = useCallback(() => {
    // reload 强制 replace（清空 prevCtx）
    prevCtxRef.current = undefined;
    run({current, size, ...(extra ?? ({} as TExtra))} as TExtra & BaseListInput);
  }, [current, size, extra, run]);

  const reloadAsync = useCallback(async () => {
    prevCtxRef.current = undefined;
    return await runAsync({current, size, ...(extra ?? ({} as TExtra))} as TExtra & BaseListInput);
  }, [current, size, extra, runAsync]);

  const total = page?.total;
  const totalPages =
    total !== undefined && size > 0 ? Math.max(1, Math.ceil(total / size)) : 1;

  const hasMore = hasMoreDetector
    ? hasMoreDetector(records, page, lastResponseRecordsRef.current, size)
    : undefined;

  return {
    current,
    size,
    extra: extra ?? ({} as TExtra),
    records,
    page,
    total,
    totalPages,
    data,
    loading,
    error,
    params,
    cancel,
    mutate,
    setPageIndex,
    setPageSize,
    setExtra,
    resetExtra,
    reload,
    reloadAsync,
    hasMore,
  };
}

export default usePagedApiRequest;
