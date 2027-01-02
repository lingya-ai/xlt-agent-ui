"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useEventEmitter } from "ahooks";
import type { EventEmitter } from "ahooks/lib/useEventEmitter";
import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";
import { useApiRequest } from "../../api/hooks/use-api-request";
import {
  type AskUserQuestionItem,
  type AskUserQuestionOption,
  normalizeAskUserQuestions,
} from "../hooks/use-chat/schema";
import { ConversationMessageStatus } from "../hooks/use-chat/conversation-message";
import type { ChatItem } from "../hooks/use-chat/types";
import { useFetchUserInputStatus } from "../hooks/use-chat/use-hitl";
import type { UserInputAnswerEvent } from "./events";
import { buildToolSegmentProjection } from "./tool-presentation-projection";
import type { UserInputStateView } from "./use-user-input-state";

export interface PendingUserInputTarget {
  messageId: string;
  toolId: string;
  questionId: string;
  question: string;
  questionDetails: string;
  options: AskUserQuestionOption[];
  multiple: boolean;
  questions: AskUserQuestionItem[];
  serverNow: Date | string;
  timeoutSeconds: number;
}

export interface PendingUserInputInfo {
  pending: boolean;
  messageId?: string;
  toolId?: string;
  questionId?: string;
  question?: string;
  questionDetails?: string;
  options?: AskUserQuestionOption[];
  multiple?: boolean;
  questions?: AskUserQuestionItem[];
  serverNow?: Date | string;
  timeoutSeconds?: number;
  /** 立即向服务端复核当前活跃提问状态（用于 409 自愈，不等 2s 轮询周期）。 */
  refresh?: () => void;
}

/**
 * 仅检查活跃消息中尚未回答的 `askUserQuestion` 提问，不让历史终态消息影响输入框。
 */
export function findPendingUserInputTarget(
  chatList: readonly ChatItem[],
): PendingUserInputTarget | undefined {
  for (let index = chatList.length - 1; index >= 0; index -= 1) {
    const item = chatList[index];
    if (
      !item ||
      (!item.loading && item.status !== ConversationMessageStatus.PENDING)
    ) {
      continue;
    }
    const projection = buildToolSegmentProjection(item.assistant);
    if (!projection.hasPendingUserInput) continue;
    const pendingTool = [...projection.tools]
      .reverse()
      .find(
        (tool) => tool.attention.awaitingUserInput && tool.derived.awaitingInput,
      );
    const awaiting = pendingTool?.derived.awaitingInput;
    if (!pendingTool || !awaiting) continue;
    return {
      messageId: item.id,
      toolId: pendingTool.toolId,
      questionId: awaiting.questionId,
      question: awaiting.question,
      questionDetails: awaiting.questionDetails ?? "",
      options: awaiting.options,
      multiple: awaiting.multiple,
      questions: awaiting.questions,
      serverNow: awaiting.serverNow ?? "",
      timeoutSeconds: awaiting.timeoutSeconds,
    };
  }
  return undefined;
}

/**
 * 用服务端等待状态复核当前活跃消息中的 `askUserQuestion` 提问。
 *
 * 与 `usePendingPlanApproval` 对称：
 * - 服务端返回 `pending: true` 后才激活底部输入接管，防止重连回放的过期事件误锁输入框；
 * - 服务端明确返回 `pending: false` 后立即停止轮询，避免对已超时/已结束的提问持续空轮询；
 * - 本地通过 `userInputState` 或 `userInputAnswerEvent` 确认已提交回答后立即解除接管。
 */
export function usePendingUserInput({
  httpClient,
  conversationId,
  chatList,
  enabled,
  userInputState,
  userInputAnswerEvent,
}: {
  httpClient: AgentsClient;
  conversationId?: string;
  chatList: readonly ChatItem[];
  enabled: boolean;
  userInputState?: UserInputStateView;
  userInputAnswerEvent?: EventEmitter<UserInputAnswerEvent>;
}): PendingUserInputInfo {
  const fetchUserInputStatus = useFetchUserInputStatus(httpClient);
  const fallbackAnswerEvent = useEventEmitter<UserInputAnswerEvent>();
  const resolvedAnswerEvent = userInputAnswerEvent ?? fallbackAnswerEvent;
  const [answeredQuestionIds, setAnsweredQuestionIds] = useState<
    ReadonlySet<string>
  >(() => new Set());

  useEffect(() => {
    setAnsweredQuestionIds(new Set());
  }, [conversationId]);

  resolvedAnswerEvent.useSubscription((event) => {
    if (
      conversationId &&
      event.conversationId &&
      event.conversationId !== conversationId
    ) {
      return;
    }
    setAnsweredQuestionIds((previous) => {
      if (previous.has(event.questionId)) return previous;
      const next = new Set(previous);
      next.add(event.questionId);
      return next;
    });
  });

  const target = useMemo(
    () => (enabled ? findPendingUserInputTarget(chatList) : undefined),
    [chatList, enabled],
  );
  const isLocallyAnswered = Boolean(
    target &&
      (answeredQuestionIds.has(target.questionId) ||
        userInputState?.hasAnswered(target.questionId)),
  );
  const activeTarget = target && !isLocallyAnswered ? target : undefined;
  const questionId = activeTarget?.questionId;
  const messageId = activeTarget?.messageId;

  const requestStatus = useCallback(
    async (qid: string, cid: string, mid: string) => ({
      conversationId: cid,
      messageId: mid,
      questionId: qid,
      ...(await fetchUserInputStatus(qid, cid, mid)),
    }),
    [fetchUserInputStatus],
  );

  const { data, run, cancel } = useApiRequest(requestStatus, {
    manual: true,
    pollingInterval: 2000,
    disableErrorNotification: true,
  });

  useEffect(() => {
    if (conversationId && questionId && messageId) {
      run(questionId, conversationId, messageId);
    } else {
      cancel();
    }
    return cancel;
  }, [cancel, conversationId, messageId, questionId, run]);

  const matchesActiveTarget = Boolean(
    activeTarget &&
      data?.conversationId === conversationId &&
      data?.messageId === activeTarget.messageId &&
      data?.questionId === activeTarget.questionId,
  );

  // 服务端已明确结束等待（超时/中断/其他终端已回答）后停止轮询，不再空转。
  const confirmedEnded = Boolean(matchesActiveTarget && data?.pending === false);
  useEffect(() => {
    if (confirmedEnded) cancel();
  }, [cancel, confirmedEnded]);

  const pending = Boolean(matchesActiveTarget && data?.pending === true);

  const refresh = useCallback(() => {
    if (conversationId && questionId && messageId) {
      run(questionId, conversationId, messageId);
    }
  }, [conversationId, messageId, questionId, run]);

  return useMemo<PendingUserInputInfo>(() => {
    if (!pending || !activeTarget || !data?.pending) {
      return { pending: false, refresh };
    }
    const normalizedQuestions = normalizeAskUserQuestions({
      question: data.question ?? activeTarget.question,
      questionDetails: data.questionDetails,
      options: data.options ?? activeTarget.options,
      multiple: data.multiple,
      questions: data.questions,
    });
    return {
      pending: true,
      messageId: activeTarget.messageId,
      toolId: activeTarget.toolId,
      questionId: activeTarget.questionId,
      question: data.question ?? undefined,
      questionDetails: data.questionDetails ?? undefined,
      options: data.options ?? undefined,
      multiple: data.multiple ?? undefined,
      questions: normalizedQuestions,
      serverNow: activeTarget.serverNow,
      timeoutSeconds: activeTarget.timeoutSeconds,
      refresh,
    };
  }, [activeTarget, data, pending, refresh]);
}
