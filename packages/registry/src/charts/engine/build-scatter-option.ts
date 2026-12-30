import {ScatterChart as EChartsScatterChart} from "echarts/charts"
import type {ScatterSeriesOption} from "echarts/charts"
import {DataZoomComponent, GridComponent} from "echarts/components"
import {use as registerEChartsModules} from "echarts/core"

import {
  CHART_THEMES,
  DEFAULT_ANIMATION_POINT_THRESHOLD,
} from "../constants/chart-theme"
import type {
  ChartBaseProps,
  ChartScatterPoint,
  ChartScatterSeries,
  ChartScatterXAxisType,
  ResolvedChartTheme,
} from "../types/chart"
import type {ScatterChartOption} from "./chart-option"

let scatterRegistered = false

/** 幂等注册散点/气泡图所需 ECharts 模块。 */
export function registerScatterECharts(): void {
  if (scatterRegistered) return
  registerEChartsModules([EChartsScatterChart, GridComponent, DataZoomComponent])
  scatterRegistered = true
}

export interface BuildScatterOptionInput extends Pick<
  ChartBaseProps,
  | "title"
  | "subtitle"
  | "showLegend"
  | "dataZoom"
  | "animationPointThreshold"
> {
  xAxisType: ChartScatterXAxisType
  xAxisName?: string
  yAxisName?: string
  sizeName?: string
  series: readonly ChartScatterSeries[]
  timeAxisZone?: string
  locale?: string
  formatXAxisTick?: (value: number) => string
  formatYAxisTick?: (value: number) => string
  theme: ResolvedChartTheme
  reducedMotion?: boolean
}

