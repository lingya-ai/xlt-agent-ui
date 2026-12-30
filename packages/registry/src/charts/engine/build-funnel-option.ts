import {FunnelChart as EChartsFunnelChart} from "echarts/charts"
import {use as registerEChartsModules} from "echarts/core"

import {
  CHART_THEMES,
  DEFAULT_ANIMATION_POINT_THRESHOLD,
} from "../constants/chart-theme"
import type {
  ChartBaseProps,
  ChartCategoryDatum,
  ChartFunnelSeries,
  ChartFunnelSort,
  ResolvedChartTheme,
} from "../types/chart"
import {safelyFormatCategory, safelyFormatValue} from "./build-tooltip"
import type {FunnelChartOption} from "./chart-option"

let funnelRegistered = false

/** 幂等注册漏斗图所需 ECharts 模块。 */
export function registerFunnelECharts(): void {
  if (funnelRegistered) return
  registerEChartsModules([EChartsFunnelChart])
  funnelRegistered = true
}

export interface BuildFunnelOptionInput extends Pick<
  ChartBaseProps,
  | "title"
  | "subtitle"
  | "showLegend"
  | "animationPointThreshold"
  | "formatCategory"
  | "formatValue"
  | "onError"
> {
  categories: readonly ChartCategoryDatum[]
  series: ChartFunnelSeries
  sort?: ChartFunnelSort
  conversionLabels?: {
    overallRate: string
    stepRate: string
  }
  theme: ResolvedChartTheme
  reducedMotion?: boolean
}

function formatRatio(numerator: number, denominator: number): string {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return "—"
  return `${((numerator / denominator) * 100).toFixed(1)}%`
}

/** 将声明式漏斗图模型转换为固定、不可注入的 ECharts option。 */
export function buildFunnelOption(input: BuildFunnelOptionInput): FunnelChartOption {
  const tokens = CHART_THEMES[input.theme]
  const animationThreshold = input.animationPointThreshold ?? DEFAULT_ANIMATION_POINT_THRESHOLD
  const animation = !input.reducedMotion && input.categories.length <= animationThreshold
  const sortMode = input.sort ?? "none"

  const indexedItems = input.categories.map((category, index) => ({
    category,
    index,
    datum: input.series.values[index] ?? {value: 0, rawValue: 0, sourceIndex: index},
  }))
  const orderedItems = sortMode === "descending"
    ? [...indexedItems].sort((a, b) => (b.datum.value ?? 0) - (a.datum.value ?? 0))
    : indexedItems

  const firstPositive = orderedItems.find((item) => (item.datum.value ?? 0) > 0)?.datum.value ?? 0
  const labels = input.conversionLabels ?? {overallRate: "总转化率", stepRate: "环节转化率"}

  return {
    animation,
    aria: {enabled: true, decal: {show: true}},
    backgroundColor: "transparent",
    color: [...tokens.palette],
    title: input.title
      ? {
          text: input.title,
          subtext: input.subtitle,
          textStyle: {color: tokens.text, fontSize: 16, fontWeight: 600},
          subtextStyle: {color: tokens.mutedText, fontSize: 12},
        }
      : undefined,
    legend: {
      show: input.showLegend ?? true,
      type: "scroll",
      orient: "horizontal",
      left: 8,
      right: 8,
      bottom: 0,
      textStyle: {color: tokens.mutedText},
    },
    tooltip: {
      trigger: "item",
      renderMode: "richText",
      confine: true,
      backgroundColor: tokens.tooltipBackground,
      borderColor: tokens.tooltipBorder,
      textStyle: {color: tokens.text},
      formatter: (params: unknown): string => {
        if (!params || typeof params !== "object") return ""
        const dataIndex = (params as {dataIndex?: unknown}).dataIndex
        if (typeof dataIndex !== "number" || !Number.isInteger(dataIndex)) return ""
        const item = orderedItems[dataIndex]
        if (!item) return ""
        const label = safelyFormatCategory(item.category, item.index, input.formatCategory, input.onError)
        const formatted = safelyFormatValue(
          item.datum,
          item.category,
          input.series,
          item.index,
          input.formatValue,
          input.onError,
        )
        const val = item.datum.value ?? 0
        const lines = [label, `${input.series.name}: ${formatted}`]
        if (firstPositive > 0) {
          lines.push(`${labels.overallRate}: ${formatRatio(val, firstPositive)}`)
        }
        if (dataIndex > 0) {
          const prevVal = orderedItems[dataIndex - 1]?.datum.value ?? 0
          lines.push(`${labels.stepRate}: ${formatRatio(val, prevVal)}`)
        }
        return lines.join("\n")
      },
    },
    series: [
      {
        id: input.series.id,
        name: input.series.name,
        type: "funnel",
        sort: "none",
        left: "14%",
        right: "14%",
        top: input.title ? 78 : 36,
        bottom: input.showLegend === false ? 20 : 48,
        minSize: "12%",
        maxSize: "100%",
        gap: 2,
        label: {
          show: true,
          position: "inside",
          color: tokens.text,
          formatter: (params: {dataIndex: number}): string => {
            const item = orderedItems[params.dataIndex]
            return item
              ? safelyFormatCategory(item.category, item.index, input.formatCategory, input.onError)
              : ""
          },
        },
        labelLine: {length: 10, lineStyle: {width: 1, type: "solid"}},
        emphasis: {label: {fontSize: 13, fontWeight: 600}},
        data: orderedItems.map((item) => ({
          name: item.category.label,
          value: item.datum.value ?? 0,
        })),
      },
    ],
  }
}
