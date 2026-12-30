import {
  AriaComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from "echarts/components"
import {use as registerEChartsModules} from "echarts/core"
import {CanvasRenderer} from "echarts/renderers"

let baseRegistered = false

/** 注册所有声明式图表共用的最小基础 ECharts 模块（零特定图型体积膨胀）。 */
export function registerBaseECharts(): void {
  if (baseRegistered) return
  registerEChartsModules([
    AriaComponent,
    LegendComponent,
    TitleComponent,
    TooltipComponent,
    CanvasRenderer,
  ])
  baseRegistered = true
}

/** 兼容旧调用的默认基础注册入口。 */
export function registerECharts(): void {
  registerBaseECharts()
}
