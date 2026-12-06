"use client";

import {
  CalendarClockIcon,
  ClockIcon,
  CornerDownRightIcon,
  FlagIcon,
  InfoIcon,
  ListChecksIcon,
  ReplyIcon,
  WaypointsIcon,
  type LucideIcon,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import { cn } from "../../ui/lib/utils";

import { Checkpoint, CheckpointIcon } from "../components/checkpoint";
import type { ExecutionOriginLabel } from "../hooks/use-chat/conversation-execution-type";

const LABEL_ICONS: Record<ExecutionOriginLabel, LucideIcon> = {
  "async-followup": ClockIcon,
  "goal-continuation": FlagIcon,
  "subagent-task": ListChecksIcon,
  "subagent-async": ListChecksIcon,
  collaboration: WaypointsIcon,
  "subagent-reply": ReplyIcon,
  "subagent-steer": CornerDownRightIcon,
  "context-compression": InfoIcon,
  "schedule-wakeup": CalendarClockIcon,
};

export type ExecutionOriginNoticeProps = {
  label: ExecutionOriginLabel;
  className?: string;
};

/**
 * 内部触发来源的统一提示：图标 + 说明。
 *
 * 纯展示，不提供点击与展开，也不渲染原始指令；不同来源只通过图标与文案区分。
 */
export function ExecutionOriginNotice({
  label,
  className,
}: ExecutionOriginNoticeProps) {
  const t = useAgentMessages("execution-origin-notice");

  const text = (() => {
    switch (label) {
      case "async-followup":
        return t.asyncFollowup;
      case "goal-continuation":
        return t.goalContinuation;
      case "subagent-task":
        return t.subagentTask;
      case "subagent-async":
        return t.subagentAsync;
      case "collaboration":
        return t.collaboration;
      case "subagent-reply":
        return t.subagentReply;
      case "subagent-steer":
        return t.subagentSteer;
      case "context-compression":
        return t.contextCompression;
      case "schedule-wakeup":
        return t.scheduleWakeup;
    }
    throw new Error(`未处理的来源标签: ${label}`);
  })();

  const Icon = LABEL_ICONS[label];

  // 上下文压缩保留带分隔线的 Checkpoint 形态，用于标记上下文被截断的位置。
  if (label === "context-compression") {
    return (
      <Checkpoint className={className}>
        <CheckpointIcon aria-hidden="true">
          <Icon className="size-4 shrink-0" aria-hidden="true" />
        </CheckpointIcon>
        <span className="shrink-0 whitespace-nowrap px-1 text-xs text-muted-foreground">
          {text}
        </span>
      </Checkpoint>
    );
  }

  return (
    <div
      className={cn(
        "flex items-center gap-1 text-xs text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="shrink-0 whitespace-nowrap">{text}</span>
    </div>
  );
}
