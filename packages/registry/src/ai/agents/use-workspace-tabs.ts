"use client";

import { useCallback, useEffect, useState } from "react";
import {
  closeOtherWorkspacePages,
  closeWorkspacePage,
  closeWorkspacePagesToRight,
  createWorkspaceTabsState,
  openWorkspacePage,
  WorkspacePageKind,
  type WorkspacePage,
  type WorkspaceTabsState,
} from "./workspace-tabs-state";

/** 标签维度的能力可用性；unknown 时不做剪枝，避免恢复瞬间误删。 */
export type WorkspaceTabAvailability =
  | "unknown"
  | "available"
  | "unavailable";

type WorkspaceTabAvailabilityInput = WorkspaceTabAvailability | boolean;

function normalizeAvailability(
  value: WorkspaceTabAvailabilityInput,
): WorkspaceTabAvailability {
  if (typeof value === "boolean") return value ? "available" : "unavailable";
  return value;
}

/** 会话内共享的标签生命周期，能力撤回时移除对应页面。 */
export function useWorkspaceTabs(
  conversationId: string | undefined,
  subagentsAvailabilityInput: WorkspaceTabAvailabilityInput,
  goalAvailabilityInput: WorkspaceTabAvailabilityInput,
  schedulesAvailabilityInput: WorkspaceTabAvailabilityInput = "unavailable",
) {
  const subagentsAvailability = normalizeAvailability(subagentsAvailabilityInput);
  const goalAvailability = normalizeAvailability(goalAvailabilityInput);
  const schedulesAvailability = normalizeAvailability(
    schedulesAvailabilityInput,
  );
  const [scope, setScope] = useState<{
    conversationId?: string;
    state: WorkspaceTabsState;
  }>({ conversationId, state: createWorkspaceTabsState() });
  const state =
    scope.conversationId === conversationId
      ? scope.state
      : createWorkspaceTabsState();
  const updateTabs = (
    update: (state: WorkspaceTabsState) => WorkspaceTabsState,
  ) => {
    setScope((current) => ({
      conversationId,
      state: update(
        current.conversationId === conversationId
          ? current.state
          : createWorkspaceTabsState(),
      ),
    }));
  };
  /**
   * 恢复必须直接写入完整 state 并带上当前 conversationId。
   *
   * 如果走 updateTabs 增量路径或漏掉新 conversationId，下面的 passive 重置
   * effect 会把 layout effect 刚恢复的标签覆盖回默认开始页。
   */
  const restoreTabs = useCallback(
    (next: WorkspaceTabsState) => {
      setScope({ conversationId, state: next });
    },
    [conversationId],
  );
  useEffect(() => {
    setScope((current) => {
      if (current.conversationId !== conversationId)
        return { conversationId, state: createWorkspaceTabsState() };
      const unavailable = current.state.tabs.filter(
        (page) =>
          (subagentsAvailability === "unavailable" &&
            (page.kind === WorkspacePageKind.Subagents ||
              page.kind === WorkspacePageKind.SubagentDetail ||
              page.kind === WorkspacePageKind.CollaborationDetail)) ||
          (goalAvailability === "unavailable" &&
            page.kind === WorkspacePageKind.GoalHistory) ||
          (schedulesAvailability === "unavailable" &&
            page.kind === WorkspacePageKind.Schedules),
      );
      if (!unavailable.length) return current;
      return {
        ...current,
        state: unavailable.reduce(
          (next, page) => closeWorkspacePage(next, page.key),
          current.state,
        ),
      };
    });
  }, [conversationId, subagentsAvailability, goalAvailability, schedulesAvailability]);
  return {
    ...state,
    updateTabs,
    restoreTabs,
    openTab: (page: WorkspacePage) =>
      updateTabs((current) => openWorkspacePage(current, page)),
    activateTab: (key: string) =>
      updateTabs((current) =>
        current.tabs.some((page) => page.key === key)
          ? { ...current, activeTabKey: key }
          : current,
      ),
    closeTab: (key: string) =>
      updateTabs((current) => closeWorkspacePage(current, key)),
    closeOtherTabs: (key: string) =>
      updateTabs((current) => closeOtherWorkspacePages(current, key)),
    closeTabsToRight: (key: string) =>
      updateTabs((current) => closeWorkspacePagesToRight(current, key)),
  };
}
