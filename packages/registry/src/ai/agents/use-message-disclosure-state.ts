"use client";

import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  captureMessageScrollPosition,
  restoreMessageScrollPosition,
  type MessageScrollRestoreTarget,
} from "./message-scroll-anchor";

export enum DisclosureScope {
  Group = "group",
  Reasoning = "reasoning",
  Message = "message",
  Tool = "tool",
  SubAgentMessages = "sub-agent-messages",
}

export interface MessageDisclosureState {
  get(
    messageId: string,
    scope: DisclosureScope,
    nodeKey?: string,
  ): boolean | undefined;
  set(
    messageId: string,
    scope: DisclosureScope,
    nodeKey: string,
    open: boolean,
  ): void;
}

type DisclosureValues = Map<string, Map<string, boolean>>;

interface MessageDisclosureStore {
  scope: string;
  values: DisclosureValues;
}

function retainVisibleMessages(
  values: DisclosureValues,
  messageIds: ReadonlySet<string>,
): DisclosureValues {
  if (Array.from(values.keys()).every((id) => messageIds.has(id)))
    return values;
  return new Map(Array.from(values).filter(([id]) => messageIds.has(id)));
}

/** 状态归属列表而非虚拟行；切换会话立即隔离，行卸载不清除用户选择。 */
export function useMessageDisclosureState(
  scope: string,
  messageIds: readonly string[],
  root: RefObject<HTMLDivElement | null>,
): MessageDisclosureState {
  const [store, setStore] = useState<MessageDisclosureStore>(() => ({
    scope,
    values: new Map(),
  }));
  const pendingAnchor = useRef<MessageScrollRestoreTarget | undefined>(
    undefined,
  );
  const activeScope = useRef(scope);
  // 按值稳定可见消息集合，避免调用方每次渲染传入内联新数组（如 chatList.map(...)）
  // 导致 React 19 在并发 lane / 布局提交期间反复触发无操作 setStore 而陷入死循环。
  const messageIdsKey = JSON.stringify(messageIds);
  const visibleMessages = useMemo(
    () => new Set<string>(JSON.parse(messageIdsKey) as string[]),
    [messageIdsKey],
  );

  useLayoutEffect(() => {
    activeScope.current = scope;
    const scopeChanged = store.scope !== scope;
    if (scopeChanged) pendingAnchor.current = undefined;
    const needsPrune =
      !scopeChanged &&
      Array.from(store.values.keys()).some((id) => !visibleMessages.has(id));
    if (!scopeChanged && !needsPrune) return;
    setStore((previous) => {
      if (previous.scope !== scope)
        return {
          scope,
          values: new Map(),
        };

      const values = retainVisibleMessages(previous.values, visibleMessages);
      if (values === previous.values) return previous;
      return {
        scope,
        values,
      };
    });
    // 只在会话或消息身份变化且确实需要重置/裁剪时更新；事件增量不会重置节点覆盖。
  }, [scope, visibleMessages, store.scope, store.values]);

  useLayoutEffect(() => {
    const anchor = pendingAnchor.current;
    if (!anchor || !root.current) return;
    const expectedScope = scope;
    let frame = 0;
    let finished = false;
    const restore = () => {
      if (!finished && activeScope.current === expectedScope)
        restoreMessageScrollPosition(root.current, anchor);
    };
    // measureElement 的 ResizeObserver 与动画结束都可能晚于初次提交。
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(restore);
          });
    const list = root.current.querySelector<HTMLElement>(
      "[data-chat-message-list]",
    );
    if (list) observer?.observe(list);
    frame = requestAnimationFrame(restore);
    const handleTransitionEnd = () => restore();
    list?.addEventListener("transitionend", handleTransitionEnd);
    // 有限收尾，不在后续 token/异步结果更新时持续抢滚动。
    const timeout = window.setTimeout(() => {
      restore();
      finished = true;
      observer?.disconnect();
      pendingAnchor.current = undefined;
    }, 250);
    return () => {
      finished = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      observer?.disconnect();
      list?.removeEventListener("transitionend", handleTransitionEnd);
    };
  }, [store, scope, root]);

  // 只在节点状态、会话或滚动容器变化时换引用，避免每个 token 重绘未变化的虚拟行。
  return useMemo<MessageDisclosureState>(
    () => ({
      get: (messageId, nodeScope, nodeKey = "") => {
        if (store.scope !== scope) return undefined;
        return store.values
          .get(messageId)
          ?.get(JSON.stringify([nodeScope, nodeKey]));
      },
      set: (messageId, nodeScope, nodeKey, open) => {
        if (activeScope.current !== scope) return;
        pendingAnchor.current = captureMessageScrollPosition(root.current);
        setStore((previous) => {
          const scopeMatches = previous.scope === scope;
          const values = new Map(scopeMatches ? previous.values : undefined);
          const nodes = new Map(values.get(messageId));
          nodes.set(JSON.stringify([nodeScope, nodeKey]), open);
          values.set(messageId, nodes);
          return {
            scope,
            values,
          };
        });
      },
    }),
    [store, scope, root],
  );
}
