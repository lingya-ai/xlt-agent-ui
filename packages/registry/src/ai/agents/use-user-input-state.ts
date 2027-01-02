"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  UserInputAnswerMessageParams,
  UserInputAnswerOutput,
} from "../hooks/use-chat/use-hitl";
import type {
  AskCardDraftSnapshot,
  AskUserQuestionAnswer,
} from "../lib/ask-user-question";

export interface UserInputStateView {
  /** 判断某道提问是否正处于提交中（卡片与底部输入框按 questionId 共享互斥锁）。 */
  isSubmitting: (questionId: string) => boolean;
  /** 读取当前页面会话内缓存的本地已回答记录（免疫虚拟列表卸载）。 */
  getAnswer: (questionId: string) => AskUserQuestionAnswer | undefined;
  /** 判断该 questionId 是否已在当前内存会话中成功提交回答。 */
  hasAnswered: (questionId: string) => boolean;
  /** 读取提问卡片的作答草稿快照（免疫虚拟列表卸载）。 */
  getDraft: (questionId: string) => AskCardDraftSnapshot | undefined;
  /** 写入提问卡片的作答草稿快照。 */
  saveDraft: (questionId: string, snapshot: AskCardDraftSnapshot) => void;
  /** 订阅草稿变化，供底部贴片按需读取作答进度。 */
  subscribeDrafts: (listener: () => void) => () => void;
}

export interface UserInputStateController extends UserInputStateView {
  /** 在 questionId 互斥锁保护下执行回答提交；成功后写入内存回显，失败自动释放锁。 */
  submit: (
    params: UserInputAnswerMessageParams,
    executor: () => Promise<UserInputAnswerOutput>,
  ) => Promise<UserInputAnswerOutput>;
  /** 当待回答目标消失或切换时兜底清理残留提交锁。 */
  releaseSubmitting: (questionId: string) => void;
}

interface UserInputStore {
  scope: string;
  submittingQuestionIds: ReadonlySet<string>;
  answers: ReadonlyMap<string, AskUserQuestionAnswer>;
}

/**
 * 会话级工具提问（`askUserQuestion`）状态托管（纯内存，不写入浏览器存储）。
 *
 * - 提交互斥锁按 `questionId` 控制：提问卡片与底部聊天框共享同一把锁，防并发重复提交。
 * - 已回答结果按 `questionId` 缓存在当前内存会话中，保证底部提交或虚拟列表滚出重挂后
 *   仍即时回显已回答态，不会因 SSE 终态事件尚未落库而误显为「已过期」。
 * - 作答草稿按 `questionId` 存放在 ref 中（不触发整页重渲染），卡片重挂时恢复；底部贴片通过订阅读取进度。
 * - 切换会话立即重置，不跨会话串态。
 */
