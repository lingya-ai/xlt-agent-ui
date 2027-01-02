"use client";

import { ArrowLeftRightIcon } from "lucide-react";
import { Badge } from "../../../ui/components/badge";
import type { PlanVisualLabels } from "./plan-visual-labels";
import type { PlanDiffData } from "./plan-visual-schema";

interface PlanDiffViewProps {
  data: PlanDiffData;
  labels: PlanVisualLabels;
}

/**
 * 关键变更前后对照与目标规格卡片（`plan-diff`）。
 *
 * 完备覆盖三类待批变更形态：
 * - 前后修订对照（`before` 与 `after` 均存在）：窄列上下堆叠，宽屏双栏并排比对；
 * - 目标规格 / 新增约定（仅 `after` 存在）：单栏高亮呈现新建版式、条文或指标规格；
 * - 移除 / 废止原内容（仅 `before` 存在）：单栏醒目警示呈现即将删除的原条文或规则。
 */
export function PlanDiffView({ data, labels }: PlanDiffViewProps) {
  return (
    <section
      data-slot="plan-diff-view"
      className="not-prose my-2.5 min-w-0 w-full overflow-hidden rounded-lg border border-border bg-card text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/30 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <ArrowLeftRightIcon
            className="size-3.5 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span className="truncate text-xs font-semibold text-foreground">
            {data.title ?? labels.diffDefaultTitle}
          </span>
        </div>

        <Badge
          variant="outline"
          className="shrink-0 bg-card px-1.5 py-0 text-[11px] font-medium tabular-nums text-muted-foreground"
        >
          {labels.diffItemCount(data.items.length)}
        </Badge>
      </div>

      <ul className="divide-y divide-border/60">
        {data.items.map((item, index) => {
          const hasBefore = Boolean(item.before);
          const hasAfter = Boolean(item.after);

          return (
            <li
              key={`${item.target}-${index}`}
              className="flex flex-col gap-2 px-3.5 py-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 flex-1 text-xs font-semibold leading-snug text-foreground break-words">
                  {item.target}
                </span>
                {item.location && (
                  <span className="inline-flex max-w-full items-center rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                    <span className="truncate">{item.location}</span>
                  </span>
                )}
              </div>

              {hasBefore && hasAfter ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div
                    data-slot="plan-diff-before"
                    className="flex min-w-0 flex-col gap-1 rounded-md border border-border/70 border-l-2 border-l-muted-foreground/50 bg-muted/35 p-2.5"
                  >
                    <span className="text-[10px] font-medium text-muted-foreground">
                      {labels.diffBeforeLabel}
                    </span>
                    <p className="whitespace-pre-line text-xs leading-relaxed text-muted-foreground break-words">
                      {item.before}
                    </p>
                  </div>

                  <div
                    data-slot="plan-diff-after"
                    className="flex min-w-0 flex-col gap-1 rounded-md border border-border/80 border-l-2 border-l-success bg-muted/20 p-2.5"
                  >
                    <span className="text-[10px] font-semibold text-success">
                      {labels.diffAfterLabel}
                    </span>
                    <p className="whitespace-pre-line text-xs leading-relaxed text-foreground break-words">
                      {item.after}
                    </p>
                  </div>
                </div>
              ) : hasAfter ? (
                <div
                  data-slot="plan-diff-spec"
                  className="flex min-w-0 flex-col gap-1 rounded-md border border-border/80 border-l-2 border-l-primary bg-muted/20 p-2.5"
                >
                  <span className="text-[10px] font-semibold text-primary">
                    {labels.diffTargetSpecLabel}
                  </span>
                  <p className="whitespace-pre-line text-xs leading-relaxed text-foreground break-words">
                    {item.after}
                  </p>
                </div>
              ) : (
                <div
                  data-slot="plan-diff-removed"
                  className="flex min-w-0 flex-col gap-1 rounded-md border border-destructive/30 border-l-2 border-l-destructive bg-muted/30 p-2.5"
                >
                  <span className="text-[10px] font-semibold text-destructive">
                    {labels.diffRemovedLabel}
                  </span>
                  <p className="whitespace-pre-line text-xs leading-relaxed text-foreground/90 break-words">
                    {item.before}
                  </p>
                </div>
              )}

              {item.reason && (
                <p className="text-[11px] leading-relaxed text-muted-foreground break-words">
                  <span>{labels.diffReasonPrefix}</span>
                  <span>{item.reason}</span>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
