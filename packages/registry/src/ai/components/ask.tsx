"use client";

/**
 * askUserQuestion 提问卡片（单题与单卡多题共用一套交互）。
 *
 * - 多题时一次只渲染当前一题，标题行为「问题N + 标题 + 单/多选 + 当前/总数」，用「上一题/下一题」切换，
 *   末题显示「确认回答」；切题时按当前题自然高度平滑过渡，不以最高题撑出大片空白。
 * - 「其他（自定义回答）」是每题最后一个选项，点击后原地切换为文本域输入，与预设选项互斥（后端契约）。
 * - 推荐项默认预选；末题提交时若有无效题，自动跳到第一道无效题并提示原因。
 * - 键盘：1–9 选择选项、Enter 下一题/提交、Ctrl/⌘+Enter 在单题或末题提交；仅在焦点位于卡片内时生效。
 */

import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import copy from "copy-to-clipboard";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  CopyIcon,
  Loader2,
  RotateCcwIcon,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "../../ui/components/alert";
import {
  AutosizeTextarea,
  type AutosizeTextAreaRef,
} from "../../ui/components/autosize-textarea";
import { Badge } from "../../ui/components/badge";
import { Button } from "../../ui/components/button";
import { Checkbox } from "../../ui/components/checkbox";
import { Label } from "../../ui/components/label";
import {
  RadioGroup,
  RadioGroupItem,
} from "../../ui/components/radio-group";
import { toast } from "../../ui/components/sonner";
import { cn } from "../../ui/lib/utils";

import {
  type AskUserQuestionItem,
  type AskUserQuestionOption,
  normalizeAskUserQuestions,
} from "../hooks/use-chat/schema";
import { useServerCountdown } from "../hooks/use-chat/use-server-countdown";
import {
  type AskCardDraftSnapshot,
  type AskCardState,
  type AskQuestionDraftItemState,
  type AskUserQuestionAnswer,
  buildAskUserQuestionAnswer,
  buildMultiQuestionAnswer,
  countConfirmedQuestions,
  createAskCardState,
  createAskQuestionsKey,
  findFirstInvalidQuestionIndex,
  findNextUnvisitedIndex,
  getEffectiveCustomInput,
  getQuestionDraftIssue,
  isDraftsMatchingRecommended,
  toggleSelectedOption,
} from "../lib/ask-user-question";
import { createTimeoutAt } from "../lib/server-countdown";
import { formatWorkingDuration } from "../lib/time";

/** 单选题中「其他（自定义回答）」选项在 RadioGroup 内的占位值。 */
const CUSTOM_OPTION_VALUE = "__ask_custom_option__";
/** 单选题点选后自动跳到下一道未查看题的延迟，留出选中反馈的时间。 */
const AUTO_ADVANCE_DELAY_MS = 160;

const EMPTY_DRAFT: AskQuestionDraftItemState = {
  selectedOptions: [],
  customInput: "",
  customInputActive: false,
};

interface AskContextValue {
  question: string;
  questionDetails: string;
  multiple: boolean;
  questions: AskUserQuestionItem[];
  isMultiQuestion: boolean;
  drafts: AskQuestionDraftItemState[];
  visited: boolean[];
  activeIndex: number;
  showErrors: boolean;
  /** 刚被用户激活自定义输入、需要自动聚焦输入框的题目下标。 */
  customFocusIndex: number | null;
  idPrefix: string;
  remaining: number;
  loading: boolean;
  isExpired: boolean;
  isDisabled: boolean;
  setActiveIndex: (index: number) => void;
  selectOption: (index: number, value: string) => void;
  toggleOption: (index: number, value: string, checked: boolean) => void;
  setCustomActive: (index: number, active: boolean) => void;
  changeCustomInput: (index: number, value: string) => void;
  requestAutoAdvance: (index: number) => void;
  resetToRecommended: () => void;
  goNext: () => void;
  goPrevious: () => void;
  submit: () => void;
}

const AskContext = createContext<AskContextValue | null>(null);

function useAsk() {
  const context = useContext(AskContext);
  if (!context) throw new Error("Ask components must be used within Ask");
  return context;
}

function markVisited(visited: readonly boolean[], index: number): boolean[] {
  if (visited[index]) return [...visited];
  return visited.map((value, idx) => (idx === index ? true : value));
}

