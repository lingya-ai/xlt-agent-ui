"use client";

import { useAgentMessages } from "../../i18n/runtime";

import { Tool, ToolContent, ToolHeader, ToolOutput } from "../components/tool";
import {
  type LingquQueryCardContent,
  ToolAction,
  ToolCallStatusEnum,
} from "../hooks/use-chat/schema";
import { buildToolDisplayModel } from "./tool-display-model";
import type {
  PlanApprovalHandlerResult,
  PlanApprovalMessageParams,
  UserInputAnswerMessageParams,
  UserInputAnswerOutput,
} from "../hooks/use-chat/use-hitl";
import { LingquQueryVerificationCard } from "./lingqu-query-verification-card";
import { PlanApprovalBlock } from "./plan-approval-block";
import type { PlanApprovalStateView } from "./use-plan-approval-state";
import type { UserInputStateView } from "./use-user-input-state";
import { SqlChartResult } from "./sql-chart-result";
import { SqlQueryResult } from "./sql-query-result";
import { SubAgentBlock } from "./sub-agent-block";
import { TextToImagePreview } from "./text-to-image-preview";
import { ToolAwaitingInput } from "./tool-awaiting-input";
import { ToolActivityRow } from "./tool-activity-row";
import { ToolCodeExtension } from "./tool-code-extension";
import type { ToolPresentation } from "./tool-presentation-projection";
import { isProtectedTool } from "./unified-assistant-turn";

/** 所有已结束的状态。 */
const COMPLETED_STATES: ReadonlySet<string> = new Set<string>([
  ToolCallStatusEnum.ApprovalDenied,
  ToolCallStatusEnum.ApprovalResponded,
  ToolCallStatusEnum.Success,
  ToolCallStatusEnum.NoResult,
  ToolCallStatusEnum.Blocked,
  ToolCallStatusEnum.Skipped,
  ToolCallStatusEnum.Error,
  ToolCallStatusEnum.Timeout,
  ToolCallStatusEnum.Interrupted,
]);

export type ToolEventsBlockProps = {
  /** 已经集中派生过的工具展示数据。 */
  tools: ToolPresentation[];
  /** 会话 ID。 */
  conversationId?: string;
  /** 当前工具所属消息 ID。 */
  messageId?: string;
  /** 当前消息是否已中断。 */
  messageInterrupted?: boolean;
  /** 用户回答提问的回调。 */
  onUserInputAnswer?: (
    params: UserInputAnswerMessageParams,
  ) => Promise<UserInputAnswerOutput>;
  /** 计划审批回调。 */
  onPlanApproval?: (
    params: PlanApprovalMessageParams,
  ) => PlanApprovalHandlerResult;
  /** 会话级计划审批提交锁与本地决策回显状态。 */
  planApprovalState?: PlanApprovalStateView;
  /** 从底部审批贴片触发的一次性计划定位聚焦目标。 */
  focusedPlanTool?: { toolId?: string; nonce: number };
  /** 当前消息内唯一允许断线/超时继续处理的计划工具 ID（非末尾或非空闲消息恒为 undefined）。 */
  recoverablePlanToolId?: string;
  /** 会话级工具提问提交锁与本地已回答回显状态。 */
  userInputState?: UserInputStateView;
  /** 从底部提问贴片触发的一次性提问定位聚焦目标。 */
  focusedUserInputTool?: { toolId?: string; questionId?: string; nonce: number };
  /** 虚拟卸载后恢复单个工具详情的开合选择。 */
  getToolOpen?: (toolId: string) => boolean | undefined;
  onToolOpenChange?: (toolId: string, open: boolean) => void;
  /** 子智能体消息区独立于工具详情，按父toolId恢复用户选择。 */
  getSubAgentMessagesOpen?: (toolId: string) => boolean | undefined;
  onSubAgentMessagesOpenChange?: (toolId: string, open: boolean) => void;
};

/**
 * 普通工具使用紧凑活动行；专用结果、交互及子智能体保留既有视图。
 */
