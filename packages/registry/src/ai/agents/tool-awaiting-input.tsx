"use client";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CheckCircleIcon,
  ChevronDownIcon,
  CircleIcon,
  ClockIcon,
  Loader2,
  PauseIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useEventEmitter } from "ahooks";
import { useAgentMessages } from "../../i18n/runtime";

import { useApiRequest } from "../../api/hooks/use-api-request";
import { Alert } from "../../ui/components/alert";
import { Badge } from "../../ui/components/badge";
import { Button } from "../../ui/components/button";
import { toast } from "../../ui/components/sonner";
import { cn } from "../../ui/lib/utils";

import {
  Ask,
  AskDetails,
  AskFooter,
  AskOptions,
  AskTitle,
} from "../components/ask";
import {
  type AskUserQuestionItem,
  type AskUserQuestionItemAnswer,
  type AskUserQuestionOption,
  normalizeAskUserQuestions,
} from "../hooks/use-chat/schema";
import {
  type UserInputAnswerOutput,
  useFetchUserInputStatus,
} from "../hooks/use-chat/use-hitl";
import type {
  AskCardDraftSnapshot,
  AskUserQuestionAnswer,
} from "../lib/ask-user-question";
import { useAiChatContext } from "./context";
import {
  type UserInputAnswerEvent,
  useOptionalAiChatContextEvent,
} from "./events";

const FOCUS_HIGHLIGHT_MS = 1800;

type AskQuestionViewStatus =
  | "checking"
  | "pending"
  | "submitting"
  | "answered"
  | "interrupted"
  | "expired"
  | "failed";

export type ToolAwaitingInputProps = {
  conversationId?: string;
  messageId?: string;
  questionId: string;
  question: string;
  questionDetails: string;
  options: (AskUserQuestionOption | string)[];
  multiple: boolean;
  /** 单卡多题完整列表；缺省时由顶层单题字段自动退化为单元素数组。 */
  questions?: AskUserQuestionItem[];
  serverNow?: Date | string | null;
  timeoutSeconds: number;
  /** 所属消息或工具是否已中断。 */
  interrupted: boolean;
  onAnswer?: (answer: AskUserQuestionAnswer) => Promise<UserInputAnswerOutput>;
  selectedOptions?: string[];
  customInput?: string | null;
  /** 已回答的多题明细（来自服务端 ToolExtensionInfo）。 */
  answers?: AskUserQuestionItemAnswer[];
  /** 会话级内存中已记录的本地回答（免疫虚拟列表滚出卸载，防止重挂后误显为已过期）。 */
  localAnswer?: AskUserQuestionAnswer;
  /** 跨入口共享的提交锁状态（例如底部输入框正在提交同一道提问）。 */
  externalSubmitting?: boolean;
  /** 定位聚焦触发序号；每次递增时滚动卡片到视口并短暂高亮。 */
  focusNonce?: number;
  /** 会话内存中缓存的作答草稿（免疫虚拟列表滚出卸载）。 */
  draft?: AskCardDraftSnapshot;
  /** 作答草稿变化时写回会话内存缓存。 */
  onDraftChange?: (snapshot: AskCardDraftSnapshot) => void;
};

