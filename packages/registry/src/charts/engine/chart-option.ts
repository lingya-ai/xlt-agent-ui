import type {
  BarSeriesOption,
  BoxplotSeriesOption,
  FunnelSeriesOption,
  HeatmapSeriesOption,
  LineSeriesOption,
  PieSeriesOption,
  RadarSeriesOption,
  SankeySeriesOption,
  ScatterSeriesOption,
} from "echarts/charts"
import type {
  AriaComponentOption,
  DataZoomComponentOption,
  GridComponentOption,
  LegendComponentOption,
  RadarComponentOption,
  TitleComponentOption,
  TooltipComponentOption,
  VisualMapComponentOption,
} from "echarts/components"
import type {ComposeOption} from "echarts/core"

type CommonComponentOption =
  | AriaComponentOption
  | DataZoomComponentOption
  | GridComponentOption
  | LegendComponentOption
  | TitleComponentOption
  | TooltipComponentOption

export type CartesianChartOption = ComposeOption<CommonComponentOption | BarSeriesOption | LineSeriesOption>

export type PieChartOption = ComposeOption<CommonComponentOption | PieSeriesOption>

export type FunnelChartOption = ComposeOption<CommonComponentOption | FunnelSeriesOption>

export type RadarChartOption = ComposeOption<CommonComponentOption | RadarComponentOption | RadarSeriesOption>

export type ScatterChartOption = ComposeOption<CommonComponentOption | ScatterSeriesOption>

export type HeatmapChartOption = ComposeOption<
  CommonComponentOption | VisualMapComponentOption | HeatmapSeriesOption
>

export type BoxplotChartOption = ComposeOption<
  CommonComponentOption | BoxplotSeriesOption | ScatterSeriesOption
>

export type SankeyChartOption = ComposeOption<CommonComponentOption | SankeySeriesOption>

export type WorkspaceChartOption =
  | CartesianChartOption
  | PieChartOption
  | FunnelChartOption
  | RadarChartOption
  | ScatterChartOption
  | HeatmapChartOption
  | BoxplotChartOption
  | SankeyChartOption
