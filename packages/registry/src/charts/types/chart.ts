export type ChartThemeMode = "light" | "dark" | "auto"

export type ResolvedChartTheme = Exclude<ChartThemeMode, "auto">

export type ChartOrientation = "vertical" | "horizontal"

export type ChartAxis = "primary" | "secondary"

export type ChartDataZoom = "none" | "auto"

export type ChartFunnelSort = "none" | "descending"

export type ChartScatterXAxisType = "value" | "time"

export interface ChartImageExportOptions {
  /** 图片格式，默认 PNG。 */
  type?: "png" | "jpeg"
  /** 导出像素倍率，默认 2。 */
  pixelRatio?: number
  /** 图片背景色；未设置时根据当前图表主题选择。 */
  backgroundColor?: string
}

/** 不暴露 ECharts 实例的图表导出句柄。 */
export interface ChartExportHandle {
  getDataUrl: (options?: ChartImageExportOptions) => string
}

export interface ChartCategoryDatum {
  key: string
  label: string
  sourceIndex: number
}

export interface ChartValueDatum {
  value: number | null
  rawValue?: string | number | null
  sourceIndex: number
  wasNull?: boolean
}

export interface ChartSeriesBase {
  id: string
  name: string
  axis?: ChartAxis
  values: readonly ChartValueDatum[]
  color?: string
}

export interface ChartBarSeries extends ChartSeriesBase {
  type: "bar"
  stackId?: string
}

export interface ChartLineSeries extends ChartSeriesBase {
  type: "line"
}

export interface ChartAreaSeries extends ChartSeriesBase {
  type: "area"
  stackId?: string
}

export type ChartBarLineSeries = ChartBarSeries | ChartLineSeries

export type ChartCartesianSeries = ChartBarSeries | ChartLineSeries | ChartAreaSeries

export interface ChartStackedBarSeries extends ChartBarSeries {
  stackId: string
}

export interface ChartPieSeries extends ChartSeriesBase {
  type: "pie"
}

export interface ChartFunnelSeries extends ChartSeriesBase {
  type: "funnel"
}

export interface ChartRadarSeries extends ChartSeriesBase {
  type: "radar"
}

export interface ChartScatterPoint {
  x: number
  y: number
  rawX?: string | number | null
  rawY?: string | number | null
  formattedX?: string
  formattedY?: string
  size?: number | null
  formattedSize?: string
  label?: string
  group?: string
  sourceIndex: number
}

export interface ChartScatterSeries {
  id: string
  name: string
  axis?: ChartAxis
  points: readonly ChartScatterPoint[]
  color?: string
}

export interface ChartHeatmapCell {
  xIndex: number
  yIndex: number
  value: number | null
  formattedValue?: string
  sourceIndex: number
}

export interface ChartBoxplotPrecomputedGroup {
  category: string
  min: number
  q1: number
  median: number
  q3: number
  max: number
  formattedMin?: string
  formattedQ1?: string
  formattedMedian?: string
  formattedQ3?: string
  formattedMax?: string
}

export interface ChartBoxplotRawGroup {
  category: string
  values: readonly number[]
}

export interface ChartBoxplotLabels {
  max: string
  q3: string
  median: string
  q1: string
  min: string
  sampleCount: string
  outlier: string
}

export interface ChartSankeyEdge {
  source: string
  target: string
  value: number
  formattedValue?: string
  sourceIndex: number
}

export interface ChartCategoryFormatterContext {
  datum: ChartCategoryDatum
  dataIndex: number
}

export interface ChartValueFormatterContext {
  datum: ChartValueDatum
  category: ChartCategoryDatum
  series: ChartSeriesBase
  dataIndex: number
}

export interface ChartBaseProps {
  ariaLabel: string
  height?: number | string
  theme?: ChartThemeMode
  active?: boolean
  title?: string
  subtitle?: string
  showLegend?: boolean
  dataZoom?: ChartDataZoom
  animationPointThreshold?: number
  formatCategory?: (context: ChartCategoryFormatterContext) => string
  formatValue?: (context: ChartValueFormatterContext) => string
  onReady?: () => void
  onExportHandleChange?: (handle: ChartExportHandle | null) => void
  onError?: (error: Error) => void
  className?: string
}

export interface BarChartProps extends ChartBaseProps {
  categories: readonly ChartCategoryDatum[]
  series: readonly ChartBarSeries[]
  orientation?: ChartOrientation
}

export interface LineChartProps extends ChartBaseProps {
  categories: readonly ChartCategoryDatum[]
  series: readonly ChartLineSeries[]
  orientation?: ChartOrientation
}

export interface AreaChartProps extends ChartBaseProps {
  categories: readonly ChartCategoryDatum[]
  series: readonly ChartAreaSeries[]
  orientation?: ChartOrientation
}

export interface BarLineChartProps extends ChartBaseProps {
  categories: readonly ChartCategoryDatum[]
  series: readonly ChartBarLineSeries[]
  orientation?: ChartOrientation
}

export interface StackedBarChartProps extends ChartBaseProps {
  categories: readonly ChartCategoryDatum[]
  series: readonly ChartStackedBarSeries[]
  orientation?: ChartOrientation
}

export interface PieChartProps extends ChartBaseProps {
  categories: readonly ChartCategoryDatum[]
  series: ChartPieSeries
}

export interface FunnelChartProps extends ChartBaseProps {
  categories: readonly ChartCategoryDatum[]
  series: ChartFunnelSeries
  sort?: ChartFunnelSort
  conversionLabels?: {
    overallRate: string
    stepRate: string
  }
}

export interface RadarChartProps extends ChartBaseProps {
  categories: readonly ChartCategoryDatum[]
  series: readonly ChartRadarSeries[]
}

export interface ScatterChartProps extends ChartBaseProps {
  xAxisType: ChartScatterXAxisType
  xAxisName?: string
  yAxisName?: string
  sizeName?: string
  series: readonly ChartScatterSeries[]
  /** 时间 X 轴格式化目标时区（LOCAL_DATE/周期字符串为 "UTC"，INSTANT 为 tenantZoneId）。 */
  timeAxisZone?: string
  /** 时间 X 轴区域设置（如 "zh-CN" / "en-US"）。 */
  locale?: string
  /** 可选数值 X 轴刻度格式化函数。 */
  formatXAxisTick?: (value: number) => string
  /** 可选数值 Y 轴刻度格式化函数。 */
  formatYAxisTick?: (value: number) => string
}

export interface HeatmapChartProps extends ChartBaseProps {
  xCategories: readonly string[]
  yCategories: readonly string[]
  seriesName: string
  cells: readonly ChartHeatmapCell[]
  formatScalar?: (value: number) => string
}

export interface BoxplotChartProps extends ChartBaseProps {
  seriesName: string
  mode: "raw" | "precomputed"
  rawGroups?: readonly ChartBoxplotRawGroup[]
  precomputedGroups?: readonly ChartBoxplotPrecomputedGroup[]
  orientation?: ChartOrientation
  formatScalar?: (value: number) => string
  boxplotLabels?: ChartBoxplotLabels
}

export interface SankeyChartProps extends ChartBaseProps {
  seriesName: string
  edges: readonly ChartSankeyEdge[]
  formatScalar?: (value: number) => string
  totalFlowLabel?: string
}
