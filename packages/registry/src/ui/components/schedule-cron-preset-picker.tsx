"use client";

import { useAgentMessages } from "../../i18n/runtime";

import { cn } from "../lib/utils";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "./toggle-group";
import type { ScheduleCronPreset } from "../lib/schedule-cron";

interface ScheduleCronPresetPickerProps {
  value?: ScheduleCronPreset;
  onValueChange: (value: ScheduleCronPreset) => void;
  disabled?: boolean;
  className?: string;
}

/** 常用执行频率的单选组；高级表达式由 `CronExpressionEditor` 承担。 */
export function ScheduleCronPresetPicker({
  value,
  onValueChange,
  disabled = false,
  className,
}: ScheduleCronPresetPickerProps) {
  const t = useAgentMessages("schedule-cron-preset-picker");
  const options: Array<{ value: ScheduleCronPreset; label: string }> = [
    { value: "DAILY", label: t.daily.value },
    { value: "WEEKDAYS", label: t.weekdays.value },
    { value: "WEEKLY", label: t.weekly.value },
    { value: "MONTHLY", label: t.monthly.value },
    { value: "ADVANCED", label: t.advanced.value },
  ];

  return (
    <ToggleGroup
      value={value ? [value] : []}
      disabled={disabled}
      onValueChange={(nextValues) => {
        const next = nextValues[0];
        if (!next) return;
        onValueChange(next as ScheduleCronPreset);
      }}
      className={cn("flex w-full flex-wrap justify-start", className)}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className="min-h-11 lg:min-h-9"
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}