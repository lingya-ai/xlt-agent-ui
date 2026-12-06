"use client";

import { Fragment } from "react";
import { CalendarClockIcon, ChevronRightIcon } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import { WorkspacePageKind } from "./workspace-tabs-state";
import { useOptionalWorkspaceController } from "./workspace-controller";

/**
 * 输入框上方的定时调度贴片。
 *
 * 只展示等待调度的数量；全部进入终态后整行消失，历史记录仍可在工作区查看。
 */
export function AgentsChatConversationSchedules() {
  const t = useAgentMessages("agents-chat-conversation-schedules");
  const workspace = useOptionalWorkspaceController();
  const schedules = workspace?.schedules;

  if (!workspace || !schedules?.available || schedules.waitingCount === 0)
    return null;

  const segments = [
    schedules.enabledCount > 0
      ? t.enabled({ count: schedules.enabledCount })
      : null,
    schedules.pausedCount > 0 ? t.paused({ count: schedules.pausedCount }) : null,
  ].filter((segment) => segment !== null);

  return (
    <button
      type="button"
      className="group flex h-7 w-full min-w-0 cursor-pointer items-center gap-2 px-3 text-left text-xs text-muted-foreground transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={t.open.value}
      onClick={() => {
        workspace.openWorkspace();
        workspace.setTab(WorkspacePageKind.Schedules);
      }}
    >
      <CalendarClockIcon className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="shrink-0 font-medium text-foreground">{t.title}</span>
      <span aria-hidden="true" className="shrink-0">
        ·
      </span>
      <span className="flex min-w-0 items-center gap-1 truncate">
        {segments.map((segment, index) => (
          <Fragment key={index}>
            {index > 0 && <span aria-hidden="true">·</span>}
            <span className="shrink-0">{segment}</span>
          </Fragment>
        ))}
      </span>
      <ChevronRightIcon
        aria-hidden="true"
        className="ml-auto size-3.5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none"
      />
    </button>
  );
}