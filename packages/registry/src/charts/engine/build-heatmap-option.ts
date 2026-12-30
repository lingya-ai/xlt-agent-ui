import {HeatmapChart as EChartsHeatmapChart} from "echarts/charts"
import {GridComponent, VisualMapComponent} from "echarts/components"
import {use as registerEChartsModules} from "echarts/core"

import {
  CHART_THEMES,
  DEFAULT_ANIMATION_POINT_THRESHOLD,
} from "../constants/chart-theme"
import type {
  ChartBaseProps,
  ChartHeatmapCell,
  ResolvedChartTheme,
} from "../types/chart"
import type {HeatmapChartOption} from "./chart-option"

let heatmapRegistered = false

/** 幂等注册热力图所需 ECharts 模块。 */
export function registerHeatmapECharts(): void {
  if (heatmapRegistered) return
  registerEChartsModules([EChartsHeatmapChart, GridComponent, VisualMapComponent])
  heatmapRegistered = true
}

export interface BuildHeatmapOptionInput extends Pick<
  ChartBaseProps,
  | "title"
  | "subtitle"
  | "showLegend"
  | "animationPointThreshold"
> {
  xCategories: readonly string[]
  yCategories: readonly string[]
  seriesName: string
  cells: readonly ChartHeatmapCell[]
  formatScalar?: (value: number) => string
  theme: ResolvedChartTheme
  reducedMotion?: boolean
}

const LIGHT_HEATMAP_RANGE = ["#EFF6FF", "#93C5FD", "#2563EB", "#1E3A8A"] as const
const DARK_HEATMAP_RANGE = ["#172554", "#1D4ED8", "#3B82F6", "#93C5FD"] as const

/** 将声明式热力图模型转换为固定、不可注入的 ECharts option。 */
export function buildHeatmapOption(input: BuildHeatmapOptionInput): HeatmapChartOption {
  const tokens = CHART_THEMES[input.theme]
  const totalGridCells = input.xCategories.length * input.yCategories.length
  const animationThreshold = input.animationPointThreshold ?? DEFAULT_ANIMATION_POINT_THRESHOLD
  const animation = !input.reducedMotion && totalGridCells <= animationThreshold

  let minVal = Number.POSITIVE_INFINITY
  let maxVal = Number.NEGATIVE_INFINITY
  const cellLookup = new Map<string, ChartHeatmapCell>()
  for (const cell of input.cells) {
    cellLookup.set(`${cell.xIndex}:${cell.yIndex}`, cell)
    if (typeof cell.value === "number" && Number.isFinite(cell.value)) {
      if (cell.value < minVal) minVal = cell.value
      if (cell.value > maxVal) maxVal = cell.value
    }
  }
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    minVal = 0
    maxVal = 1
  }
  if (minVal === maxVal) maxVal = minVal + 1

  const showCellLabel = totalGridCells <= 144

  return {
    animation,
    aria: {enabled: true, decal: {show: false}},
    backgroundColor: "transparent",
    title: input.title
      ? {
          text: input.title,
          subtext: input.subtitle,
          textStyle: {color: tokens.text, fontSize: 16, fontWeight: 600},
          subtextStyle: {color: tokens.mutedText, fontSize: 12},
        }
      : undefined,
    grid: {
      top: input.title ? 82 : 36,
      right: 24,
      bottom: 84,
      left: 72,
      containLabel: true,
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
        const val = (params as {value?: unknown}).value
        if (!Array.isArray(val) || val.length < 3) return ""
        const xIdx = Number(val[0])
        const yIdx = Number(val[1])
        const xLabel = input.xCategories[xIdx] ?? ""
        const yLabel = input.yCategories[yIdx] ?? ""
        const cell = cellLookup.get(`${xIdx}:${yIdx}`)
        const formatted = cell?.formattedValue ?? (
          typeof val[2] === "number"
            ? (input.formatScalar ? input.formatScalar(val[2]) : String(val[2]))
            : "—"
        )
        return `${xLabel} × ${yLabel}\n${input.seriesName}: ${formatted}`
      },
    },
    xAxis: {
      type: "category",
      data: [...input.xCategories],
      axisLine: {lineStyle: {color: tokens.axis}},
      axisLabel: {color: tokens.mutedText, hideOverlap: true},
      splitArea: {show: true},
    },
    yAxis: {
      type: "category",
      data: [...input.yCategories],
      axisLine: {lineStyle: {color: tokens.axis}},
      axisLabel: {color: tokens.mutedText, hideOverlap: true},
      splitArea: {show: true},
    },
    visualMap: {
      min: minVal,
      max: maxVal,
      calculable: true,
      orient: "horizontal",
      left: "center",
      bottom: 4,
      textStyle: {color: tokens.mutedText},
      inRange: {
        color: [...(input.theme === "dark" ? DARK_HEATMAP_RANGE : LIGHT_HEATMAP_RANGE)],
      },
    },
    series: [
      {
        name: input.seriesName,
        type: "heatmap",
        data: input.cells
          .filter((cell) => cell.value != null)
          .map((cell) => [cell.xIndex, cell.yIndex, cell.value as number]),
        label: {
          show: showCellLabel,
          color: tokens.text,
          formatter: (params: {value?: unknown}): string => {
            const val = params.value
            if (!Array.isArray(val) || val.length < 3) return ""
            const cell = cellLookup.get(`${Number(val[0])}:${Number(val[1])}`)
            if (cell?.formattedValue) return cell.formattedValue
            const num = val[2]
            return typeof num === "number"
              ? (input.formatScalar ? input.formatScalar(num) : String(num))
              : ""
          },
        },
        emphasis: {
          itemStyle: {
            shadowBlur: 6,
            shadowColor: "rgba(0, 0, 0, 0.25)",
          },
        },
      },
    ],
  }
}
