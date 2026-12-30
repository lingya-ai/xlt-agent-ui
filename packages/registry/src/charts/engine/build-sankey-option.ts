import {SankeyChart as EChartsSankeyChart} from "echarts/charts"
import {use as registerEChartsModules} from "echarts/core"

import {
  CHART_THEMES,
  DEFAULT_ANIMATION_POINT_THRESHOLD,
} from "../constants/chart-theme"
import type {
  ChartBaseProps,
  ChartSankeyEdge,
  ResolvedChartTheme,
} from "../types/chart"
import type {SankeyChartOption} from "./chart-option"

let sankeyRegistered = false

/** 幂等注册桑基图所需 ECharts 模块。 */
export function registerSankeyECharts(): void {
  if (sankeyRegistered) return
  registerEChartsModules([EChartsSankeyChart])
  sankeyRegistered = true
}

export interface BuildSankeyOptionInput extends Pick<
  ChartBaseProps,
  | "title"
  | "subtitle"
  | "animationPointThreshold"
> {
  seriesName: string
  edges: readonly ChartSankeyEdge[]
  formatScalar?: (value: number) => string
  totalFlowLabel?: string
  theme: ResolvedChartTheme
  reducedMotion?: boolean
}

/** 将声明式桑基图有向无环边表转换为固定、不可注入的 ECharts option。 */
export function buildSankeyOption(input: BuildSankeyOptionInput): SankeyChartOption {
  const tokens = CHART_THEMES[input.theme]
  const animationThreshold = input.animationPointThreshold ?? DEFAULT_ANIMATION_POINT_THRESHOLD
  const animation = !input.reducedMotion && input.edges.length <= animationThreshold
  const fmt = (value: number): string => (input.formatScalar ? input.formatScalar(value) : String(value))

  const nodeNames = new Set<string>()
  const inFlow = new Map<string, number>()
  const outFlow = new Map<string, number>()
  const edgeLookup = new Map<string, ChartSankeyEdge>()

  for (const edge of input.edges) {
    nodeNames.add(edge.source)
    nodeNames.add(edge.target)
    outFlow.set(edge.source, (outFlow.get(edge.source) ?? 0) + edge.value)
    inFlow.set(edge.target, (inFlow.get(edge.target) ?? 0) + edge.value)
    edgeLookup.set(`${edge.source}\u0000${edge.target}`, edge)
  }

  return {
    animation,
    aria: {enabled: true, decal: {show: false}},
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
    tooltip: {
      trigger: "item",
      renderMode: "richText",
      confine: true,
      backgroundColor: tokens.tooltipBackground,
      borderColor: tokens.tooltipBorder,
      textStyle: {color: tokens.text},
      formatter: (params: unknown): string => {
        if (!params || typeof params !== "object") return ""
        const record = params as {
          dataType?: unknown
          name?: unknown
          data?: {source?: unknown; target?: unknown; value?: unknown}
          value?: unknown
        }
        if (record.dataType === "edge") {
          const source = String(record.data?.source ?? "")
          const target = String(record.data?.target ?? "")
          const edge = edgeLookup.get(`${source}\u0000${target}`)
          const val = typeof record.data?.value === "number" ? record.data.value : edge?.value ?? 0
          return `${source} → ${target}\n${input.seriesName}: ${edge?.formattedValue ?? fmt(val)}`
        }
        const nodeName = String(record.name ?? "")
        const total = Math.max(inFlow.get(nodeName) ?? 0, outFlow.get(nodeName) ?? 0)
        return `${nodeName}\n${input.totalFlowLabel || input.seriesName}: ${fmt(total)}`
      },
    },
    series: [
      {
        name: input.seriesName,
        type: "sankey",
        top: input.title ? 74 : 24,
        bottom: 20,
        left: 20,
        right: 90,
        nodeAlign: "justify",
        emphasis: {focus: "adjacency"},
        label: {color: tokens.text},
        lineStyle: {color: "gradient", curveness: 0.5, opacity: input.theme === "dark" ? 0.55 : 0.45},
        data: [...nodeNames].map((name) => ({name})),
        links: input.edges.map((edge) => ({
          source: edge.source,
          target: edge.target,
          value: edge.value,
        })),
      },
    ],
  }
}
