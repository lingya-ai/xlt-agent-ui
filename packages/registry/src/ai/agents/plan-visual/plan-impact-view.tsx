"use client";

import {
  AlertTriangleIcon,
  FileCode2Icon,
  LayoutGridIcon,
  ListOrderedIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
  ShieldCheckIcon,
  UserIcon,
} from "lucide-react";
import { Badge } from "../../../ui/components/badge";
import { cn } from "../../../ui/lib/utils";
import type { PlanVisualLabels } from "./plan-visual-labels";
import {
  hasExplicitOutlineOrdinal,
  type PlanImpactData,
} from "./plan-visual-schema";

interface PlanImpactViewProps {
  data: PlanImpactData;
  labels: PlanVisualLabels;
}

type ImpactAction = PlanImpactData["items"][number]["action"];

function getActionMeta(action: ImpactAction, labels: PlanVisualLabels) {
  switch (action) {
    case "add":
      return {
        label: labels.impactActionAdd,
        symbol: "+",
        icon: PlusIcon,
        badgeClass: "border-border bg-muted text-success",
        rowBorderClass: "border-l-success",
      };
    case "modify":
      return {
        label: labels.impactActionModify,
        symbol: "~",
        icon: PencilIcon,
        badgeClass: "border-border bg-muted text-info",
        rowBorderClass: "border-l-info",
      };
    case "delete":
      return {
        label: labels.impactActionDelete,
        symbol: "-",
        icon: MinusIcon,
        badgeClass: "border-destructive/30 bg-destructive/10 text-destructive",
        rowBorderClass: "border-l-destructive",
      };
    case "keep":
      return {
        label: labels.impactActionKeep,
        symbol: "=",
        icon: ShieldCheckIcon,
        badgeClass: "border-border bg-muted/60 text-muted-foreground",
        rowBorderClass: "border-l-border",
      };
  }
}

