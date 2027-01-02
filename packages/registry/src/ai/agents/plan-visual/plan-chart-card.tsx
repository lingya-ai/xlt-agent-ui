"use client";

import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import { BarChart3Icon, Loader2Icon } from "lucide-react";
import { Badge } from "../../../ui/components/badge";
import type {
  BarChartProps,
  ChartBarSeries,
  ChartCategoryDatum,
  ChartFunnelSeries,
  ChartLineSeries,
  ChartPieSeries,
  ChartRadarSeries,
  ChartStackedBarSeries,
  ChartValueFormatterContext,
  FunnelChartProps,
  LineChartProps,
  PieChartProps,
  RadarChartProps,
  StackedBarChartProps,
} from "../../../charts/types/chart";
import { usePlanChartLoader } from "../../../integration/media";
import { MessageResponse } from "../../components/message";
import type { PlanVisualLabels } from "./plan-visual-labels";
import type { PlanChartData, PlanChartType } from "./plan-visual-schema";

interface PlanChartCardProps {
  data: PlanChartData;
  rawFence: string;
  labels: PlanVisualLabels;
}

type ChartComponentMap = {
  bar: ComponentType<BarChartProps>;
  line: ComponentType<LineChartProps>;
  "stacked-bar": ComponentType<StackedBarChartProps>;
  pie: ComponentType<PieChartProps>;
  funnel: ComponentType<FunnelChartProps>;
  radar: ComponentType<RadarChartProps>;
};

const CHART_HEIGHT = 252;

interface LoadedChartHolder {
  Component: ChartComponentMap[PlanChartType];
}

