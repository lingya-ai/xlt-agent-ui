"use client";

import React, { useMemo, useState } from "react";
import { BrainIcon, CheckIcon, ChevronDownIcon } from "lucide-react";

import { useAgentMessages } from "../../i18n/runtime";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../../ui/components/popover";
import { cn } from "../../ui/lib/utils";
import { PromptInputButton } from "../components/prompt-input";
import {
  ThinkingLevel,
  getSupportedLevelsOrdered,
  getThinkingControlMode,
  normalizeThinkingCapabilityConfig,
  type ThinkingCapabilityConfig,
  type ThinkingSelection,
} from "../lib/thinking";

export interface ThinkingLevelControlProps {
  /** 模型是否支持思考模式 */
  thinkingMode: boolean;
  /** 模型思考能力配置（支持等级集合、默认等级、常开标记等） */
  thinkingConfig?: Partial<ThinkingCapabilityConfig> | null;
  /** 当前是否开启思考 */
  thinking: boolean;
  /** 当前思考等级 */
  thinkingLevel: ThinkingLevel | null;
  /** 用户切换思考开关或思考等级时回调 */
  onChange: (next: ThinkingSelection) => void;
  /** 是否禁用交互 */
  disabled?: boolean;
  /** 宽屏下是否显示文字标签（窄屏仅图标） */
  showLabel?: boolean;
  className?: string;
}

/**
 * 统一思考开关与思考等级控件（Registry 同步版）。
 */
export function ThinkingLevelControl({
  thinkingMode,
  thinkingConfig,
  thinking,
  thinkingLevel,
  onChange,
  disabled,
  showLabel = true,
  className,
}: ThinkingLevelControlProps): React.ReactElement | null {
  const t = useAgentMessages("thinking-level-control");
  const [open, setOpen] = useState(false);

  const mode = useMemo(
    () => getThinkingControlMode(thinkingMode, thinkingConfig),
    [thinkingMode, thinkingConfig],
  );
  const normalizedConfig = useMemo(
    () => normalizeThinkingCapabilityConfig(thinkingConfig),
    [thinkingConfig],
  );
  const levels = useMemo(
    () => getSupportedLevelsOrdered(normalizedConfig),
    [normalizedConfig],
  );

  const getLevelLabel = (level: ThinkingLevel): string => {
    switch (level) {
      case ThinkingLevel.MINIMAL:
        return t.levelMinimal.value;
      case ThinkingLevel.LOW:
        return t.levelLow.value;
      case ThinkingLevel.MEDIUM:
        return t.levelMedium.value;
      case ThinkingLevel.HIGH:
        return t.levelHigh.value;
      case ThinkingLevel.XHIGH:
        return t.levelXhigh.value;
      case ThinkingLevel.MAX:
        return t.levelMax.value;
    }
  };

  if (mode === "HIDDEN") return null;

  if (mode === "TOGGLE") {
    return (
      <PromptInputButton
        type="button"
        aria-label={t.thinking.value}
        aria-pressed={thinking}
        disabled={disabled}
        onClick={() => onChange({ thinking: !thinking, thinkingLevel: null })}
        size={showLabel ? "sm" : "icon-sm"}
        title={t.thinking.value}
        variant={thinking ? "default" : "ghost"}
        className={className}
      >
        <BrainIcon aria-hidden="true" />
        {showLabel && <span>{t.thinking}</span>}
      </PromptInputButton>
    );
  }

  if (mode === "ALWAYS_ON_READONLY") {
    return (
      <PromptInputButton
        type="button"
        aria-label={t.alwaysOn.value}
        aria-pressed={true}
        disabled
        size={showLabel ? "sm" : "icon-sm"}
        title={t.alwaysOnHint.value}
        variant="default"
        className={cn("opacity-90", className)}
      >
        <BrainIcon aria-hidden="true" />
        {showLabel && <span>{t.alwaysOn}</span>}
      </PromptInputButton>
    );
  }

  const effectiveLevel =
    thinking && thinkingLevel && levels.includes(thinkingLevel)
      ? thinkingLevel
      : thinking
        ? (normalizedConfig.defaultLevel ?? levels[0] ?? null)
        : null;

  const activeText = thinking
    ? effectiveLevel
      ? `${t.thinking.value} · ${getLevelLabel(effectiveLevel)}`
      : t.thinking.value
    : t.thinking.value;

  const handleSelectOff = () => {
    onChange({ thinking: false, thinkingLevel: null });
    setOpen(false);
  };

  const handleSelectLevel = (level: ThinkingLevel) => {
    onChange({ thinking: true, thinkingLevel: level });
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <PromptInputButton
          type="button"
          aria-label={activeText}
          aria-expanded={open}
          aria-haspopup="listbox"
          disabled={disabled}
          size={showLabel ? "sm" : "icon-sm"}
          title={activeText}
          variant={thinking ? "default" : "ghost"}
          className={cn(showLabel && "gap-1", className)}
        >
          <BrainIcon aria-hidden="true" />
          {showLabel && <span className="truncate">{activeText}</span>}
          {showLabel && (
            <ChevronDownIcon className="size-3 opacity-70" aria-hidden="true" />
          )}
        </PromptInputButton>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-44 p-1">
        <div className="px-2 py-1 text-[11px] font-medium text-muted-foreground">
          {t.popoverTitle}
        </div>
        <div role="listbox" aria-label={t.popoverTitle.value} className="space-y-0.5">
          {mode === "LEVELS_OPTIONAL" && (
            <button
              type="button"
              role="option"
              aria-selected={!thinking}
              onClick={handleSelectOff}
              className={cn(
                "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted",
                !thinking && "bg-primary/10 font-medium text-foreground",
              )}
            >
              <span>{t.off}</span>
              {!thinking && <CheckIcon className="size-3.5 text-primary" />}
            </button>
          )}
          {levels.map((level) => {
            const isSelected = thinking && effectiveLevel === level;
            return (
              <button
                key={level}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelectLevel(level)}
                className={cn(
                  "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted",
                  isSelected && "bg-primary/10 font-medium text-foreground",
                )}
              >
                <span>{getLevelLabel(level)}</span>
                {isSelected && <CheckIcon className="size-3.5 text-primary" />}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
