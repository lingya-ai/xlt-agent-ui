"use client";

import { useCallback, useEffect, useMemo } from "react";
import {useAiChatRequestSignal} from "./context";
import type {AgentsClient} from "@lingya-ai/agents-sdk/browser";
import { useApiRequest } from "../../api/hooks/use-api-request";
import type { ChatItem } from "../hooks/use-chat/types";
import { ConversationMessageStatus } from "../hooks/use-chat/conversation-message";
import { buildToolSegmentProjection } from "./tool-presentation-projection";

export interface PendingPlanApprovalTarget {
  messageId: string;
  toolId: string;
  serverNow: Date | string;
  approvalTimeoutAt: Date | string;
}

export interface PendingPlanApprovalInfo {
  pending: boolean;
  messageId?: string;
  toolId?: string;
  serverNow?: Date | string;
  approvalTimeoutAt?: Date | string;
  /** 立即向服务端复核当前待审批计划状态（用于 409 自愈，不等 1s 轮询周期）。 */
  refresh?: () => void;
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
            serverNow: target.serverNow,
            approvalTimeoutAt: target.approvalTimeoutAt,
            refresh,
          }
        : { pending: false, refresh },
    [pending, refresh, target],
  );
}
