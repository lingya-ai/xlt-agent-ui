"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ClipboardListIcon,
  ClockIcon,
  CopyIcon,
  Loader2,
  MessageSquareDiffIcon,
  PauseCircleIcon,
  RefreshCwIcon,
  RotateCcwIcon,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";
import { AutosizeTextarea } from "../../ui/components/autosize-textarea";
import { Badge } from "../../ui/components/badge";
import { Button } from "../../ui/components/button";
import { Empty, EmptyHeader, EmptyTitle } from "../../ui/components/empty";
import { ScrollArea } from "../../ui/components/scroll-area";
import { toast } from "../../ui/components/sonner";
import { cn } from "../../ui/lib/utils";
import { ToolCallStatusEnum } from "../hooks/use-chat/schema";
import { usePlanIntermediateFileContentRequest } from "../hooks/use-chat/use-file-content-callback";
import { useServerCountdown } from "../hooks/use-chat/use-server-countdown";
import { formatWorkingDuration } from "../lib/time";
import { useAgentsChatWorkspaceLayout } from "./agents-chat-workspace-layout";
import { useAiChatContext } from "./context";
import { useAiChatContextEvent } from "./events";
import { PlanDocumentRenderer } from "./plan-visual/plan-document-renderer";
import { useWorkspaceController } from "./workspace-controller";
import type { WorkspacePlanPreviewInput } from "./workspace-tabs-state";

interface WorkspacePlanPreviewPanelProps {
  plan: WorkspacePlanPreviewInput;
}

/**
 * 工作区右侧专有计划快照审阅面板。
 *
 * - 通过 `usePlanIntermediateFileContentRequest` 按不可变静态快照加载计划内容；
 * - 使用 `PlanDocumentRenderer` 渲染声明式视觉卡片与富 Markdown；
 * - 审批操作栏严格绑定当前活跃待审批的 `messageId + previewFileId`，并实时消费会话级 `decision`，
 *   杜绝历史快照误审、v1/v2 串审以及 1s 轮询窗口重复点击。
 */
export function WorkspacePlanPreviewPanel({
  plan,
}: WorkspacePlanPreviewPanelProps) {
  const t = useAgentMessages("workspace-plan-preview");
  const { conversationId: eventConversationId } = useAiChatContextEvent();
  const targetConversationId = plan.conversationId ?? eventConversationId;

  if (!targetConversationId) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t.unavailable}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  return (
    <WorkspacePlanPreviewContent
      plan={plan}
      conversationId={targetConversationId}
    />
  );
}