/** 工具等待用户输入交互组件（支持单题与单卡多题）。 */
export function ToolAwaitingInput({
  conversationId,
  messageId,
  questionId,
  question,
  questionDetails,
  options,
  multiple,
  questions,
  serverNow,
  timeoutSeconds,
  interrupted,
  onAnswer,
  selectedOptions: completedSelectedOptions,
  customInput: completedCustomInput,
  answers: completedAnswers,
  localAnswer,
  externalSubmitting = false,
  focusNonce,
  draft,
  onDraftChange,
}: ToolAwaitingInputProps) {
  const t = useAgentMessages("tool-awaiting-input");
  const { httpClient } = useAiChatContext();
  const chatEvents = useOptionalAiChatContextEvent();
  const fallbackUserInputAnswerEvent = useEventEmitter<UserInputAnswerEvent>();
  const resolvedUserInputAnswerEvent =
    chatEvents?.userInputAnswerEvent ?? fallbackUserInputAnswerEvent;
  const fetchUserInputStatus = useFetchUserInputStatus(httpClient);
  const { runAsync: fetchStatus } = useApiRequest(fetchUserInputStatus, {
    manual: true,
    disableErrorNotification: true,
  });

  const normalizedPropQuestions = useMemo(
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

  const effectiveCompletedSelectedOptions =
    completedSelectedOptions ?? localAnswer?.selectedOptions;
  const effectiveCompletedCustomInput =
    completedSelectedOptions !== undefined
      ? completedCustomInput
      : localAnswer?.customInput;
  const effectiveCompletedAnswers =
    completedAnswers && completedAnswers.length > 0
      ? completedAnswers
      : localAnswer?.answers;
  const hasCompletedAnswer =
    effectiveCompletedSelectedOptions !== undefined ||
    Boolean(effectiveCompletedAnswers && effectiveCompletedAnswers.length > 0);

  const rootRef = useRef<HTMLDivElement>(null);
  const lastFocusNonceRef = useRef<number | undefined>(undefined);
  const [highlighted, setHighlighted] = useState(false);
  const fetchStatusRef = useRef(fetchStatus);
  const onAnswerRef = useRef(onAnswer);
  const submittingRef = useRef(false);
  const answeredRef = useRef(hasCompletedAnswer);
  const statusCheckIdRef = useRef(0);
  const [viewStatus, setViewStatus] = useState<AskQuestionViewStatus>(
    hasCompletedAnswer
      ? "answered"
      : interrupted
        ? "interrupted"
        : "checking",
  );
  const [currentQuestion, setCurrentQuestion] = useState(question);
  const [currentQuestionDetails, setCurrentQuestionDetails] =
    useState(questionDetails);
  const [currentOptions, setCurrentOptions] = useState<(AskUserQuestionOption | string)[]>(options);
  const [currentMultiple, setCurrentMultiple] = useState(multiple);
  const [currentQuestions, setCurrentQuestions] = useState<
    AskUserQuestionItem[]
  >(normalizedPropQuestions);
  const [answeredSelectedOptions, setAnsweredSelectedOptions] = useState(
    effectiveCompletedSelectedOptions ?? [],
  );
  const [answeredCustomInput, setAnsweredCustomInput] = useState(
    effectiveCompletedCustomInput?.trim() ?? "",
  );
  const [answeredItems, setAnsweredItems] = useState<
    AskUserQuestionItemAnswer[]
  >(effectiveCompletedAnswers ?? []);

  const canAnswer = Boolean(onAnswer);

  useEffect(() => {
    fetchStatusRef.current = fetchStatus;
    onAnswerRef.current = onAnswer;
    if (hasCompletedAnswer) answeredRef.current = true;
  }, [fetchStatus, hasCompletedAnswer, onAnswer]);

  const applyStatus = useCallback(async () => {
    const statusCheckId = statusCheckIdRef.current + 1;
    statusCheckIdRef.current = statusCheckId;

    if (hasCompletedAnswer) {
      answeredRef.current = true;
      setAnsweredSelectedOptions(effectiveCompletedSelectedOptions ?? []);
      setAnsweredCustomInput(effectiveCompletedCustomInput?.trim() ?? "");
      setAnsweredItems(effectiveCompletedAnswers ?? []);
      setViewStatus("answered");
      return;
    }
    if (answeredRef.current) {
      setViewStatus("answered");
      return;
    }
    if (interrupted) {
      setViewStatus("interrupted");
      return;
    }
    if (!canAnswer || !conversationId || !messageId) {
      setViewStatus("expired");
      return;
    }

    setViewStatus("checking");
    try {
      const status = await fetchStatusRef.current(
        questionId,
        conversationId,
        messageId,
      );
      if (statusCheckId !== statusCheckIdRef.current) return;
      if (!status.pending) {
        setViewStatus("expired");
        return;
      }
      const nextQuestion = status.question ?? question;
      const nextQuestionDetails = status.questionDetails ?? "";
      const nextOptions = status.options ?? [];
      const nextMultiple = status.multiple ?? false;
      setCurrentQuestion(nextQuestion);
      setCurrentQuestionDetails(nextQuestionDetails);
      setCurrentOptions(nextOptions);
      setCurrentMultiple(nextMultiple);
      setCurrentQuestions(
        normalizeAskUserQuestions({
          question: nextQuestion,
          questionDetails: nextQuestionDetails,
          options: nextOptions,
          multiple: nextMultiple,
          questions: status.questions,
        }),
      );
      setViewStatus("pending");
    } catch {
      if (statusCheckId !== statusCheckIdRef.current) return;
      setViewStatus("failed");
    }
  }, [
    canAnswer,
    conversationId,
    effectiveCompletedAnswers,
    effectiveCompletedCustomInput,
    effectiveCompletedSelectedOptions,
    hasCompletedAnswer,
    interrupted,
    messageId,
    question,
    questionId,
  ]);

  useEffect(() => {
    void applyStatus();
    return () => {
      statusCheckIdRef.current += 1;
    };
  }, [applyStatus]);

  // 底部输入框提交回答成功后，实时将提问卡片切换为已回答态并回显结果。
  resolvedUserInputAnswerEvent.useSubscription((event) => {
    if (event.questionId !== questionId) return;
    if (
      conversationId &&
      event.conversationId &&
      event.conversationId !== conversationId
    ) {
      return;
    }
    if (messageId && event.messageId && event.messageId !== messageId) return;
    answeredRef.current = true;
    statusCheckIdRef.current += 1;
    setAnsweredSelectedOptions(event.selectedOptions ?? []);
    setAnsweredCustomInput(event.customInput?.trim() ?? "");
    setAnsweredItems(event.answers ?? []);
    setViewStatus("answered");
  });

  // 响应底部提问贴片的「定位到提问」操作：滚动卡片至视口并短暂高亮。
  useEffect(() => {
    if (focusNonce === undefined || focusNonce === lastFocusNonceRef.current) {
      return;
    }
    lastFocusNonceRef.current = focusNonce;
    const frame = window.requestAnimationFrame(() => {
      rootRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    setHighlighted(true);
    const timer = window.setTimeout(() => {
      setHighlighted(false);
    }, FOCUS_HIGHLIGHT_MS);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [focusNonce]);

  const handleAnswer = useCallback(
    async (answer: AskUserQuestionAnswer) => {
      const submitAnswer = onAnswerRef.current;
      if (
        !submitAnswer ||
        !conversationId ||
        !messageId ||
        submittingRef.current ||
        externalSubmitting
      )
        return;
      submittingRef.current = true;
      const submitStatusCheckId = statusCheckIdRef.current;
      setViewStatus("submitting");
      try {
        const result = await submitAnswer(answer);
        if (result.success) {
          answeredRef.current = true;
          setAnsweredSelectedOptions(answer.selectedOptions);
          setAnsweredCustomInput(answer.customInput?.trim() ?? "");
          setAnsweredItems(answer.answers ?? []);
          setViewStatus("answered");
          return;
        }
        if (submitStatusCheckId !== statusCheckIdRef.current) return;
        toast.warning(result.message ?? t.unavailable.value);
        setViewStatus("expired");
      } catch (error) {
        if (submitStatusCheckId !== statusCheckIdRef.current) return;
        const errorMessage =
          error instanceof Error && error.message.trim()
            ? error.message
            : t.submitFailed.value;
        toast.error(errorMessage);
        await applyStatus();
      } finally {
        submittingRef.current = false;
      }
    },
    [
      applyStatus,
      conversationId,
      externalSubmitting,
      messageId,
      t.submitFailed,
      t.unavailable,
    ],
  );

  const highlightClassName = highlighted ? "ring-2 ring-primary/50" : undefined;

  if (viewStatus === "pending" || viewStatus === "submitting") {
    return (
      <div ref={rootRef} className="w-full min-w-0 max-w-full">
        <Ask
          className={cn("transition-shadow", highlightClassName)}
          question={currentQuestion}
          questionDetails={currentQuestionDetails}
          options={currentOptions}
          multiple={currentMultiple}
          questions={currentQuestions}
          serverNow={serverNow}
          timeoutSeconds={timeoutSeconds}
          onAnswer={handleAnswer}
          loading={viewStatus === "submitting" || externalSubmitting}
          initialDraft={draft}
          onDraftChange={onDraftChange}
        >
          <AskTitle />
          <AskDetails />
          <AskOptions />
          <AskFooter />
        </Ask>
      </div>
    );
  }

  // 终态优先使用消息自身携带的问题；简要事件缺少多题列表时回退到服务端复核得到的完整问题。
  const summaryQuestions =
    currentQuestions.length > normalizedPropQuestions.length
      ? currentQuestions
      : normalizedPropQuestions;
  const summaryRows = resolveSummaryRows({
    status: viewStatus,
    questions: summaryQuestions,
    answeredItems,
    answeredSelectedOptions,
    answeredCustomInput,
  });
  const globalCustomInput =
    viewStatus === "answered" &&
    summaryQuestions.length >= 2 &&
    answeredItems.length === 0
      ? answeredCustomInput
      : "";

  return (
    <div ref={rootRef} className="w-full min-w-0 max-w-full">
      <AskSummary
        className={cn("transition-shadow", highlightClassName)}
        status={viewStatus}
        rows={summaryRows}
        globalCustomInput={globalCustomInput}
        onRetry={() => void applyStatus()}
      />
    </div>
  );
}

type AskSummaryStatus = Exclude<AskQuestionViewStatus, "pending" | "submitting">;

interface AskSummaryRow {
  item: AskUserQuestionItem;
  /** 该题的回答；未回答（中断、过期等）或整卡整体补充时缺省。 */
  answer?: AskUserQuestionItemAnswer;
}

/** 将各来源的回答结果对齐到题目，生成统一的只读摘要行。 */
function resolveSummaryRows({
  status,
  questions,
  answeredItems,
  answeredSelectedOptions,
  answeredCustomInput,
}: {
  status: AskSummaryStatus;
  questions: AskUserQuestionItem[];
  answeredItems: AskUserQuestionItemAnswer[];
  answeredSelectedOptions: string[];
  answeredCustomInput: string;
}): AskSummaryRow[] {
  if (status !== "answered") return questions.map((item) => ({ item }));

  if (answeredItems.length > 0) {
    return answeredItems.map((answer, index) => {
      const title = (answer.question ?? "").trim();
      const selected = answer.selectedOptions ?? [];
      const item =
        (title
          ? questions.find((question) => question.question === title)
          : undefined) ??
        questions[index] ?? {
          question: title || `#${index + 1}`,
          questionDetails: "",
          options: [],
          multiple: selected.length > 1,
        };
      return { item, answer };
    });
  }

  const [firstQuestion] = questions;
  if (questions.length === 1 && firstQuestion) {
    return [
      {
        item: firstQuestion,
        answer: {
          question: firstQuestion.question,
          selectedOptions: answeredSelectedOptions,
          customInput: answeredCustomInput || null,
        },
      },
    ];
  }

  // 多题整卡整体补充：逐题不单独作答，补充内容由摘要底部统一展示。
  return questions.map((item) => ({ item }));
}

/**
 * 提问卡片终态（已回答、已中断、已失效、状态确认中、确认失败）的统一只读摘要。
 *
 * 默认每题一行「题目 → 回答」，展开后显示题目说明与全部选项（高亮已选项）。
 */
function AskSummary({
  className,
  status,
  rows,
  globalCustomInput,
  onRetry,
}: {
  className?: string;
  status: AskSummaryStatus;
  rows: AskSummaryRow[];
  globalCustomInput: string;
  onRetry: () => void;
}) {
  const t = useAgentMessages("tool-awaiting-input");
  const [expanded, setExpanded] = useState(false);
  const isMultiQuestion = rows.length >= 2;
  const canExpand = rows.some(
    ({ item }) => item.options.length > 0 || item.questionDetails.trim(),
  );

  const statusIcon =
    status === "answered" ? (
      <CheckCircleIcon className="size-4 shrink-0 text-success" />
    ) : status === "interrupted" ? (
      <PauseIcon className="size-4 shrink-0 text-muted-foreground" />
    ) : status === "checking" ? (
      <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
    ) : status === "failed" ? (
      <TriangleAlertIcon className="size-4 shrink-0 text-destructive" />
    ) : (
      <ClockIcon className="size-4 shrink-0 text-muted-foreground" />
    );

  const statusText =
    status === "answered"
      ? isMultiQuestion
        ? t.answeredMulti({ count: rows.length })
        : t.answered
      : status === "interrupted"
        ? t.interrupted
        : status === "checking"
          ? t.checkingStatus
          : status === "failed"
            ? t.statusFailed
            : t.unavailable;

  return (
    <Alert
      data-slot="ask-summary"
      data-status={status}
      className={cn(
        "not-prose flex w-full min-w-0 max-w-full flex-col items-stretch gap-2",
        className,
      )}
    >
      <div className="flex w-full min-w-0 items-start justify-between gap-2">
        <div
          className={cn(
            "flex min-w-0 items-start gap-2 text-sm",
            status === "failed" ? "text-destructive" : "text-muted-foreground",
            status === "answered" && "font-medium text-foreground",
          )}
        >
          <span className="flex h-5 items-center">{statusIcon}</span>
          <span className="min-w-0 break-words">{statusText}</span>
          {isMultiQuestion && status !== "answered" && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground tabular-nums">
              {t.multiQuestionCount({ count: rows.length })}
            </span>
          )}
        </div>
        {canExpand && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 shrink-0 px-2 text-xs"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            <span>{expanded ? t.hideDetails : t.showDetails}</span>
            <ChevronDownIcon
              data-icon="inline-end"
              className={cn("transition-transform", expanded && "rotate-180")}
            />
          </Button>
        )}
      </div>

      <ol className="flex w-full min-w-0 flex-col gap-1.5">
        {rows.map(({ item, answer }, index) => {
          const customAnswer = answer?.customInput?.trim() ?? "";
          const selectedText = (answer?.selectedOptions ?? []).join("、");
          const hasAnswer = Boolean(customAnswer || selectedText);
          return (
            <li
              key={`${index}:${item.question}`}
              data-slot="ask-summary-item"
              className={cn(
                "flex w-full min-w-0 flex-col gap-1.5 rounded-md border bg-background px-3 py-2 text-sm",
                hasAnswer ? "border-success/40" : "border-border",
              )}
            >
              <div className="flex items-start gap-2 text-foreground">
                {isMultiQuestion && (
                  <span className="inline-flex h-5 shrink-0 items-center rounded bg-muted px-1.5 text-xs text-muted-foreground tabular-nums">
                    {t.questionLabel({ index: index + 1 })}
                  </span>
                )}
                <span
                  data-slot="ask-summary-question"
                  className="min-w-0 flex-1 whitespace-pre-wrap break-words font-medium"
                >
                  {item.question}
                </span>
                <Badge variant="outline" className="shrink-0">
                  {item.multiple ? t.multipleChoice : t.singleChoice}
                </Badge>
              </div>
              {hasAnswer && (
                <div className="flex items-start gap-2 text-foreground">
                  <CheckCircleIcon className="mt-0.5 size-4 shrink-0 text-success" />
                  {customAnswer && (
                    <Badge variant="secondary" className="shrink-0">
                      {t.customAnswerLabel}
                    </Badge>
                  )}
                  <span className="min-w-0 whitespace-pre-wrap break-words">
                    {customAnswer || selectedText}
                  </span>
                </div>
              )}
              {expanded && (
                <>
                  {item.questionDetails.trim() && (
                    <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">
                      {item.questionDetails}
                    </p>
                  )}
                  <ReadonlyQuestionOptions
                    options={item.options}
                    selectedOptions={customAnswer ? [] : (answer?.selectedOptions ?? [])}
                    recommendedLabel={t.recommended}
                  />
                </>
              )}
            </li>
          );
        })}
      </ol>

      {globalCustomInput && (
        <div className="flex w-full min-w-0 items-start gap-2 rounded-md border border-success/40 bg-background px-3 py-2 text-sm">
          <CheckCircleIcon className="mt-0.5 size-4 shrink-0 text-success" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-xs font-medium text-muted-foreground">
              {t.globalCustomAnswerLabel}
            </span>
            <span className="min-w-0 whitespace-pre-wrap break-words">
              {globalCustomInput}
            </span>
          </div>
        </div>
      )}

      {status === "failed" && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={onRetry}
        >
          {t.retryStatus}
        </Button>
      )}
    </Alert>
  );
}

function ReadonlyQuestionOptions({
  options,
  selectedOptions,
  recommendedLabel,
}: {
  options: (AskUserQuestionOption | string)[];
  selectedOptions: string[];
  recommendedLabel: ReactNode;
}) {
  if (options.length === 0) return null;

  return (
    <div className="flex w-full min-w-0 max-w-full flex-col gap-1.5">
      {options.map((option) => {
        const isSelected = selectedOptions.includes((typeof option === 'string' ? option : option.text));
        return (
          <div
            key={(typeof option === 'string' ? option : option.text)}
            data-selected={isSelected}
            className={cn(
              "flex w-full min-w-0 items-center gap-2 rounded-md border px-3 py-1.5 text-sm",
              isSelected ? "border-success/40 bg-muted" : "border-border",
            )}
          >
            {isSelected ? (
              <CheckCircleIcon className="size-4 shrink-0 text-success" />
            ) : (
              <CircleIcon className="size-4 shrink-0 text-muted-foreground" />
            )}
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
              {(typeof option === 'string' ? option : option.text)}
            </span>
            {(typeof option !== 'string' && option.recommended) && (
              <Badge variant="secondary">{recommendedLabel}</Badge>
            )}
          </div>
        );
      })}
    </div>
  );
}