export type AskProps = ComponentProps<typeof Alert> & {
  /** 提问文本。 */
  question: string;
  /** 问题的详细说明。 */
  questionDetails: string;
  /** 后端提供的候选项。 */
  options: (AskUserQuestionOption | string)[];
  /** 是否允许多选。 */
  multiple: boolean;
  /** 单卡多题完整列表；缺省或长度为 1 时沿用单题视图。 */
  questions?: AskUserQuestionItem[];
  /** 服务端生成等待事件时的 UTC 时间；简要事件可能缺失。 */
  serverNow?: Date | string | null;
  /** 超时秒数。 */
  timeoutSeconds: number;
  /** 用户提交选择后的回调。 */
  onAnswer: (answer: AskUserQuestionAnswer) => Promise<void> | void;
  /** 是否正在提交。 */
  loading?: boolean;
  /** 是否已禁用。 */
  disabled?: boolean;
  /** 会话内存中缓存的草稿快照；问题签名一致时在挂载时恢复。 */
  initialDraft?: AskCardDraftSnapshot;
  /** 草稿变化回调，用于写回会话内存缓存。 */
  onDraftChange?: (snapshot: AskCardDraftSnapshot) => void;
};

export function Ask({
  className,
  question,
  questionDetails,
  options,
  multiple,
  questions,
  serverNow,
  timeoutSeconds,
  onAnswer,
  loading = false,
  disabled = false,
  initialDraft,
  onDraftChange,
  onKeyDown,
  ...props
}: AskProps) {
  const effectiveQuestions = useMemo(
    () =>
      normalizeAskUserQuestions({
        question,
        questionDetails,
        options,
        multiple,
        questions,
      }),
    [multiple, options, question, questionDetails, questions],
  );
  const isMultiQuestion = effectiveQuestions.length >= 2;
  const questionsKey = useMemo(
    () => createAskQuestionsKey(effectiveQuestions),
    [effectiveQuestions],
  );
  const idPrefix = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const autoAdvanceTimerRef = useRef<number | undefined>(undefined);
  const focusPanelRef = useRef(false);

  const [cardKey, setCardKey] = useState(questionsKey);
  const [card, setCard] = useState<AskCardState>(() =>
    createAskCardState(effectiveQuestions, questionsKey, initialDraft),
  );
  const [showErrors, setShowErrors] = useState(false);
  const [customFocusIndex, setCustomFocusIndex] = useState<number | null>(
    null,
  );

  // 问题内容变化（服务端复核后替换为最新问题）时重置草稿；仅按内容签名比较，避免数组引用变化误重置。
  if (cardKey !== questionsKey) {
    setCardKey(questionsKey);
    setCard(createAskCardState(effectiveQuestions, questionsKey));
    setShowErrors(false);
    setCustomFocusIndex(null);
  }

  // 简要事件没有 serverNow；将本次挂载的本地接收时刻固定到截止时间中，避免重渲染重置倒计时。
  const timeoutAt = useMemo(
    () => createTimeoutAt(serverNow, timeoutSeconds),
    [serverNow, timeoutSeconds],
  );
  const { remainingSeconds: remaining, isTimeout } = useServerCountdown(
    { serverNow, timeoutAt },
    { enabled: !disabled && !loading },
  );

  const isExpired = isTimeout && !loading;
  const isDisabled = disabled || loading || isExpired;

  const onDraftChangeRef = useRef(onDraftChange);
  const cardRef = useRef(card);
  useEffect(() => {
    onDraftChangeRef.current = onDraftChange;
  }, [onDraftChange]);
  useEffect(() => {
    cardRef.current = card;
  }, [card]);

  useEffect(() => {
    if (cardKey !== questionsKey) return;
    onDraftChangeRef.current?.({
      questionsKey,
      drafts: card.drafts,
      visited: card.visited,
      activeIndex: card.activeIndex,
      confirmedCount: countConfirmedQuestions(
        effectiveQuestions,
        card.drafts,
        card.visited,
      ),
    });
  }, [card, cardKey, effectiveQuestions, questionsKey]);

  useEffect(
    () => () => {
      window.clearTimeout(autoAdvanceTimerRef.current);
    },
    [],
  );

  // 切换题目后，若焦点原本在卡片内（非题签），把焦点移到新面板的已选控件，避免焦点停留在隐藏面板中。
  useEffect(() => {
    if (!focusPanelRef.current) return;
    focusPanelRef.current = false;
    const root = rootRef.current;
    if (!root) return;
    const panel = root.querySelector<HTMLElement>(
      `[data-ask-panel-index="${card.activeIndex}"]`,
    );
    const target =
      panel?.querySelector<HTMLElement>(
        '[role="radio"][aria-checked="true"], [role="checkbox"][aria-checked="true"]',
      ) ??
      panel?.querySelector<HTMLElement>('[role="radio"], [role="checkbox"]') ??
      panel;
    target?.focus({ preventScroll: true });
  }, [card.activeIndex]);

  const requestPanelFocus = useCallback(() => {
    const root = rootRef.current;
    const active = typeof document === "undefined" ? null : document.activeElement;
    if (!root || !active || !root.contains(active)) return;
    focusPanelRef.current = true;
  }, []);

  const updateDraft = useCallback(
    (
      index: number,
      updater: (
        draft: AskQuestionDraftItemState,
        item: AskUserQuestionItem,
      ) => AskQuestionDraftItemState,
    ) => {
      const item = effectiveQuestions[index];
      if (!item) return;
      setCard((current) => ({
        ...current,
        drafts: current.drafts.map((draft, idx) =>
          idx === index ? updater(draft, item) : draft,
        ),
      }));
    },
    [effectiveQuestions],
  );

  const handleSetActiveIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= effectiveQuestions.length) return;
      window.clearTimeout(autoAdvanceTimerRef.current);
      setCard((current) =>
        current.activeIndex === index && current.visited[index]
          ? current
          : {
              ...current,
              activeIndex: index,
              visited: markVisited(current.visited, index),
            },
      );
    },
    [effectiveQuestions.length],
  );

  const handleSelectOption = useCallback(
    (index: number, value: string) => {
      updateDraft(index, (draft) => ({
        ...draft,
        selectedOptions: [value],
        customInputActive: false,
      }));
    },
    [updateDraft],
  );

  const handleToggleOption = useCallback(
    (index: number, value: string, checked: boolean) => {
      updateDraft(index, (draft, item) => ({
        ...draft,
        selectedOptions: toggleSelectedOption(
          item.options,
          draft.customInputActive ? [] : draft.selectedOptions,
          value,
          checked,
        ),
        customInputActive: checked ? false : draft.customInputActive,
      }));
    },
    [updateDraft],
  );

  const handleSetCustomActive = useCallback(
    (index: number, active: boolean) => {
      updateDraft(index, (draft) =>
        active
          ? { ...draft, selectedOptions: [], customInputActive: true }
          : { ...draft, customInputActive: false },
      );
      setCustomFocusIndex(active ? index : null);
    },
    [updateDraft],
  );

  const handleChangeCustomInput = useCallback(
    (index: number, value: string) => {
      updateDraft(index, (draft) => ({
        ...draft,
        selectedOptions: [],
        customInput: value,
        customInputActive: true,
      }));
    },
    [updateDraft],
  );

  const handleRequestAutoAdvance = useCallback(
    (index: number) => {
      const item = effectiveQuestions[index];
      if (!isMultiQuestion || !item || item.multiple || isDisabled) return;
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        const current = cardRef.current;
        if (current.activeIndex !== index) return;
        const next = findNextUnvisitedIndex(current.visited, index);
        if (next < 0) return;
        requestPanelFocus();
        handleSetActiveIndex(next);
      }, AUTO_ADVANCE_DELAY_MS);
    },
    [
      effectiveQuestions,
      handleSetActiveIndex,
      isDisabled,
      isMultiQuestion,
      requestPanelFocus,
    ],
  );

  const handleResetToRecommended = useCallback(() => {
    setCard((current) => ({
      ...createAskCardState(effectiveQuestions, questionsKey),
      visited: current.visited,
      activeIndex: current.activeIndex,
    }));
    setShowErrors(false);
  }, [effectiveQuestions, questionsKey]);

  const handleGoNext = useCallback(() => {
    requestPanelFocus();
    handleSetActiveIndex(card.activeIndex + 1);
  }, [card.activeIndex, handleSetActiveIndex, requestPanelFocus]);

  const handleGoPrevious = useCallback(() => {
    if (card.activeIndex <= 0) return;
    requestPanelFocus();
    handleSetActiveIndex(card.activeIndex - 1);
  }, [card.activeIndex, handleSetActiveIndex, requestPanelFocus]);

  const handleSubmit = useCallback(() => {
    if (isDisabled) return;
    const invalidIndex = findFirstInvalidQuestionIndex(
      effectiveQuestions,
      card.drafts,
    );
    if (invalidIndex >= 0) {
      setShowErrors(true);
      if (invalidIndex !== card.activeIndex) {
        requestPanelFocus();
        handleSetActiveIndex(invalidIndex);
      }
      return;
    }
    window.clearTimeout(autoAdvanceTimerRef.current);
    if (isMultiQuestion) {
      void onAnswer(buildMultiQuestionAnswer(effectiveQuestions, card.drafts));
      return;
    }
    const item = effectiveQuestions[0];
    const draft = card.drafts[0];
    if (!item || !draft) return;
    void onAnswer(
      buildAskUserQuestionAnswer(
        item.options,
        draft.selectedOptions,
        getEffectiveCustomInput(draft),
      ),
    );
  }, [
    card.activeIndex,
    card.drafts,
    effectiveQuestions,
    handleSetActiveIndex,
    isDisabled,
    isMultiQuestion,
    onAnswer,
    requestPanelFocus,
  ]);

  const handleShortcutSelect = useCallback(
    (optionIndex: number) => {
      const index = card.activeIndex;
      const item = effectiveQuestions[index];
      const draft = card.drafts[index] ?? EMPTY_DRAFT;
      if (!item) return;
      if (optionIndex < item.options.length) {
        const option = item.options[optionIndex];
        if (!option) return;
        if (item.multiple) {
          const selected =
            !draft.customInputActive &&
            draft.selectedOptions.includes(option.text);
          handleToggleOption(index, option.text, !selected);
        } else {
          handleSelectOption(index, option.text);
          handleRequestAutoAdvance(index);
        }
        return;
      }
      if (optionIndex === item.options.length) {
        handleSetCustomActive(
          index,
          item.multiple ? !draft.customInputActive : true,
        );
      }
    },
    [
      card.activeIndex,
      card.drafts,
      effectiveQuestions,
      handleRequestAutoAdvance,
      handleSelectOption,
      handleSetCustomActive,
      handleToggleOption,
    ],
  );

  const isLastQuestion = card.activeIndex >= effectiveQuestions.length - 1;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (isDisabled || event.nativeEvent.isComposing) return;
    const target = event.target as HTMLElement;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      if (isMultiQuestion && !isLastQuestion) return;
      event.preventDefault();
      handleSubmit();
      return;
    }
    const isTextEntry =
      target.closest("textarea, input, [contenteditable='true']") !== null;
    if (isTextEntry || event.altKey || event.ctrlKey || event.metaKey) return;

    if (/^[1-9]$/.test(event.key)) {
      event.preventDefault();
      handleShortcutSelect(Number(event.key) - 1);
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      const role = target.getAttribute("role");
      const isChoiceTarget =
        role === "radio" ||
        role === "checkbox" ||
        target.hasAttribute("data-ask-panel-index") ||
        target === event.currentTarget;
      if (!isChoiceTarget) return;
      event.preventDefault();
      if (isMultiQuestion && !isLastQuestion) handleGoNext();
      else handleSubmit();
    }
  };

  return (
    <AskContext.Provider
      value={{
        question,
        questionDetails,
        multiple,
        questions: effectiveQuestions,
        isMultiQuestion,
        drafts: card.drafts,
        visited: card.visited,
        activeIndex: card.activeIndex,
        showErrors,
        customFocusIndex,
        idPrefix,
        remaining,
        loading,
        isExpired,
        isDisabled,
        setActiveIndex: handleSetActiveIndex,
        selectOption: handleSelectOption,
        toggleOption: handleToggleOption,
        setCustomActive: handleSetCustomActive,
        changeCustomInput: handleChangeCustomInput,
        requestAutoAdvance: handleRequestAutoAdvance,
        resetToRecommended: handleResetToRecommended,
        goNext: handleGoNext,
        goPrevious: handleGoPrevious,
        submit: handleSubmit,
      }}
    >
      <Alert
        ref={rootRef}
        data-slot="ask"
        data-multi-question={isMultiQuestion || undefined}
        className={cn(
          "not-prose flex w-full min-w-0 max-w-full flex-col items-stretch gap-3",
          className,
        )}
        onKeyDown={handleKeyDown}
        {...props}
      />
    </AskContext.Provider>
  );
}

