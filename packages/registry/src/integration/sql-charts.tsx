"use client";
import {lazy, type ReactNode} from "react";
import {AgentMediaProvider, type PlanChartComponentMap, type PlanChartLoader} from "./media";

const SqlChart = lazy(() => import("../ai/agents/sql-query-chart-view").then(module => ({default: module.SqlQueryChartView})));

const loadedPlanCharts: Partial<PlanChartComponentMap> = {};

const loadPlanChart: PlanChartLoader = async (chartType) => {
  const cached = loadedPlanCharts[chartType];
  if (cached) return cached;
  let loaded: PlanChartComponentMap[typeof chartType];
  switch (chartType) {
    case "bar": {
      const mod = await import("../charts/components/bar-chart");
      loaded = mod.BarChart as PlanChartComponentMap[typeof chartType];
      break;
    }
    case "line": {
      const mod = await import("../charts/components/line-chart");
      loaded = mod.LineChart as PlanChartComponentMap[typeof chartType];
      break;
    }
    case "stacked-bar": {
      const mod = await import("../charts/components/stacked-bar-chart");
      loaded = mod.StackedBarChart as PlanChartComponentMap[typeof chartType];
      break;
    }
    case "pie": {
      const mod = await import("../charts/components/pie-chart");
      loaded = mod.PieChart as PlanChartComponentMap[typeof chartType];
      break;
    }
    case "funnel": {
      const mod = await import("../charts/components/funnel-chart");
      loaded = mod.FunnelChart as PlanChartComponentMap[typeof chartType];
      break;
    }
    case "radar": {
      const mod = await import("../charts/components/radar-chart");
      loaded = mod.RadarChart as PlanChartComponentMap[typeof chartType];
      break;
    }
  }
  loadedPlanCharts[chartType] = loaded;
  return loaded;
};

/** SQL 图表条目显式引入 ECharts，按需加载 SQL 与计划图表实现。 */
export function AgentSqlChartsProvider({children}: {children: ReactNode}) {
  return <AgentMediaProvider sqlChart={SqlChart} loadPlanChart={loadPlanChart}>{children}</AgentMediaProvider>;
}
