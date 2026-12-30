"use client"

import {DEFAULT_CHART_HEIGHT} from "../constants/chart-theme"
import {buildBoxplotOption, registerBoxplotECharts} from "../engine/build-boxplot-option"
import {useChartTheme} from "../hooks/use-chart-theme"
import {useReducedMotion} from "../hooks/use-reduced-motion"
import type {BoxplotChartProps} from "../types/chart"
import {ChartCanvas} from "./chart-canvas"

export function BoxplotChart({
  active = true,
  animationPointThreshold,
  ariaLabel,
  boxplotLabels,
  className,
  dataZoom = "auto",
  formatScalar,
  height = DEFAULT_CHART_HEIGHT,
  mode,
  onError,
  onExportHandleChange,
  onReady,
  orientation = "vertical",
  precomputedGroups,
  rawGroups,
  seriesName,
  showLegend = true,
  subtitle,
  theme = "auto",
  title,
}: BoxplotChartProps) {
  const resolvedTheme = useChartTheme(theme)
  const reducedMotion = useReducedMotion()
  const option = buildBoxplotOption({
    animationPointThreshold,
    boxplotLabels,
    dataZoom,
    formatScalar,
    mode,
    orientation,
    precomputedGroups,
    rawGroups,
    reducedMotion,
    seriesName,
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
      registerModules={registerBoxplotECharts}
      onError={onError}
      onExportHandleChange={onExportHandleChange}
      onReady={onReady}
      option={option}
      theme={resolvedTheme}
    />
  )
}

export type {BoxplotChartProps} from "../types/chart"