export type AskTitleProps = ComponentProps<typeof AlertTitle>;

export function AskTitle({ className, ...props }: AskTitleProps) {
  const { question, multiple, isMultiQuestion } = useAsk();
  const t = useAgentMessages("ask");

  if (isMultiQuestion) return null;

  return (
    // AlertTitle 默认 line-clamp-1 会把含换行的问题压成一行，这里取消截断。
    <AlertTitle
      className={cn("line-clamp-none text-sm font-medium", className)}
      {...props}
    >
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
          {question}
        </span>
        <Badge variant="outline" className="shrink-0">
          {multiple ? t.multipleChoice : t.singleChoice}
        </Badge>
      </div>
    </AlertTitle>
  );
}

export type AskDetailsProps = ComponentProps<typeof AlertDescription>;

export function AskDetails({ className, ...props }: AskDetailsProps) {
  const { questionDetails, isMultiQuestion } = useAsk();
  if (isMultiQuestion || !questionDetails.trim()) return null;

  return (
    <AlertDescription
      className={cn(
        "whitespace-pre-wrap break-words text-sm text-muted-foreground",
        className,
      )}
      {...props}
    >
      {questionDetails}
    </AlertDescription>
  );
}

export type AskOptionsProps = ComponentProps<"div">;

/** 选项区：单题直接渲染选项；多题按当前题自然高度渲染并在切题时平滑过渡。 */
export function AskOptions({ className, ...props }: AskOptionsProps) {
  const { question, questions, isMultiQuestion, activeIndex } = useAsk();
  const t = useAgentMessages("ask");
  const panelHostRef = useRef<HTMLDivElement>(null);
  const lastHeightRef = useRef<number>(0);
  const prevActiveIndexRef = useRef<number>(activeIndex);
  const animatingRef = useRef<boolean>(false);

  // 持续记录非过渡态下的容器高度，供切题时作为平滑过渡的起始高度。
  useEffect(() => {
    if (!isMultiQuestion) return;
    const el = panelHostRef.current;
    if (!el) return;
    const syncHeight = () => {
      if (!animatingRef.current && el.offsetHeight > 0) {
        lastHeightRef.current = el.offsetHeight;
      }
    };
    syncHeight();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isMultiQuestion, activeIndex]);

  useLayoutEffect(() => {
    if (!isMultiQuestion) return;
    const prevIndex = prevActiveIndexRef.current;
    prevActiveIndexRef.current = activeIndex;
    if (prevIndex === activeIndex) return;

    const el = panelHostRef.current;
    const fromHeight = lastHeightRef.current;
    if (!el || fromHeight <= 0) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return;

    // 读取新题自然高度；变化极小时无需动画。
    el.style.height = "";
    el.style.overflow = "";
    const toHeight = el.scrollHeight;
    if (toHeight <= 0 || Math.abs(toHeight - fromHeight) <= 1) {
      lastHeightRef.current = toHeight;
      return;
    }

    animatingRef.current = true;
    el.style.height = `${fromHeight}px`;
    el.style.overflow = "hidden";
    void el.offsetHeight;
    el.style.height = `${toHeight}px`;

    const finish = () => {
      animatingRef.current = false;
      el.style.height = "";
      el.style.overflow = "";
      if (el.offsetHeight > 0) lastHeightRef.current = el.offsetHeight;
    };

    const handleTransitionEnd = (event: TransitionEvent) => {
      if (event.target === el && event.propertyName === "height") {
        finish();
      }
    };
    el.addEventListener("transitionend", handleTransitionEnd);
    const timer = window.setTimeout(finish, 200);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("transitionend", handleTransitionEnd);
      animatingRef.current = false;
      el.style.height = "";
      el.style.overflow = "";
    };
  }, [activeIndex, isMultiQuestion]);

  if (!isMultiQuestion) {
    return (
      <div
        data-slot="ask-options"
        className={cn("flex w-full min-w-0 max-w-full flex-col", className)}
        {...props}
      >
        <fieldset
          data-ask-panel-index={0}
          tabIndex={-1}
          className="flex w-full min-w-0 flex-col outline-none"
        >
          <legend className="sr-only">{question}</legend>
          <AskQuestionChoices index={0} />
        </fieldset>
      </div>
    );
  }

  const activeItem = questions[activeIndex];
  if (!activeItem) return null;

  return (
    <div
      data-slot="ask-multi-questions"
      className={cn("flex w-full min-w-0 max-w-full flex-col", className)}
      {...props}
    >
      <div
        ref={panelHostRef}
        className="w-full min-w-0 transition-[height] duration-150 ease-out"
      >
        <div
          key={`${activeIndex}:${activeItem.question}`}
          data-state="active"
          className="min-w-0"
        >
          <fieldset
            data-slot="ask-question-section"
            data-question-index={activeIndex + 1}
            data-ask-panel-index={activeIndex}
            tabIndex={-1}
            className="flex w-full min-w-0 flex-col gap-2 outline-none"
          >
            <legend className="sr-only">{activeItem.question}</legend>
            <div className="flex items-start gap-2 text-sm font-medium text-foreground">
              <span
                data-slot="ask-question-label"
                className="inline-flex h-5 shrink-0 items-center rounded bg-muted px-1.5 text-xs text-muted-foreground tabular-nums"
              >
                {t.questionTab({ index: activeIndex + 1 })}
              </span>
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                {activeItem.question}
              </span>
              <Badge variant="outline" className="shrink-0">
                {activeItem.multiple ? t.multipleChoice : t.singleChoice}
              </Badge>
              <span
                data-slot="ask-question-progress"
                className="inline-flex h-5 shrink-0 items-center text-xs font-normal text-muted-foreground tabular-nums"
              >
                {`${activeIndex + 1}/${questions.length}`}
              </span>
            </div>
            {activeItem.questionDetails.trim() && (
              <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">
                {activeItem.questionDetails}
              </p>
            )}
            <AskQuestionChoices index={activeIndex} />
          </fieldset>
        </div>
      </div>
    </div>
  );
}

