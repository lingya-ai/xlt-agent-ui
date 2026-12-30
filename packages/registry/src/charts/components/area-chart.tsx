"use client"

import type {AreaChartProps} from "../types/chart"
import {CartesianChart} from "./cartesian-chart"

export function AreaChart({orientation = "vertical", ...props}: AreaChartProps) {
  return <CartesianChart {...props} orientation={orientation}/>
}

export type {AreaChartProps} from "../types/chart"
