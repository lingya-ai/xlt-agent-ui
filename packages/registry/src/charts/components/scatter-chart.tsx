"use client"

import {DEFAULT_CHART_HEIGHT} from "../constants/chart-theme"
import {buildScatterOption, registerScatterECharts} from "../engine/build-scatter-option"
import {useChartTheme} from "../hooks/use-chart-theme"
import {useReducedMotion} from "../hooks/use-reduced-motion"
import type {ScatterChartProps} from "../types/chart"
import {ChartCanvas} from "./chart-canvas"

export function ScatterChart({
  active = true,
  animationPointThreshold,
  ariaLabel,
  className,
  dataZoom = "auto",
  formatXAxisTick,
  formatYAxisTick,
  height = DEFAULT_CHART_HEIGHT,
  locale,
  onError,
  onExportHandleChange,
  onReady,
  series,
  showLegend = true,
  sizeName,
  subtitle,
  theme = "auto",
  timeAxisZone,
  title,
  xAxisName,
  xAxisType,
  yAxisName,
}: ScatterChartProps) {
  const resolvedTheme = useChartTheme(theme)
  const reducedMotion = useReducedMotion()
  const option = buildScatterOption({
    animationPointThreshold,
    dataZoom,
    formatXAxisTick,
    formatYAxisTick,
    locale,
    reducedMotion,
    series,
    showLegend,
    sizeName,
    subtitle,
    theme: resolvedTheme,
    timeAxisZone,
    title,
    xAxisName,
    xAxisType,
    yAxisName,
  })

  return (
    <ChartCanvas
      active={active}
      ariaLabel={ariaLabel}
      className={className}
      height={height}
      registerModules={registerScatterECharts}
      onError={onError}
      onExportHandleChange={onExportHandleChange}
      onReady={onReady}
      option={option}
      theme={resolvedTheme}
    />
  )
}

export type {ScatterChartProps} from "../types/chart"
