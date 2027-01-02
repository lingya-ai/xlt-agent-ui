"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { useIsomorphicLayoutEffect, useMemoizedFn } from "ahooks";
import { useApiRequest } from "../../api/hooks/use-api-request";
import { isRequestCanceledError } from "../../api/types";
import { useAiChatContext } from "./context";
import { useAiChatContextEvent } from "./events";
import { getWorkspaceNonFileArtifactPreviewUrl } from "./workspace-non-file-artifact-utils";
import type { Artifacts, ToolCallStatusEnum } from "../hooks/use-chat/schema";
import type {
  PlanApprovalHandlerResult,
  PlanApprovalMessageParams,
} from "../hooks/use-chat/use-hitl";
import type { PlanApprovalDecisionRecord } from "./use-plan-approval-state";
import {
  useWorkspaceFiles,
  type WorkspaceFile,
  type WorkspaceNonFileArtifact,
} from "../hooks/use-chat/use-workspace-files";

import type { AgentGoalConfig } from "../hooks/use-chat/agent-goal-schema";
import type { AgentGoalController } from "../hooks/use-chat/use-agent-goal";
import type { SubagentTasksState } from "../hooks/use-chat/use-subagent-tasks";
import type { ConversationScheduleController } from "../hooks/use-chat/use-conversation-schedules";

import {
  createChatUiStatePayload,
  hasChatUiStateByKey,
  isPristineChatUiState,
  readChatUiState,
  serializeForCompare,
  writeChatUiState,
  writeChatUiStateByKey,
  type ChatUiStatePayload,
} from "./chat-ui-state";
import {
  useChatUiStateIdentity,
  useChatUiStateScope,
} from "./chat-ui-state-scope";
import { useWorkspaceTabs } from "./use-workspace-tabs";
import {
  WorkspacePageKind,
  updateWorkspaceNonFilePages,
  type WorkspacePage,
  type WorkspaceFilePreviewInput,
  type WorkspacePlanPreviewInput,
} from "./workspace-tabs-state";
export { WorkspacePageKind as WorkspaceTab } from "./workspace-tabs-state";
export type {
  WorkspaceFilePreviewInput,
  WorkspacePlanPreviewInput,
} from "./workspace-tabs-state";

export type WorkspacePlanSnapshotState = {
  status: ToolCallStatusEnum;
  decision?: PlanApprovalDecisionRecord;
};

export type WorkspacePlanApprovalControls = {
  pending: boolean;
  /** 操作栏模式：在线实时审批（live）或断线/超时继续处理（disconnected）；缺省按 live 处理。 */
  mode?: "live" | "disconnected";
  /** 断线恢复模式下的断开原因，用于区分中断与超时提示文案。 */
  disconnectedReason?: "interrupted" | "timeout";
  messageId?: string;
  toolId?: string;
  previewFileId?: number;
  serverNow?: Date | string;
  approvalTimeoutAt?: Date | string;
  submitting?: boolean;
  /** 当前待审批卡片的会话级本地决策摘要，防止 1s 轮询窗口重复提交。 */
  decision?: PlanApprovalDecisionRecord;
  onApprove?: (params: PlanApprovalMessageParams) => PlanApprovalHandlerResult;
  onReturnToModify?: () => void;
};

type WorkspaceGoalState = {
  controller: AgentGoalController;
  config: AgentGoalConfig;
};