export function useUserInputState(
  conversationId: string | undefined,
): UserInputStateController {
  const scope = conversationId ?? "__local__";
  const activeScopeRef = useRef(scope);
  const submittingSetRef = useRef<Set<string>>(new Set());
  const draftsRef = useRef<{
    scope: string;
    drafts: Map<string, AskCardDraftSnapshot>;
  }>({ scope, drafts: new Map() });
  const draftListenersRef = useRef<Set<() => void>>(new Set());

  const [store, setStore] = useState<UserInputStore>(() => ({
    scope,
    submittingQuestionIds: new Set(),
    answers: new Map(),
  }));

  useEffect(() => {
    activeScopeRef.current = scope;
    submittingSetRef.current = new Set();
    if (draftsRef.current.scope !== scope) {
      draftsRef.current = { scope, drafts: new Map() };
      draftListenersRef.current.forEach((listener) => listener());
    }
    setStore((previous) =>
      previous.scope === scope
        ? previous
        : {
            scope,
            submittingQuestionIds: new Set(),
            answers: new Map(),
          },
    );
  }, [scope]);

  const releaseSubmitting = useCallback((questionId: string) => {
    if (!submittingSetRef.current.has(questionId)) return;
    submittingSetRef.current.delete(questionId);
    setStore((previous) => {
      if (!previous.submittingQuestionIds.has(questionId)) return previous;
      const nextSubmitting = new Set(previous.submittingQuestionIds);
      nextSubmitting.delete(questionId);
      return { ...previous, submittingQuestionIds: nextSubmitting };
    });
  }, []);

  const submit = useCallback(
    async (
      params: UserInputAnswerMessageParams,
      executor: () => Promise<UserInputAnswerOutput>,
    ): Promise<UserInputAnswerOutput> => {
      const { questionId, selectedOptions, customInput, answers } = params;
      if (submittingSetRef.current.has(questionId)) {
        return { success: false };
      }

      const submitScope = activeScopeRef.current;
      submittingSetRef.current.add(questionId);
      setStore((previous) => {
        const nextSubmitting = new Set(previous.submittingQuestionIds);
        nextSubmitting.add(questionId);
        return { ...previous, submittingQuestionIds: nextSubmitting };
      });

      try {
        const result = await executor();
        if (activeScopeRef.current !== submitScope) {
          return result;
        }
        if (result.success) {
          const answer: AskUserQuestionAnswer = {
            selectedOptions: [...selectedOptions],
            customInput: customInput?.trim() ? customInput.trim() : null,
            ...(answers && answers.length > 0
              ? {
                  answers: answers.map((item) => ({
                    question: item.question,
                    selectedOptions: [...(item.selectedOptions ?? [])],
                    customInput: item.customInput?.trim()
                      ? item.customInput.trim()
                      : null,
                  })),
                }
              : {}),
          };
          setStore((previous) => {
            if (previous.scope !== submitScope) return previous;
            const nextAnswers = new Map(previous.answers);
            nextAnswers.set(questionId, answer);
            return { ...previous, answers: nextAnswers };
          });
        }
        return result;
      } finally {
        if (activeScopeRef.current === submitScope) {
          releaseSubmitting(questionId);
        }
      }
    },
    [releaseSubmitting],
  );

  const isSubmitting = useCallback(
    (questionId: string) =>
      store.scope === scope && store.submittingQuestionIds.has(questionId),
    [scope, store.scope, store.submittingQuestionIds],
  );

  const getAnswer = useCallback(
    (questionId: string) => {
      if (store.scope !== scope) return undefined;
      return store.answers.get(questionId);
    },
    [scope, store.answers, store.scope],
  );

  const hasAnswered = useCallback(
    (questionId: string) =>
      store.scope === scope && store.answers.has(questionId),
    [scope, store.answers, store.scope],
  );

  const getDraft = useCallback(
    (questionId: string) => {
      if (draftsRef.current.scope !== scope) return undefined;
      return draftsRef.current.drafts.get(questionId);
    },
    [scope],
  );

  const saveDraft = useCallback(
    (questionId: string, snapshot: AskCardDraftSnapshot) => {
      if (draftsRef.current.scope !== scope) return;
      draftsRef.current.drafts.set(questionId, snapshot);
      draftListenersRef.current.forEach((listener) => listener());
    },
    [scope],
  );

  const subscribeDrafts = useCallback((listener: () => void) => {
    draftListenersRef.current.add(listener);
    return () => {
      draftListenersRef.current.delete(listener);
    };
  }, []);

  return useMemo(
    () => ({
      isSubmitting,
      getAnswer,
      hasAnswered,
      getDraft,
      saveDraft,
      subscribeDrafts,
      submit,
      releaseSubmitting,
    }),
    [
      getAnswer,
      getDraft,
      hasAnswered,
      isSubmitting,
      releaseSubmitting,
      saveDraft,
      submit,
      subscribeDrafts,
    ],
  );
}

/**
 * 订阅指定提问的已确认题数（已查看且作答有效）；尚无草稿时返回 `undefined`。
 * 只在题数变化时触发重渲染。
 */
export function useUserInputDraftProgress(
  state: UserInputStateView | undefined,
  questionId: string | undefined,
): number | undefined {
  const subscribe = useCallback(
    (listener: () => void) =>
      state ? state.subscribeDrafts(listener) : () => undefined,
    [state],
  );
  const getSnapshot = useCallback(() => {
    if (!state || !questionId) return -1;
    return state.getDraft(questionId)?.confirmedCount ?? -1;
  }, [questionId, state]);
  const confirmed = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return confirmed < 0 ? undefined : confirmed;
}
