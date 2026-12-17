/**
 * 计划审批交互组件
 *
 * 当后端通过 tool-execution 事件推送 submit_plan + planApproval 扩展时，
 * 渲染专有计划审阅卡片：
 * - 单层卡片结构，顶栏常驻标题、版本序号与专有终态状态徽标
 * - 正文自然高度预览 + 一键展开全文 + Dialog 全屏阅读，消除嵌套小滚动窗
 * - 清晰主次按钮决策区（批准并开始执行 / 要求修改），共享会话级提交锁与决策回显
 *
 * @author 思追(shaco)
 */
"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDownIcon,
  ClipboardListIcon,
  ClockIcon,
  CopyIcon,
  Loader2,
  Maximize2Icon,
  MessageSquareDiffIcon,
  PauseCircleIcon,
  RotateCcwIcon,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";
import { AutosizeTextarea } from "../../ui/components/autosize-textarea";
import { Badge } from "../../ui/components/badge";
import { Button } from "../../ui/components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../ui/components/collapsible";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../ui/components/dialog";
import { toast } from "../../ui/components/sonner";
import { cn } from "../../ui/lib/utils";
import { MessageResponse } from "../components/message";
import { ToolCallStatusEnum } from "../hooks/use-chat/schema";
import type {
  PlanApprovalHandlerResult,
  PlanApprovalOutput,
} from "../hooks/use-chat/use-hitl";
import { usePlanIntermediateFileContentRequest } from "../hooks/use-chat/use-file-content-callback";
import { useServerCountdown } from "../hooks/use-chat/use-server-countdown";
import { formatWorkingDuration } from "../lib/time";
import { useAiChatContext } from "./context";
import type { ToolPlanApprovalMeta } from "./tool-presentation-projection";
import type { PlanApprovalDecisionRecord } from "./use-plan-approval-state";

export type PlanApprovalBlockProps = {
  /** 计划审批静态快照文件 ID */
  previewFileId: number;
  /** 计划审批所属消息 ID */
  messageId: string;
  /** 计划审批所属工具 ID（用于复合键状态索引与定位） */
  toolId?: string;
  /** 卡片标题（优先使用后端工具业务摘要） */
  title?: string;
  /** 同一消息内的版本元数据 */
  versionMeta?: ToolPlanApprovalMeta;
  /** 服务端生成审批事件时的 UTC 时间 */
  serverNow: Date | string;
  /** 服务端定义的审批截止 UTC 时间 */
  approvalTimeoutAt: Date | string;
  /** 当前工具状态 */
  status: string;
  /** 审批回调（支持异步返回审批结果或兼容 void） */
  onApprove?: (
    approved: boolean,
    feedback?: string,
  ) => PlanApprovalHandlerResult;
  /** 是否处于会话级提交互斥锁中 */
  submitting?: boolean;
  /** 会话级持久化的本地决策摘要（免疫虚拟滚动卸载） */
  localDecision?: PlanApprovalDecisionRecord;
  /** 受控展开状态 */
  open?: boolean;
  /** 非受控默认展开状态 */
  defaultOpen?: boolean;
  /** 展开状态变化回调 */
  onOpenChange?: (open: boolean) => void;
  /** 定位聚焦触发序号；每次递增时滚动卡片到视口并短暂高亮 */
  focusNonce?: number;
  /** 是否已禁用 */
  disabled?: boolean;
};

/** 终态集合 */
const FINAL_STATES: ReadonlySet<string> = new Set([
  ToolCallStatusEnum.Success,
  ToolCallStatusEnum.ApprovalResponded,
  ToolCallStatusEnum.ApprovalDenied,
  ToolCallStatusEnum.Blocked,
  ToolCallStatusEnum.Skipped,
  ToolCallStatusEnum.NoResult,
  ToolCallStatusEnum.Error,
  ToolCallStatusEnum.Timeout,
  ToolCallStatusEnum.Interrupted,
]);

