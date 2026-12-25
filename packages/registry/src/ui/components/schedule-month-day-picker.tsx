"use client";

import type { Ref } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import { cn } from "../lib/utils";
import { Button } from "./button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./command";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import {
  SCHEDULE_MONTH_DAYS,
  normalizeScheduleMonthDaySelection,
  parseScheduleMonthDaySelection,
} from "../lib/schedule-cron";

interface ScheduleMonthDayPickerProps {
  /** Cron 每月日期列表，例如 `1,15`。 */
  value?: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

/** 每月 1–28 的可搜索多选控件；至少保留一天，避免生成空列表。 */
export function ScheduleMonthDayPicker({
  value,
  onValueChange,
  onBlur,
  disabled = false,
  className,
  ref,
}: ScheduleMonthDayPickerProps) {
  const t = useAgentMessages("schedule-month-day-picker");
  const selected = parseScheduleMonthDaySelection(value);

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            ref={ref}
            type="button"
            variant="outline"
            role="combobox"
            disabled={disabled}
            className={cn(
              "h-11 w-full justify-between font-normal lg:h-9",
              className,
            )}
            onBlur={onBlur}
          />
        }
      >
        <span className="truncate">
          {selected.length > 0 ? selected.join(", ") : t.placeholder}
        </span>
        <ChevronsUpDown
          data-icon="inline-end"
          className="shrink-0 opacity-50"
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--anchor-width)] p-0"
      >
        <Command>
          <CommandInput placeholder={t.search.value} />
          <CommandList>
            <CommandEmpty>{t.empty}</CommandEmpty>
            <CommandGroup>
              {SCHEDULE_MONTH_DAYS.map((day) => {
                const isSelected = selected.includes(day);
                return (
                  <CommandItem
                    key={day}
                    value={day}
                    aria-selected={isSelected}
                    className="min-h-11 lg:min-h-8"
                    onSelect={() => {
                      const next = isSelected
                        ? selected.filter((item) => item !== day)
                        : [...selected, day];
                      if (next.length === 0) return;
                      onValueChange(normalizeScheduleMonthDaySelection(next));
                    }}
                  >
                    <Check
                      className={cn(
                        isSelected ? "opacity-100" : "opacity-0",
                      )}
                    />
                    <span>{day}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}