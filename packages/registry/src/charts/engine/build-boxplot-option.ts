import {
  BoxplotChart as EChartsBoxplotChart,
  ScatterChart as EChartsScatterChart,
} from "echarts/charts"
import {DataZoomComponent, GridComponent} from "echarts/components"
import {use as registerEChartsModules} from "echarts/core"

import {
  CHART_THEMES,
  DEFAULT_ANIMATION_POINT_THRESHOLD,
  DEFAULT_DATA_ZOOM_CATEGORY_THRESHOLD,
} from "../constants/chart-theme"
import type {
  ChartBaseProps,
  ChartBoxplotLabels,
  ChartBoxplotPrecomputedGroup,
  ChartBoxplotRawGroup,
  ChartOrientation,
  ResolvedChartTheme,
} from "../types/chart"
import {computeTukeyBoxplotStats} from "./boxplot-stats"
import type {BoxplotChartOption} from "./chart-option"

let boxplotRegistered = false

/** 幂等注册箱线图及伴随离群点散点层所需 ECharts 模块。 */
export function registerBoxplotECharts(): void {
  if (boxplotRegistered) return
  registerEChartsModules([EChartsBoxplotChart, EChartsScatterChart, GridComponent, DataZoomComponent])
  boxplotRegistered = true
}

export interface BuildBoxplotOptionInput extends Pick<
  ChartBaseProps,
  | "title"
  | "subtitle"
  | "showLegend"
  | "dataZoom"
  | "animationPointThreshold"
> {
  seriesName: string
  mode: "raw" | "precomputed"
  rawGroups?: readonly ChartBoxplotRawGroup[]
  precomputedGroups?: readonly ChartBoxplotPrecomputedGroup[]
  orientation: ChartOrientation
  formatScalar?: (value: number) => string
  boxplotLabels?: ChartBoxplotLabels
  theme: ResolvedChartTheme
  reducedMotion?: boolean
}

const DEFAULT_LABELS: ChartBoxplotLabels = {
  max: "最大值",
  q3: "上四分位 (Q3)",
  median: "中位数",
  q1: "下四分位 (Q1)",
  min: "最小值",
  sampleCount: "样本数",
  outlier: "离群点",
}

interface ResolvedBoxEntry {
  category: string
  fiveNumber: readonly [number, number, number, number, number]
  sampleCount?: number
  formatted?: {
    min?: string
    q1?: string
    median?: string
    q3?: string
    max?: string
  }
}

