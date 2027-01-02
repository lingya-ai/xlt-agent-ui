"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** 下一条消息的输入模式；三种模式互斥，同一时刻只能是其中一个。 */
export enum ChatInputMode {
  NORMAL = "NORMAL",
  PLAN = "PLAN",
  GOAL = "GOAL",
}

/**
 * 统一管理普通、计划和目标三种输入模式（三态提交 + 待追平保持）。
 *
 * - 未触碰模式开关且无待追平计划变更时，输入框始终跟随 `serverPlanMode`（包括打字期间），
 *   提交 `planModeIntent = null`，由服务端按投影计划态延续；
 * - 用户显式开关计划，或在计划态会话中提交目标模式（隐含退出计划）后，保持待追平计划态
 *   `pendingPlanMode`，防止服务端落盘与 `/config` 刷新前被旧 `serverPlanMode` 回写，
 *   且期间直连追发继续携带显式布尔值；
 * - 目标模式单轮消费：接纳后输入框回到普通显示（不回弹到计划态）；请求期间用户改选则保留改选。
 */
export function useChatInputMode(
  conversationId: string | undefined,
  serverPlanMode: boolean | undefined,
) {
  const [mode, setMode] = useState(
    serverPlanMode ? ChatInputMode.PLAN : ChatInputMode.NORMAL,
  );
  const [dirty, setDirty] = useState(false);
  const [pendingPlanMode, setPendingPlanMode] = useState<boolean | null>(null);
  const dirtyRef = useRef(false);
  const pendingPlanModeRef = useRef<boolean | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const selectionRevision = useRef(0);
  const previous = useRef({ conversationId, serverPlanMode });

  useEffect(() => {
    const old = previous.current;
    previous.current = { conversationId, serverPlanMode };

    if (old.conversationId !== conversationId) {
      // 首条消息接纳后分配 ID，保留刚提交的选择与待追平状态；真正切换或重启会话才重置。
      if (old.conversationId !== undefined || conversationId === undefined) {
        dirtyRef.current = false;
        pendingPlanModeRef.current = null;
        setDirty(false);
        setPendingPlanMode(null);
        setMode(serverPlanMode ? ChatInputMode.PLAN : ChatInputMode.NORMAL);
      }
      return;
    }

    if (serverPlanMode === undefined) return;

    // 服务端配置已追平刚刚提交的显式计划变更：释放待追平锁，恢复跟随服务端状态。
    if (
      pendingPlanModeRef.current !== null &&
      serverPlanMode === pendingPlanModeRef.current
    ) {
      pendingPlanModeRef.current = null;
      setPendingPlanMode(null);
      if (!dirtyRef.current) {
        setMode(serverPlanMode ? ChatInputMode.PLAN : ChatInputMode.NORMAL);
      }
      return;
    }

    // 仅在未触碰且无待追平计划变更时，始终跟随服务端会话计划态（删除旧 hasDraft 守卫）。
    if (
      serverPlanMode !== old.serverPlanMode &&
      !dirtyRef.current &&
      pendingPlanModeRef.current === null
    ) {
      setMode(serverPlanMode ? ChatInputMode.PLAN : ChatInputMode.NORMAL);
    }
  }, [conversationId, serverPlanMode]);

  const selectMode = useCallback((nextMode: ChatInputMode) => {
    selectionRevision.current += 1;
    dirtyRef.current = true;
    pendingPlanModeRef.current = null;
    setDirty(true);
    setPendingPlanMode(null);
    setMode(nextMode);
  }, []);

  /** 因单轮技能要求先规划而退出冲突的 GOAL 模式；返回是否实际发生了退出（供调用方提示一次）。 */
  const clearGoalModeIfActive = useCallback((): boolean => {
    if (modeRef.current !== ChatInputMode.GOAL) return false;
    dirtyRef.current = false;
    setDirty(false);
    const baselinePlan =
      pendingPlanModeRef.current !== null
        ? pendingPlanModeRef.current
        : Boolean(serverPlanMode);
    setMode(baselinePlan ? ChatInputMode.PLAN : ChatInputMode.NORMAL);
    return true;
  }, [serverPlanMode]);

  /**
   * 释放待追平计划态锁（如该回合完成并已刷新配置，或排队消息被取消时调用）。
   */
  const clearPendingPlanMode = useCallback(() => {
    if (pendingPlanModeRef.current === null) return;
    pendingPlanModeRef.current = null;
    setPendingPlanMode(null);
    if (!dirtyRef.current && serverPlanMode !== undefined) {
      setMode(serverPlanMode ? ChatInputMode.PLAN : ChatInputMode.NORMAL);
    }
  }, [serverPlanMode]);

  /**
   * 同步外部已提交生效的计划模式（如断线计划审批卡片一键批准/退回修改），
   * 清除输入框未消费的 dirty 锁并以待追平态锁定目标模式，防止被旧 `/config` 回写。
   */
  const syncExternalPlanMode = useCallback((nextPlanMode: boolean) => {
    selectionRevision.current += 1;
    dirtyRef.current = false;
    pendingPlanModeRef.current = nextPlanMode;
    setDirty(false);
    setPendingPlanMode(nextPlanMode);
    setMode(nextPlanMode ? ChatInputMode.PLAN : ChatInputMode.NORMAL);
  }, []);

  /** 捕获当前提交快照的修订号，配合 `markSubmitted(revision)` 判断在途期间是否改选。 */
  const captureSubmissionRevision = useCallback(
    () => selectionRevision.current,
    [],
  );

  const markSubmitted = useCallback(
    (submittedRevision?: number) => {
      const changedInFlight =
        submittedRevision !== undefined &&
        selectionRevision.current !== submittedRevision;
      if (changedInFlight) {
        // 请求在途期间用户再次切换属于下一条草稿，保持用户新选择。
        return;
      }

      const currentMode = modeRef.current;
      const wasDirty = dirtyRef.current;
      const currentServerPlan = Boolean(serverPlanMode);

      if (currentMode === ChatInputMode.GOAL) {
        // 目标模式单轮消费：回到普通显示（不回到计划态）；若原会话处于计划态，锁定待追平 false 防回弹。
        dirtyRef.current = false;
        setDirty(false);
        setMode(ChatInputMode.NORMAL);
        if (currentServerPlan) {
          pendingPlanModeRef.current = false;
          setPendingPlanMode(false);
        } else {
          pendingPlanModeRef.current = null;
          setPendingPlanMode(null);
        }
        return;
      }

      dirtyRef.current = false;
      setDirty(false);

      if (wasDirty) {
        const submittedPlan = currentMode === ChatInputMode.PLAN;
        if (submittedPlan !== currentServerPlan) {
          pendingPlanModeRef.current = submittedPlan;
          setPendingPlanMode(submittedPlan);
        } else {
          pendingPlanModeRef.current = null;
          setPendingPlanMode(null);
        }
      }
    },
    [serverPlanMode],
  );

  const planMode = mode === ChatInputMode.PLAN;
  const goalMode = mode === ChatInputMode.GOAL;
  const planModeIntent: boolean | null =
    goalMode
      ? null
      : dirty
        ? planMode
        : pendingPlanMode !== null
          ? pendingPlanMode
          : null;

  return {
    mode,
    planMode,
    goalMode,
    /** 待服务端配置追平的显式计划变更态（无待追平时为 `null`）。 */
    pendingPlanMode,
    /** 提交给后端的三态计划意图：未触碰且无待追平锁时为 `null`。 */
    planModeIntent,
    selectMode,
    clearGoalModeIfActive,
    clearPendingPlanMode,
    syncExternalPlanMode,
    captureSubmissionRevision,
    markSubmitted,
  };
}
