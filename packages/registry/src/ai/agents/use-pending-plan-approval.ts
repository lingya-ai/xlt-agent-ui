"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useAiChatRequestSignal } from "./context";
import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";
import { useApiRequest } from "../../api/hooks/use-api-request";
import type { ChatItem } from "../hooks/use-chat/types";
import {
  ConversationMessageStatus,
  isTerminalMessageStatus,
} from "../hooks/use-chat/conversation-message";
import {
  AiChatEventTypeEnum,
  ToolCallStatusEnum,
} from "../hooks/use-chat/schema";
import { buildToolSegmentProjection } from "./tool-presentation-projection";
import type { PlanApprovalStateView } from "./use-plan-approval-state";
import type { WorkspacePlanSnapshotState } from "./workspace-controller";

export interface PendingPlanApprovalTarget {
  messageId: string;
  toolId: string;
  previewFileId: number;
  serverNow: Date | string;
  approvalTimeoutAt: Date | string;
}

export interface PendingPlanApprovalInfo {
  pending: boolean;
  messageId?: string;
  toolId?: string;
  previewFileId?: number;
  serverNow?: Date | string;
  approvalTimeoutAt?: Date | string;
  /** 立即向服务端复核当前待审批计划状态（用于 409 自愈，不等 1s 轮询周期）。 */
  refresh?: () => void;
}

export interface RecoverablePlanApprovalTarget {
  messageId: string;
  toolId: string;
  previewFileId: number;
  reason: "interrupted" | "timeout";
}

export interface ResolvedPlanToolTarget {
  toolId: string;
  previewFileId: number;
}

/**
 * 判断一条聊天消息是否已进入终态（含 ERROR、INTERRUPTED、COMPLETED、CANCELLED 或已落盘终态事件）。
 */
export function isChatItemTerminated(
  item: Pick<ChatItem, "status" | "assistant">,
): boolean {
  if (item.status !== undefined && isTerminalMessageStatus(item.status)) {
    return true;
  }
  return item.assistant.some(
    (event) =>
      !("rawJson" in event) &&
      (event.type === AiChatEventTypeEnum.ManualInterrupt ||
        event.type === AiChatEventTypeEnum.Error ||
        event.type === AiChatEventTypeEnum.End),
  );
}

/** 仅检查活跃消息中的待审批计划，返回定位、提交与倒计时所需的完整上下文。 */
export function findPendingPlanApprovalTarget(
  chatList: readonly ChatItem[],
): PendingPlanApprovalTarget | undefined {
  for (let index = chatList.length - 1; index >= 0; index -= 1) {
    const item = chatList[index];
    if (
      !item ||
      (!item.loading && item.status !== ConversationMessageStatus.PENDING)
    ) {
      continue;
    }
    const projection = buildToolSegmentProjection(item.assistant);
    if (!projection.hasPendingPlanApproval) continue;
    const pendingTool = [...projection.tools]
      .reverse()
      .find(
        (tool) => tool.attention.awaitingPlanApproval && tool.derived.planApproval,
      );
    if (!pendingTool?.derived.planApproval) continue;
    return {
      messageId: item.id,
      toolId: pendingTool.toolId,
      previewFileId: pendingTool.derived.planApproval.previewFileId,
      serverNow: pendingTool.derived.planApproval.serverNow,
      approvalTimeoutAt: pendingTool.derived.planApproval.approvalTimeoutAt,
    };
  }
  return undefined;
}

/** 仅检查活跃消息中的审批，不让历史终态消息影响输入框。 */
export function findPendingPlanApprovalMessage(
  chatList: readonly ChatItem[],
): string | undefined {
  return findPendingPlanApprovalTarget(chatList)?.messageId;
}

/**
 * 从会话消息列表中解析可用于断线/超时继续处理的最新未决计划目标。
 *
 * 严格限定仅命中会话末尾已加载消息的最新版（`isLatest`）且尚无决策结果的计划卡片，
 * 避免对已被后续新消息覆盖的历史旧计划开放续接。
 */
export function findRecoverablePlanApprovalTarget(
  chatList: readonly ChatItem[],
  planApprovalState?: PlanApprovalStateView,
): RecoverablePlanApprovalTarget | undefined {
  const lastItem = chatList[chatList.length - 1];
  if (!lastItem || !lastItem.loaded) return undefined;
  const projection = buildToolSegmentProjection(lastItem.assistant);
  const latestPlanTool = [...projection.tools]
    .reverse()
    .find((tool) => Boolean(tool.derived.planApproval));
  if (!latestPlanTool?.derived.planApproval) return undefined;
  if (latestPlanTool.planApprovalMeta?.isLatest === false) return undefined;

  const hasDecision = Boolean(
    latestPlanTool.derived.planApproval.decision ||
      latestPlanTool.derived.state === ToolCallStatusEnum.ApprovalResponded ||
      latestPlanTool.derived.state === ToolCallStatusEnum.ApprovalDenied ||
      latestPlanTool.derived.state === ToolCallStatusEnum.Success ||
      latestPlanTool.derived.state === ToolCallStatusEnum.Blocked ||
      planApprovalState?.getDecision(lastItem.id, latestPlanTool.toolId),
  );
  if (hasDecision) return undefined;

  const isTimeout =
    latestPlanTool.derived.state === ToolCallStatusEnum.Timeout;
  const isInterrupted =
    latestPlanTool.derived.state === ToolCallStatusEnum.Interrupted ||
    (latestPlanTool.derived.state === ToolCallStatusEnum.AwaitingApproval &&
      isChatItemTerminated(lastItem));
  if (!isTimeout && !isInterrupted) return undefined;

  return {
    messageId: lastItem.id,
    toolId: latestPlanTool.toolId,
    previewFileId: latestPlanTool.derived.planApproval.previewFileId,
    reason: isTimeout ? "timeout" : "interrupted",
  };
}

