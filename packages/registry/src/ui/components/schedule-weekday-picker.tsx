"use client";

import { useAgentMessages } from "../../i18n/runtime";

import { cn } from "../lib/utils";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "./toggle-group";
import {
  SCHEDULE_WEEKDAYS,
  normalizeScheduleWeekdaySelection,
  parseScheduleWeekdaySelection,
} from "../lib/schedule-cron";

interface ScheduleWeekdayPickerProps {
  /** Cron 星期列表，例如 `MON,WED`。 */
  value?: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  className?: string;
}

/** 周一至周日的多选控件；至少保留一天，避免生成空列表。 */
export function ScheduleWeekdayPicker({
  value,
  onValueChange,
  onBlur,
  disabled = false,
  className,
}: ScheduleWeekdayPickerProps) {
  const t = useAgentMessages("schedule-weekday-picker");
  const labels = [t.mon, t.tue, t.wed, t.thu, t.fri, t.sat, t.sun];

  return (
    <ToggleGroup
      multiple
      value={parseScheduleWeekdaySelection(value)}
      variant="outline"
      spacing={2}
      disabled={disabled}
      className={cn("flex w-full flex-wrap justify-start", className)}
      onBlur={onBlur}
      onValueChange={(values) => {
        if (values.length === 0) return;
        onValueChange(normalizeScheduleWeekdaySelection(values as string[]));
      }}
    >
      {SCHEDULE_WEEKDAYS.map((day, index) => (
        <ToggleGroupItem
          key={day}
          value={day}
          aria-label={labels[index]?.value}
          className="min-h-11 lg:min-h-9"
        >
          {labels[index]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}