/** 预览折叠高度阈值（像素），超过时提供“展开完整计划”切换，避免嵌套滚动条。 */
const COLLAPSED_PREVIEW_HEIGHT = 340;
const FOCUS_HIGHLIGHT_MS = 1800;

/**
 * 计划审批交互组件
 */
export function PlanApprovalBlock(props: PlanApprovalBlockProps) {
  const { conversationId } = useAiChatContext();

  if (!conversationId) return null;

  return <PlanApprovalBlockContent {...props} conversationId={conversationId} />;
}

function PlanApprovalBlockContent({
  previewFileId,
  messageId,
  toolId,
  title,
  versionMeta,
  serverNow,
  approvalTimeoutAt,
  status,
  onApprove,
  submitting = false,
  localDecision,
  open,
  defaultOpen = true,
  onOpenChange,
  focusNonce,
  disabled = false,
  conversationId,
}: PlanApprovalBlockProps & { conversationId: string }) {
  const t = useAgentMessages("plan-approval-block");
  const { httpClient } = useAiChatContext();
  const {
    data: planContent,
    loading,
    error,
  } = usePlanIntermediateFileContentRequest(
    httpClient,
    conversationId,
    messageId,
    previewFileId,
  );

  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const [fallbackDecision, setFallbackDecision] = useState<
    PlanApprovalDecisionRecord | undefined
  >(undefined);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [contentExpanded, setContentExpanded] = useState(false);
  const [contentOverflow, setContentOverflow] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const contentMeasureRef = useRef<HTMLDivElement>(null);
  const lastFocusNonceRef = useRef<number | undefined>(undefined);

  const isControlledOpen = open !== undefined;
  const resolvedOpen = isControlledOpen ? open : internalOpen;
  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!isControlledOpen) setInternalOpen(nextOpen);
      onOpenChange?.(nextOpen);
    },
    [isControlledOpen, onOpenChange],
  );

  const effectiveDecision = localDecision ?? fallbackDecision;
  const isSubmitting = submitting || localSubmitting;
  const isFinal = FINAL_STATES.has(status);
  const isAwaitingApproval =
    status === ToolCallStatusEnum.AwaitingApproval && !effectiveDecision;
  const { remainingSeconds, isTimeout } = useServerCountdown(
    { serverNow, timeoutAt: approvalTimeoutAt },
    { enabled: isAwaitingApproval },
  );
  const isCountdownExpired = isAwaitingApproval && isTimeout;
  const isActionDisabled =
    disabled ||
    !onApprove ||
    isSubmitting ||
    isFinal ||
    Boolean(effectiveDecision) ||
    isCountdownExpired;

  // 响应两阶段定位：虚拟行挂载且命中 focusNonce 时平滑滚到卡片并短暂高亮。
  useEffect(() => {
    if (focusNonce === undefined || focusNonce === lastFocusNonceRef.current) {
      return;
    }
    lastFocusNonceRef.current = focusNonce;
    handleOpenChange(true);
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
  }, [focusNonce, handleOpenChange]);

  // 测量计划正文是否超过折叠预览高度。
  useLayoutEffect(() => {
    if (!resolvedOpen || loading || error || !planContent) {
      setContentOverflow(false);
      return;
    }
    const element = contentMeasureRef.current;
    if (!element) return;
    const updateOverflow = () => {
      setContentOverflow(element.scrollHeight > COLLAPSED_PREVIEW_HEIGHT + 24);
    };
    updateOverflow();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateOverflow);
    observer.observe(element);
    return () => observer.disconnect();
  }, [error, loading, planContent, resolvedOpen]);

  const executeApproval = useCallback(
    async (approved: boolean, note?: string) => {
      if (isActionDisabled || !onApprove) return;
      const trimmedNote = note?.trim() || undefined;
      setLocalSubmitting(true);
      try {
        const raw = await Promise.resolve(onApprove(approved, trimmedNote));
        const normalized: PlanApprovalOutput =
          raw === undefined ? { success: true } : raw;
        if (normalized.success) {
          if (!localDecision) {
            setFallbackDecision({
              decision: approved ? "approved" : "rejected",
              feedback: trimmedNote,
            });
          }
          setShowRejectForm(false);
          setFeedback("");
        }
      } finally {
        setLocalSubmitting(false);
      }
    },
    [isActionDisabled, localDecision, onApprove],
  );

  const handleApprove = useCallback(() => {
    void executeApproval(true);
  }, [executeApproval]);

  const handleSubmitChanges = useCallback(() => {
    void executeApproval(false, feedback);
  }, [executeApproval, feedback]);

  const handleCopyPlan = useCallback(async () => {
    if (!planContent) return;
    try {
      await navigator.clipboard.writeText(planContent);
      toast.success(t.copiedPlan);
    } catch {
      toast.error(t.copyPlanFailed);
    }
  }, [planContent, t.copiedPlan, t.copyPlanFailed]);

  const renderHeaderStatusBadge = () => {
    if (isSubmitting) {
      return (
        <Badge
          variant="secondary"
          className="gap-1 rounded-full bg-muted text-xs text-info"
        >
          <Loader2 className="size-3 animate-spin" />
          <span>{t.submitting}</span>
        </Badge>
      );
    }

    if (isCountdownExpired || status === ToolCallStatusEnum.Timeout) {
      return (
        <Badge
          variant="secondary"
          className="gap-1 rounded-full bg-muted text-xs text-muted-foreground"
        >
          <ClockIcon className="size-3" />
          <span>{t.timeout}</span>
        </Badge>
      );
    }

    if (effectiveDecision) {
      return effectiveDecision.decision === "approved" ? (
        <Badge
          variant="secondary"
          className="gap-1 rounded-full bg-muted text-xs text-success"
        >
          <CheckCircle2 className="size-3" />
          <span>{t.approved}</span>
        </Badge>
      ) : (
        <Badge
          variant="secondary"
          className="gap-1 rounded-full bg-muted text-xs text-warning"
        >
          <RotateCcwIcon className="size-3" />
          <span>{t.rejected}</span>
        </Badge>
      );
    }

    switch (status) {
      case ToolCallStatusEnum.AwaitingApproval:
        return (
          <Badge
            variant="secondary"
            className="gap-1 rounded-full bg-muted text-xs text-warning"
          >
            <ClockIcon className="size-3" />
            <span>{t.awaitingApproval}</span>
          </Badge>
        );
      case ToolCallStatusEnum.Success:
        return (
          <Badge
            variant="secondary"
            className="gap-1 rounded-full bg-muted text-xs text-success"
          >
            <CheckCircle2 className="size-3" />
            <span>{t.approved}</span>
          </Badge>
        );
      case ToolCallStatusEnum.ApprovalResponded:
        return (
          <Badge
            variant="secondary"
            className="gap-1 rounded-full bg-muted text-xs text-info"
          >
            <CheckCircle2 className="size-3" />
            <span>{t.approvalSubmitted}</span>
          </Badge>
        );
      case ToolCallStatusEnum.ApprovalDenied:
      case ToolCallStatusEnum.Blocked:
        return (
          <Badge
            variant="secondary"
            className="gap-1 rounded-full bg-muted text-xs text-warning"
          >
            <RotateCcwIcon className="size-3" />
            <span>{t.rejected}</span>
          </Badge>
        );
      case ToolCallStatusEnum.Interrupted:
      case ToolCallStatusEnum.Skipped:
        return (
          <Badge
            variant="secondary"
            className="gap-1 rounded-full bg-muted text-xs text-muted-foreground"
          >
            <PauseCircleIcon className="size-3" />
            <span>{t.skipped}</span>
          </Badge>
        );
      default:
        return null;
    }
  };

  const displayTitle = title?.trim() || t.planTitle.value;
  const showVersionBadge = Boolean(
    versionMeta && versionMeta.totalVersions > 1,
  );
  const showLatestBadge = Boolean(
    showVersionBadge && versionMeta?.isLatest,
  );
  const showDecisionSummary = Boolean(effectiveDecision);

  return (
    <div
      ref={rootRef}
      data-slot="plan-approval-card"
      data-message-id={messageId}
      data-tool-id={toolId}
      className={cn(
        "not-prose min-w-0 w-full max-w-full overflow-hidden rounded-lg border bg-card transition-shadow",
        isAwaitingApproval ? "border-primary/60" : "border-border",
        highlighted && "ring-2 ring-primary",
      )}
    >
      <Collapsible open={resolvedOpen} onOpenChange={handleOpenChange}>
        <CollapsibleTrigger
          aria-label={t.togglePlanCard.value}
          className={cn(
            "group flex w-full items-center justify-between gap-3 border-l-2 bg-card px-3.5 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            isAwaitingApproval ? "border-l-primary" : "border-l-border",
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-primary">
              <ClipboardListIcon className="size-3.5" aria-hidden="true" />
            </span>
            <span
              className="line-clamp-1 min-w-0 text-sm font-semibold text-foreground"
              title={displayTitle}
            >
              {displayTitle}
            </span>
            {showVersionBadge && versionMeta && (
              <Badge
                variant="outline"
                className="shrink-0 px-1.5 py-0 text-[11px] font-mono text-muted-foreground"
              >
                {t.versionBadge({ version: versionMeta.version })}
              </Badge>
            )}
            {showLatestBadge && (
              <Badge
                variant="secondary"
                className="shrink-0 bg-muted px-1.5 py-0 text-[11px] text-primary"
              >
                {t.latestBadge}
              </Badge>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {renderHeaderStatusBadge()}
            <ChevronDownIcon
              className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </div>
        </CollapsibleTrigger>

        {/* 折叠态下若存在修改意见，紧凑回显一条预览，避免历史版本折叠后看不到当时的修改说明 */}
        {!resolvedOpen && effectiveDecision?.feedback && (
          <div className="flex items-start gap-2 border-t border-border/60 bg-muted/40 px-3.5 py-2 text-xs">
            <MessageSquareDiffIcon
              className="mt-0.5 size-3.5 shrink-0 text-warning"
              aria-hidden="true"
            />
            <span className="line-clamp-2 min-w-0 flex-1 whitespace-pre-wrap break-words text-foreground/85">
              {effectiveDecision.feedback}
            </span>
          </div>
        )}

        <CollapsibleContent className="border-t border-border/70">
          {/* 正文阅读区：自然流高度 + 可折叠预览 + Dialog 全屏阅读，杜绝双层小滚动条 */}
          <div className="px-4 py-3.5">
            {!loading && !error && planContent && (
              <div className="mb-2 flex items-center justify-end gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => void handleCopyPlan()}
                >
                  <CopyIcon className="size-3.5" aria-hidden="true" />
                  <span>{t.copyPlan}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => setFullscreenOpen(true)}
                >
                  <Maximize2Icon className="size-3.5" aria-hidden="true" />
                  <span>{t.viewFullscreen}</span>
                </Button>
              </div>
            )}

            {loading ? (
              <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                <span>{t.loadingPlan}</span>
              </div>
            ) : error ? (
              <div className="rounded-md border border-destructive/30 bg-muted px-3 py-2 text-sm text-destructive">
                {t.planLoadError}
              </div>
            ) : (
              <div className="relative">
                <div
                  ref={contentMeasureRef}
                  className={cn(
                    "min-w-0 break-words",
                    !contentExpanded &&
                      contentOverflow &&
                      "max-h-[340px] overflow-hidden",
                  )}
                >
                  <MessageResponse>
                    {planContent ?? t.noContent.value}
                  </MessageResponse>
                </div>
                {contentOverflow && (
                  <div
                    className={cn(
                      "flex items-center justify-center pt-2",
                      !contentExpanded &&
                        "relative -mt-12 bg-gradient-to-t from-card via-card/95 to-card/0 pt-10",
                    )}
                  >
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setContentExpanded((prev) => !prev)}
                    >
                      {contentExpanded
                        ? t.collapseFullPlan
                        : t.expandFullPlan}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 本地决策回显区（提交成功后即刻展示，虚拟卸载不丢失） */}
          {showDecisionSummary && effectiveDecision && (
            <div className="border-t border-border/70 bg-muted/40 px-4 py-2.5">
              <div className="flex items-start gap-2 text-xs">
                {effectiveDecision.decision === "approved" ? (
                  <CheckCircle2
                    className="mt-0.5 size-3.5 shrink-0 text-success"
                    aria-hidden="true"
                  />
                ) : (
                  <MessageSquareDiffIcon
                    className="mt-0.5 size-3.5 shrink-0 text-warning"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div
                    className={cn(
                      "font-medium",
                      effectiveDecision.decision === "approved"
                        ? "text-success"
                        : "text-warning",
                    )}
                  >
                    {effectiveDecision.decision === "approved"
                      ? t.approvedSummary
                      : t.rejectedSummary}
                  </div>
                  {effectiveDecision.feedback && (
                    <p className="whitespace-pre-wrap break-words text-foreground/85">
                      {effectiveDecision.feedback}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 审批决策区（仅待审批态展示） */}
          {isAwaitingApproval && (
            <div className="border-t border-border/70 bg-muted/30 px-4 py-3">
              {isCountdownExpired ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <ClockIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.timeoutHint}</span>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {onApprove && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="default"
                            disabled={isActionDisabled}
                            onClick={handleApprove}
                          >
                            {isSubmitting && (
                              <Loader2
                                className="size-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            )}
                            <span>
                              {isSubmitting ? t.submitting : t.approve}
                            </span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isActionDisabled}
                            aria-expanded={showRejectForm}
                            onClick={() => setShowRejectForm((prev) => !prev)}
                          >
                            {t.requestChanges}
                          </Button>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground tabular-nums">
                      <ClockIcon className="size-3" aria-hidden="true" />
                      <span>
                        {t.remaining({
                          duration: formatWorkingDuration(
                            0,
                            remainingSeconds * 1000,
                          ),
                        })}
                      </span>
                    </div>
                  </div>

                  {showRejectForm && onApprove && (
                    <div className="space-y-2 rounded-md border border-border bg-background p-3">
                      <AutosizeTextarea
                        value={feedback}
                        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                          setFeedback(e.target.value)
                        }
                        onKeyDown={(
                          e: React.KeyboardEvent<HTMLTextAreaElement>,
                        ) => {
                          if (
                            e.key === "Enter" &&
                            (e.ctrlKey || e.metaKey) &&
                            !isActionDisabled
                          ) {
                            e.preventDefault();
                            handleSubmitChanges();
                          }
                        }}
                        placeholder={t.feedbackPlaceholder.value}
                        minHeight={56}
                        maxHeight={160}
                        className="w-full"
                        disabled={isActionDisabled}
                      />
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isSubmitting}
                          onClick={() => {
                            setShowRejectForm(false);
                            setFeedback("");
                          }}
                        >
                          {t.cancel}
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={isActionDisabled}
                          onClick={handleSubmitChanges}
                        >
                          {isSubmitting && (
                            <Loader2
                              className="size-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {isSubmitting ? t.submitting : t.submitChanges}
                          </span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>

      {/* 全屏/弹窗阅读模式：复用 Dialog 展示完整计划内容 */}
      {planContent && (
        <Dialog open={fullscreenOpen} onOpenChange={setFullscreenOpen}>
          <DialogContent className="flex max-h-[85vh] flex-col gap-3 overflow-hidden sm:max-w-3xl">
            <DialogHeader className="shrink-0">
              <DialogTitle className="flex items-center gap-2 pr-8">
                <ClipboardListIcon
                  className="size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span className="truncate">{displayTitle}</span>
                {showVersionBadge && versionMeta && (
                  <Badge
                    variant="outline"
                    className="shrink-0 px-1.5 py-0 text-xs font-mono"
                  >
                    {t.versionBadge({ version: versionMeta.version })}
                  </Badge>
                )}
              </DialogTitle>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto pr-2">
              <MessageResponse>{planContent}</MessageResponse>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