/** 轻量定量计划图表卡片：通过 AgentMediaProvider 按需加载图表实现，未注入图表能力或加载失败时 100% 静默回退原始代码块。 */
export function PlanChartCard({ data, rawFence, labels }: PlanChartCardProps) {
  const loadPlanChart = usePlanChartLoader();
  const chartKey = `${data.type}:${rawFence}`;
  const [loadedHolder, setLoadedHolder] = useState<LoadedChartHolder | null>(
    null,
  );
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const hasError = !loadPlanChart || failedKey === chartKey;

  useEffect(() => {
    if (!loadPlanChart) {
      setLoadedHolder(null);
      return;
    }
    let active = true;
    setLoadedHolder(null);

    void loadPlanChart(data.type)
      .then((component) => {
        if (!active) return;
        setLoadedHolder({ Component: component });
      })
      .catch(() => {
        if (!active) return;
        setFailedKey(chartKey);
      });

    return () => {
      active = false;
    };
  }, [chartKey, data.type, loadPlanChart]);

  const chartComponent = loadedHolder?.Component ?? null;

  const handleChartError = useCallback(() => {
    setFailedKey(chartKey);
  }, [chartKey]);

  const categories = useMemo<ChartCategoryDatum[]>(
    () =>
      data.categories.map((label, index) => ({
        key: `${index}:${label}`,
        label,
        sourceIndex: index,
      })),
    [data.categories],
  );

  const formatValue = useCallback(
    ({ datum }: ChartValueFormatterContext) => {
      if (datum.value === null) return "—";
      return data.unit ? `${datum.value}${data.unit}` : String(datum.value);
    },
    [data.unit],
  );

  const baseSeriesValues = useMemo(
    () =>
      data.series.map((seriesItem, seriesIndex) => ({
        id: `plan-series-${seriesIndex}`,
        name: seriesItem.name,
        color: seriesItem.color,
        stackId: seriesItem.stackId,
        values: seriesItem.values.map((value, valueIndex) => ({
          value,
          rawValue: value,
          sourceIndex: valueIndex,
          wasNull: value === null,
        })),
      })),
    [data.series],
  );

  const resolvedTitle = data.title ?? labels.chartDefaultTitle;
  const showLegend =
    data.series.length > 1 || data.type === "pie" || data.type === "funnel";

  if (hasError) {
    return <MessageResponse>{rawFence}</MessageResponse>;
  }

  const renderChartBody = () => {
    if (!chartComponent) {
      return (
        <div
          className="flex items-center justify-center gap-2 text-xs text-muted-foreground"
          style={{ height: CHART_HEIGHT }}
        >
          <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />
          <span>{labels.chartLoading}</span>
        </div>
      );
    }

    const commonProps = {
      ariaLabel: resolvedTitle,
      height: CHART_HEIGHT,
      theme: "auto" as const,
      showLegend,
      formatValue,
      onError: handleChartError,
    };

    switch (data.type) {
      case "bar": {
        const BarChartComponent = chartComponent as ChartComponentMap["bar"];
        const series: ChartBarSeries[] = baseSeriesValues.map((item) => ({
          id: item.id,
          name: item.name,
          type: "bar",
          values: item.values,
          ...(item.color ? { color: item.color } : {}),
          ...(item.stackId ? { stackId: item.stackId } : {}),
        }));
        return (
          <BarChartComponent
            {...commonProps}
            categories={categories}
            series={series}
            orientation={data.orientation}
          />
        );
      }
      case "line": {
        const LineChartComponent = chartComponent as ChartComponentMap["line"];
        const series: ChartLineSeries[] = baseSeriesValues.map((item) => ({
          id: item.id,
          name: item.name,
          type: "line",
          values: item.values,
          ...(item.color ? { color: item.color } : {}),
        }));
        return (
          <LineChartComponent
            {...commonProps}
            categories={categories}
            series={series}
            orientation={data.orientation}
          />
        );
      }
      case "stacked-bar": {
        const StackedBarChartComponent =
          chartComponent as ChartComponentMap["stacked-bar"];
        const series: ChartStackedBarSeries[] = baseSeriesValues.map((item) => ({
          id: item.id,
          name: item.name,
          type: "bar",
          stackId: item.stackId ?? "plan-stack",
          values: item.values,
          ...(item.color ? { color: item.color } : {}),
        }));
        return (
          <StackedBarChartComponent
            {...commonProps}
            categories={categories}
            series={series}
            orientation={data.orientation}
          />
        );
      }
      case "pie": {
        const PieChartComponent = chartComponent as ChartComponentMap["pie"];
        const first = baseSeriesValues[0];
        if (!first) return null;
        const series: ChartPieSeries = {
          id: first.id,
          name: first.name,
          type: "pie",
          values: first.values,
          ...(first.color ? { color: first.color } : {}),
        };
        return (
          <PieChartComponent
            {...commonProps}
            categories={categories}
            series={series}
          />
        );
      }
      case "funnel": {
        const FunnelChartComponent =
          chartComponent as ChartComponentMap["funnel"];
        const first = baseSeriesValues[0];
        if (!first) return null;
        const series: ChartFunnelSeries = {
          id: first.id,
          name: first.name,
          type: "funnel",
          values: first.values,
          ...(first.color ? { color: first.color } : {}),
        };
        return (
          <FunnelChartComponent
            {...commonProps}
            categories={categories}
            series={series}
            conversionLabels={{
              overallRate: labels.chartFunnelOverallRate,
              stepRate: labels.chartFunnelStepRate,
            }}
          />
        );
      }
      case "radar": {
        const RadarChartComponent =
          chartComponent as ChartComponentMap["radar"];
        const series: ChartRadarSeries[] = baseSeriesValues.map((item) => ({
          id: item.id,
          name: item.name,
          type: "radar",
          values: item.values,
          ...(item.color ? { color: item.color } : {}),
        }));
        return (
          <RadarChartComponent
            {...commonProps}
            categories={categories}
            series={series}
          />
        );
      }
    }
  };

  return (
    <section
      data-slot="plan-chart-card"
      data-chart-type={data.type}
      className="not-prose my-2.5 min-w-0 w-full overflow-hidden rounded-lg border border-border bg-card text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/30 px-3.5 py-2.5">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-muted text-primary">
            <BarChart3Icon className="size-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-foreground">
              {resolvedTitle}
            </div>
            {data.subtitle && (
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground break-words">
                {data.subtitle}
              </p>
            )}
          </div>
        </div>
        {data.unit && (
          <Badge
            variant="secondary"
            className="shrink-0 bg-muted px-1.5 py-0 text-[11px] text-muted-foreground"
          >
            {data.unit}
          </Badge>
        )}
      </div>

      <div className="min-w-0 px-3 py-2">{renderChartBody()}</div>

      {data.note && (
        <div className="border-t border-border/60 bg-muted/20 px-3.5 py-2 text-[11px] leading-relaxed text-muted-foreground break-words">
          {data.note}
        </div>
      )}
    </section>
  );
}
