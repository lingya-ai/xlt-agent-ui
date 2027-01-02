"use client";

import React from "react";
import {
  CheckIcon,
  ClipboardListIcon,
  ClockIcon,
  CornerUpLeftIcon,
  Loader2Icon,
  SquareIcon,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";
import { Button } from "../../ui/components/button";
import { useServerCountdown } from "../hooks/use-chat/use-server-countdown";
import { formatWorkingDuration } from "../lib/time";

export interface PlanApprovalDockProps {
  /** 服务端生成审批事件时的 UTC 时间 */
  serverNow?: Date | string;
  /** 服务端定义的审批截止 UTC 时间 */
  approvalTimeoutAt?: Date | string;
  /** 是否正处于会话级提交互斥锁中 */
  submitting?: boolean;
  /** 是否允许执行审批操作 */
  canExecute?: boolean;
  /** 点击「定位到计划」回调 */
  onLocate?: () => void;
  /** 点击「批准执行」回调 */
  onApprove?: () => void;
  /** 主输入框中是否存在待附带的非空说明草稿 */
  hasFeedbackDraft?: boolean;
  /** 是否正在生成且允许停止 */
  isResponding?: boolean;
  stopPending?: boolean;
  onStop?: () => void | Promise<void>;
}

/**
 * 底部输入框上方的待审批计划常驻贴片。
 *
 * 与聊天流中的计划卡片共享同一份提交互斥锁，确保用户无论滚动在页面何处，
 * 都能一键定位到计划、批准执行或中断生成。
 */
export function PlanApprovalDock({
  serverNow = "",
  approvalTimeoutAt = "",
  submitting = false,
  canExecute = true,
  onLocate,
  onApprove,
  hasFeedbackDraft = false,
  isResponding = false,
  stopPending = false,
  onStop,
}: PlanApprovalDockProps) {
  const t = useAgentMessages("agents-chat-input");
  const hasCountdown = Boolean(approvalTimeoutAt);
  const { remainingSeconds, isTimeout } = useServerCountdown(
    { serverNow, timeoutAt: approvalTimeoutAt },
    { enabled: hasCountdown },
  );
  const isCountdownExpired = hasCountdown && isTimeout;

  return (
    <div
      data-slot="plan-approval-dock"
      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex size-5 shrink-0 items-center justify-center rounded bg-muted text-primary">
          <ClipboardListIcon className="size-3.5" aria-hidden="true" />
        </span>
        <span className="font-medium text-foreground">
          {t.planApprovalDockTitle}
        </span>
        {hasCountdown && (
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground tabular-nums">
            <ClockIcon className="size-3" aria-hidden="true" />
            <span>
              {isCountdownExpired
                ? t.planApprovalDockTimeout
                : t.planApprovalDockRemaining({
                    duration: formatWorkingDuration(0, remainingSeconds * 1000),
                  })}
            </span>
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {onLocate && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={onLocate}
          >
            <CornerUpLeftIcon className="size-3.5" aria-hidden="true" />
            <span>{t.planApprovalDockLocate}</span>
          </Button>
        )}
        {onApprove && (
          <Button
            type="button"
            variant="default"
            size="sm"
            className="h-7 px-2.5 text-xs"
            disabled={!canExecute || submitting || isCountdownExpired}
            onClick={onApprove}
          >
            {submitting ? (
              <Loader2Icon
                className="size-3.5 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <CheckIcon className="size-3.5" aria-hidden="true" />
            )}
            <span>
              {submitting
                ? t.planApprovalDockSubmitting
                : hasFeedbackDraft
                  ? t.planApprovalDockApproveWithNote
                  : t.planApprovalDockApprove}
            </span>
          </Button>
        )}
        {isResponding && onStop && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={!canExecute || stopPending}
            onClick={() => {
              void Promise.resolve(onStop()).catch(() => undefined);
            }}
          >
            {stopPending ? (
              <Loader2Icon
                className="size-3.5 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <SquareIcon className="size-3" aria-hidden="true" />
            )}
            <span>{t.stopGeneration}</span>
          </Button>
        )}
      </div>
    </div>
  );
}