/** 单道题的选项列表、「其他（自定义回答）」原地输入选项与校验提示。 */
function AskQuestionChoices({ index }: { index: number }) {
  const {
    questions,
    drafts,
    showErrors,
    customFocusIndex,
    idPrefix,
    isDisabled,
    selectOption,
    toggleOption,
    setCustomActive,
    changeCustomInput,
    requestAutoAdvance,
  } = useAsk();
  const t = useAgentMessages("ask");
  const item = questions[index];
  const draft = drafts[index] ?? EMPTY_DRAFT;
  if (!item) return null;

  const optionIdPrefix = `${idPrefix}-q${index}`;
  const customOptionId = `${optionIdPrefix}-custom`;
  const issue = showErrors ? getQuestionDraftIssue(item, draft) : "none";
  const issueMessage =
    issue === "customInputRequired"
      ? t.customInputRequired
      : issue === "selectionRequired"
        ? item.multiple
          ? t.multiSelectionRequired
          : t.selectionRequired
        : null;
  const shouldScrollOptions = item.options.length > 5;

  const customRowLabel = (
    <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
      {t.customInputOption}
    </span>
  );

  const customInvalid = issue === "customInputRequired";

  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5">
      <div
        className={cn(
          "flex w-full min-w-0 flex-col gap-1.5",
          shouldScrollOptions && "max-h-72 overflow-y-auto pr-1",
        )}
      >
        {item.multiple ? (
          <>
            {item.options.map((option, optionIndex) => {
              const optionId = `${optionIdPrefix}-opt-${optionIndex}`;
              const isSelected =
                !draft.customInputActive &&
                draft.selectedOptions.includes(option.text);
              return (
                <AskOptionRow
                  key={option.text}
                  optionId={optionId}
                  selected={isSelected}
                  option={option}
                  control={
                    <Checkbox
                      id={optionId}
                      checked={isSelected}
                      disabled={isDisabled}
                      onCheckedChange={(checked) =>
                        toggleOption(index, option.text, checked === true)
                      }
                    />
                  }
                />
              );
            })}
            {draft.customInputActive ? (
              <AskCustomOptionRow
                value={draft.customInput}
                placeholder={t.customInputPlaceholder.value}
                ariaLabel={`${item.question} - ${t.customInputOption.value}`}
                invalid={customInvalid}
                autoFocus={customFocusIndex === index}
                disabled={isDisabled}
                onChange={(value) => changeCustomInput(index, value)}
                control={
                  <Checkbox
                    id={customOptionId}
                    aria-label={t.customInputOption.value}
                    checked
                    disabled={isDisabled}
                    onCheckedChange={(checked) =>
                      setCustomActive(index, checked === true)
                    }
                  />
                }
              />
            ) : (
              <AskOptionRow
                optionId={customOptionId}
                selected={false}
                label={customRowLabel}
                control={
                  <Checkbox
                    id={customOptionId}
                    checked={false}
                    disabled={isDisabled}
                    onCheckedChange={(checked) =>
                      setCustomActive(index, checked === true)
                    }
                  />
                }
              />
            )}
          </>
        ) : (
          <RadioGroup
            value={
              draft.customInputActive
                ? CUSTOM_OPTION_VALUE
                : (draft.selectedOptions[0] ?? "")
            }
            disabled={isDisabled}
            onValueChange={(value) => {
              const nextValue = String(value);
              if (nextValue === CUSTOM_OPTION_VALUE)
                setCustomActive(index, true);
              else selectOption(index, nextValue);
            }}
            className="gap-1.5"
          >
            {item.options.map((option, optionIndex) => {
              const optionId = `${optionIdPrefix}-opt-${optionIndex}`;
              const isSelected =
                !draft.customInputActive &&
                draft.selectedOptions[0] === option.text;
              return (
                <AskOptionRow
                  key={option.text}
                  optionId={optionId}
                  selected={isSelected}
                  option={option}
                  // 行级点击（含点击已预选的推荐项）视为「确认本题」；方向键浏览只触发隐藏 input 的 click，不会冒泡到这里。
                  onActivate={() => requestAutoAdvance(index)}
                  control={
                    <RadioGroupItem id={optionId} value={option.text} />
                  }
                />
              );
            })}
            {draft.customInputActive ? (
              <AskCustomOptionRow
                value={draft.customInput}
                placeholder={t.customInputPlaceholder.value}
                ariaLabel={`${item.question} - ${t.customInputOption.value}`}
                invalid={customInvalid}
                autoFocus={customFocusIndex === index}
                disabled={isDisabled}
                onChange={(value) => changeCustomInput(index, value)}
                control={
                  <RadioGroupItem
                    id={customOptionId}
                    aria-label={t.customInputOption.value}
                    value={CUSTOM_OPTION_VALUE}
                  />
                }
              />
            ) : (
              <AskOptionRow
                optionId={customOptionId}
                selected={false}
                label={customRowLabel}
                control={
                  <RadioGroupItem
                    id={customOptionId}
                    value={CUSTOM_OPTION_VALUE}
                  />
                }
              />
            )}
          </RadioGroup>
        )}
      </div>

      {item.multiple && draft.customInputActive && (
        <p className="text-xs text-muted-foreground">
          {t.customExclusiveHint}
        </p>
      )}
      {issueMessage && (
        <p role="alert" className="text-xs text-destructive">
          {issueMessage}
        </p>
      )}
    </div>
  );
}

