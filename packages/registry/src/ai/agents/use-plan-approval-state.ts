"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  PlanApprovalHandlerResult,
  PlanApprovalMessageParams,
  PlanApprovalOutput,
} from "../hooks/use-chat/use-hitl";

export type PlanApprovalDecisionKind = "approved" | "rejected";

/** 当前页面会话内缓存的本地计划审批决策，免疫虚拟列表卸载；刷新后由后端事件流提供真相。 */
export interface PlanApprovalDecisionRecord {
  decision: PlanApprovalDecisionKind;
  feedback?: string;
}

export interface PlanApprovalStateView {
  /** 判断某条消息是否正处于审批提交中（按 messageId 维度互斥）。 */
  isSubmitting: (messageId: string) => boolean;
  /** 读取指定计划卡片的本地审批决策摘要（按 messageId + toolId 复合键隔离）。 */
  getDecision: (
    messageId: string,
    toolId?: string,
  ) => PlanApprovalDecisionRecord | undefined;
}

export interface PlanApprovalStateController extends PlanApprovalStateView {
  /** 在 messageId 互斥锁保护下执行审批提交；成功写入内存决策摘要，失败自动释放锁。 */
  submit: (
    params: PlanApprovalMessageParams,
    executor: () => PlanApprovalHandlerResult,
  ) => Promise<PlanApprovalOutput>;
  /** 当外部状态检测到审批已退出待处理时，兜底清理残留提交锁。 */
  releaseSubmitting: (messageId: string) => void;
}

const DEFAULT_TOOL_KEY = "__default__";

export function buildPlanApprovalDecisionKey(
  messageId: string,
  toolId?: string,
): string {
  return `${messageId}:${toolId ?? DEFAULT_TOOL_KEY}`;
}

interface PlanApprovalStore {
  scope: string;
  submittingMessageIds: ReadonlySet<string>;
  decisions: ReadonlyMap<string, PlanApprovalDecisionRecord>;
}

/**
 * 会话级计划审批状态托管（纯内存，不写入浏览器存储）。
 *
 * - 提交互斥锁按 `messageId` 控制：卡片内按钮与底部审批贴片共享同一把锁，防并发重复提交。
 * - 决策摘要按 `${messageId}:${toolId}` 复合键暂存在当前内存会话中，用于提交后即时回显与免疫虚拟滚动卸载；
 *   页面刷新或历史回放统一以后端事件流中的 `planApproval` 扩展字段为准。
 * - 切换会话立即重置，不跨会话串态。
 */
export function usePlanApprovalState(
  conversationId: string | undefined,
): PlanApprovalStateController {
  const scope = conversationId ?? "__local__";
  const activeScopeRef = useRef(scope);
  const submittingSetRef = useRef<Set<string>>(new Set());

  const [store, setStore] = useState<PlanApprovalStore>(() => ({
    scope,
    submittingMessageIds: new Set(),
    decisions: new Map(),
  }));

  useEffect(() => {
    activeScopeRef.current = scope;
    submittingSetRef.current = new Set();
    setStore((previous) =>
      previous.scope === scope
        ? previous
        : {
            scope,
            submittingMessageIds: new Set(),
            decisions: new Map(),
          },
    );
  }, [scope]);

  const releaseSubmitting = useCallback((messageId: string) => {
    if (!submittingSetRef.current.has(messageId)) return;
    submittingSetRef.current.delete(messageId);
    setStore((previous) => {
      if (!previous.submittingMessageIds.has(messageId)) return previous;
      const nextSubmitting = new Set(previous.submittingMessageIds);
      nextSubmitting.delete(messageId);
      return { ...previous, submittingMessageIds: nextSubmitting };
    });
  }, []);

  const submit = useCallback(
    async (
      params: PlanApprovalMessageParams,
      executor: () => PlanApprovalHandlerResult,
    ): Promise<PlanApprovalOutput> => {
      const { messageId, toolId, approved, feedback } = params;
      if (submittingSetRef.current.has(messageId)) {
        return { success: false };
      }

      const submitScope = activeScopeRef.current;
      submittingSetRef.current.add(messageId);
      setStore((previous) => {
        const nextSubmitting = new Set(previous.submittingMessageIds);
        nextSubmitting.add(messageId);
        return { ...previous, submittingMessageIds: nextSubmitting };
      });

      try {
        const rawResult = await Promise.resolve(executor());
        // 兼容外部传入返回 void 的自定义 onPlanApproval 回调。
        const normalized: PlanApprovalOutput =
          rawResult === undefined ? { success: true } : rawResult;

        if (activeScopeRef.current !== submitScope) {
          return normalized;
        }

        if (normalized.success) {
          const trimmedFeedback = feedback?.trim() || undefined;
          const record: PlanApprovalDecisionRecord = {
            decision: approved ? "approved" : "rejected",
            feedback: trimmedFeedback,
          };
          const key = buildPlanApprovalDecisionKey(messageId, toolId);
          setStore((previous) => {
            if (previous.scope !== submitScope) return previous;
            const nextDecisions = new Map(previous.decisions);
            nextDecisions.set(key, record);
            return { ...previous, decisions: nextDecisions };
          });
        }

        return normalized;
      } finally {
        if (activeScopeRef.current === submitScope) {
          releaseSubmitting(messageId);
        }
      }
    },
    [releaseSubmitting],
  );

  const isSubmitting = useCallback(
    (messageId: string) =>
      store.scope === scope && store.submittingMessageIds.has(messageId),
    [scope, store.scope, store.submittingMessageIds],
  );

  const getDecision = useCallback(
    (messageId: string, toolId?: string) => {
      if (store.scope !== scope) return undefined;
      return store.decisions.get(
        buildPlanApprovalDecisionKey(messageId, toolId),
      );
    },
    [scope, store.decisions, store.scope],
  );

  return useMemo(
    () => ({
      isSubmitting,
      getDecision,
      submit,
      releaseSubmitting,
    }),
    [getDecision, isSubmitting, releaseSubmitting, submit],
  );
}