/** 变更范围与影响边界视图：支持工程路径树（`tree`）、有序文档/页序大纲（`outline`）与业务角色模块网格（`modules`）三模式。 */
export function PlanImpactView({ data, labels }: PlanImpactViewProps) {
  const counts: Record<ImpactAction, number> = {
    add: 0,
    modify: 0,
    delete: 0,
    keep: 0,
  };
  for (const item of data.items) {
    counts[item.action] += 1;
  }

  const HeaderIcon =
    data.mode === "tree"
      ? FileCode2Icon
      : data.mode === "outline"
        ? ListOrderedIcon
        : LayoutGridIcon;
  const showSyntheticOutlineIndex =
    data.mode === "outline" &&
    !data.items.some((item) => hasExplicitOutlineOrdinal(item.target));

  return (
    <section
      data-slot="plan-impact-view"
      data-mode={data.mode}
      className="not-prose my-2.5 min-w-0 w-full overflow-hidden rounded-lg border border-border bg-card text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/30 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <HeaderIcon
            className="size-3.5 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span className="truncate text-xs font-semibold text-foreground">
            {data.title ?? labels.impactDefaultTitle}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["add", "modify", "delete", "keep"] as const).map((action) => {
            const count = counts[action];
            if (count === 0) return null;
            const meta = getActionMeta(action, labels);
            return (
              <Badge
                key={action}
                variant="outline"
                className={cn(
                  "px-1.5 py-0 text-[11px] font-medium tabular-nums",
                  meta.badgeClass,
                )}
              >
                {meta.symbol}
                {count} {meta.label}
              </Badge>
            );
          })}
        </div>
      </div>

      {data.mode === "tree" ? (
        <ul className="divide-y divide-border/60">
          {data.items.map((item, index) => {
            const meta = getActionMeta(item.action, labels);
            const ActionIcon = meta.icon;
            return (
              <li
                key={`${item.target}-${index}`}
                className={cn(
                  "flex flex-col gap-1 border-l-2 px-3.5 py-2.5",
                  meta.rowBorderClass,
                  item.action === "delete" && "bg-destructive/5",
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className={cn(
                      "shrink-0 gap-1 px-1.5 py-0 text-[10px] font-medium",
                      meta.badgeClass,
                    )}
                  >
                    <ActionIcon className="size-2.5" aria-hidden="true" />
                    <span>{meta.label}</span>
                  </Badge>
                  <code className="min-w-0 flex-1 break-all font-mono text-xs font-medium text-foreground">
                    {item.target}
                  </code>
                </div>
                {(item.meta || item.role) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.meta && (
                      <span className="inline-flex max-w-full items-center rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                        <span className="truncate">{item.meta}</span>
                      </span>
                    )}
                    {item.role && (
                      <span className="inline-flex max-w-full items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                        <UserIcon
                          className="size-3 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.role}</span>
                      </span>
                    )}
                  </div>
                )}
                <p className="text-xs leading-relaxed text-muted-foreground break-words">
                  {item.summary}
                </p>
                {item.risk && (
                  <div className="flex items-start gap-1.5 pt-0.5 text-[11px] text-destructive">
                    <AlertTriangleIcon
                      className="mt-0.5 size-3 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 break-words">
                      {item.risk}
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : data.mode === "outline" ? (
        <ul className="divide-y divide-border/60">
          {data.items.map((item, index) => {
            const meta = getActionMeta(item.action, labels);
            const ActionIcon = meta.icon;
            return (
              <li
                key={`${item.target}-${index}`}
                className={cn(
                  "flex flex-col gap-1.5 border-l-2 px-3.5 py-2.5",
                  meta.rowBorderClass,
                  item.action === "delete" && "bg-muted/25",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-baseline gap-2">
                    {showSyntheticOutlineIndex && (
                      <span
                        data-slot="plan-impact-outline-index"
                        className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-muted-foreground"
                      >
                        {String(index + 1).padStart(2, "0")}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 text-xs font-semibold leading-snug text-foreground break-words">
                      {item.target}
                    </span>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "shrink-0 gap-1 px-1.5 py-0 text-[10px] font-medium",
                      meta.badgeClass,
                    )}
                  >
                    <ActionIcon className="size-2.5" aria-hidden="true" />
                    <span>{meta.label}</span>
                  </Badge>
                </div>

                {(item.meta || item.role) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.meta && (
                      <span
                        data-slot="plan-impact-meta"
                        className="inline-flex max-w-full items-center rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
                      >
                        <span className="truncate">{item.meta}</span>
                      </span>
                    )}
                    {item.role && (
                      <span
                        data-slot="plan-impact-role"
                        className="inline-flex max-w-full items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
                      >
                        <UserIcon
                          className="size-3 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.role}</span>
                      </span>
                    )}
                  </div>
                )}

                <p className="text-xs leading-relaxed text-muted-foreground break-words">
                  {item.summary}
                </p>

                {item.risk && (
                  <div className="flex items-start gap-1.5 pt-0.5 text-[11px] text-destructive">
                    <AlertTriangleIcon
                      className="mt-0.5 size-3 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 break-words">
                      {item.risk}
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 p-3 sm:grid-cols-2">
          {data.items.map((item, index) => {
            const meta = getActionMeta(item.action, labels);
            const ActionIcon = meta.icon;
            return (
              <div
                key={`${item.target}-${index}`}
                className={cn(
                  "flex min-w-0 flex-col gap-1.5 rounded-md border border-border/80 border-l-2 bg-background/70 p-2.5",
                  meta.rowBorderClass,
                  item.action === "delete" && "bg-muted/25",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 flex-1 text-xs font-semibold leading-snug text-foreground break-words">
                    {item.target}
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "shrink-0 gap-1 px-1.5 py-0 text-[10px] font-medium",
                      meta.badgeClass,
                    )}
                  >
                    <ActionIcon className="size-2.5" aria-hidden="true" />
                    <span>{meta.label}</span>
                  </Badge>
                </div>

                {(item.meta || item.role) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.meta && (
                      <span
                        data-slot="plan-impact-meta"
                        className="inline-flex max-w-full items-center rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
                      >
                        <span className="truncate">{item.meta}</span>
                      </span>
                    )}
                    {item.role && (
                      <span
                        data-slot="plan-impact-role"
                        className="inline-flex max-w-full items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
                      >
                        <UserIcon
                          className="size-3 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.role}</span>
                      </span>
                    )}
                  </div>
                )}

                <p className="text-xs leading-relaxed text-muted-foreground break-words">
                  {item.summary}
                </p>

                {item.risk && (
                  <div className="flex items-start gap-1.5 border-t border-border/50 pt-1.5 text-[11px] text-destructive">
                    <AlertTriangleIcon
                      className="mt-0.5 size-3 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 break-words">
                      {item.risk}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