function formatTimeAxisTick(epochMs: number, timeZone: string, locale: string): string {
  const date = new Date(epochMs)
  if (Number.isNaN(date.getTime())) return String(epochMs)
  try {
    const hasSubDay =
      date.getUTCHours() !== 0 ||
      date.getUTCMinutes() !== 0 ||
      date.getUTCSeconds() !== 0 ||
      timeZone !== "UTC"
    return new Intl.DateTimeFormat(locale, {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      ...(hasSubDay ? {hour: "2-digit", minute: "2-digit", hour12: false} : {}),
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}

/** 将声明式散点/气泡图模型转换为固定、不可注入的 ECharts option（时间 X 轴显式锁定 useUTC 与目标时区）。 */
export function buildScatterOption(input: BuildScatterOptionInput): ScatterChartOption {
  const tokens = CHART_THEMES[input.theme]
  const totalPoints = input.series.reduce((sum, s) => sum + s.points.length, 0)
  const animationThreshold = input.animationPointThreshold ?? DEFAULT_ANIMATION_POINT_THRESHOLD
  const animation = !input.reducedMotion && totalPoints <= animationThreshold
  const showLegend = input.showLegend ?? true
  const showDataZoom = input.dataZoom === "auto" && totalPoints > 80
  const usesSecondaryAxis = input.series.some((s) => s.axis === "secondary")

  let hasBubbleSize = false
  let maxSize = 0
  for (const s of input.series) {
    for (const pt of s.points) {
      if (typeof pt.size === "number" && Number.isFinite(pt.size) && pt.size >= 0) {
        hasBubbleSize = true
        if (pt.size > maxSize) maxSize = pt.size
      }
    }
  }

  const resolveSymbolSize = (pt: ChartScatterPoint): number => {
    if (!hasBubbleSize) return 8
    if (typeof pt.size !== "number" || !Number.isFinite(pt.size) || pt.size <= 0 || maxSize <= 0) {
      return 8
    }
    // 气泡面积与数值成正比（半径按平方根映射至 8..36 px）
    return Math.round(8 + Math.sqrt(pt.size / maxSize) * 28)
  }

  const timeZone = input.timeAxisZone ?? "UTC"
  const locale = input.locale ?? "zh-CN"

  const xAxisOption = input.xAxisType === "time"
    ? {
        type: "time" as const,
        name: input.xAxisName,
        nameLocation: "middle" as const,
        nameGap: 28,
        nameTextStyle: {color: tokens.mutedText},
        axisLine: {lineStyle: {color: tokens.axis}},
        axisLabel: {
          color: tokens.mutedText,
          hideOverlap: true,
          formatter: (val: number): string => formatTimeAxisTick(val, timeZone, locale),
        },
        splitLine: {lineStyle: {color: tokens.splitLine}},
      }
    : {
        type: "value" as const,
        scale: true,
        name: input.xAxisName,
        nameLocation: "middle" as const,
        nameGap: 28,
        nameTextStyle: {color: tokens.mutedText},
        axisLine: {show: true, lineStyle: {color: tokens.axis}},
        axisLabel: {
          color: tokens.mutedText,
          hideOverlap: true,
          ...(input.formatXAxisTick ? {formatter: input.formatXAxisTick} : {}),
        },
        splitLine: {lineStyle: {color: tokens.splitLine}},
      }

  const primaryYAxis = {
    type: "value" as const,
    scale: true,
    name: input.yAxisName,
    nameTextStyle: {color: tokens.mutedText},
    axisLine: {show: true, lineStyle: {color: tokens.axis}},
    axisLabel: {
      color: tokens.mutedText,
      ...(input.formatYAxisTick ? {formatter: input.formatYAxisTick} : {}),
    },
    splitLine: {lineStyle: {color: tokens.splitLine}},
  }
  const secondaryYAxis = {
    type: "value" as const,
    scale: true,
    axisLine: {show: true, lineStyle: {color: tokens.axis}},
    axisLabel: {color: tokens.mutedText},
    splitLine: {show: false},
  }

  const seriesOptions: ScatterSeriesOption[] = input.series.map((series) => ({
    id: series.id,
    name: series.name,
    type: "scatter",
    yAxisIndex: series.axis === "secondary" ? 1 : 0,
    large: !hasBubbleSize && series.points.length > animationThreshold,
    largeThreshold: animationThreshold,
    itemStyle: {
      opacity: hasBubbleSize ? 0.78 : 0.88,
      ...(series.color ? {color: series.color} : {}),
    },
    emphasis: {focus: "series" as const},
    data: series.points.map((pt) => ({
      value: [pt.x, pt.y],
      symbolSize: resolveSymbolSize(pt),
    })),
  }))

  return {
    animation,
    useUTC: input.xAxisType === "time",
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
      type: "scroll",
      bottom: 0,
      left: "center",
      textStyle: {color: tokens.mutedText},
    },
    grid: {
      top: input.title ? 86 : 42,
      right: usesSecondaryAxis ? 56 : 24,
      bottom: showDataZoom ? (showLegend ? 104 : 80) : (showLegend ? 72 : 44),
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
        const record = params as {seriesIndex?: unknown; dataIndex?: unknown}
        if (typeof record.seriesIndex !== "number" || typeof record.dataIndex !== "number") return ""
        const series = input.series[record.seriesIndex]
        const pt = series?.points[record.dataIndex]
        if (!series || !pt) return ""
        const lines: string[] = []
        if (pt.label) lines.push(pt.label)
        if (pt.group && pt.group !== pt.label) lines.push(pt.group)
        else if (!pt.label) lines.push(series.name)
        const xLabel = input.xAxisName || "X"
        const yLabel = input.yAxisName || series.name
        lines.push(`${xLabel}: ${pt.formattedX ?? String(pt.rawX ?? pt.x)}`)
        lines.push(`${yLabel}: ${pt.formattedY ?? String(pt.rawY ?? pt.y)}`)
        if (pt.formattedSize != null) {
          lines.push(`${input.sizeName || "气泡大小"}: ${pt.formattedSize}`)
        }
        return lines.join("\n")
      },
    },
    xAxis: xAxisOption,
    yAxis: usesSecondaryAxis ? [primaryYAxis, secondaryYAxis] : [primaryYAxis],
    dataZoom: showDataZoom
      ? [
          {type: "inside" as const, xAxisIndex: [0]},
          {
            type: "slider" as const,
            height: 20,
            bottom: showLegend ? 36 : 14,
            borderColor: tokens.axis,
            textStyle: {color: tokens.mutedText},
            xAxisIndex: [0],
          },
        ]
      : undefined,
    series: seriesOptions,
  }
}