/** 「其他（自定义回答）」选中后原地展开为行内文本域，与普通选项保持同一视觉骨架。 */
function AskCustomOptionRow({
  value,
  placeholder,
  ariaLabel,
  invalid,
  autoFocus,
  disabled,
  onChange,
  control,
}: {
  value: string;
  placeholder: string;
  ariaLabel: string;
  invalid: boolean;
  autoFocus: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
  control: ReactNode;
}) {
  const textareaRef = useRef<AutosizeTextAreaRef>(null);

  return (
    <div
      data-slot="ask-option"
      data-selected="true"
      onClick={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest('[role="radio"], [role="checkbox"], textarea')) {
          return;
        }
        textareaRef.current?.focus();
      }}
      className={cn(
        "flex w-full min-w-0 items-start rounded-md border bg-muted transition-colors",
        invalid
          ? "border-destructive focus-within:ring-2 focus-within:ring-destructive/20"
          : "border-primary focus-within:ring-2 focus-within:ring-ring/30",
      )}
    >
      <span className="ml-3 mt-2.5 flex shrink-0 items-center">{control}</span>
      <div className="min-w-0 flex-1 px-3 py-1.5">
        <AutosizeTextarea
          ref={textareaRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          // 仅在用户主动切换到自定义时聚焦，恢复草稿或切题不抢焦点。
          autoFocus={autoFocus}
          rows={1}
          minHeight={18}
          maxHeight={140}
          className="resize-none rounded-none border-0 bg-transparent p-0 text-sm leading-5 shadow-none focus-visible:border-transparent focus-visible:ring-0 aria-invalid:ring-0 dark:bg-transparent"
          disabled={disabled}
        />
      </div>
    </div>
  );
}

