"use client"

import {DEFAULT_CHART_HEIGHT} from "../constants/chart-theme"
import {buildFunnelOption, registerFunnelECharts} from "../engine/build-funnel-option"
import {useChartTheme} from "../hooks/use-chart-theme"
import {useReducedMotion} from "../hooks/use-reduced-motion"
import type {FunnelChartProps} from "../types/chart"
import {ChartCanvas} from "./chart-canvas"

export function FunnelChart({
  active = true,
  animationPointThreshold,
  ariaLabel,
  categories,
  className,
  conversionLabels,
  formatCategory,
  formatValue,
  height = DEFAULT_CHART_HEIGHT,
  onError,
  onExportHandleChange,
  onReady,
  series,
  showLegend = true,
  sort = "none",
  subtitle,
  theme = "auto",
  title,
}: FunnelChartProps) {
  const resolvedTheme = useChartTheme(theme)
  const reducedMotion = useReducedMotion()
  const option = buildFunnelOption({
    animationPointThreshold,
    categories,
    conversionLabels,
    formatCategory,
    formatValue,
    onError,
    reducedMotion,
    series,
    showLegend,
    sort,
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
      registerModules={registerFunnelECharts}
      onError={onError}
      onExportHandleChange={onExportHandleChange}
      onReady={onReady}
      option={option}
      theme={resolvedTheme}
    />
  )
}

export type {FunnelChartProps} from "../types/chart"
