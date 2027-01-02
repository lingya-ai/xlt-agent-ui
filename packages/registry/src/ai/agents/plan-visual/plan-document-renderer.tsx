"use client";

import { Component, memo, useMemo, type ReactNode } from "react";
import { useAgentMessages } from "../../../i18n/runtime";
import { cn } from "../../../ui/lib/utils";
import { MessageResponse } from "../../components/message";
import { PlanChartCard } from "./plan-chart-card";
import { PlanDiffView } from "./plan-diff-view";
import { PlanImpactView } from "./plan-impact-view";
import { PlanRoadmapTimeline } from "./plan-roadmap-timeline";
import { PlanSummaryCard } from "./plan-summary-card";
import type { PlanVisualLabels } from "./plan-visual-labels";
import {
  parsePlanDocumentSegments,
  parsePlanWidget,
  type PlanWidgetType,
} from "./plan-visual-schema";
import { PlanWireframeSketch } from "./plan-wireframe-sketch";

interface PlanDocumentRendererProps {
  content: string;
  className?: string;
}

interface PlanWidgetErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

class PlanWidgetErrorBoundary extends Component<
  PlanWidgetErrorBoundaryProps,
  { hasError: boolean }
> {
  override state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  override render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function PlanWidgetBlock({
  widgetType,
  rawBody,
  rawFence,
  labels,
}: {
  widgetType: PlanWidgetType;
  rawBody: string;
  rawFence: string;
  labels: PlanVisualLabels;
}) {
  const parsed = useMemo(
    () => parsePlanWidget(widgetType, rawBody),
    [rawBody, widgetType],
  );

  const fallback = <MessageResponse>{rawFence}</MessageResponse>;

  if (!parsed.ok) {
    return fallback;
  }

  const widgetNode = (() => {
    switch (parsed.widgetType) {
      case "plan-summary":
        return <PlanSummaryCard data={parsed.data} labels={labels} />;
      case "plan-chart":
        return (
          <PlanChartCard
            data={parsed.data}
            rawFence={rawFence}
            labels={labels}
          />
        );
      case "plan-roadmap":
        return <PlanRoadmapTimeline data={parsed.data} labels={labels} />;
      case "plan-impact":
        return <PlanImpactView data={parsed.data} labels={labels} />;
      case "plan-diff":
        return <PlanDiffView data={parsed.data} labels={labels} />;
      case "plan-wireframe":
        return <PlanWireframeSketch data={parsed.data} labels={labels} />;
    }
  })();

  return (
    <PlanWidgetErrorBoundary fallback={fallback}>
      {widgetNode}
    </PlanWidgetErrorBoundary>
  );
}

/**
 * 统一计划文档渲染器。
 *
 * 将原始 Markdown 计划按顶层围栏分段：
 * - 合法的 `plan-summary` / `plan-roadmap` / `plan-impact` / `plan-wireframe` 渲染为原生语义视觉组件；
 * - 其余段落、GFM 表格与 `mermaid` 图表交由 `<MessageResponse>` 渲染；
 * - 任何解析或渲染异常 100% 静默回退为原始代码块，绝不破坏计划审阅体验。
 */
export const PlanDocumentRenderer = memo(function PlanDocumentRenderer({
  content,
  className,
}: PlanDocumentRendererProps) {
  const t = useAgentMessages("plan-document-renderer");
  const segments = useMemo(
    () => parsePlanDocumentSegments(content),
    [content],
  );

  const labels = useMemo<PlanVisualLabels>(
    () => ({
      summaryBadge: t.summaryBadge.value,
      riskLow: t.riskLow.value,
      riskMedium: t.riskMedium.value,
      riskHigh: t.riskHigh.value,
      assumptionsTitle: t.assumptionsTitle.value,
      chartDefaultTitle: t.chartDefaultTitle.value,
      chartLoading: t.chartLoading.value,
      chartFunnelOverallRate: t.chartFunnelOverallRate.value,
      chartFunnelStepRate: t.chartFunnelStepRate.value,
      roadmapTitle: t.roadmapTitle.value,
      roadmapPhaseCount: (count: number) =>
        t.roadmapPhaseCount({ count }).value,
      expandAllPhases: t.expandAllPhases.value,
      collapseAllPhases: t.collapseAllPhases.value,
      parallelBadge: t.parallelBadge.value,
      deliverablesLabel: t.deliverablesLabel.value,
      stepsLabel: t.stepsLabel.value,
      verificationLabel: t.verificationLabel.value,
      impactDefaultTitle: t.impactDefaultTitle.value,
      impactActionAdd: t.impactActionAdd.value,
      impactActionModify: t.impactActionModify.value,
      impactActionDelete: t.impactActionDelete.value,
      impactActionKeep: t.impactActionKeep.value,
      diffDefaultTitle: t.diffDefaultTitle.value,
      diffItemCount: (count: number) => t.diffItemCount({ count }).value,
      diffBeforeLabel: t.diffBeforeLabel.value,
      diffAfterLabel: t.diffAfterLabel.value,
      diffTargetSpecLabel: t.diffTargetSpecLabel.value,
      diffRemovedLabel: t.diffRemovedLabel.value,
      diffReasonPrefix: t.diffReasonPrefix.value,
      wireframePresetLight: t.wireframePresetLight.value,
      wireframePresetDark: t.wireframePresetDark.value,
      wireframePreviewTag: t.wireframePreviewTag.value,
      wireframeSurfacePageTag: t.wireframeSurfacePageTag.value,
      wireframeSurfaceSlideTag: t.wireframeSurfaceSlideTag.value,
      wireframeSurfaceSheetTag: t.wireframeSurfaceSheetTag.value,
    }),
    [t],
  );

  if (segments.length === 0) {
    return <MessageResponse className={className}>{content}</MessageResponse>;
  }

  // 无视觉围栏时直通 MessageResponse，零额外包装层。
  if (segments.length === 1 && segments[0]?.kind === "markdown") {
    return (
      <MessageResponse className={className}>
        {segments[0].content}
      </MessageResponse>
    );
  }

  return (
    <div
      data-slot="plan-document-renderer"
      className={cn("flex min-w-0 w-full flex-col gap-2", className)}
    >
      {segments.map((segment, index) =>
        segment.kind === "markdown" ? (
          <MessageResponse key={`md-${index}`}>
            {segment.content}
          </MessageResponse>
        ) : (
          <PlanWidgetBlock
            key={`${segment.widgetType}-${index}`}
            widgetType={segment.widgetType}
            rawBody={segment.rawBody}
            rawFence={segment.rawFence}
            labels={labels}
          />
        ),
      )}
    </div>
  );
});
