"use client";

import { useMemo, useState } from "react";
import { ChevronDownIcon, RefreshCwIcon } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";
import { useApiRequest } from "../../api/hooks/use-api-request";
import { cn } from "../../ui/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../ui/components/alert-dialog";
import { Alert, AlertDescription } from "../../ui/components/alert";
import { Badge } from "../../ui/components/badge";
import { Button } from "../../ui/components/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "../../ui/components/empty";
import { ScrollArea } from "../../ui/components/scroll-area";
import { Skeleton } from "../../ui/components/skeleton";
import { Switch } from "../../ui/components/switch";
import { toast } from "../../ui/components/sonner";

import { useAiChatContext } from "./context";
import { ApiError } from "../../api/types";
import { conversationScheduleApi } from "../hooks/use-chat/conversation-schedule-api";
import {
  ConversationScheduleFireStatus,
  ConversationScheduleKind,
  ConversationScheduleStatus,
  ConversationScheduleWakeMode,
  ConversationScheduleWakeModeSource,
  type ConversationSchedule,
  type UpdateConversationScheduleInput,
} from "../hooks/use-chat/conversation-schedule-schema";
import { ConversationScheduleEditDialog } from "./conversation-schedule-edit-dialog";
import { useWorkspaceController } from "./workspace-controller";
import { useAiChatAccess } from "./use-ai-chat-access";
import { formatScheduleInstant } from "../lib/schedule-time";