export type WorkspaceControllerValue = {
  enabled: boolean;
  files: WorkspaceFile[];
  nonFileArtifacts: WorkspaceNonFileArtifact[];
  itemCount: number;
  listLoading: boolean;
  listLoaded: boolean;
  listError?: Error;
  selectedPath?: string;
  tabs: WorkspacePage[];
  activeTabKey: string;
  workspaceOpen: boolean;
  openWorkspace: () => void;
  closeWorkspace: () => void;
  activateTab: (key: string) => void;
  closeTab: (key: string) => void;
  /** 关闭除开始页与指定标签以外的全部标签。 */
  closeOtherTabs: (key: string) => void;
  /** 关闭指定标签右侧的全部标签。 */
  closeTabsToRight: (key: string) => void;
  showHome: () => void;
  openFilePreview: (file: WorkspaceFilePreviewInput) => void;
  openPlanPreview: (plan: WorkspacePlanPreviewInput) => void;
  planApprovalControls?: WorkspacePlanApprovalControls;
  resolvePlanSnapshotState?: (
    messageId: string,
    previewFileId: number,
  ) => WorkspacePlanSnapshotState | undefined;
  subagents?: SubagentTasksState;
  goal?: WorkspaceGoalState;
  /** 会话日程控制器；为空表示当前入口不提供该面板。 */
  schedules?: ConversationScheduleController;
  readOnly: boolean;
  setTab: (
    tab:
      | WorkspacePageKind.Home
      | WorkspacePageKind.Artifacts
      | WorkspacePageKind.Subagents
      | WorkspacePageKind.GoalHistory
      | WorkspacePageKind.Schedules,
  ) => void;
  showSubagents: () => void;
  selectSubagent: (taskId: string) => void;
  selectCollaborationChild: (agentId: string) => void;
  refreshFiles: () => Promise<void>;
  selectFile: (file: WorkspaceFile) => void;
  openArtifact: (artifact: Artifacts, conversationId?: string) => void;
  openNonFileArtifact: (artifact: WorkspaceNonFileArtifact) => void;
  refreshCurrentPreview: () => void;
  /** 当前会话是否存在有效工作区快照并已恢复。 */
  workspaceStateRestored: boolean;
  /** 布局 effect 同步读取，避免与 passive 默认打开 effect 的时序竞争。 */
  workspaceStateRestoredRef: MutableRefObject<boolean>;
};

type WorkspaceControllerProviderProps = {
  children?: ReactNode;
  enabled?: boolean;
  subagents?: SubagentTasksState;
  goal?: WorkspaceGoalState;
  schedules?: ConversationScheduleController;
  /** 日程面板可用性，与控制器是否已加载无关；config 加载中传 unknown。 */
  schedulesAvailability?: "unknown" | "available" | "unavailable";
  /** 活跃计划审批控制面（仅当前会话存在可操作计划时传入）。 */
  planApprovalControls?: WorkspacePlanApprovalControls;
  /** 从当前会话事件流与内存状态解析历史计划快照状态，避免写入 sessionStorage。 */
  resolvePlanSnapshotState?: (
    messageId: string,
    previewFileId: number,
  ) => WorkspacePlanSnapshotState | undefined;
  readOnly?: boolean;
  /** 显式覆盖持久化身份；Web 渠道等没有 AccessProvider 的入口使用。 */
  workspaceStateIdentity?: string;
  /** 聊天入口标识；缺省使用统一默认作用域，避免调用方遗漏。 */
  workspaceStateKey?: string;
  /** auto 默认持久化；off 用于测试、灰度或嵌入式场景。 */
  workspaceStateMode?: "auto" | "off";
};

type WorkspaceRequestFlight = {
  conversationId: string;
  generation: number;
  token: symbol;
  promise: Promise<void>;
};

type WorkspaceListErrorState = {
  conversationId: string;
  error: Error;
};

const WorkspaceControllerContext =
  createContext<WorkspaceControllerValue | null>(null);

/**
 * 工作区共享状态。
 *
 * 会话可用后立即加载工作区；终态事件包含制品时触发一次对账刷新。
 * 消息文件固定到 fileId，工作区文件使用当前路径；终态仅对账列表并更新相同 ID 的非文件制品。
 */