/** 单个选项行；复制按钮仅在悬停或键盘聚焦时显示，触屏设备常显。 */
function AskOptionRow({
  optionId,
  selected,
  control,
  option,
  label,
  onActivate,
}: {
  optionId: string;
  selected: boolean;
  control: ReactNode;
  option?: AskUserQuestionOption;
  label?: ReactNode;
  onActivate?: () => void;
}) {
  const t = useAgentMessages("ask");

  const handleCopyOption = (text: string) => {
    try {
      const copied = copy(text);
      if (!copied) throw new Error("复制选项失败");
      toast.success(t.copied);
    } catch {
      toast.error(t.copyFailed);
    }
  };

  return (
    <div
      data-slot="ask-option"
      data-selected={selected}
      onClick={onActivate}
      className={cn(
        "group/option flex w-full min-w-0 items-center rounded-md border transition-colors",
        selected ? "border-primary bg-muted" : "border-border hover:bg-muted",
      )}
    >
      <span className="ml-3 flex shrink-0 items-center">{control}</span>
      <Label
        htmlFor={optionId}
        className="min-w-0 flex-1 cursor-pointer px-3 py-2 text-sm font-normal"
      >
        {option ? (
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
              {option.text}
            </span>
            {option.recommended && (
              <Badge variant="secondary">{t.recommended}</Badge>
            )}
          </span>
        ) : (
          label
        )}
      </Label>
      {option && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="m-0.5 self-center opacity-0 transition-opacity group-hover/option:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          aria-label={`${t.copyOption.value}: ${option.text}`}
          title={t.copyOption.value}
          onClick={(event) => {
            event.stopPropagation();
            handleCopyOption(option.text);
          }}
        >
          <CopyIcon />
        </Button>
      )}
    </div>
  );
}

