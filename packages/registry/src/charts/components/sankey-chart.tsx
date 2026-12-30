"use client"

import {DEFAULT_CHART_HEIGHT} from "../constants/chart-theme"
import {buildSankeyOption, registerSankeyECharts} from "../engine/build-sankey-option"
import {useChartTheme} from "../hooks/use-chart-theme"
import {useReducedMotion} from "../hooks/use-reduced-motion"
import type {SankeyChartProps} from "../types/chart"
import {ChartCanvas} from "./chart-canvas"

export function SankeyChart({
  active = true,
  animationPointThreshold,
  ariaLabel,
  className,
  edges,
  formatScalar,
  height = DEFAULT_CHART_HEIGHT,
  onError,
  onExportHandleChange,
  onReady,
  seriesName,
  subtitle,
  theme = "auto",
  title,
  totalFlowLabel,
}: SankeyChartProps) {
  const resolvedTheme = useChartTheme(theme)
  const reducedMotion = useReducedMotion()
  const option = buildSankeyOption({
    animationPointThreshold,
    edges,
    formatScalar,
    reducedMotion,
    seriesName,
    subtitle,
    theme: resolvedTheme,
    title,
    totalFlowLabel,
  })

  return (
    <ChartCanvas
      active={active}
      ariaLabel={ariaLabel}
      className={className}
      height={height}
      registerModules={registerSankeyECharts}
      onError={onError}
      onExportHandleChange={onExportHandleChange}
      onReady={onReady}
      option={option}
      theme={resolvedTheme}
    />
  )
}

export type {SankeyChartProps} from "../types/chart"
