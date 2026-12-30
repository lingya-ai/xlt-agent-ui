"use client"

import {DEFAULT_CHART_HEIGHT} from "../constants/chart-theme"
import {buildHeatmapOption, registerHeatmapECharts} from "../engine/build-heatmap-option"
import {useChartTheme} from "../hooks/use-chart-theme"
import {useReducedMotion} from "../hooks/use-reduced-motion"
import type {HeatmapChartProps} from "../types/chart"
import {ChartCanvas} from "./chart-canvas"

export function HeatmapChart({
  active = true,
  animationPointThreshold,
  ariaLabel,
  cells,
  className,
  formatScalar,
  height = DEFAULT_CHART_HEIGHT,
  onError,
  onExportHandleChange,
  onReady,
  seriesName,
  showLegend = true,
  subtitle,
  theme = "auto",
  title,
  xCategories,
  yCategories,
}: HeatmapChartProps) {
  const resolvedTheme = useChartTheme(theme)
  const reducedMotion = useReducedMotion()
  const option = buildHeatmapOption({
    animationPointThreshold,
    cells,
    formatScalar,
    reducedMotion,
    seriesName,
    showLegend,
    subtitle,
    theme: resolvedTheme,
    title,
    xCategories,
    yCategories,
  })

  return (
    <ChartCanvas
      active={active}
      ariaLabel={ariaLabel}
      className={className}
      height={height}
      registerModules={registerHeatmapECharts}
      onError={onError}
      onExportHandleChange={onExportHandleChange}
      onReady={onReady}
      option={option}
      theme={resolvedTheme}
    />
  )
}

export type {HeatmapChartProps} from "../types/chart"
