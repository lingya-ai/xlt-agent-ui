"use client";

/**
 * 通用 AI 顾问画布协同桥接层与画布顶栏提示横幅：
 * - 重导出纯上下文原语（`AdvisorBridgeProvider`、`useAdvisorBridge`、`useAdvisorBridgeOptional`、`useRegisterDirtyForm`）；
 * - 提供 `PendingNavigationBanner` 与 `CanvasUndoBanner`。
 */

import { ArrowRight, RotateCcw, ShieldAlert, X } from "lucide-react";

import { useAgentMessages } from "../../i18n/runtime";
import { Button } from "../../ui/components/button";
import { cn } from "../../ui/lib/utils";

import { useAdvisorBridgeOptional } from "./advisor-bridge-context";

export {
  AdvisorBridgeProvider,
  useAdvisorBridge,
  useAdvisorBridgeOptional,
  useRegisterAdvisorNavigation,
  useRegisterDirtyForm,
  type AdvisorBridgeContextValue,
  type AdvisorBridgeProviderProps,
  type AdvisorNavigationRoute,
  type AdvisorRouteContextSummary,
  type CanvasUndoNoticeState,
  type DirtyFormEntry,
  type PendingNavigationState,
  type RegisterDirtyFormOptions,
  type RequestGuardedNavigationInput,
} from "./advisor-bridge-context";

export interface PendingNavigationBannerProps {
  className?: string;
}

/** 画布顶栏「AI 建议跳转」轻提示条（存在未保存表单拦截 AI 跨页跳转时显示）。 */
export function PendingNavigationBanner({
  className,
}: PendingNavigationBannerProps) {
  const bridge = useAdvisorBridgeOptional();
  const t = useAgentMessages("ai-advisor");

  if (bridge === null || bridge.pendingNavigation === null) return null;

  const {
    pendingNavigation,
    confirmPendingNavigation,
    dismissPendingNavigation,
  } = bridge;

  return (
    <div
      role="status"
      data-testid="ai-pending-navigation-banner"
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-muted px-4 py-2 text-xs text-foreground",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <ShieldAlert
          aria-hidden="true"
          className="size-4 shrink-0 text-warning"
        />
        <span className="truncate font-medium">
          {t.pendingNavProtected({
            forms: pendingNavigation.dirtyFormLabels.join("、"),
            target: pendingNavigation.label,
          })}
          {pendingNavigation.reason ? `（${pendingNavigation.reason}）` : ""}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="ai-pending-nav-proceed"
          onClick={confirmPendingNavigation}
          className="h-7 cursor-pointer gap-1 px-2.5 text-xs"
        >
          <span>{t.pendingNavProceed}</span>
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-testid="ai-pending-nav-dismiss"
          onClick={dismissPendingNavigation}
          className="h-7 cursor-pointer px-2 text-xs text-muted-foreground"
        >
          {t.pendingNavStay}
        </Button>
      </div>
    </div>
  );
}

export interface CanvasUndoBannerProps {
  className?: string;
}

/**
 * 画布级 AI 修改无损撤销横幅：
 * - 30s 自动淡出；
 * - 消费 `UndoStepResult`，对 `skippedUserEditedFields` 与 `unrevertableFields` 给出诚实提示。
 */
export function CanvasUndoBanner({ className }: CanvasUndoBannerProps) {
  const bridge = useAdvisorBridgeOptional();
  const t = useAgentMessages("ai-advisor");

  if (bridge === null || bridge.undoNotice === null) return null;

  const { undoNotice, triggerUndoNotice, dismissUndoNotice } = bridge;
  const result = undoNotice.lastResult;

  return (
    <div
      role="status"
      data-testid="ai-canvas-undo-banner"
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-muted px-4 py-2 text-xs text-foreground",
        className,
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <RotateCcw
          aria-hidden="true"
          className="size-4 shrink-0 text-primary"
        />
        {result ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            {result.undone ? (
              <span className="font-medium">
                {t.undoCompleted({ count: result.revertedPaths.length })}
              </span>
            ) : result.skippedUserEditedFields.length > 0 &&
              result.unrevertableFields.length === 0 ? (
              <span className="font-medium text-warning">
                {t.undoNothingReverted}
              </span>
            ) : null}
            {result.skippedUserEditedFields.length > 0 ? (
              <span
                data-testid="ai-undo-skipped-fields"
                className="text-muted-foreground"
              >
                {t.undoSkippedNotice({
                  fields: result.skippedUserEditedFields.join(", "),
                })}
              </span>
            ) : null}
            {result.unrevertableFields.length > 0 ? (
              <span
                data-testid="ai-undo-unrevertable-fields"
                className="font-medium text-warning"
              >
                {t.undoUnrevertableNotice({
                  fields: result.unrevertableFields.join(", "),
                })}
              </span>
            ) : null}
          </div>
        ) : (
          <span className="truncate font-medium">
            {t.undoBannerApplied({
              summary:
                undoNotice.summary?.trim() || t.undoBannerDefaultTarget.value,
            })}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {!result ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="ai-canvas-undo-button"
            onClick={() => {
              triggerUndoNotice();
            }}
            className="h-7 cursor-pointer gap-1 px-2.5 text-xs"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            <span>{t.undoAction}</span>
          </Button>
        ) : null}
        <Button
          type="button"
          size="icon"
          variant="ghost"
          data-testid="ai-canvas-undo-dismiss"
          onClick={dismissUndoNotice}
          aria-label={t.undoDismiss.value}
          className="size-7 cursor-pointer text-muted-foreground"
        >
          <X aria-hidden="true" className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}