/** 工作区「定时调度」页：列出当前会话的日程并适配后端全部控制面操作。 */
export function WorkspaceConversationSchedules() {
  const t = useAgentMessages("workspace-conversation-schedules");
  const { schedules } = useWorkspaceController();
  const access = useAiChatAccess();
  const [cancelTarget, setCancelTarget] = useState<ConversationSchedule>();
  const [editTarget, setEditTarget] = useState<ConversationSchedule>();

  if (!schedules) return null;

  const {
    items,
    enabledCount,
    pausedCount,
    loading,
    refreshing,
    mutating,
    error,
    includeTerminal,
    hasNext,
    refresh,
    loadMore,
    setIncludeTerminal,
    pause,
    resume,
    update,
    cancel,
  } = schedules;

  const statusLabels: Record<ConversationScheduleStatus, string> = {
    [ConversationScheduleStatus.ENABLED]: t.statusEnabled.value,
    [ConversationScheduleStatus.PAUSED]: t.statusPaused.value,
    [ConversationScheduleStatus.COMPLETED]: t.statusCompleted.value,
    [ConversationScheduleStatus.CANCELLED]: t.statusCancelled.value,
    [ConversationScheduleStatus.MISSED]: t.statusMissed.value,
  };

  const runAction = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (failure) {
      toast.error(
        failure instanceof Error ? failure.message : t.actionFailed.value,
      );
    }
  };

  const handleCancel = async () => {
    const target = cancelTarget;
    if (!target) return;
    setCancelTarget(undefined);
    await runAction(async () => {
      await cancel(target.scheduleUk);
      toast.success(t.cancelSuccess({ title: target.title }).value);
    });
  };

  const handleEdit = async (input: UpdateConversationScheduleInput) => {
    const target = editTarget;
    if (!target) return;
    try {
      await update(target.scheduleUk, input);
      setEditTarget(undefined);
    } catch (failure) {
      if (failure instanceof ApiError && failure.statusCode === 409) {
        void refresh();
      }
      toast.error(
        failure instanceof Error ? failure.message : t.actionFailed.value,
      );
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-w-0 shrink-0 flex-col gap-3 border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">
            {t.title}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {t.counts({
              enabled: enabledCount,
              paused: pausedCount,
            })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="shrink-0 cursor-pointer"
            aria-label={t.refresh.value}
            title={t.refresh.value}
            disabled={refreshing}
            onClick={() => void refresh()}
          >
            <RefreshCwIcon
              data-icon="inline-start"
              className={cn(refreshing && "animate-spin motion-reduce:animate-none")}
            />
          </Button>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <Switch
            checked={includeTerminal}
            onCheckedChange={(checked) => setIncludeTerminal(checked)}
          />
          {t.showTerminal}
        </label>
      </div>

      {loading ? (
        <div className="flex flex-col gap-3 p-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : error ? (
        <div className="p-4">
          <Alert variant="destructive">
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>{t.loadError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refresh()}
              >
                {t.retry}
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      ) : items.length === 0 ? (
        <Empty className="flex-1">
          <EmptyHeader>
            <EmptyTitle>
              {includeTerminal ? t.emptyTerminal : t.empty}
            </EmptyTitle>
            <EmptyDescription>{t.emptyDescription}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <ul className="m-0 flex list-none flex-col gap-2 p-3">
            {items.map((item) => (
              <ScheduleRow
                key={item.scheduleUk}
                item={item}
                statusLabel={statusLabels[item.status]}
                canExecute={access.canExecute}
                mutating={mutating}
                onPause={() => void runAction(() => pause(item.scheduleUk))}
                onResume={() => void runAction(() => resume(item.scheduleUk))}
                onEdit={() => setEditTarget(item)}
                onCancel={() => setCancelTarget(item)}
              />
            ))}
          </ul>
          {hasNext && (
            <div className="flex justify-center pb-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadMore()}
              >
                {t.loadMore}
              </Button>
            </div>
          )}
        </ScrollArea>
      )}

      <AlertDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open) setCancelTarget(undefined);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.cancelTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {t.cancelDescription({ title: cancelTarget?.title ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.cancelBack}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleCancel()}>
              {t.cancelConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ConversationScheduleEditDialog
        open={Boolean(editTarget)}
        onOpenChange={(open) => {
          if (!open) setEditTarget(undefined);
        }}
        item={editTarget}
        saving={mutating}
        onSubmit={handleEdit}
      />
    </div>
  );
}

interface ScheduleRowProps {
  item: ConversationSchedule;
  statusLabel: string;
  canExecute: boolean;
  mutating: boolean;
  onEdit: () => void;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}

function ScheduleRow({
  item,
  statusLabel,
  canExecute,
  mutating,
  onPause,
  onResume,
  onEdit,
  onCancel,
}: ScheduleRowProps) {
  const t = useAgentMessages("workspace-conversation-schedules");
  const { formatScheduleTime } = useAiChatContext();
  const [firesOpen, setFiresOpen] = useState(false);
  const fireStatusLabels: Record<ConversationScheduleFireStatus, string> = {
    [ConversationScheduleFireStatus.PENDING]: t.firePending.value,
    [ConversationScheduleFireStatus.DELIVERED]: t.fireDelivered.value,
    [ConversationScheduleFireStatus.MISSED]: t.fireMissed.value,
    [ConversationScheduleFireStatus.FAILED]: t.fireFailed.value,
    [ConversationScheduleFireStatus.CANCELLED]: t.fireCancelled.value,
  };
  const terminal =
    item.status === ConversationScheduleStatus.COMPLETED ||
    item.status === ConversationScheduleStatus.CANCELLED ||
    item.status === ConversationScheduleStatus.MISSED;
  const nextFireTime = formatScheduleInstant(
    item.nextFireTime,
    item.zone,
    formatScheduleTime,
  );
  const lastFireTime = formatScheduleInstant(
    item.lastFireTime,
    item.zone,
    formatScheduleTime,
  );
  const missedTime = formatScheduleInstant(
    item.missedTime,
    item.zone,
    formatScheduleTime,
  );

  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3">
      <div className="flex min-w-0 items-start gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={item.title}>
          {item.title}
        </span>
        <Badge variant={terminal ? "secondary" : "outline"} className="shrink-0">
          {statusLabel}
        </Badge>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {item.kind === ConversationScheduleKind.ONCE ? (
          <span>
            {t.onceLabel} {item.fireAt?.replace("T", " ")}
          </span>
        ) : (
          <span className="min-w-0">
            {t.cronLabel} <code className="break-all">{item.cron}</code>
          </span>
        )}
        <span>{t.zoneLabel({ zone: item.zone })}</span>
        {nextFireTime && <span>{t.nextFireLabel({ time: nextFireTime })}</span>}
        {lastFireTime && <span>{t.lastFireLabel({ time: lastFireTime })}</span>}
        {missedTime && <span>{t.missedLabel({ time: missedTime })}</span>}
      </div>

      {item.lastFire && (
        <div className="text-xs text-muted-foreground">
          {t.lastFireStatus({ status: fireStatusLabels[item.lastFire.status] })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {item.status === ConversationScheduleStatus.ENABLED && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canExecute || mutating}
            onClick={onPause}
          >
            {t.pause}
          </Button>
        )}
        {item.status === ConversationScheduleStatus.PAUSED && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canExecute || mutating}
            onClick={onResume}
          >
            {t.resume}
          </Button>
        )}
        {!terminal && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!canExecute || mutating}
            onClick={onEdit}
          >
            {t.edit}
          </Button>
        )}
        {!terminal && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!canExecute || mutating}
            onClick={onCancel}
          >
            {t.cancel}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ml-auto"
          aria-expanded={firesOpen}
          onClick={() => setFiresOpen((open) => !open)}
        >
          {t.fires}
          <ChevronDownIcon
            data-icon="inline-end"
            className={cn(
              "transition-transform motion-reduce:transition-none",
              firesOpen && "rotate-180",
            )}
          />
        </Button>
      </div>

      {firesOpen && <ScheduleFires scheduleUk={item.scheduleUk} zone={item.zone} />}
    </li>
  );
}