/**
 * 按消息 ID（及可选 toolId）从当前会话消息事件投影中反查计划工具标识与快照 ID。
 *
 * 用于在线审批返回 `requiresContinuation = true` 时（例如从仅持 messageId 的底部贴片触发），
 * 补齐发起断线续接请求所需的 `toolId` 与 `previewFileId`。
 */
export function findPlanToolTargetByMessage(
  chatList: readonly ChatItem[],
  messageId: string,
  toolId?: string,
): ResolvedPlanToolTarget | undefined {
  const item = chatList.find((entry) => entry.id === messageId);
  if (!item || !item.loaded) return undefined;
  const projection = buildToolSegmentProjection(item.assistant);
  const candidates = projection.tools.filter((tool) =>
    Boolean(tool.derived.planApproval),
  );
  const matched = toolId
    ? [...candidates].reverse().find((tool) => tool.toolId === toolId)
    : candidates[candidates.length - 1];
  if (!matched?.derived.planApproval) return undefined;
  return {
    toolId: matched.toolId,
    previewFileId: matched.derived.planApproval.previewFileId,
  };
}

/**
 * 从会话消息事件流与内存审批状态实时推导指定计划快照的状态。
 *
 * - 历史懒加载尚未完成（`!item.loaded`）时返回 `undefined`，让面板回退为中性只读态；
 * - 消息已进入终态且工具仍停留在未决 `AwaitingApproval` 时，自动收敛为 `Interrupted`；
 * - 避免将审批终态持久化到 `sessionStorage`，确保刷新与重放始终以后端事件流为唯一事实源。
 */
export function resolvePlanSnapshotStateFromChatList(
  chatList: readonly ChatItem[],
  messageId: string,
  previewFileId: number,
  planApprovalState?: PlanApprovalStateView,
): WorkspacePlanSnapshotState | undefined {
  const item = chatList.find((entry) => entry.id === messageId);
  if (!item || !item.loaded) return undefined;
  const projection = buildToolSegmentProjection(item.assistant);
  const matchedTool = [...projection.tools]
    .reverse()
    .find(
      (tool) => tool.derived.planApproval?.previewFileId === previewFileId,
    );
  if (!matchedTool) return undefined;
  const localDecision = planApprovalState?.getDecision(
    messageId,
    matchedTool.toolId,
  );
  const serverDecision = matchedTool.derived.planApproval?.decision
    ? {
        decision: matchedTool.derived.planApproval.decision,
        feedback: matchedTool.derived.planApproval.feedback,
      }
    : undefined;
  const resolvedDecision = localDecision ?? serverDecision;
  const resolvedStatus =
    !resolvedDecision &&
    matchedTool.derived.state === ToolCallStatusEnum.AwaitingApproval &&
    isChatItemTerminated(item)
      ? ToolCallStatusEnum.Interrupted
      : matchedTool.derived.state;
  return {
    status: resolvedStatus as ToolCallStatusEnum,
    decision: resolvedDecision,
  };
}

/** 用服务端等待状态复核工具投影，重连后的旧 AwaitingApproval 事件不能长期锁定审批态。 */
export function usePendingPlanApproval({
  httpClient,
  conversationId,
  chatList,
  enabled,
}: {
  httpClient: AgentsClient;
  conversationId?: string;
  chatList: readonly ChatItem[];
  enabled: boolean;
}): PendingPlanApprovalInfo {
  const signal = useAiChatRequestSignal(httpClient);
  const target = useMemo(
    () => (enabled ? findPendingPlanApprovalTarget(chatList) : undefined),
    [chatList, enabled],
  );
  const messageId = target?.messageId;
  const requestStatus = useCallback(
    async (cid: string, mid: string) => ({
      conversationId: cid,
      messageId: mid,
      ...(await httpClient.interactions.getMessagePlanStatus(cid, mid, {signal})),
    }),
    [httpClient, signal],
  );
  const { data, run, cancel } = useApiRequest(requestStatus, {
    manual: true,
    pollingInterval: 1000,
    disableErrorNotification: true,
  });
  useEffect(() => {
    if (conversationId && messageId) run(conversationId, messageId);
    else cancel();
    return cancel;
  }, [cancel, conversationId, messageId, run]);

  const pending = Boolean(
    target &&
      data?.conversationId === conversationId &&
      data?.messageId === target.messageId &&
      data?.pending,
  );

  const refresh = useCallback(() => {
    if (conversationId && messageId) {
      run(conversationId, messageId);
    }
  }, [conversationId, messageId, run]);

  return useMemo<PendingPlanApprovalInfo>(
    () =>
      pending && target
        ? {
            pending: true,
            messageId: target.messageId,
            toolId: target.toolId,
            previewFileId: target.previewFileId,
            serverNow: target.serverNow,
            approvalTimeoutAt: target.approvalTimeoutAt,
            refresh,
          }
        : { pending: false, refresh },
    [pending, refresh, target],
  );
}
