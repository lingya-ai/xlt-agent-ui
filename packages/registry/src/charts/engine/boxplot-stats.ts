export interface BoxplotGroupStats {
  /** ECharts 箱线图五数：[lowerWhisker, q1, median, q3, upperWhisker] */
  fiveNumber: readonly [number, number, number, number, number]
  /** 离群点数值列表（超出 [Q1 - 1.5*IQR, Q3 + 1.5*IQR]） */
  outliers: readonly number[]
  /** 原始有效样本量 */
  sampleCount: number
}

/**
 * 按 R-7 线性插值法（与 PostgreSQL/DuckDB PERCENTILE_CONT 及 Excel PERCENTILE.INC 一致）计算分位数。
 */
export function computeQuantileR7(sorted: readonly number[], p: number): number {
  const n = sorted.length
  if (n === 0) return 0
  if (n === 1) return sorted[0] ?? 0
  const pos = (n - 1) * p
  const lower = Math.floor(pos)
  const upper = Math.ceil(pos)
  const lowerVal = sorted[lower] ?? 0
  if (lower === upper) return lowerVal
  const upperVal = sorted[upper] ?? lowerVal
  return lowerVal + (upperVal - lowerVal) * (pos - lower)
}

/**
 * 基于原始观测样本计算确定性五数概括与 Tukey 1.5×IQR 离群点。
 *
 * 极小样本（n = 1 或 n = 2）下须线与极值重合、IQR 合法、零离群点。
 */
export function computeTukeyBoxplotStats(values: readonly number[]): BoxplotGroupStats {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  const n = sorted.length
  if (n === 0) {
    return {
      fiveNumber: [0, 0, 0, 0, 0],
      outliers: [],
      sampleCount: 0,
    }
  }
  const first = sorted[0] ?? 0
  const last = sorted[n - 1] ?? first
  if (n === 1) {
    return {
      fiveNumber: [first, first, first, first, first],
      outliers: [],
      sampleCount: 1,
    }
  }
  if (n === 2) {
    const q1 = computeQuantileR7(sorted, 0.25)
    const median = computeQuantileR7(sorted, 0.5)
    const q3 = computeQuantileR7(sorted, 0.75)
    return {
      fiveNumber: [first, q1, median, q3, last],
      outliers: [],
      sampleCount: 2,
    }
  }

  const q1 = computeQuantileR7(sorted, 0.25)
  const median = computeQuantileR7(sorted, 0.5)
  const q3 = computeQuantileR7(sorted, 0.75)
  const iqr = q3 - q1
  const lowerFence = q1 - 1.5 * iqr
  const upperFence = q3 + 1.5 * iqr

  const outliers: number[] = []
  let lowerWhisker = q1
  let upperWhisker = q3
  let foundInFence = false

  for (const val of sorted) {
    if (val < lowerFence || val > upperFence) {
      outliers.push(val)
    } else if (!foundInFence) {
      lowerWhisker = val
      upperWhisker = val
      foundInFence = true
    } else {
      upperWhisker = val
    }
  }

  return {
    fiveNumber: [lowerWhisker, q1, median, q3, upperWhisker],
    outliers,
    sampleCount: n,
  }
}