export function WorkspaceControllerProvider({
  children,
  enabled = true,
  subagents,
  goal,
  schedules,
  schedulesAvailability = schedules ? "available" : "unavailable",
  planApprovalControls,
  resolvePlanSnapshotState,
  readOnly = false,
  workspaceStateIdentity,
  workspaceStateKey,
  workspaceStateMode = "auto",
}: WorkspaceControllerProviderProps) {
  const { httpClient } = useAiChatContext();
  const fetchWorkspaceFiles = useWorkspaceFiles({ httpClient });
  const { conversationId, terminalWorkspaceArtifactsEvent } =
    useAiChatContextEvent();
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [nonFileArtifacts, setNonFileArtifacts] = useState<
    WorkspaceNonFileArtifact[]
  >([]);
  const [fileTotal, setFileTotal] = useState(0);
  const [loadedConversationId, setLoadedConversationId] = useState<string>();
  const [listErrorState, setListErrorState] =
    useState<WorkspaceListErrorState>();
  const [selectedState, setSelectedState] = useState<{
    conversationId?: string;
    path?: string;
  }>({});
  const selectedPath =
    selectedState.conversationId === conversationId
      ? selectedState.path
      : undefined;
  const setSelectedPath = useCallback(
    (path?: string) => setSelectedState({ conversationId, path }),
    [conversationId],
  );
  const subagentsAvailability = subagents
    ? subagents.loaded
      ? "available"
      : "unknown"
    : "unavailable";
  const goalAvailability =
    goal && !readOnly ? "available" : "unavailable";
  const {
    tabs,
    activeTabKey,
    restoreTabs,
    openTab,
    activateTab,
    closeTab,
    closeOtherTabs,
    closeTabsToRight,
    updateTabs,
  } = useWorkspaceTabs(
    conversationId,
    subagentsAvailability,
    goalAvailability,
    schedulesAvailability,
  );
  const [panelState, setPanelState] = useState<{
    conversationId?: string;
    open: boolean;
  }>({ conversationId, open: false });
  const workspaceOpen =
    panelState.conversationId === conversationId && panelState.open;
  const openWorkspace = useCallback(
    () => setPanelState({ conversationId, open: true }),
    [conversationId],
  );
  const closeWorkspace = useCallback(
    () => setPanelState({ conversationId, open: false }),
    [conversationId],
  );
  const accessIdentity = useChatUiStateIdentity();
  const resolvedIdentity = workspaceStateIdentity ?? accessIdentity;
  const scope = useChatUiStateScope(resolvedIdentity, workspaceStateKey ?? "chat");
  const targetKey =
    workspaceStateMode !== "off" && scope && conversationId && enabled
      ? `${scope}:${conversationId}`
      : undefined;
  const [readyKey, setReadyKey] = useState<string>();
  const [workspaceStateRestored, setWorkspaceStateRestored] = useState(false);
  const workspaceStateRestoredRef = useRef(false);
  const pendingStateRef = useRef<
    | {
        key: string;
        snapshot: ChatUiStatePayload;
        serialized: string;
      }
    | undefined
  >(undefined);
  const lastWrittenRef = useRef<
    { key: string; serialized: string } | undefined
  >(undefined);
  const hadSnapshotRef = useRef(false);
  const draftStateRef = useRef<ChatUiStatePayload | undefined>(undefined);
  const lastConversationIdRef = useRef<string | undefined>(undefined);
  const stateReady = readyKey === targetKey;

  const flushPending = useMemoizedFn(() => {
    const pending = pendingStateRef.current;
    if (!pending) return;
    pendingStateRef.current = undefined;
    const last = lastWrittenRef.current;
    const unchanged =
      last?.key === pending.key && last.serialized === pending.serialized;
    const pristineWithoutRecord =
      !hasChatUiStateByKey(pending.key) &&
      isPristineChatUiState(pending.snapshot);
    if (unchanged || pristineWithoutRecord) return;
    writeChatUiStateByKey(pending.key, pending.snapshot);
    lastWrittenRef.current = {
      key: pending.key,
      serialized: pending.serialized,
    };
  });

  useIsomorphicLayoutEffect(() => {
    if (!targetKey || !scope || !conversationId) {
      lastConversationIdRef.current = conversationId;
      workspaceStateRestoredRef.current = false;
      setWorkspaceStateRestored(false);
      setPanelState({ conversationId, open: false });
      setSelectedState({ conversationId });
      return;
    }

    flushPending();
    const snapshot = readChatUiState(scope, conversationId);
    hadSnapshotRef.current = Boolean(snapshot);
    workspaceStateRestoredRef.current = false;
    setWorkspaceStateRestored(false);

    const restored = snapshot;
    if (restored) {
      restoreTabs(restored.workspace.tabsState);
      setPanelState({
        conversationId,
        open: restored.workspace.open,
      });
      setSelectedState({
        conversationId,
        path: restored.workspace.selectedPath,
      });
      lastWrittenRef.current = {
        key: targetKey,
        serialized: serializeForCompare(restored),
      };
      workspaceStateRestoredRef.current = true;
      setWorkspaceStateRestored(true);
    } else {
      const draft = draftStateRef.current;
      const canAdoptDraft =
        lastConversationIdRef.current === undefined &&
        draft !== undefined &&
        !isPristineChatUiState(draft);
      if (canAdoptDraft) {
        // 新会话创建前用户已经打开了工作区：把草稿现场迁移到新会话。
        restoreTabs(draft.workspace.tabsState);
        setPanelState({
          conversationId,
          open: draft.workspace.open,
        });
        setSelectedState({
          conversationId,
          path: draft.workspace.selectedPath,
        });
        workspaceStateRestoredRef.current = true;
        setWorkspaceStateRestored(true);
      } else {
        setPanelState({ conversationId, open: false });
        setSelectedState({ conversationId });
      }
      draftStateRef.current = undefined;
    }
    lastConversationIdRef.current = conversationId;
    setReadyKey(targetKey);
  }, [
    conversationId,
    flushPending,
    restoreTabs,
    scope,
    targetKey,
  ]);

  useIsomorphicLayoutEffect(() => {
    if (targetKey) {
      draftStateRef.current = undefined;
      return;
    }
    draftStateRef.current = createChatUiStatePayload({
      open: workspaceOpen,
      tabsState: { tabs, activeTabKey },
      selectedPath,
    });
  }, [activeTabKey, selectedPath, tabs, targetKey, workspaceOpen]);

  useIsomorphicLayoutEffect(() => {
    if (!stateReady || !targetKey) return;
    const snapshot = createChatUiStatePayload({
      open: workspaceOpen,
      tabsState: { tabs, activeTabKey },
      selectedPath,
    });
    pendingStateRef.current = {
      key: targetKey,
      snapshot,
      serialized: serializeForCompare(snapshot),
    };
  }, [
    activeTabKey,
    selectedPath,
    stateReady,
    tabs,
    targetKey,
    workspaceOpen,
  ]);

  useEffect(
    () => () => {
      flushPending();
    },
    [flushPending],
  );

  useEffect(() => {
    if (!stateReady || !targetKey || !scope || !conversationId) return;
    const next = createChatUiStatePayload({
      open: workspaceOpen,
      tabsState: { tabs, activeTabKey },
      selectedPath,
    });
    const serialized = serializeForCompare(next);
    if (
      lastWrittenRef.current?.key === targetKey &&
      lastWrittenRef.current.serialized === serialized
    ) {
      return;
    }
    if (!hadSnapshotRef.current && isPristineChatUiState(next)) return;
    writeChatUiState(scope, conversationId, next);
    lastWrittenRef.current = { key: targetKey, serialized };
  }, [
    activeTabKey,
    conversationId,
    scope,
    selectedPath,
    stateReady,
    tabs,
    targetKey,
    workspaceOpen,
  ]);
  const generationRef = useRef(0);
  const flightRef = useRef<WorkspaceRequestFlight | undefined>(undefined);
  const trailingRefreshRef = useRef(false);
  const refreshFilesRef = useRef<() => Promise<void>>(async () => undefined);
  const terminalKeysRef = useRef(new Set<string>());
  const activeContextRef = useRef({ conversationId, enabled });
  activeContextRef.current = { conversationId, enabled };

  const {
    loading: requestLoading,
    runAsync: runWorkspaceRequest,
    cancel: cancelWorkspaceRequest,
  } = useApiRequest(
    (targetConversationId: string) =>
      fetchWorkspaceFiles(targetConversationId, { current: 0, size: 100 }),
    {
      manual: true,
      disableErrorNotification: true,
    },
  );
  const listLoaded =
    Boolean(conversationId) && loadedConversationId === conversationId;
  const listError =
    listErrorState && listErrorState.conversationId === conversationId
      ? listErrorState.error
      : undefined;
  const visibleFiles = listLoaded ? files : [];
  const visibleNonFileArtifacts = listLoaded ? nonFileArtifacts : [];
  const listLoading =
    requestLoading ||
    (enabled && Boolean(conversationId) && !listLoaded && !listError);

  const updateTabsRef = useRef(updateTabs);
  updateTabsRef.current = updateTabs;

  const refreshFiles = useCallback((): Promise<void> => {
    const activeContext = activeContextRef.current;
    if (!activeContext.enabled || !activeContext.conversationId) {
      return Promise.resolve();
    }

    const targetConversationId = activeContext.conversationId;
    const generation = generationRef.current;
    const currentFlight = flightRef.current;
    if (
      currentFlight &&
      currentFlight.conversationId === targetConversationId &&
      currentFlight.generation === generation
    ) {
      return currentFlight.promise;
    }

    setListErrorState(undefined);
    const requestToken = Symbol("workspace-request");

    const requestPromise = (async () => {
      try {
        const response = await runWorkspaceRequest(targetConversationId);
        if (
          generation !== generationRef.current ||
          activeContextRef.current.conversationId !== targetConversationId ||
          !activeContextRef.current.enabled
        ) {
          return;
        }

        setFiles(response.fileArtifacts.records);
        setFileTotal(response.fileArtifacts.page.total);
        setNonFileArtifacts(response.nonFileArtifacts);
        updateTabsRef.current((current) =>
          updateWorkspaceNonFilePages(current, response.nonFileArtifacts),
        );
        setLoadedConversationId(targetConversationId);
        setListErrorState(undefined);
      } catch (error) {
        if (
          generation !== generationRef.current ||
          activeContextRef.current.conversationId !== targetConversationId ||
          !activeContextRef.current.enabled ||
          isRequestCanceledError(error)
        ) {
          return;
        }

        // 保留最后一次成功数据；只有尚无历史数据时，列表区域才展示此错误。
        setListErrorState({
          conversationId: targetConversationId,
          error:
            error instanceof Error
              ? error
              : new Error("Workspace request failed"),
        });
      } finally {
        // 只处理当前这次请求的收尾；已被更新的请求接管时直接跳过。
        // 不能在 finally 里 return，否则会吞掉上面的 return / 异常。
        if (flightRef.current?.token === requestToken) {
          flightRef.current = undefined;
          if (
            trailingRefreshRef.current &&
            generation === generationRef.current &&
            activeContextRef.current.conversationId === targetConversationId &&
            activeContextRef.current.enabled
          ) {
            trailingRefreshRef.current = false;
            void refreshFilesRef.current();
          }
        }
      }
    })();

    flightRef.current = {
      conversationId: targetConversationId,
      generation,
      token: requestToken,
      promise: requestPromise,
    };
    return requestPromise;
  }, [runWorkspaceRequest]);

  refreshFilesRef.current = refreshFiles;

  useEffect(() => {
    generationRef.current += 1;
    cancelWorkspaceRequest();
    flightRef.current = undefined;
    trailingRefreshRef.current = false;
    terminalKeysRef.current.clear();
    setFiles([]);
    setNonFileArtifacts([]);
    setFileTotal(0);
    setLoadedConversationId(undefined);
    setListErrorState(undefined);

    let effectActive = true;
    if (enabled && conversationId) {
      // Strict Mode 会先清理再重新执行 effect。延后一拍可取消首次调度，
      // 避免真实 useApiRequest 在中间清理时取消请求后永久停在首次加载态。
      void Promise.resolve().then(() => {
        if (effectActive) void refreshFilesRef.current();
      });
    }

    return () => {
      effectActive = false;
      generationRef.current += 1;
      flightRef.current = undefined;
      trailingRefreshRef.current = false;
    };
  }, [cancelWorkspaceRequest, conversationId, enabled]);

  const setTab: WorkspaceControllerValue["setTab"] = (kind) => {
    if (
      (kind === WorkspacePageKind.Subagents && !subagents) ||
      (kind === WorkspacePageKind.GoalHistory && (!goal || readOnly)) ||
      (kind === WorkspacePageKind.Schedules && !schedules)
    )
      return;
    openTab({ key: kind, kind });
  };
  const showHome = () => activateTab(WorkspacePageKind.Home);
  const showSubagents = () => setTab(WorkspacePageKind.Subagents);
  const selectSubagent = (taskId: string) => {
    if (!subagents?.tasks.some((task) => task.taskId === taskId)) return;
    openTab({
      key: `subagent:${taskId}`,
      kind: WorkspacePageKind.SubagentDetail,
      taskId,
    });
    openWorkspace();
  };
  const selectCollaborationChild = (agentId: string) => {
    if (
      !subagents?.collaborationChildren.some(
        (child) => child.agentId === agentId,
      )
    )
      return;
    openTab({
      key: `collaboration:${agentId}`,
      kind: WorkspacePageKind.CollaborationDetail,
      agentId,
    });
    openWorkspace();
  };
  const openFilePreview = (file: WorkspaceFilePreviewInput) => {
    const sourceConversationId = file.conversationId ?? conversationId;
    if (
      !sourceConversationId ||
      (file.fileId !== undefined
        ? !Number.isSafeInteger(file.fileId) || file.fileId <= 0
        : !file.relativePath?.trim())
    )
      return;
    openTab({
      key: file.fileId !== undefined ? `file:${sourceConversationId}:${file.fileId}` : `workspace-path:${sourceConversationId}:${file.relativePath}`,
      kind: WorkspacePageKind.File,
      file: { ...file, conversationId: sourceConversationId },
      refreshToken: 0,
    });
    openWorkspace();
  };
  const openPlanPreview = (plan: WorkspacePlanPreviewInput) => {
    if (!enabled) return;
    const sourceConversationId = plan.conversationId ?? conversationId;
    if (
      !sourceConversationId ||
      !plan.messageId ||
      !Number.isSafeInteger(plan.previewFileId) ||
      plan.previewFileId <= 0
    )
      return;
    openTab({
      key: `plan:${plan.messageId}:${plan.previewFileId}`,
      kind: WorkspacePageKind.PlanPreview,
      plan: { ...plan, conversationId: sourceConversationId },
    });
    openWorkspace();
  };
  const selectFile: WorkspaceControllerValue["selectFile"] = (file) => {
    setSelectedPath(file.relativePath);
    openFilePreview({
      fileName: file.fileName,
      relativePath: file.relativePath,
      mimeType: file.mimeType ?? undefined,
    });
  };
  const openArtifact = (artifact: Artifacts, sourceConversationId?: string) => {
    openFilePreview({ ...artifact, conversationId: sourceConversationId });
  };
  const openNonFileArtifact = (artifact: WorkspaceNonFileArtifact) => {
    if (!getWorkspaceNonFileArtifactPreviewUrl(artifact)) return;
    openTab({
      key: `non-file:${artifact.kind}:${artifact.artifactId}`,
      kind: WorkspacePageKind.NonFileArtifact,
      artifact,
      refreshToken: 0,
    });
    openWorkspace();
  };
  const refreshCurrentPreview = () =>
    updateTabs((current) => ({
      ...current,
      tabs: current.tabs.map((page) =>
        page.key === current.activeTabKey &&
        (page.kind === WorkspacePageKind.File ||
          page.kind === WorkspacePageKind.NonFileArtifact)
          ? { ...page, refreshToken: page.refreshToken + 1 }
          : page,
      ),
    }));

  terminalWorkspaceArtifactsEvent.useSubscription((event) => {
    if (event.conversationId !== conversationId) return;

    const terminalKey = [
      event.conversationId,
      event.messageId,
      event.terminalType,
      event.artifacts.map((artifact) => artifact.fileId).join(","),
      event.nonFileArtifacts
        .map((artifact) => `${artifact.artifactId}@${artifact.lastUpdateTime}`)
        .join(","),
    ].join(":");
    if (terminalKeysRef.current.has(terminalKey)) return;
    terminalKeysRef.current.add(terminalKey);

    if (event.artifacts.length > 0 || event.nonFileArtifacts.length > 0) {
      const currentFlight = flightRef.current;
      if (
        currentFlight &&
        currentFlight.conversationId === event.conversationId &&
        currentFlight.generation === generationRef.current
      ) {
        trailingRefreshRef.current = true;
      } else {
        void refreshFilesRef.current();
      }
    }

    updateTabs((current) =>
      updateWorkspaceNonFilePages(current, event.nonFileArtifacts),
    );
  });

  const value: WorkspaceControllerValue = {
    enabled,
    files: visibleFiles,
    nonFileArtifacts: visibleNonFileArtifacts,
    itemCount: listLoaded ? fileTotal + nonFileArtifacts.length : 0,
    listLoading,
    listLoaded,
    listError,
    selectedPath,
    tabs,
    activeTabKey,
    workspaceOpen,
    openWorkspace,
    closeWorkspace,
    openFilePreview,
    openPlanPreview,
    planApprovalControls: readOnly ? undefined : planApprovalControls,
    resolvePlanSnapshotState,
    activateTab,
    closeTab,
    closeOtherTabs,
    closeTabsToRight,
    showHome,
    refreshFiles,
    subagents,
    goal: readOnly ? undefined : goal,
    schedules: readOnly ? undefined : schedules,
    readOnly,
    setTab,
    showSubagents,
    selectSubagent,
    selectCollaborationChild,
    selectFile,
    openArtifact,
    openNonFileArtifact,
    refreshCurrentPreview,
    workspaceStateRestored,
    workspaceStateRestoredRef,
  };

  return (
    <WorkspaceControllerContext.Provider value={value}>
      {children}
    </WorkspaceControllerContext.Provider>
  );
}

/** 获取可选的工作区状态，供可脱离 AgentsChat 单独使用的消息组件回退为 Sheet。 */
export function useOptionalWorkspaceController(): WorkspaceControllerValue | null {
  return useContext(WorkspaceControllerContext);
}

export function useWorkspaceController(): WorkspaceControllerValue {
  const value = useOptionalWorkspaceController();
  if (!value) {
    throw new Error(
      "useWorkspaceController must be used inside a WorkspaceControllerProvider",
    );
  }
  return value;
}
