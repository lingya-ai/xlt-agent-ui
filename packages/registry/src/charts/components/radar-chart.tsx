"use client"

import {DEFAULT_CHART_HEIGHT} from "../constants/chart-theme"
import {buildRadarOption, registerRadarECharts} from "../engine/build-radar-option"
import {useChartTheme} from "../hooks/use-chart-theme"
import {useReducedMotion} from "../hooks/use-reduced-motion"
import type {RadarChartProps} from "../types/chart"
import {ChartCanvas} from "./chart-canvas"

export function RadarChart({
  active = true,
  animationPointThreshold,
  ariaLabel,
  categories,
  className,
  formatCategory,
  formatValue,
  height = DEFAULT_CHART_HEIGHT,
  onError,
  onExportHandleChange,
  onReady,
  series,
  showLegend = true,
  subtitle,
  theme = "auto",
  title,
}: RadarChartProps) {
  const resolvedTheme = useChartTheme(theme)
  const reducedMotion = useReducedMotion()
  const option = buildRadarOption({
    animationPointThreshold,
    categories,
    formatCategory,
    formatValue,
    onError,
    reducedMotion,
    series,
    showLegend,
    subtitle,
    theme: resolvedTheme,
    title,
  })

  return (
    <ChartCanvas
      active={active}
      ariaLabel={ariaLabel}
      className={className}
      height={height}
      registerModules={registerRadarECharts}
      onError={onError}
      onExportHandleChange={onExportHandleChange}
      onReady={onReady}
      option={option}
      theme={resolvedTheme}
    />
  )
}

export type {RadarChartProps} from "../types/chart"