/** 将声明式箱线图（RAW 或 PRECOMPUTED）转换为固定、不可注入的 ECharts option。 */
export function buildBoxplotOption(input: BuildBoxplotOptionInput): BoxplotChartOption {
  const tokens = CHART_THEMES[input.theme]
  const labels = input.boxplotLabels ?? DEFAULT_LABELS
  const fmt = (value: number): string => (input.formatScalar ? input.formatScalar(value) : String(value))

  const entries: ResolvedBoxEntry[] = []
  const outlierCoords: Array<[number, number]> = []

  if (input.mode === "precomputed" && input.precomputedGroups) {
    for (const group of input.precomputedGroups) {
      entries.push({
        category: group.category,
        fiveNumber: [group.min, group.q1, group.median, group.q3, group.max],
        formatted: {
          min: group.formattedMin,
          q1: group.formattedQ1,
          median: group.formattedMedian,
          q3: group.formattedQ3,
          max: group.formattedMax,
        },
      })
    }
  } else if (input.rawGroups) {
    input.rawGroups.forEach((group, groupIndex) => {
      const stats = computeTukeyBoxplotStats(group.values)
      entries.push({
        category: group.category,
        fiveNumber: stats.fiveNumber,
        sampleCount: stats.sampleCount,
      })
      for (const outlierVal of stats.outliers) {
        outlierCoords.push(
          input.orientation === "horizontal"
            ? [outlierVal, groupIndex]
            : [groupIndex, outlierVal],
        )
      }
    })
  }

  const categories = entries.map((e) => e.category)
  const totalPoints = entries.length + outlierCoords.length
  const animationThreshold = input.animationPointThreshold ?? DEFAULT_ANIMATION_POINT_THRESHOLD
  const animation = !input.reducedMotion && totalPoints <= animationThreshold
  const showDataZoom = input.dataZoom === "auto" && categories.length > DEFAULT_DATA_ZOOM_CATEGORY_THRESHOLD
  const showLegend = (input.showLegend ?? true) && outlierCoords.length > 0

  const categoryAxis = {
    type: "category" as const,
    data: categories,
    inverse: input.orientation === "horizontal",
    axisLine: {lineStyle: {color: tokens.axis}},
    axisLabel: {color: tokens.mutedText, hideOverlap: true},
    splitLine: {show: false},
  }
  const valueAxis = {
    type: "value" as const,
    scale: true,
    axisLine: {show: true, lineStyle: {color: tokens.axis}},
    axisLabel: {color: tokens.mutedText},
    splitLine: {lineStyle: {color: tokens.splitLine}},
  }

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
      show: showLegend,
      bottom: 0,
      left: "center",
      textStyle: {color: tokens.mutedText},
    },
    grid: {
      top: input.title ? 82 : 36,
      right: 24,
      bottom: showDataZoom ? (showLegend ? 96 : 72) : (showLegend ? 56 : 28),
      left: 56,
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
        const record = params as {seriesType?: unknown; dataIndex?: unknown; value?: unknown}
        if (record.seriesType === "scatter") {
          const val = record.value
          if (!Array.isArray(val) || val.length < 2) return ""
          const catIdx = input.orientation === "horizontal" ? Number(val[1]) : Number(val[0])
          const outlierVal = input.orientation === "horizontal" ? Number(val[0]) : Number(val[1])
          const category = categories[catIdx] ?? ""
          return `${category}\n${labels.outlier}: ${fmt(outlierVal)}`
        }
        const dataIndex = typeof record.dataIndex === "number" ? record.dataIndex : -1
        const entry = entries[dataIndex]
        if (!entry) return ""
        const [minV, q1V, medV, q3V, maxV] = entry.fiveNumber
        const lines = [
          entry.category,
          `${labels.max}: ${entry.formatted?.max ?? fmt(maxV)}`,
          `${labels.q3}: ${entry.formatted?.q3 ?? fmt(q3V)}`,
          `${labels.median}: ${entry.formatted?.median ?? fmt(medV)}`,
          `${labels.q1}: ${entry.formatted?.q1 ?? fmt(q1V)}`,
          `${labels.min}: ${entry.formatted?.min ?? fmt(minV)}`,
        ]
        if (entry.sampleCount != null) {
          lines.push(`${labels.sampleCount}: ${entry.sampleCount}`)
        }
        return lines.join("\n")
      },
    },
    ...(input.orientation === "vertical"
      ? {xAxis: categoryAxis, yAxis: valueAxis}
      : {xAxis: valueAxis, yAxis: categoryAxis}),
    dataZoom: showDataZoom
      ? [
          {
            type: "inside" as const,
            ...(input.orientation === "vertical" ? {xAxisIndex: [0]} : {yAxisIndex: [0]}),
          },
          input.orientation === "vertical"
            ? {
                type: "slider" as const,
                height: 20,
                bottom: showLegend ? 36 : 14,
                borderColor: tokens.axis,
                textStyle: {color: tokens.mutedText},
                xAxisIndex: [0],
              }
            : {
                type: "slider" as const,
                width: 20,
                right: 8,
                top: 54,
                bottom: 24,
                borderColor: tokens.axis,
                textStyle: {color: tokens.mutedText},
                yAxisIndex: [0],
              },
        ]
      : undefined,
    series: [
      {
        name: input.seriesName,
        type: "boxplot",
        layout: input.orientation,
        itemStyle: {
          color: input.theme === "dark" ? "rgba(96, 165, 250, 0.25)" : "rgba(37, 99, 235, 0.16)",
          borderColor: tokens.palette[0],
          borderWidth: 1.5,
        },
        data: entries.map((entry) => [...entry.fiveNumber]),
      },
      ...(outlierCoords.length > 0
        ? [
            {
              name: labels.outlier,
              type: "scatter" as const,
              symbolSize: 6,
              itemStyle: {color: tokens.palette[3]},
              data: outlierCoords,
            },
          ]
        : []),
    ],
  }
}