function WorkspacePlanPreviewContent({
  plan,
  conversationId,
}: {
  plan: WorkspacePlanPreviewInput;
  conversationId: string;
}) {
  const t = useAgentMessages("workspace-plan-preview");
  const { httpClient } = useAiChatContext();
  const controller = useWorkspaceController();
  const { isSplit } = useAgentsChatWorkspaceLayout();

  const {
    data: planContent,
    loading,
    error,
    refresh,
  } = usePlanIntermediateFileContentRequest(
    httpClient,
    conversationId,
    plan.messageId,
    plan.previewFileId,
  );

  const controls = controller.planApprovalControls;
  const snapshotState = controller.resolvePlanSnapshotState?.(
    plan.messageId,
    plan.previewFileId,
  );

  const isTargetSnapshot = Boolean(
    controls?.pending &&
      controls.messageId === plan.messageId &&
      controls.previewFileId === plan.previewFileId,
  );
  const isDisconnectedMode =
    isTargetSnapshot && controls?.mode === "disconnected";
  const activeDecision = isTargetSnapshot ? controls?.decision : undefined;
  const effectiveDecision = activeDecision ?? snapshotState?.decision;
  const isSubmitting = Boolean(isTargetSnapshot && controls?.submitting);
  const showApprovalBar = Boolean(isTargetSnapshot && !activeDecision);

  const { remainingSeconds, isTimeout } = useServerCountdown(
    {
      serverNow: controls?.serverNow ?? "",
      timeoutAt: controls?.approvalTimeoutAt ?? "",
    },
    {
      enabled:
        showApprovalBar &&
        !isDisconnectedMode &&
        Boolean(controls?.serverNow && controls?.approvalTimeoutAt),
    },
  );
  const isCountdownExpired = showApprovalBar && !isDisconnectedMode && isTimeout;
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [feedback, setFeedback] = useState("");
  const trimmedFeedback = feedback.trim();
  const hasFeedbackDraft = trimmedFeedback.length > 0;

  useEffect(() => {
    setShowNoteForm(false);
    setFeedback("");
  }, [plan.messageId, plan.previewFileId]);

  const displayTitle = plan.title?.trim() || t.planTitle.value;
  const showVersionBadge = Boolean(
    plan.version && plan.totalVersions && plan.totalVersions > 1,
  );

  const handleCopyPlan = useCallback(async () => {
    if (!planContent) return;
    try {
      await navigator.clipboard.writeText(planContent);
      toast.success(t.copiedPlan);
    } catch {
      toast.error(t.copyPlanFailed);
    }
  }, [planContent, t.copiedPlan, t.copyPlanFailed]);

  const submitWorkspaceApproval = useCallback(
    async (approved: boolean) => {
      if (
        !showApprovalBar ||
        isCountdownExpired ||
        isSubmitting ||
        !controls?.onApprove
      ) {
        return;
      }
      const note = feedback.trim() || undefined;
      const raw = await Promise.resolve(
        controls.onApprove({
          messageId: plan.messageId,
          toolId: controls.toolId,
          approved,
          ...(note ? { feedback: note } : {}),
          ...(isDisconnectedMode
            ? { previewFileId: plan.previewFileId, disconnected: true }
            : {}),
        }),
      );
      if (raw === undefined || raw.success) {
        setShowNoteForm(false);
        setFeedback("");
      }
    },
    [
      controls,
      feedback,
      isCountdownExpired,
      isDisconnectedMode,
      isSubmitting,
      plan.messageId,
      plan.previewFileId,
      showApprovalBar,
    ],
  );

  const handleApprove = useCallback(() => {
    void submitWorkspaceApproval(true);
  }, [submitWorkspaceApproval]);

  const handleSubmitChanges = useCallback(() => {
    void submitWorkspaceApproval(false);
  }, [submitWorkspaceApproval]);

  const handleReturnToModify = useCallback(() => {
    if (!isSplit) {
      controller.closeWorkspace();
    }
    controls?.onReturnToModify?.();
  }, [controller, controls, isSplit]);

  const renderStatusBadge = () => {
    if (isSubmitting) {
      return (
        <Badge
          variant="secondary"
          className="gap-1 rounded-full bg-muted text-xs text-info"
        >
          <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          <span>{t.submitting}</span>
        </Badge>
      );
    }

    if (
      isCountdownExpired ||
      snapshotState?.status === ToolCallStatusEnum.Timeout ||
      (isDisconnectedMode && controls?.disconnectedReason === "timeout")
    ) {
      return (
        <Badge
          variant="secondary"
          className="gap-1 rounded-full bg-muted text-xs text-muted-foreground"
        >
          <ClockIcon className="size-3" aria-hidden="true" />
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
          <CheckCircle2 className="size-3" aria-hidden="true" />
          <span>{t.approved}</span>
        </Badge>
      ) : (
        <Badge
          variant="secondary"
          className="gap-1 rounded-full bg-muted text-xs text-warning"
        >
          <RotateCcwIcon className="size-3" aria-hidden="true" />
          <span>{t.rejected}</span>
        </Badge>
      );
    }

    if (showApprovalBar && !isDisconnectedMode) {
      return (
        <Badge
          variant="secondary"
          className="gap-1 rounded-full bg-muted text-xs text-warning"
        >
          <ClockIcon className="size-3" aria-hidden="true" />
          <span>{t.awaitingApproval}</span>
        </Badge>
      );
    }

    if (isDisconnectedMode) {
      return (
        <Badge
          variant="secondary"
          className="gap-1 rounded-full bg-muted text-xs text-muted-foreground"
        >
          <PauseCircleIcon className="size-3" aria-hidden="true" />
          <span>{t.skipped}</span>
        </Badge>
      );
    }

    switch (snapshotState?.status) {
      case ToolCallStatusEnum.Success:
        return (
          <Badge
            variant="secondary"
            className="gap-1 rounded-full bg-muted text-xs text-success"
          >
            <CheckCircle2 className="size-3" aria-hidden="true" />
            <span>{t.approved}</span>
          </Badge>
        );
      case ToolCallStatusEnum.ApprovalResponded:
        return (
          <Badge
            variant="secondary"
            className="gap-1 rounded-full bg-muted text-xs text-info"
          >
            <CheckCircle2 className="size-3" aria-hidden="true" />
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
            <RotateCcwIcon className="size-3" aria-hidden="true" />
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
            <PauseCircleIcon className="size-3" aria-hidden="true" />
            <span>{t.skipped}</span>
          </Badge>
        );
      default:
        return null;
    }
  };

  return (
    <div
      data-slot="workspace-plan-preview"
      data-message-id={plan.messageId}
      data-preview-file-id={plan.previewFileId}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
    >
      {/* 顶栏：标题、版本、只读状态徽标与复制操作 */}
      <div className="flex h-12 min-w-0 shrink-0 items-center justify-between gap-2 border-b px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <ClipboardListIcon
            className="size-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span
            className="min-w-0 truncate text-sm font-medium text-foreground"
            title={displayTitle}
          >
            {displayTitle}
          </span>
          {showVersionBadge && plan.version && (
            <Badge
              variant="outline"
              className="shrink-0 px-1.5 py-0 font-mono text-[11px] text-muted-foreground"
            >
              {t.versionBadge({ version: plan.version })}
            </Badge>
          )}
          {renderStatusBadge()}
        </div>

        {!loading && !error && planContent && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => void handleCopyPlan()}
          >
            <CopyIcon className="size-3.5" aria-hidden="true" />
            <span>{t.copyPlan}</span>
          </Button>
        )}
      </div>

      {/* 正文审阅区 */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto w-full max-w-4xl px-5 py-4">
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>{t.loadingPlan}</span>
            </div>
          ) : error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-muted/40 px-4 py-3 text-sm text-destructive">
              <span>{t.planLoadError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs text-foreground"
                onClick={() => refresh()}
              >
                <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                <span>{t.retryLoad}</span>
              </Button>
            </div>
          ) : (
            <PlanDocumentRenderer content={planContent ?? t.noContent.value} />
          )}
        </div>
      </ScrollArea>

      {/* 即时决策回显条（提交后 1s 轮询窗口立即替换操作栏，或展示历史快照的本地修改说明） */}
      {effectiveDecision && (
        <div
          data-slot="workspace-plan-decision-bar"
          className="shrink-0 border-t border-border/70 bg-muted/40 px-4 py-2.5"
        >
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
            <div className="min-w-0 flex-1 space-y-0.5">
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

      {/* 底部活跃审批或断线恢复控制栏（仅严格命中当前 messageId + previewFileId 且未决策时显示） */}
      {showApprovalBar && (
        <div
          data-slot={
            isDisconnectedMode
              ? "workspace-plan-recovery-bar"
              : "workspace-plan-approval-bar"
          }
          className="shrink-0 border-t border-border/70 bg-muted/30 px-4 py-3"
        >
          {isCountdownExpired ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <ClockIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t.timeoutHint}</span>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {isDisconnectedMode && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {controls?.disconnectedReason === "timeout" ||
                  snapshotState?.status === ToolCallStatusEnum.Timeout ? (
                    <ClockIcon
                      className="size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <PauseCircleIcon
                      className="size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {controls?.disconnectedReason === "timeout" ||
                    snapshotState?.status === ToolCallStatusEnum.Timeout
                      ? t.timeoutRecoveryHint
                      : t.disconnectedRecoveryHint}
                  </span>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {controls?.onApprove && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        disabled={isSubmitting}
                        onClick={handleApprove}
                      >
                        {isSubmitting && (
                          <Loader2
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {isSubmitting
                            ? t.submitting
                            : isDisconnectedMode
                              ? hasFeedbackDraft
                                ? t.resumeApproveWithNote
                                : t.resumeApprove
                              : hasFeedbackDraft
                                ? t.approveWithNote
                                : t.approve}
                        </span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isSubmitting}
                        aria-expanded={showNoteForm}
                        onClick={() => setShowNoteForm((prev) => !prev)}
                      >
                        {isDisconnectedMode
                          ? t.resumeRequestChanges
                          : t.addNote}
                      </Button>
                    </>
                  )}
                  {!isDisconnectedMode && controls?.onReturnToModify && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isSubmitting}
                      onClick={handleReturnToModify}
                    >
                      {t.returnToModify}
                    </Button>
                  )}
                </div>

                {!isDisconnectedMode &&
                  controls?.serverNow &&
                  controls?.approvalTimeoutAt && (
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
                  )}
              </div>

              {showNoteForm && controls?.onApprove && (
                <div className="space-y-2 rounded-md border border-border bg-background p-2.5">
                  <AutosizeTextarea
                    value={feedback}
                    maxLength={4000}
                    onChange={(e) => setFeedback(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        (e.ctrlKey || e.metaKey) &&
                        !isSubmitting
                      ) {
                        e.preventDefault();
                        handleSubmitChanges();
                      }
                    }}
                    placeholder={t.feedbackPlaceholder.value}
                    minHeight={52}
                    maxHeight={140}
                    className="w-full"
                    disabled={isSubmitting}
                  />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSubmitting}
                      onClick={() => {
                        setShowNoteForm(false);
                        setFeedback("");
                      }}
                    >
                      {t.cancel}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={isSubmitting}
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
                    {hasFeedbackDraft && (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        disabled={isSubmitting}
                        onClick={handleApprove}
                      >
                        {isSubmitting && (
                          <Loader2
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {isSubmitting
                            ? t.submitting
                            : isDisconnectedMode
                              ? t.resumeApproveWithNote
                              : t.approveWithNote}
                        </span>
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