export function ToolEventsBlock({
  tools,
  conversationId,
  messageId,
  messageInterrupted = false,
  onUserInputAnswer,
  onPlanApproval,
  planApprovalState,
  focusedPlanTool,
  recoverablePlanToolId,
  userInputState,
  focusedUserInputTool,
  getToolOpen,
  onToolOpenChange,
  getSubAgentMessagesOpen,
  onSubAgentMessagesOpenChange,
}: ToolEventsBlockProps) {
  const t = useAgentMessages("tool-events-block");
  const actionLabels: Record<string, string> = {
    [ToolAction.DEFAULT]: t.actionDefault.value,
    [ToolAction.SEARCH]: t.actionSearch.value,
    [ToolAction.READ]: t.actionRead.value,
    [ToolAction.WRITE]: t.actionWrite.value,
    [ToolAction.UPDATE]: t.actionUpdate.value,
    [ToolAction.DELETE]: t.actionDelete.value,
    [ToolAction.EXECUTE]: t.actionExecute.value,
    [ToolAction.INTERACT]: t.actionInteract.value,
    [ToolAction.DELEGATE]: t.actionDelegate.value,
  };
  /**
   * 无业务摘要时的标题兜底：动作 + 完整工具名。
   *
   * 工具状态仍由右侧状态标签或标题栏徽标展示，不重复写入标题。
   */
  const fallbackTitle = (action: string, toolName: string) =>
    t.fallbackTitle({ action: actionLabels[action] ?? action, toolName }).value;
  const resolveLingquFallbackTitle = (
    card: LingquQueryCardContent | undefined,
  ): string | undefined => {
    if (!card) return undefined;
    const rows = String(card.totalReturnedRows);
    const durationMs = String(card.durationMs);
    if (card.toolName === "sample_table_rows") {
      const table = card.table?.trim();
      return table
        ? t.lingquSampleTableWithNameFallback({ table, rows, durationMs }).value
        : t.lingquSampleTableFallback({ rows, durationMs }).value;
    }
    return t.lingquReadonlyQueryFallback({ rows, durationMs }).value;
  };
  const statusLabels: Record<string, string> = {
    [ToolCallStatusEnum.Pending]: t.pending.value,
    [ToolCallStatusEnum.Running]: t.running.value,
    [ToolCallStatusEnum.AwaitingApproval]: t.awaitingApproval.value,
    [ToolCallStatusEnum.ApprovalResponded]: t.approvalResponded.value,
    [ToolCallStatusEnum.Success]: t.success.value,
    [ToolCallStatusEnum.NoResult]: t.noResult.value,
    [ToolCallStatusEnum.Error]: t.error.value,
    [ToolCallStatusEnum.Timeout]: t.timeout.value,
    [ToolCallStatusEnum.ApprovalDenied]: t.approvalDenied.value,
    [ToolCallStatusEnum.Blocked]: t.blocked.value,
    [ToolCallStatusEnum.Skipped]: t.skipped.value,
    [ToolCallStatusEnum.Interrupted]: t.interrupted.value,
  };

  return (
    <div className="flex min-w-0 flex-col gap-1">
      {tools.map((tool) => {
        const { derived } = tool;
        const hasSpecializedResult = Boolean(
          tool.keyResults.length > 0 ||
            derived.lingquQueryCard ||
            derived.mathResult ||
            derived.jsRunScriptResult ||
            derived.hasAskUserAnswer ||
            derived.askUserSelectedOptions !== undefined,
        );
        // 分享回放没有回答回调，但已完成的用户问答仍需展示问题和用户选择。
        const awaitingInput = derived.awaitingInput;
        const hasCompletedAnswer = Boolean(
          derived.hasAskUserAnswer ||
            derived.askUserSelectedOptions !== undefined,
        );
        const showHistoricalAnswer = hasCompletedAnswer && !awaitingInput;
        const awaitingInputInterrupted = Boolean(
          awaitingInput &&
            !hasCompletedAnswer &&
            (messageInterrupted ||
              derived.state === ToolCallStatusEnum.Interrupted),
        );
        // 只读回放也展示问题；缺少回调时由问答组件禁用交互。
        const showAwaitingInput = Boolean(awaitingInput);
        const display = buildToolDisplayModel(tool);
        const state = awaitingInputInterrupted
          ? ToolCallStatusEnum.Interrupted
          : display.state;
        const title =
          display.businessTitle ??
          resolveLingquFallbackTitle(derived.lingquQueryCard) ??
          fallbackTitle(display.action, tool.toolName);
        // 所有终态均不合成前端默认报错文案；后端未下发 summary 时不渲染展开区域。
        const errorText = display.errorText;
        const showOutput =
          COMPLETED_STATES.has(derived.state) &&
          Boolean(errorText || (!hasSpecializedResult && display.output));
        const showPlanApproval = Boolean(
          derived.planApproval && Boolean(messageId),
        );
        // 计划审批使用专有审阅卡片：不再外包通用 Tool 壳，也不渲染“工具执行未获批准”等权限报错条。
        if (showPlanApproval && derived.planApproval && messageId) {
          const persistedLocalDecision = planApprovalState?.getDecision(
            messageId,
            tool.toolId,
          );
          const serverDecision =
            derived.planApproval.decision || derived.planApproval.feedback
              ? {
                  decision:
                    derived.planApproval.decision ??
                    (derived.state === ToolCallStatusEnum.ApprovalDenied ||
                    derived.state === ToolCallStatusEnum.Blocked
                      ? ("rejected" as const)
                      : ("approved" as const)),
                  feedback:
                    derived.planApproval.feedback ??
                    persistedLocalDecision?.feedback,
                }
              : undefined;
          const resolvedPlanDecision = serverDecision ?? persistedLocalDecision;
          const planApprovalInterrupted = Boolean(
            messageInterrupted &&
              derived.state === ToolCallStatusEnum.AwaitingApproval &&
              !resolvedPlanDecision,
          );
          const planApprovalStatus = planApprovalInterrupted
            ? ToolCallStatusEnum.Interrupted
            : derived.state;
          const canResumeDisconnected = Boolean(
            recoverablePlanToolId &&
              recoverablePlanToolId === tool.toolId &&
              !resolvedPlanDecision &&
              (planApprovalStatus === ToolCallStatusEnum.Interrupted ||
                planApprovalStatus === ToolCallStatusEnum.Timeout),
          );
          const defaultPlanOpen =
            planApprovalStatus === ToolCallStatusEnum.AwaitingApproval ||
            planApprovalInterrupted ||
            canResumeDisconnected ||
            (derived.state === ToolCallStatusEnum.Interrupted &&
              !resolvedPlanDecision) ||
            (tool.planApprovalMeta?.isLatest ?? true);
          const resolvedPlanOpen = getToolOpen
            ? (getToolOpen(tool.toolId) ?? defaultPlanOpen)
            : defaultPlanOpen;
          const focusNonce =
            focusedPlanTool &&
            (!focusedPlanTool.toolId || focusedPlanTool.toolId === tool.toolId)
              ? focusedPlanTool.nonce
              : undefined;

          return (
            <PlanApprovalBlock
              key={tool.key}
              previewFileId={derived.planApproval.previewFileId}
              messageId={messageId}
              toolId={tool.toolId}
              title={title}
              versionMeta={tool.planApprovalMeta}
              serverNow={derived.planApproval.serverNow}
              approvalTimeoutAt={derived.planApproval.approvalTimeoutAt}
              status={planApprovalStatus}
              canResumeDisconnected={canResumeDisconnected}
              submitting={planApprovalState?.isSubmitting(messageId)}
              localDecision={resolvedPlanDecision}
              open={resolvedPlanOpen}
              defaultOpen={defaultPlanOpen}
              onOpenChange={
                onToolOpenChange
                  ? (open) => onToolOpenChange(tool.toolId, open)
                  : undefined
              }
              focusNonce={focusNonce}
              onApprove={
                onPlanApproval
                  ? (approved, feedback) =>
                      onPlanApproval({
                        messageId,
                        toolId: tool.toolId,
                        approved,
                        feedback,
                        ...(canResumeDisconnected
                          ? {
                              previewFileId: derived.planApproval?.previewFileId,
                              disconnected: true,
                            }
                          : {}),
                      })
                  : undefined
              }
            />
          );
        }
        const hasToolContent = Boolean(
          derived.imageFileId !== undefined ||
            derived.sqlQueryResult ||
            derived.sqlChartResult ||
            derived.lingquQueryCard ||
            derived.mathFormula ||
            derived.mathResult ||
            derived.jsRunScript ||
            derived.jsRunScriptResult ||
            showAwaitingInput ||
            showHistoricalAnswer ||
            showPlanApproval ||
            display.unsupportedPreview ||
            showOutput,
        );
        const autoToolOpen =
          tool.specialRender === true || isProtectedTool(tool);
        const defaultSpecialViewOpen = tool.specialRender === true;
        const headerProps = {
          title,
          type: `tool-${tool.toolName}` as const,
          state,
          action: derived.action,
        };

        if (derived.subAgentInfo) {
          return (
            <SubAgentBlock
              key={tool.key}
              subAgentInfo={derived.subAgentInfo}
              messagesOpen={
                getSubAgentMessagesOpen?.(tool.toolId) ??
                (defaultSpecialViewOpen ? true : undefined)
              }
              onMessagesOpenChange={
                onSubAgentMessagesOpenChange
                  ? (open) => onSubAgentMessagesOpenChange(tool.toolId, open)
                  : undefined
              }
              open={
                getToolOpen?.(tool.toolId) ??
                (defaultSpecialViewOpen ? true : undefined)
              }
              onOpenChange={
                onToolOpenChange
                  ? (open) => onToolOpenChange(tool.toolId, open)
                  : undefined
              }
              title={title}
              state={derived.state}
              action={derived.action}
              output={display.output}
              errorText={errorText}
            />
          );
        }

        const hasDedicatedView = Boolean(
          tool.specialRender === true ||
            tool.keyResults.length > 0 ||
            derived.imageFileId !== undefined ||
            derived.sqlQueryResult ||
            derived.sqlChartResult ||
            derived.mathFormula ||
            derived.mathResult ||
            derived.jsRunScript ||
            derived.jsRunScriptResult ||
            derived.hasAskUserAnswer ||
            derived.askUserSelectedOptions !== undefined ||
            derived.awaitingInput ||
            derived.planApproval ||
            display.unsupportedPreview,
        );
        if (!hasDedicatedView) {
          const hasActivityRowChildren = Boolean(
            derived.lingquQueryCard || showOutput,
          );
          return (
            <ToolActivityRow
              key={tool.key}
              title={title}
              action={display.action}
              statusLabel={statusLabels[state] ?? state}
              state={state}
              defaultOpen={false}
              open={
                getToolOpen ? (getToolOpen(tool.toolId) ?? false) : undefined
              }
              onOpenChange={
                onToolOpenChange
                  ? (open) => onToolOpenChange(tool.toolId, open)
                  : undefined
              }
            >
              {hasActivityRowChildren ? (
                <div className="flex min-w-0 flex-col gap-1.5">
                  {derived.lingquQueryCard && (
                    <LingquQueryVerificationCard
                      card={derived.lingquQueryCard}
                      embedded
                    />
                  )}
                  {showOutput && (
                    <ToolOutput
                      output={display.output}
                      errorText={errorText}
                      state={state}
                    />
                  )}
                </div>
              ) : undefined}
            </ToolActivityRow>
          );
        }

        if (!hasToolContent) {
          return (
            <div
              key={tool.key}
              className="not-prose min-w-0 w-full max-w-full overflow-hidden rounded-lg border border-border bg-card"
            >
              <ToolHeader {...headerProps} collapsible={false} />
            </div>
          );
        }

        return (
          <Tool
            key={tool.key}
            defaultOpen={autoToolOpen}
            open={
              getToolOpen
                ? (getToolOpen(tool.toolId) ?? autoToolOpen)
                : undefined
            }
            onOpenChange={
              onToolOpenChange
                ? (open) => onToolOpenChange(tool.toolId, open)
                : undefined
            }
            className="overflow-hidden"
          >
            <ToolHeader {...headerProps} />
            <ToolContent>
              {derived.imageFileId !== undefined && (
                <TextToImagePreview
                  fileId={derived.imageFileId}
                  items={derived.imageItems}
                  capabilities={derived.imageCapabilities}
                />
              )}
              {derived.sqlQueryResult && (
                <SqlQueryResult
                  key={derived.sqlQueryResult.resultId}
                  conversationId={conversationId}
                  result={derived.sqlQueryResult}
                  title={title}
                  embedded
                />
              )}
              {derived.sqlChartResult && (
                <SqlChartResult
                  key={derived.sqlChartResult.resultId}
                  conversationId={conversationId}
                  result={derived.sqlChartResult}
                  title={title}
                  embedded
                />
              )}
              {derived.lingquQueryCard && (
                <div className="p-2">
                  <LingquQueryVerificationCard
                    card={derived.lingquQueryCard}
                    embedded
                  />
                </div>
              )}
              {derived.mathFormula && (
                <ToolCodeExtension
                  kind="math-formula"
                  code={derived.mathFormula.expression}
                  variables={derived.mathFormula.variables}
                />
              )}
              {derived.mathResult && (
                <ToolCodeExtension
                  kind="math-result"
                  code={derived.mathResult.result}
                />
              )}
              {derived.jsRunScript && (
                <ToolCodeExtension
                  kind="js-script"
                  code={derived.jsRunScript.script}
                />
              )}
              {derived.jsRunScriptResult?.stdout && (
                <ToolCodeExtension
                  kind="js-stdout"
                  code={derived.jsRunScriptResult.stdout}
                />
              )}
              {derived.jsRunScriptResult && (
                <ToolCodeExtension
                  kind="js-result"
                  code={derived.jsRunScriptResult.result}
                />
              )}
              {showOutput && (
                <ToolOutput
                  output={display.output}
                  errorText={errorText}
                  state={state}
                />
              )}
              {display.unsupportedPreview && (
                <p className="p-4 text-sm text-muted-foreground">
                  {t.unsupportedPreview.value}
                </p>
              )}
              {showHistoricalAnswer && (
                <section
                  aria-label={t.historicalAnswer.value}
                  className="flex flex-col gap-2 p-4 text-sm"
                >
                  {derived.askUserAnswers &&
                  derived.askUserAnswers.length >= 2 ? (
                    <ol className="flex flex-col gap-2">
                      {derived.askUserAnswers.map((itemAnswer, index) => {
                        const answerText = itemAnswer.customInput?.trim()
                          ? itemAnswer.customInput.trim()
                          : (itemAnswer.selectedOptions ?? []).join("、");
                        return (
                          <li
                            key={`${index}:${itemAnswer.question}`}
                            className="flex flex-col gap-0.5 rounded-md border border-border bg-muted px-3 py-2"
                          >
                            <div className="flex items-start gap-2 font-medium text-foreground">
                              <span className="tabular-nums">
                                {index + 1}.
                              </span>
                              <span className="min-w-0 whitespace-pre-wrap break-words">
                                {itemAnswer.question}
                              </span>
                            </div>
                            <p className="pl-5 break-words whitespace-pre-wrap text-muted-foreground">
                              {answerText}
                            </p>
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <>
                      <h4 className="font-medium">{t.selectedOptions.value}</h4>
                      {derived.askUserSelectedOptions?.length ? (
                        <ul className="flex list-inside list-disc flex-col gap-1">
                          {derived.askUserSelectedOptions.map(
                            (option, index) => (
                              <li
                                key={`${index}:${option}`}
                                className="break-words whitespace-pre-wrap"
                              >
                                {option}
                              </li>
                            ),
                          )}
                        </ul>
                      ) : (
                        <p className="text-muted-foreground">
                          {t.noSelectedOptions.value}
                        </p>
                      )}
                      {derived.askUserCustomInput?.trim() && (
                        <>
                          <h4 className="font-medium">
                            {t.customAnswer.value}
                          </h4>
                          <p className="break-words whitespace-pre-wrap">
                            {derived.askUserCustomInput}
                          </p>
                        </>
                      )}
                    </>
                  )}
                </section>
              )}
              {showAwaitingInput && awaitingInput && (
                <ToolAwaitingInput
                  conversationId={conversationId}
                  messageId={messageId}
                  questionId={awaitingInput.questionId}
                  question={awaitingInput.question}
                  questionDetails={awaitingInput.questionDetails ?? ""}
                  options={awaitingInput.options}
                  multiple={awaitingInput.multiple}
                  questions={awaitingInput.questions}
                  serverNow={awaitingInput.serverNow}
                  timeoutSeconds={awaitingInput.timeoutSeconds}
                  interrupted={awaitingInputInterrupted}
                  selectedOptions={derived.askUserSelectedOptions}
                  customInput={derived.askUserCustomInput}
                  answers={derived.askUserAnswers}
                  localAnswer={userInputState?.getAnswer(
                    awaitingInput.questionId,
                  )}
                  externalSubmitting={userInputState?.isSubmitting(
                    awaitingInput.questionId,
                  )}
                  draft={userInputState?.getDraft(awaitingInput.questionId)}
                  onDraftChange={userInputState?.saveDraft.bind(
                    null,
                    awaitingInput.questionId,
                  )}
                  focusNonce={
                    focusedUserInputTool &&
                    ((!focusedUserInputTool.toolId &&
                      !focusedUserInputTool.questionId) ||
                      focusedUserInputTool.toolId === tool.toolId ||
                      focusedUserInputTool.questionId ===
                        awaitingInput.questionId)
                      ? focusedUserInputTool.nonce
                      : undefined
                  }
                  onAnswer={
                    onUserInputAnswer && messageId
                      ? (answer) =>
                          onUserInputAnswer({
                            questionId: awaitingInput.questionId,
                            ...answer,
                            messageId,
                          })
                      : undefined
                  }
                />
              )}
            </ToolContent>
          </Tool>
        );
      })}
    </div>
  );
}
