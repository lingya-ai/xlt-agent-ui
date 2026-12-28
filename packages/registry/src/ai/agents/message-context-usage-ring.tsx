"use client";

import { useState } from "react";
import { Loader2Icon } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import { Button } from "../../ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../../ui/components/popover";
import { toast } from "../../ui/components/sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/components/tooltip";
import { cn } from "../../ui/lib/utils";

import { formatTokenRate } from "../lib/token-usage";

const VIEWBOX_SIZE = 24;
const CIRCLE_CENTER = VIEWBOX_SIZE / 2;
const CIRCLE_RADIUS = 8.5;
const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;
const COMPACTION_RECOMMENDATION_THRESHOLD = 0.5;

interface MessageContextUsageRingProps {
  /** 当前消息上下文占模型上下文窗口的比例。 */
  ratio?: number | null;
  /** 当前对话是否正在生成。生成过程中不允许压缩。 */
  isResponding?: boolean;
  /** 刷新当前会话的上下文用量。 */
  onRefresh?: () => Promise<void>;
  /** 执行上下文压缩。 */
  onCompact?: () => Promise<void>;
  className?: string;
}

/** 展示当前消息上下文窗口占用比例，并提供手动压缩入口。 */
export function MessageContextUsageRing({
  ratio,
  isResponding = false,
  onRefresh,
  onCompact,
  className,
}: MessageContextUsageRingProps) {
  const t = useAgentMessages("message-context-usage-ring");
  const [open, setOpen] = useState(false);
  const [isTooltipOpen, setIsTooltipOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCompacting, setIsCompacting] = useState(false);

  if (ratio == null || !Number.isFinite(ratio)) {
    return null;
  }

  // 百分比文本直接展示后端返回的比例，上下文超出模型窗口时会大于 100%。
  const percentage = formatTokenRate(ratio) ?? "0%";
  const label = t.usageLabel({ percentage }).value;
  // 圆环是封闭图形，弧长只能按满环封顶；该限制仅用于绘制，不参与文本展示。
  const arcRatio = Math.min(Math.max(ratio, 0), 1);
  const dashOffset = CIRCLE_CIRCUMFERENCE * (1 - arcRatio);
  const isCompressionRecommended = ratio >= COMPACTION_RECOMMENDATION_THRESHOLD;
  const isCriticalUsage = ratio >= 0.85;
  const ringToneClass = isCriticalUsage
    ? "text-destructive"
    : isCompressionRecommended
      ? "text-warning"
      : "text-primary";
  const isTriggerDisabled = !onRefresh && !onCompact;

  const handleRefresh = async () => {
    if (!onRefresh) return;

    setIsRefreshing(true);
    try {
      await onRefresh();
    } catch {
      // 请求错误已由 HTTP 客户端标准化；保留提示层，允许用户重新尝试。
      toast.error(t.refreshFailed);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleCompact = async () => {
    if (!onCompact || isResponding) return;

    setIsCompacting(true);
    try {
      await onCompact();
      toast.success(t.compactSucceeded);
      setOpen(false);
    } catch {
      // 请求错误已由 HTTP 客户端标准化；保留提示层，允许用户重新尝试。
      toast.error(t.compactFailed);
    } finally {
      setIsCompacting(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip open={!open && isTooltipOpen} onOpenChange={setIsTooltipOpen}>
        <TooltipTrigger render={<PopoverTrigger render={<button aria-label={label} className={cn(
                "relative size-6 shrink-0 rounded-full outline-none",
                "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                isTriggerDisabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
                className,
              )} disabled={isTriggerDisabled} type="button" />} />}>
              <svg
                aria-hidden="true"
                className="absolute inset-0 size-full"
                viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
              >
                <circle
                  className="text-border"
                  cx={CIRCLE_CENTER}
                  cy={CIRCLE_CENTER}
                  fill="none"
                  r={CIRCLE_RADIUS}
                  strokeWidth={3}
                  style={{ stroke: "currentColor" }}
                />
                <circle
                  className={cn(
                    ringToneClass,
                    "transition-[stroke-dashoffset] duration-300",
                  )}
                  cx={CIRCLE_CENTER}
                  cy={CIRCLE_CENTER}
                  fill="none"
                  r={CIRCLE_RADIUS}
                  strokeDasharray={`${CIRCLE_CIRCUMFERENCE} ${CIRCLE_CIRCUMFERENCE}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                  strokeWidth={3}
                  style={{ stroke: "currentColor" }}
                  transform={`rotate(-90 ${CIRCLE_CENTER} ${CIRCLE_CENTER})`}
                />
              </svg>
            </TooltipTrigger>
        <TooltipContent side="top" sideOffset={8} className="ui-tabular">{label}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="xlt-optical-card w-80" side="top" sideOffset={8}>
        <div className="mb-2 flex items-center justify-between gap-2 border-b border-border-subtle pb-2">
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
          <span className={cn("font-mono text-xs font-semibold ui-tabular", ringToneClass)}>
            {percentage}
          </span>
        </div>
        <p className="text-sm leading-6 text-muted-foreground ui-tabular">
          {isCompressionRecommended
            ? t.compactDescription({ percentage })
            : t.lowUsageDescription({ percentage })}
        </p>
        <div className="mt-3 flex items-center justify-between gap-3">
          <Button
            disabled={isRefreshing || isCompacting || !onRefresh}
            type="button"
            variant="outline"
            onClick={() => void handleRefresh()}
          >
            {isRefreshing && <Loader2Icon className="size-4 animate-spin" />}
            {t.refreshContext}
          </Button>
          <Button
            disabled={isRefreshing || isCompacting || isResponding || !onCompact}
            type="button"
            onClick={() => void handleCompact()}
          >
            {isCompacting && <Loader2Icon className="size-4 animate-spin" />}
            {t.compactNow}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
