"use client";

import React, { useMemo } from "react";
import {
  ClockIcon,
  CornerUpLeftIcon,
  Loader2Icon,
  MessageSquareIcon,
  SquareIcon,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";
import { Button } from "../../ui/components/button";
import { useServerCountdown } from "../hooks/use-chat/use-server-countdown";
import { createTimeoutAt } from "../lib/server-countdown";
import { formatWorkingDuration } from "../lib/time";

export interface UserInputDockProps {
  /** 待回答的提问正文摘要 */
  question?: string;
  /** 同卡合并问题总数（>= 2 时在标题旁展示双语题数胶囊） */
  questionCount?: number;
  /** 卡片中已确认（已查看且有效）的题数；多题且有值时以「已确认 x/n」替代题数胶囊 */
  confirmedCount?: number;
  /** 服务端生成等待事件时的 UTC 时间 */
  serverNow?: Date | string;
  /** 服务端配置的等待超时秒数 */
  timeoutSeconds?: number;
  /** 是否允许执行操作 */
  canExecute?: boolean;
  /** 协作只读锁 */
  interactionLocked?: boolean;
  /** 点击「定位到提问」回调 */
  onLocate?: () => void;
  /** 是否正在生成且允许停止 */
  isResponding?: boolean;
  stopPending?: boolean;
  onStop?: () => void | Promise<void>;
}

/**
 * 底部输入框上方的待回答提问常驻贴片。
 *
 * 与 `PlanApprovalDock` 对称：用户无论滚动在页面何处，都能看到当前待回答问题、
 * 剩余等待时间，并可一键定位到提问卡片或停止当前生成。
 */
export function UserInputDock({
  question,
  questionCount = 1,
  confirmedCount,
  serverNow = "",
  timeoutSeconds = 0,
  canExecute = true,
  interactionLocked = false,
  onLocate,
  isResponding = false,
  stopPending = false,
  onStop,
}: UserInputDockProps) {
  const t = useAgentMessages("agents-chat-input");
  const hasCountdown = timeoutSeconds > 0;
  const timeoutAt = useMemo(
    () => (hasCountdown ? createTimeoutAt(serverNow, timeoutSeconds) : ""),
    [hasCountdown, serverNow, timeoutSeconds],
  );
  const { remainingSeconds, isTimeout } = useServerCountdown(
    { serverNow, timeoutAt },
    { enabled: hasCountdown },
  );
  const isCountdownExpired = hasCountdown && isTimeout;
  const trimmedQuestion = question?.trim();

  return (
    <div
      data-slot="user-input-dock"
      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
    >
      <div className="flex min-w-0 grow shrink basis-64 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="flex size-5 shrink-0 items-center justify-center rounded bg-muted text-primary">
          <MessageSquareIcon className="size-3.5" aria-hidden="true" />
        </span>
        <span className="shrink-0 font-medium text-foreground">
          {t.userInputDockTitle}
        </span>
        {questionCount >= 2 && (
          <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
            {confirmedCount === undefined
              ? t.userInputDockQuestionCount({ count: questionCount })
              : t.userInputDockConfirmed({
                  confirmed: Math.min(confirmedCount, questionCount),
                  count: questionCount,
                })}
          </span>
        )}
        {trimmedQuestion && (
          <span
            className="min-w-0 flex-1 truncate text-muted-foreground"
            title={trimmedQuestion}
          >
            {trimmedQuestion}
          </span>
        )}
        {hasCountdown && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground tabular-nums">
            <ClockIcon className="size-3" aria-hidden="true" />
            <span>
              {isCountdownExpired
                ? t.userInputDockTimeout
                : t.userInputDockRemaining({
                    duration: formatWorkingDuration(0, remainingSeconds * 1000),
                  })}
            </span>
          </span>
        )}
      </div>

      <div className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5">
        {onLocate && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={onLocate}
          >
            <CornerUpLeftIcon className="size-3.5" aria-hidden="true" />
            <span>{t.userInputDockLocate}</span>
          </Button>
        )}
        {isResponding && onStop && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={!canExecute || stopPending || interactionLocked}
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
