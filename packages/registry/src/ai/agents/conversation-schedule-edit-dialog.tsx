"use client";

import { useEffect, useId, useState } from "react";
import { useAgentMessages } from "../../i18n/runtime";

import { Button } from "../../ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/components/dialog";
import { Input } from "../../ui/components/input";
import { Label } from "../../ui/components/label";
import { Textarea } from "../../ui/components/textarea";
import { CronExpressionEditor } from "../../ui/components/cron-expression-editor";
import { ScheduleCronPresetPicker } from "../../ui/components/schedule-cron-preset-picker";
import { ScheduleMonthDayPicker } from "../../ui/components/schedule-month-day-picker";
import { ScheduleWeekdayPicker } from "../../ui/components/schedule-weekday-picker";
import { ScrollArea } from "../../ui/components/scroll-area";
import {
  buildScheduleCron,
  parseScheduleCron,
  type ScheduleCronFields,
} from "../../ui/lib/schedule-cron";

import {
  ConversationScheduleKind,
  type ConversationSchedule,
  type UpdateConversationScheduleInput,
} from "../hooks/use-chat/conversation-schedule-schema";
import { buildConversationScheduleUpdate } from "./conversation-schedule-edit-model";

interface ConversationScheduleEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item?: ConversationSchedule;
  saving: boolean;
  onSubmit: (input: UpdateConversationScheduleInput) => Promise<void>;
}

/** 编辑日程的标题、正文与时间；类型不可切换，只渲染当前类型的时间字段。 */
export function ConversationScheduleEditDialog({
  open,
  onOpenChange,
  item,
  saving,
  onSubmit,
}: ConversationScheduleEditDialogProps) {
  const t = useAgentMessages("conversation-schedule-edit-dialog");
  const id = useId();
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [fireAt, setFireAt] = useState("");
  const [cronFields, setCronFields] = useState<ScheduleCronFields>(
    parseScheduleCron(),
  );

  useEffect(() => {
    if (!open || !item) return;
    setTitle(item.title);
    setPrompt(item.prompt);
    setFireAt(item.fireAt ?? "");
    setCronFields(parseScheduleCron(item.cron ?? undefined));
  }, [item, open]);

  if (!item) return null;

  const cron = item.kind === ConversationScheduleKind.CRON
    ? buildScheduleCron(cronFields)
    : undefined;
  const pendingInput = buildConversationScheduleUpdate(item, {
    title,
    prompt,
    fireAt,
    cron,
  });

  const handleSubmit = async () => {
    if (!pendingInput) return;
    await onSubmit(pendingInput);
  };

  return (
    <Dialog open={open} onOpenChange={saving ? undefined : onOpenChange}>
      <DialogContent className="grid max-h-[calc(100vh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0">
          <div className="flex min-w-0 flex-col gap-4 pr-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-title`}>{t.titleLabel}</Label>
              <Input
                id={`${id}-title`}
                value={title}
                maxLength={80}
                disabled={saving}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-prompt`}>{t.promptLabel}</Label>
              <Textarea
                id={`${id}-prompt`}
                value={prompt}
                maxLength={2000}
                rows={4}
                disabled={saving}
                onChange={(event) => setPrompt(event.target.value)}
              />
            </div>

            {item.kind === ConversationScheduleKind.ONCE ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${id}-fire-at`}>{t.timeLabel}</Label>
                <Input
                  id={`${id}-fire-at`}
                  type="datetime-local"
                  value={fireAt}
                  disabled={saving}
                  onChange={(event) => setFireAt(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  {t.timeZoneHelp({ zone: item.zone })}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-2">
                  <Label>{t.frequencyLabel}</Label>
                  <ScheduleCronPresetPicker
                    value={cronFields.preset}
                    disabled={saving}
                    onValueChange={(preset) =>
                      setCronFields((current) => ({ ...current, preset }))
                    }
                  />
                </div>
                {cronFields.preset !== "ADVANCED" && (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor={`${id}-time`}>{t.runTimeLabel}</Label>
                    <Input
                      id={`${id}-time`}
                      type="time"
                      value={cronFields.time}
                      disabled={saving}
                      onChange={(event) =>
                        setCronFields((current) => ({
                          ...current,
                          time: event.target.value,
                        }))
                      }
                    />
                  </div>
                )}
                {cronFields.preset === "WEEKLY" && (
                  <div className="flex flex-col gap-2">
                    <Label>{t.weekdayLabel}</Label>
                    <ScheduleWeekdayPicker
                      value={cronFields.weekday}
                      disabled={saving}
                      onValueChange={(weekday) =>
                        setCronFields((current) => ({ ...current, weekday }))
                      }
                    />
                  </div>
                )}
                {cronFields.preset === "MONTHLY" && (
                  <div className="flex flex-col gap-2">
                    <Label>{t.monthDayLabel}</Label>
                    <ScheduleMonthDayPicker
                      value={cronFields.monthDay}
                      disabled={saving}
                      onValueChange={(monthDay) =>
                        setCronFields((current) => ({ ...current, monthDay }))
                      }
                    />
                  </div>
                )}
                {cronFields.preset === "ADVANCED" && (
                  <div className="flex flex-col gap-2">
                    <Label>{t.cronLabel}</Label>
                    <CronExpressionEditor
                      value={cronFields.advancedCron}
                      disabled={saving}
                      onValueChange={(advancedCron) =>
                        setCronFields((current) => ({ ...current, advancedCron }))
                      }
                    />
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  {t.cronHelp({ zone: item.zone })}
                </p>
              </div>
            )}
          </div>
        </ScrollArea>

        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={saving}>
              {t.cancel}
            </Button>
          </DialogClose>
          <Button
            type="button"
            disabled={saving || !pendingInput || !title.trim() || !prompt.trim()}
            onClick={() => void handleSubmit()}
          >
            {saving ? t.saving : t.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