export type AskFooterProps = ComponentProps<"div">;

export function AskFooter({ className, ...props }: AskFooterProps) {
  const {
    questions,
    isMultiQuestion,
    drafts,
    activeIndex,
    remaining,
    loading,
    isExpired,
    isDisabled,
    resetToRecommended,
    goNext,
    goPrevious,
    submit,
  } = useAsk();
  const t = useAgentMessages("ask");
  const isLastQuestion = activeIndex >= questions.length - 1;
  const showResetToRecommended = !isDraftsMatchingRecommended(
    questions,
    drafts,
  );

  const submitContent = (
    <>
      {loading && (
        <Loader2 data-icon="inline-start" className="animate-spin" />
      )}
      {loading
        ? t.submitting.value
        : isMultiQuestion
          ? t.confirmAnswer.value
          : t.submit.value}
    </>
  );

  return (
    <div
      className={cn(
        "flex w-full flex-wrap items-center justify-between gap-3",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
        <span className="inline-flex items-center gap-1.5">
          <ClockIcon className="size-3" aria-hidden="true" />
          <span>
            {loading
              ? t.submitting.value
              : isExpired
                ? t.timeout.value
                : formatWorkingDuration(0, remaining * 1000)}
          </span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {showResetToRecommended && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isDisabled}
            onClick={resetToRecommended}
          >
            <RotateCcwIcon className="size-3.5" />
            <span>{t.resetToRecommended}</span>
          </Button>
        )}
        {isMultiQuestion && activeIndex > 0 && (
          <Button type="button" variant="ghost" size="sm" onClick={goPrevious}>
            <ChevronLeftIcon data-icon="inline-start" />
            <span>{t.previousQuestion}</span>
          </Button>
        )}
        {isMultiQuestion && !isLastQuestion ? (
          <Button type="button" size="sm" onClick={goNext}>
            <span>{t.nextQuestion}</span>
            <ChevronRightIcon data-icon="inline-end" />
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            disabled={isDisabled}
            onClick={submit}
          >
            {submitContent}
          </Button>
        )}
      </div>
    </div>
  );
}
