"use client";

import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  InfoIcon,
  ShieldAlertIcon,
  SparklesIcon,
} from "lucide-react";
import { Badge } from "../../../ui/components/badge";
import { cn } from "../../../ui/lib/utils";
import type { PlanVisualLabels } from "./plan-visual-labels";
import type { PlanSummaryData } from "./plan-visual-schema";

interface PlanSummaryCardProps {
  data: PlanSummaryData;
  labels: PlanVisualLabels;
}

const STAT_TONE_CLASSES: Record<
  PlanSummaryData["stats"][number]["tone"],
  string
> = {
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
  neutral: "text-foreground",
};

/** 计划顶部 10 秒决策概览卡：展示目标、风险等级、规模胶囊与前置假设。 */
export function PlanSummaryCard({ data, labels }: PlanSummaryCardProps) {
  const showRiskBadge = data.riskLevel !== "none";
  const riskConfig =
    data.riskLevel === "high"
      ? {
          label: labels.riskHigh,
          icon: ShieldAlertIcon,
          badgeClass:
            "border-destructive/30 bg-destructive/10 text-destructive",
          noteBorderClass: "border-l-destructive",
          noteIconClass: "text-destructive",
        }
      : data.riskLevel === "medium"
        ? {
            label: labels.riskMedium,
            icon: AlertTriangleIcon,
            badgeClass: "border-warning/30 bg-muted text-warning",
            noteBorderClass: "border-l-warning",
            noteIconClass: "text-warning",
          }
        : data.riskLevel === "none"
          ? {
              label: "",
              icon: InfoIcon,
              badgeClass: "",
              noteBorderClass: "border-l-info",
              noteIconClass: "text-info",
            }
          : {
              label: labels.riskLow,
              icon: CheckCircle2Icon,
              badgeClass: "border-border bg-muted text-success",
              noteBorderClass: "border-l-info",
              noteIconClass: "text-info",
            };

  const RiskIcon = riskConfig.icon;

  return (
    <section
      data-slot="plan-summary-card"
      className="not-prose my-2.5 min-w-0 w-full overflow-hidden rounded-lg border border-border bg-card text-card-foreground"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-border/70 bg-muted/30 px-3.5 py-3">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-muted text-primary">
            <SparklesIcon className="size-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-[11px] font-medium tracking-wide text-muted-foreground">
              {labels.summaryBadge}
            </div>
            <p className="text-sm font-semibold leading-snug text-foreground break-words">
              {data.goal}
            </p>
          </div>
        </div>
        {showRiskBadge && (
          <Badge
            variant="outline"
            className={cn(
              "shrink-0 gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
              riskConfig.badgeClass,
            )}
          >
            <RiskIcon className="size-3" aria-hidden="true" />
            <span>{riskConfig.label}</span>
          </Badge>
        )}
      </div>

      {data.stats.length > 0 && (
        <div className="flex flex-wrap gap-2 px-3.5 py-2.5">
          {data.stats.map((stat, index) => (
            <div
              key={`${stat.label}-${index}`}
              className="flex min-w-0 items-baseline gap-1.5 rounded-md border border-border/80 bg-muted/30 px-2.5 py-1.5"
            >
              <span className="text-[11px] text-muted-foreground">
                {stat.label}
              </span>
              <span
                className={cn(
                  "text-xs font-semibold tabular-nums",
                  STAT_TONE_CLASSES[stat.tone],
                )}
              >
                {stat.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {data.riskNote && (
        <div
          className={cn(
            "mx-3.5 mb-2.5 flex items-start gap-2 rounded-r-md border border-border/60 border-l-2 bg-muted/40 px-3 py-2 text-xs leading-relaxed text-foreground/90",
            riskConfig.noteBorderClass,
          )}
        >
          <RiskIcon
            className={cn(
              "mt-0.5 size-3.5 shrink-0",
              riskConfig.noteIconClass,
            )}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 break-words">{data.riskNote}</span>
        </div>
      )}

      {data.assumptions.length > 0 && (
        <div className="border-t border-border/60 bg-muted/20 px-3.5 py-2">
          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <InfoIcon className="size-3 shrink-0" aria-hidden="true" />
            <span>{labels.assumptionsTitle}</span>
          </div>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {data.assumptions.map((assumption, index) => (
              <li
                key={`${assumption}-${index}`}
                className="flex items-start gap-1.5 break-words"
              >
                <span
                  className="mt-1.5 size-1 shrink-0 rounded-full bg-muted-foreground/60"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">{assumption}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
