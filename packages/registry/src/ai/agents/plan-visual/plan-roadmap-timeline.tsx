"use client";

import { useState } from "react";
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  ClockIcon,
  GitForkIcon,
  LayersIcon,
  UserIcon,
} from "lucide-react";
import { Badge } from "../../../ui/components/badge";
import { Button } from "../../../ui/components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../../ui/components/collapsible";
import { cn } from "../../../ui/lib/utils";
import type { PlanVisualLabels } from "./plan-visual-labels";
import type { PlanRoadmapData } from "./plan-visual-schema";

interface PlanRoadmapTimelineProps {
  data: PlanRoadmapData;
  labels: PlanVisualLabels;
}

/** 渐进披露阶段路线图：默认展示阶段骨架与交付物，按需展开执行细节与验收标准。 */
export function PlanRoadmapTimeline({
  data,
  labels,
}: PlanRoadmapTimelineProps) {
  const defaultExpandedIndices = () => {
    const set = new Set<number>();
    if (data.phases.length <= 3) {
      data.phases.forEach((phase, index) => {
        if (phase.steps.length > 0 || phase.verification) set.add(index);
      });
    } else if (
      data.phases[0] &&
      (data.phases[0].steps.length > 0 || data.phases[0].verification)
    ) {
      set.add(0);
    }
    return set;
  };

  const [expanded, setExpanded] = useState<Set<number>>(defaultExpandedIndices);

  const expandableIndices = data.phases
    .map((phase, index) =>
      phase.steps.length > 0 || phase.verification ? index : -1,
    )
    .filter((index) => index >= 0);

  const allExpanded =
    expandableIndices.length > 0 &&
    expandableIndices.every((index) => expanded.has(index));

  const handleToggleAll = () => {
    if (allExpanded) {
      setExpanded(new Set());
    } else {
      setExpanded(new Set(expandableIndices));
    }
  };

  const handleTogglePhase = (index: number, nextOpen: boolean) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (nextOpen) next.add(index);
      else next.delete(index);
      return next;
    });
  };

  return (
    <section
      data-slot="plan-roadmap-timeline"
      className="not-prose my-2.5 min-w-0 w-full overflow-hidden rounded-lg border border-border bg-card text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/30 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <LayersIcon
            className="size-3.5 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span className="truncate text-xs font-semibold text-foreground">
            {data.title ?? labels.roadmapTitle}
          </span>
          <Badge
            variant="secondary"
            className="shrink-0 bg-muted px-1.5 py-0 text-[11px] text-muted-foreground tabular-nums"
          >
            {labels.roadmapPhaseCount(data.phases.length)}
          </Badge>
        </div>

        {expandableIndices.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground"
            onClick={handleToggleAll}
          >
            {allExpanded ? labels.collapseAllPhases : labels.expandAllPhases}
          </Button>
        )}
      </div>

      <div className="px-3.5 py-3">
        <ol className="space-y-0">
          {data.phases.map((phase, index) => {
            const isLast = index === data.phases.length - 1;
            const hasDetails =
              phase.steps.length > 0 || Boolean(phase.verification);
            const isOpen = expanded.has(index);
            const stepMarker = phase.id ?? String(index + 1);

            return (
              <li
                key={`${stepMarker}-${phase.title}-${index}`}
                className="relative flex gap-3"
              >
                <div className="flex flex-col items-center">
                  <span
                    className={cn(
                      "flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border border-border bg-muted px-1.5 font-mono text-[11px] font-semibold text-foreground",
                      index === 0 && "border-primary/40 text-primary",
                    )}
                  >
                    {stepMarker}
                  </span>
                  {!isLast && (
                    <span
                      className="my-1 w-px flex-1 bg-border"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div
                  className={cn(
                    "min-w-0 flex-1 rounded-md border border-border/80 bg-background/60",
                    !isLast && "mb-2.5",
                  )}
                >
                  {hasDetails ? (
                    <Collapsible
                      open={isOpen}
                      onOpenChange={(nextOpen) =>
                        handleTogglePhase(index, nextOpen)
                      }
                    >
                      <CollapsibleTrigger className="group flex w-full items-start justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-foreground break-words">
                              {phase.title}
                            </span>
                            {phase.parallel && (
                              <Badge
                                variant="secondary"
                                className="gap-1 bg-muted px-1.5 py-0 text-[10px] text-info"
                              >
                                <GitForkIcon
                                  className="size-2.5"
                                  aria-hidden="true"
                                />
                                <span>{labels.parallelBadge}</span>
                              </Badge>
                            )}
                            {phase.owner && (
                              <span
                                data-slot="plan-roadmap-owner"
                                className="inline-flex max-w-full items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                              >
                                <UserIcon
                                  className="size-2.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate">{phase.owner}</span>
                              </span>
                            )}
                            {phase.duration && (
                              <span
                                data-slot="plan-roadmap-duration"
                                className="inline-flex max-w-full items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground"
                              >
                                <ClockIcon
                                  className="size-2.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  {phase.duration}
                                </span>
                              </span>
                            )}
                          </div>
                          <p className="text-xs leading-relaxed text-muted-foreground break-words">
                            {phase.summary}
                          </p>
                          {phase.deliverables.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {phase.deliverables.map((item, itemIdx) => (
                                <Badge
                                  key={`${item}-${itemIdx}`}
                                  variant="outline"
                                  className="max-w-full bg-card px-1.5 py-0 text-[10px] font-normal text-foreground/85"
                                >
                                  <span className="truncate">{item}</span>
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                        <ChevronDownIcon
                          className="mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-180"
                          aria-hidden="true"
                        />
                      </CollapsibleTrigger>

                      <CollapsibleContent className="border-t border-border/60 bg-muted/20 px-3 py-2">
                        {phase.steps.length > 0 && (
                          <div className="space-y-1">
                            <div className="text-[11px] font-medium text-muted-foreground">
                              {labels.stepsLabel}
                            </div>
                            <ol className="space-y-1 pl-4 text-xs leading-relaxed text-foreground/90 list-decimal">
                              {phase.steps.map((step, stepIdx) => (
                                <li
                                  key={`${step}-${stepIdx}`}
                                  className="break-words"
                                >
                                  {step}
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}
                        {phase.verification && (
                          <div
                            className={cn(
                              "flex items-start gap-1.5 text-xs text-success",
                              phase.steps.length > 0 &&
                                "mt-2 border-t border-border/50 pt-2",
                            )}
                          >
                            <CheckCircle2Icon
                              className="mt-0.5 size-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1 break-words">
                              <span className="font-medium">
                                {labels.verificationLabel}：
                              </span>
                              <span className="text-foreground/85">
                                {phase.verification}
                              </span>
                            </span>
                          </div>
                        )}
                      </CollapsibleContent>
                    </Collapsible>
                  ) : (
                    <div className="space-y-1 px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-foreground break-words">
                          {phase.title}
                        </span>
                        {phase.parallel && (
                          <Badge
                            variant="secondary"
                            className="gap-1 bg-muted px-1.5 py-0 text-[10px] text-info"
                          >
                            <GitForkIcon
                              className="size-2.5"
                              aria-hidden="true"
                            />
                            <span>{labels.parallelBadge}</span>
                          </Badge>
                        )}
                        {phase.owner && (
                          <span
                            data-slot="plan-roadmap-owner"
                            className="inline-flex max-w-full items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                          >
                            <UserIcon
                              className="size-2.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="truncate">{phase.owner}</span>
                          </span>
                        )}
                        {phase.duration && (
                          <span
                            data-slot="plan-roadmap-duration"
                            className="inline-flex max-w-full items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground"
                          >
                            <ClockIcon
                              className="size-2.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="truncate">{phase.duration}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground break-words">
                        {phase.summary}
                      </p>
                      {phase.deliverables.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {phase.deliverables.map((item, itemIdx) => (
                            <Badge
                              key={`${item}-${itemIdx}`}
                              variant="outline"
                              className="max-w-full bg-card px-1.5 py-0 text-[10px] font-normal text-foreground/85"
                            >
                              <span className="truncate">{item}</span>
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
