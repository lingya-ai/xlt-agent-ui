import {RadarChart as EChartsRadarChart} from "echarts/charts"
import {RadarComponent} from "echarts/components"
import {use as registerEChartsModules} from "echarts/core"

import {
  CHART_THEMES,
  DEFAULT_ANIMATION_POINT_THRESHOLD,
} from "../constants/chart-theme"
import type {
  ChartBaseProps,
  ChartCategoryDatum,
  ChartRadarSeries,
  ResolvedChartTheme,
} from "../types/chart"
import {safelyFormatCategory, safelyFormatValue} from "./build-tooltip"
import type {RadarChartOption} from "./chart-option"

let radarRegistered = false

/** 幂等注册雷达图所需 ECharts 模块。 */
export function registerRadarECharts(): void {
  if (radarRegistered) return
  registerEChartsModules([EChartsRadarChart, RadarComponent])
  radarRegistered = true
}

export interface BuildRadarOptionInput extends Pick<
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
  series: readonly ChartRadarSeries[]
  theme: ResolvedChartTheme
  reducedMotion?: boolean
}

/** 将声明式雷达图模型转换为固定、不可注入的 ECharts option（各维度自适应支持负值下限）。 */
export function buildRadarOption(input: BuildRadarOptionInput): RadarChartOption {
  const tokens = CHART_THEMES[input.theme]
  const totalPoints = input.categories.length * input.series.length
  const animationThreshold = input.animationPointThreshold ?? DEFAULT_ANIMATION_POINT_THRESHOLD
  const animation = !input.reducedMotion && totalPoints <= animationThreshold

  const indicators = input.categories.map((category, dimIndex) => {
    let rawMin = Number.POSITIVE_INFINITY
    let rawMax = Number.NEGATIVE_INFINITY
    for (const series of input.series) {
      const val = series.values[dimIndex]?.value
      if (typeof val === "number" && Number.isFinite(val)) {
        if (val < rawMin) rawMin = val
        if (val > rawMax) rawMax = val
      }
    }
    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
      rawMin = 0
      rawMax = 1
    }
    const min = rawMin < 0 ? Number((rawMin * 1.15).toPrecision(4)) : 0
    let max = rawMax > 0
      ? Number((rawMax * 1.15).toPrecision(4))
      : rawMin < 0
        ? 0
        : 1
    if (max <= min) max = min + 1
    return {
      name: safelyFormatCategory(category, dimIndex, input.formatCategory, input.onError),
      min,
      max,
    }
  })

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
      bottom: 0,
      left: "center",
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
        const series = input.series[dataIndex]
        if (!series) return ""
        const lines = [series.name]
        input.categories.forEach((category, dimIndex) => {
          const datum = series.values[dimIndex] ?? {value: null, rawValue: null, sourceIndex: dimIndex}
          const dimLabel = safelyFormatCategory(category, dimIndex, input.formatCategory, input.onError)
          const formatted = safelyFormatValue(
            datum,
            category,
            series,
            dimIndex,
            input.formatValue,
            input.onError,
          )
          lines.push(`${dimLabel}: ${formatted}`)
        })
        return lines.join("\n")
      },
    },
    radar: {
      center: ["50%", input.title ? "56%" : "50%"],
      radius: "58%",
      indicator: indicators,
      axisName: {color: tokens.mutedText},
      splitLine: {lineStyle: {color: tokens.splitLine}},
      splitArea: {areaStyle: {color: ["transparent"]}},
      axisLine: {lineStyle: {color: tokens.axis}},
    },
    series: [
      {
        type: "radar",
        emphasis: {lineStyle: {width: 3}},
        data: input.series.map((series) => ({
          name: series.name,
          value: input.categories.map((_, dimIndex) => series.values[dimIndex]?.value ?? 0),
          areaStyle: {opacity: input.theme === "dark" ? 0.2 : 0.14},
          ...(series.color ? {itemStyle: {color: series.color}, lineStyle: {color: series.color}} : {}),
        })),
      },
    ],
  }
}