function ScheduleFires({
  scheduleUk,
  zone,
}: {
  scheduleUk: string;
  zone: string;
}) {
  const t = useAgentMessages("workspace-conversation-schedules");
  const { httpClient, conversationId, formatScheduleTime } = useAiChatContext();
  const api = useMemo(() => conversationScheduleApi(httpClient), [httpClient]);
  const request = useApiRequest(
    async () => {
      if (!conversationId) return null;
      return api.fires(conversationId, scheduleUk, { page: 0, size: 20 });
    },
    {
      disableErrorNotification: true,
    },
  );

  const fireStatusLabels: Record<ConversationScheduleFireStatus, string> = {
    [ConversationScheduleFireStatus.PENDING]: t.firePending.value,
    [ConversationScheduleFireStatus.DELIVERED]: t.fireDelivered.value,
    [ConversationScheduleFireStatus.MISSED]: t.fireMissed.value,
    [ConversationScheduleFireStatus.FAILED]: t.fireFailed.value,
    [ConversationScheduleFireStatus.CANCELLED]: t.fireCancelled.value,
  };

  const wakeModeLabels: Record<ConversationScheduleWakeMode, string> = {
    [ConversationScheduleWakeMode.PROMPT_REMINDER]: t.wakePrompt.value,
    [ConversationScheduleWakeMode.IN_CONTEXT]: t.wakeInContext.value,
    [ConversationScheduleWakeMode.STANDALONE_TURN]: t.wakeStandalone.value,
  };
  const sourceLabels: Record<ConversationScheduleWakeModeSource, string> = {
    [ConversationScheduleWakeModeSource.INITIAL]: t.wakeInitial.value,
    [ConversationScheduleWakeModeSource.FALLBACK]: t.wakeFallback.value,
  };

  if (request.loading)
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-5 w-1/2" />
      </div>
    );
  if (request.error)
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>{t.firesLoadError}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void request.refreshAsync()}
        >
          {t.retry}
        </Button>
      </div>
    );
  const fires = request.data?.items ?? [];
  if (fires.length === 0)
    return <p className="text-xs text-muted-foreground">{t.firesEmpty}</p>;

  return (
    <ul className="m-0 flex list-none flex-col gap-1 border-t pt-2">
      {fires.map((fire) => (
        <li
          key={fire.fireUk}
          className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
        >
          <span>{formatScheduleInstant(fire.scheduledFireTime, zone, formatScheduleTime)}</span>
          <span>{fireStatusLabels[fire.status]}</span>
          {fire.status === ConversationScheduleFireStatus.DELIVERED &&
            fire.lateSeconds > 0 && <span>{t.fireCatchUp}</span>}
          {fire.lateSeconds > 0 && (
            <span>
              {t.fireLate({
                minutes: Math.max(1, Math.ceil(fire.lateSeconds / 60)),
              })}
            </span>
          )}
          {fire.wakeMode && <span>{wakeModeLabels[fire.wakeMode]}</span>}
          {fire.wakeModeSource && <span>{sourceLabels[fire.wakeModeSource]}</span>}
          {fire.errorMessage && (
            <span className="text-destructive">{fire.errorMessage}</span>
          )}
        </li>
      ))}
    </ul>
  );
}