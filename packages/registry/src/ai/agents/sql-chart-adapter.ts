import type {
  ChartAreaSeries,
  ChartBarLineSeries,
  ChartBarSeries,
  ChartBoxplotLabels,
  ChartBoxplotPrecomputedGroup,
  ChartBoxplotRawGroup,
  ChartCategoryDatum,
  ChartFunnelSeries,
  ChartFunnelSort,
  ChartHeatmapCell,
  ChartLineSeries,
  ChartPieSeries,
  ChartRadarSeries,
  ChartSankeyEdge,
  ChartScatterPoint,
  ChartScatterSeries,
  ChartScatterXAxisType,
  ChartStackedBarSeries,
  ChartValueDatum,
  ChartValueFormatterContext,
} from "../../charts/types/chart"

import {
  type ChartNumberFormat,
  type ChartSeries,
  type ChartSpec,
  type ExcelSqlChartColumn,
  type ExcelSqlChartDataset,
  type SqlChartResultContent,
  type SqlColumnType,
  type SqlResultColumn,
} from "../hooks/use-chat/schema"

const NUMERIC_COLUMN_TYPES: ReadonlySet<SqlColumnType> = new Set(["INTEGER", "LONG", "DECIMAL", "DOUBLE"])
const DECIMAL_PATTERN = /^[+-]?\d+(?:\.\d+)?$/
const CURRENCY_PATTERN = /^[A-Za-z]{3}$/
const YEAR_ONLY_PATTERN = /^(\d{4})$/
const YEAR_MONTH_PATTERN = /^(\d{4})[-/](\d{2})$/
const YEAR_MONTH_DAY_PATTERN = /^(\d{4})[-/](\d{2})[-/](\d{2})$/
const YEAR_QUARTER_PATTERN = /^(\d{4})-Q([1-4])$/
const YEAR_WEEK_PATTERN = /^(\d{4})-W(\d{2})$/
const LOCAL_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/

export const SQL_CHART_VALIDATION_REASON = {
  RESULT_ID_MISMATCH: "result-id-mismatch",
  ROW_COUNT_MISMATCH: "row-count-mismatch",
  COLUMN_COUNT_MISMATCH: "column-count-mismatch",
  COLUMN_SCHEMA_MISMATCH: "column-schema-mismatch",
  DUPLICATE_COLUMN: "duplicate-column",
  COLUMN_LENGTH_MISMATCH: "column-length-mismatch",
  CATEGORY_COLUMN_MISSING: "category-column-missing",
  VALUE_COLUMN_MISSING: "value-column-missing",
  VALUE_COLUMN_NOT_NUMERIC: "value-column-not-numeric",
  CHART_SERIES_INVALID: "chart-series-invalid",
  STACK_INVALID: "stack-invalid",
  NULL_REJECTED: "null-rejected",
  DECIMAL_INVALID: "decimal-invalid",
  NUMBER_UNSAFE: "number-unsafe",
  NUMBER_FORMAT_INVALID: "number-format-invalid",
  TOPOLOGY_INVALID: "topology-invalid",
  TEMPORAL_INVALID: "temporal-invalid",
  CYCLE_DETECTED: "cycle-detected",
} as const

export type SqlChartValidationReason =
  typeof SQL_CHART_VALIDATION_REASON[keyof typeof SQL_CHART_VALIDATION_REASON]

export type SqlChartValidationResult =
  | { ok: true }
  | { ok: false; reason: SqlChartValidationReason; column?: string }

export interface SqlChartAdapterMessages {
  nullValue: string
  zeroFilledSuffix: string
  funnelOverallRate?: string
  funnelStepRate?: string
  boxplotLabels?: ChartBoxplotLabels
  sankeyTotalFlow?: string
}

export interface SqlChartAdapterOptions {
  locale: string
  messages: SqlChartAdapterMessages
  tenantZoneId?: string | null
}

interface WorkspaceChartBaseModel {
  title?: string
  subtitle?: string
  showLegend: boolean
  dataZoom: "none" | "auto"
}

interface WorkspaceChartCommonModel extends WorkspaceChartBaseModel {
  categories: readonly ChartCategoryDatum[]
  orientation: "vertical" | "horizontal"
  formatValue: (context: ChartValueFormatterContext) => string
}

export type WorkspaceSqlChartModel =
  | (WorkspaceChartCommonModel & { kind: "bar"; series: readonly ChartBarSeries[] })
  | (WorkspaceChartCommonModel & { kind: "line"; series: readonly ChartLineSeries[] })
  | (WorkspaceChartCommonModel & { kind: "area"; series: readonly ChartAreaSeries[] })
  | (WorkspaceChartCommonModel & { kind: "bar-line"; series: readonly ChartBarLineSeries[] })
  | (WorkspaceChartCommonModel & { kind: "stacked-bar"; series: readonly ChartStackedBarSeries[] })
  | (Omit<WorkspaceChartCommonModel, "orientation"> & { kind: "pie"; series: ChartPieSeries })
  | (Omit<WorkspaceChartCommonModel, "orientation"> & {
      kind: "funnel"
      series: ChartFunnelSeries
      sort: ChartFunnelSort
      conversionLabels?: { overallRate: string; stepRate: string }
    })
  | (Omit<WorkspaceChartCommonModel, "orientation"> & { kind: "radar"; series: readonly ChartRadarSeries[] })
  | (WorkspaceChartBaseModel & {
      kind: "scatter"
      xAxisType: ChartScatterXAxisType
      xAxisName: string
      yAxisName?: string
      sizeName?: string
      timeAxisZone: string
      locale: string
      formatXAxisTick?: (value: number) => string
      formatYAxisTick?: (value: number) => string
      series: readonly ChartScatterSeries[]
    })
  | (WorkspaceChartBaseModel & {
      kind: "heatmap"
      xCategories: readonly string[]
      yCategories: readonly string[]
      seriesName: string
      cells: readonly ChartHeatmapCell[]
      formatScalar: (value: number) => string
    })
  | (WorkspaceChartBaseModel & {
      kind: "boxplot"
      seriesName: string
      mode: "raw" | "precomputed"
      orientation: "vertical" | "horizontal"
      rawGroups?: readonly ChartBoxplotRawGroup[]
      precomputedGroups?: readonly ChartBoxplotPrecomputedGroup[]
      formatScalar: (value: number) => string
      boxplotLabels?: ChartBoxplotLabels
    })
  | (WorkspaceChartBaseModel & {
      kind: "sankey"
      seriesName: string
      edges: readonly ChartSankeyEdge[]
      formatScalar: (value: number) => string
      totalFlowLabel?: string
    })

function failure(reason: SqlChartValidationReason, column?: string): SqlChartValidationResult {
  return column ? {ok: false, reason, column} : {ok: false, reason}
}

function schemasMatch(left: SqlResultColumn, right: SqlResultColumn): boolean {
  return left.name === right.name &&
    left.type === right.type &&
    left.nullable === right.nullable &&
    (left.precision ?? null) === (right.precision ?? null) &&
    (left.scale ?? null) === (right.scale ?? null)
}

function isNumberFormatValid(format: ChartNumberFormat, locale: string): boolean {
  if (!Number.isInteger(format.decimalPlaces) || format.decimalPlaces < 0 || format.decimalPlaces > 20) {
    return false
  }
  if (format.type === "PERCENT" && !format.valueScale) return false
  if (format.type !== "CURRENCY") return true
  if (!format.currency || !CURRENCY_PATTERN.test(format.currency)) return false

  try {
    new Intl.NumberFormat(locale, {style: "currency", currency: format.currency})
    return true
  } catch {
    return false
  }
}

function isChartSeriesShapeValid(spec: ChartSpec): boolean {
  switch (spec.type) {
    case "BAR":
      return spec.series.every((series) => series.renderType === "BAR")
    case "LINE":
      return spec.series.every((series) => series.renderType === "LINE")
    case "AREA":
      return spec.series.every((series) => series.renderType === "AREA")
    case "BAR_LINE":
      return spec.series.every((series) => series.renderType === "BAR" || series.renderType === "LINE")
    case "STACKED_BAR":
      return spec.series.every((series) => series.renderType === "BAR" && Boolean(series.stack?.trim()))
    case "PIE":
      return spec.series.length === 1 && spec.series[0]?.renderType === "PIE"
    case "FUNNEL":
      return spec.series.length === 1 && spec.series[0]?.renderType === "FUNNEL"
    case "RADAR":
      return spec.series.length >= 1 && spec.series.length <= 6 &&
        spec.series.every((series) => series.renderType === "RADAR")
    case "SCATTER":
      return spec.series.every((series) => series.renderType === "SCATTER")
    case "HEATMAP":
      return spec.series.length === 1 && spec.series[0]?.renderType === "HEATMAP"
    case "BOXPLOT":
      return spec.series.length === 1 && spec.series[0]?.renderType === "BOXPLOT"
    case "SANKEY":
      return spec.series.length === 1 && spec.series[0]?.renderType === "SANKEY"
  }
}

function validateNumericColumnValues(
  column: ExcelSqlChartColumn,
  nullPolicy: ChartSpec["nullPolicy"],
  allowNullOverride?: boolean,
): SqlChartValidationResult {
  if (!NUMERIC_COLUMN_TYPES.has(column.type)) {
    return failure(SQL_CHART_VALIDATION_REASON.VALUE_COLUMN_NOT_NUMERIC, column.name)
  }
  const rejectNull = allowNullOverride === false ? true : nullPolicy === "REJECT"
  for (const rawValue of column.values) {
    if (rawValue == null) {
      if (rejectNull) return failure(SQL_CHART_VALIDATION_REASON.NULL_REJECTED, column.name)
      continue
    }
    if (column.type === "DECIMAL") {
      if (typeof rawValue !== "string" || !DECIMAL_PATTERN.test(rawValue)) {
        return failure(SQL_CHART_VALIDATION_REASON.DECIMAL_INVALID, column.name)
      }
      const geometryValue = Number(rawValue)
      if (!Number.isFinite(geometryValue) || Math.abs(geometryValue) > Number.MAX_SAFE_INTEGER) {
        return failure(SQL_CHART_VALIDATION_REASON.NUMBER_UNSAFE, column.name)
      }
    } else if (column.type === "INTEGER" || column.type === "LONG") {
      if (typeof rawValue !== "number" || !Number.isSafeInteger(rawValue)) {
        return failure(SQL_CHART_VALIDATION_REASON.NUMBER_UNSAFE, column.name)
      }
    } else if (column.type === "DOUBLE") {
      if (typeof rawValue !== "number" || !Number.isFinite(rawValue)) {
        return failure(SQL_CHART_VALIDATION_REASON.NUMBER_UNSAFE, column.name)
      }
    }
  }
  return {ok: true}
}

/** 将后端放行的 6 类时间/周期格式确定性映射为 UTC 毫秒时间戳，无法解析时返回 null。 */
export function parseTemporalToEpochMs(raw: string | Date, type: SqlColumnType): number | null {
  if (raw instanceof Date) {
    const time = raw.getTime()
    return Number.isFinite(time) ? time : null
  }
  const trimmed = raw.trim()
  if (!trimmed) return null

  if (type === "INSTANT") {
    const parsed = Date.parse(trimmed)
    return Number.isFinite(parsed) ? parsed : null
  }

  const dtMatch = LOCAL_DATETIME_PATTERN.exec(trimmed)
  if (dtMatch) {
    const year = Number(dtMatch[1])
    const month = Number(dtMatch[2])
    const day = Number(dtMatch[3])
    const hour = Number(dtMatch[4])
    const minute = Number(dtMatch[5])
    const second = dtMatch[6] ? Number(dtMatch[6]) : 0
    const ms = dtMatch[7] ? Number(dtMatch[7].padEnd(3, "0")) : 0
    return Date.UTC(year, month - 1, day, hour, minute, second, ms)
  }

  const ymdMatch = YEAR_MONTH_DAY_PATTERN.exec(trimmed)
  if (ymdMatch) {
    return Date.UTC(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]))
  }

  const ymMatch = YEAR_MONTH_PATTERN.exec(trimmed)
  if (ymMatch) {
    return Date.UTC(Number(ymMatch[1]), Number(ymMatch[2]) - 1, 1)
  }

  const qMatch = YEAR_QUARTER_PATTERN.exec(trimmed)
  if (qMatch) {
    const quarterStartMonth = (Number(qMatch[2]) - 1) * 3
    return Date.UTC(Number(qMatch[1]), quarterStartMonth, 1)
  }

  const wMatch = YEAR_WEEK_PATTERN.exec(trimmed)
  if (wMatch) {
    const year = Number(wMatch[1])
    const week = Number(wMatch[2])
    const jan4 = new Date(Date.UTC(year, 0, 4))
    const jan4Day = jan4.getUTCDay() || 7
    const week1Monday = Date.UTC(year, 0, 4 - (jan4Day - 1))
    return week1Monday + (week - 1) * 7 * 86_400_000
  }

  const yMatch = YEAR_ONLY_PATTERN.exec(trimmed)
  if (yMatch) {
    return Date.UTC(Number(yMatch[1]), 0, 1)
  }

  const fallback = Date.parse(trimmed)
  return Number.isFinite(fallback) ? fallback : null
}

function hasDirectedCycle(edges: ReadonlyArray<readonly [string, string]>): boolean {
  const inDegree = new Map<string, number>()
  const adj = new Map<string, string[]>()
  for (const [src, dst] of edges) {
    if (!inDegree.has(src)) inDegree.set(src, 0)
    inDegree.set(dst, (inDegree.get(dst) ?? 0) + 1)
    const list = adj.get(src)
    if (list) list.push(dst)
    else adj.set(src, [dst])
  }
  const queue: string[] = []
  for (const [node, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(node)
  }
  let visited = 0
  while (queue.length > 0) {
    const curr = queue.shift()!
    visited += 1
    for (const next of adj.get(curr) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 0) - 1
      inDegree.set(next, nextDeg)
      if (nextDeg === 0) queue.push(next)
    }
  }
  return visited < inDegree.size
}

/** 在绘图前校验元数据、列顺序、数值安全与全 12 类 ChartSpec 约束。 */
export function validateSqlChartDataset(
  content: SqlChartResultContent,
  spec: ChartSpec,
  dataset: ExcelSqlChartDataset,
  locale: string
): SqlChartValidationResult {
  if (dataset.resultId !== content.resultId) return failure(SQL_CHART_VALIDATION_REASON.RESULT_ID_MISMATCH)
  if (dataset.rowCount !== content.rowCount) return failure(SQL_CHART_VALIDATION_REASON.ROW_COUNT_MISMATCH)
  if (
    content.columnCount !== content.columns.length ||
    content.columnCount !== content.schema.length ||
    content.columnCount !== dataset.schema.length ||
    content.columnCount !== dataset.columns.length
  ) {
    return failure(SQL_CHART_VALIDATION_REASON.COLUMN_COUNT_MISMATCH)
  }

  const names = new Set<string>()
  for (let index = 0; index < content.columnCount; index += 1) {
    const contentName = content.columns[index]
    const contentSchema = content.schema[index]
    const datasetSchema = dataset.schema[index]
    const datasetColumn = dataset.columns[index]
    if (!contentName || !contentSchema || !datasetSchema || !datasetColumn) {
      return failure(SQL_CHART_VALIDATION_REASON.COLUMN_SCHEMA_MISMATCH)
    }
    if (names.has(contentName)) return failure(SQL_CHART_VALIDATION_REASON.DUPLICATE_COLUMN, contentName)
    names.add(contentName)
    if (
      contentName !== contentSchema.name ||
      contentName !== datasetColumn.name ||
      !schemasMatch(contentSchema, datasetSchema) ||
      contentSchema.type !== datasetColumn.type
    ) {
      return failure(SQL_CHART_VALIDATION_REASON.COLUMN_SCHEMA_MISMATCH, contentName)
    }
    if (datasetColumn.values.length !== dataset.rowCount) {
      return failure(SQL_CHART_VALIDATION_REASON.COLUMN_LENGTH_MISMATCH, contentName)
    }
  }

  const columnMap = new Map(dataset.columns.map((column) => [column.name, column]))
  if (!isChartSeriesShapeValid(spec)) {
    const reason = spec.type === "STACKED_BAR"
      ? SQL_CHART_VALIDATION_REASON.STACK_INVALID
      : SQL_CHART_VALIDATION_REASON.CHART_SERIES_INVALID
    return failure(reason)
  }

  for (const series of spec.series) {
    const column = columnMap.get(series.valueColumn)
    if (!column) return failure(SQL_CHART_VALIDATION_REASON.VALUE_COLUMN_MISSING, series.valueColumn)
    if (!isNumberFormatValid(series.numberFormat, locale)) {
      return failure(SQL_CHART_VALIDATION_REASON.NUMBER_FORMAT_INVALID, series.valueColumn)
    }
    const allowNull = spec.type === "SANKEY" ? false : undefined
    const check = validateNumericColumnValues(column, spec.nullPolicy, allowNull)
    if (!check.ok) return check
  }

  if (spec.version === 1 || spec.type === "AREA" || spec.type === "FUNNEL" || spec.type === "RADAR") {
    const categoryColumn = spec.categoryColumn
    if (!categoryColumn || !columnMap.has(categoryColumn)) {
      return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING, categoryColumn ?? undefined)
    }
    if (spec.type === "RADAR" && (dataset.rowCount < 3 || dataset.rowCount > 12)) {
      return failure(SQL_CHART_VALIDATION_REASON.TOPOLOGY_INVALID, categoryColumn)
    }
    if (spec.type === "FUNNEL") {
      const valueCol = columnMap.get(spec.series[0]!.valueColumn)!
      let hasPositive = false
      for (const raw of valueCol.values) {
        if (raw == null) continue
        const num = Number(raw)
        if (num < 0) return failure(SQL_CHART_VALIDATION_REASON.TOPOLOGY_INVALID, valueCol.name)
        if (num > 0) hasPositive = true
      }
      if (!hasPositive) return failure(SQL_CHART_VALIDATION_REASON.TOPOLOGY_INVALID, valueCol.name)
    }
    return {ok: true}
  }

  switch (spec.type) {
    case "SCATTER": {
      if (!spec.xColumn) return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING)
      const xCol = columnMap.get(spec.xColumn)
      if (!xCol) return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING, spec.xColumn)
      const xAxisType = spec.xAxisType ?? "VALUE"
      if (xAxisType === "VALUE") {
        if (spec.xNumberFormat && !isNumberFormatValid(spec.xNumberFormat, locale)) {
          return failure(SQL_CHART_VALIDATION_REASON.NUMBER_FORMAT_INVALID, spec.xColumn)
        }
        const xCheck = validateNumericColumnValues(xCol, spec.nullPolicy)
        if (!xCheck.ok) return xCheck
      } else {
        for (const rawX of xCol.values) {
          if (rawX == null) {
            if (spec.nullPolicy !== "GAP") return failure(SQL_CHART_VALIDATION_REASON.NULL_REJECTED, spec.xColumn)
            continue
          }
          if ((typeof rawX !== "string" && !(rawX instanceof Date)) || parseTemporalToEpochMs(rawX, xCol.type) == null) {
            return failure(SQL_CHART_VALIDATION_REASON.TEMPORAL_INVALID, spec.xColumn)
          }
        }
      }
      if (spec.groupColumn && !columnMap.has(spec.groupColumn)) {
        return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING, spec.groupColumn)
      }
      if (spec.labelColumn && !columnMap.has(spec.labelColumn)) {
        return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING, spec.labelColumn)
      }
      if (spec.sizeColumn) {
        const sizeCol = columnMap.get(spec.sizeColumn)
        if (!sizeCol) return failure(SQL_CHART_VALIDATION_REASON.VALUE_COLUMN_MISSING, spec.sizeColumn)
        const sizeCheck = validateNumericColumnValues(sizeCol, spec.nullPolicy)
        if (!sizeCheck.ok) return sizeCheck
        for (const rawSize of sizeCol.values) {
          if (rawSize != null && Number(rawSize) < 0) {
            return failure(SQL_CHART_VALIDATION_REASON.TOPOLOGY_INVALID, spec.sizeColumn)
          }
        }
      }
      let plottable = 0
      for (let i = 0; i < dataset.rowCount; i += 1) {
        if (xCol.values[i] == null) continue
        for (const series of spec.series) {
          const yVal = columnMap.get(series.valueColumn)?.values[i]
          if (yVal != null || spec.nullPolicy === "ZERO") plottable += 1
        }
      }
      if (plottable === 0) return failure(SQL_CHART_VALIDATION_REASON.TOPOLOGY_INVALID, spec.xColumn)
      return {ok: true}
    }

    case "HEATMAP": {
      if (!spec.xColumn || !spec.yColumn) return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING)
      const xCol = columnMap.get(spec.xColumn)
      const yCol = columnMap.get(spec.yColumn)
      if (!xCol) return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING, spec.xColumn)
      if (!yCol) return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING, spec.yColumn)
      const seen = new Set<string>()
      for (let i = 0; i < dataset.rowCount; i += 1) {
        if (xCol.values[i] == null || yCol.values[i] == null) {
          return failure(SQL_CHART_VALIDATION_REASON.NULL_REJECTED, spec.xColumn)
        }
        const key = `${String(xCol.values[i])}\u0000${String(yCol.values[i])}`
        if (seen.has(key)) return failure(SQL_CHART_VALIDATION_REASON.TOPOLOGY_INVALID, spec.xColumn)
        seen.add(key)
      }
      return {ok: true}
    }

    case "BOXPLOT": {
      if (!spec.categoryColumn || !columnMap.has(spec.categoryColumn)) {
        return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING, spec.categoryColumn ?? undefined)
      }
      const mode = spec.boxplotMode ?? "RAW"
      if (mode === "PRECOMPUTED") {
        const cols = spec.boxplotColumns
        if (!cols) return failure(SQL_CHART_VALIDATION_REASON.TOPOLOGY_INVALID)
        const names5 = [cols.minColumn, cols.q1Column, cols.medianColumn, cols.q3Column, cols.maxColumn]
        const resolvedCols: ExcelSqlChartColumn[] = []
        for (const name of names5) {
          const col = columnMap.get(name)
          if (!col) return failure(SQL_CHART_VALIDATION_REASON.VALUE_COLUMN_MISSING, name)
          const check = validateNumericColumnValues(col, spec.nullPolicy, false)
          if (!check.ok) return check
          resolvedCols.push(col)
        }
        for (let i = 0; i < dataset.rowCount; i += 1) {
          const [minV, q1V, medV, q3V, maxV] = resolvedCols.map((c) => Number(c.values[i]))
          if (!(minV! <= q1V! && q1V! <= medV! && medV! <= q3V! && q3V! <= maxV!)) {
            return failure(SQL_CHART_VALIDATION_REASON.TOPOLOGY_INVALID, cols.medianColumn)
          }
        }
      }
      return {ok: true}
    }

    case "SANKEY": {
      if (!spec.sourceColumn || !spec.targetColumn) {
        return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING)
      }
      const srcCol = columnMap.get(spec.sourceColumn)
      const dstCol = columnMap.get(spec.targetColumn)
      if (!srcCol) return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING, spec.sourceColumn)
      if (!dstCol) return failure(SQL_CHART_VALIDATION_REASON.CATEGORY_COLUMN_MISSING, spec.targetColumn)
      const valCol = columnMap.get(spec.series[0]!.valueColumn)!
      const edges: Array<readonly [string, string]> = []
      const seenEdges = new Set<string>()
      for (let i = 0; i < dataset.rowCount; i += 1) {
        const s = srcCol.values[i] != null ? String(srcCol.values[i]).trim() : ""
        const t = dstCol.values[i] != null ? String(dstCol.values[i]).trim() : ""
        if (!s || !t || s === t) return failure(SQL_CHART_VALIDATION_REASON.TOPOLOGY_INVALID, spec.sourceColumn)
        const key = `${s}\u0000${t}`
        if (seenEdges.has(key)) return failure(SQL_CHART_VALIDATION_REASON.TOPOLOGY_INVALID, spec.sourceColumn)
        seenEdges.add(key)
        const flow = Number(valCol.values[i])
        if (!Number.isFinite(flow) || flow <= 0) {
          return failure(SQL_CHART_VALIDATION_REASON.TOPOLOGY_INVALID, valCol.name)
        }
        edges.push([s, t])
      }
      if (hasDirectedCycle(edges)) {
        return failure(SQL_CHART_VALIDATION_REASON.CYCLE_DETECTED, spec.sourceColumn)
      }
      return {ok: true}
    }

    default:
      return {ok: true}
  }
}

function findColumn(dataset: ExcelSqlChartDataset, name: string): ExcelSqlChartColumn {
  const column = dataset.columns.find((candidate) => candidate.name === name)
  if (!column) throw new Error(`Validated chart column is missing: ${name}`)
  return column
}

function formatInstant(value: Date | string, locale: string, tenantZoneId?: string | null): string {
  const raw = value instanceof Date ? value.toISOString() : value
  if (!tenantZoneId) return raw
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return raw
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: tenantZoneId,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(date)
  } catch {
    return raw
  }
}

function formatCategoryValue(
  raw: string | number | boolean | Date | null,
  type: SqlColumnType,
  options: SqlChartAdapterOptions
): string {
  if (raw == null) return options.messages.nullValue
  if (type === "INSTANT" && (typeof raw === "string" || raw instanceof Date)) {
    return formatInstant(raw, options.locale, options.tenantZoneId)
  }
  return String(raw)
}

function decimalShiftRight(raw: string, places: number): string {
  const negative = raw.startsWith("-")
  const unsigned = raw.replace(/^[+-]/, "")
  const [whole = "0", fraction = ""] = unsigned.split(".")
  const digits = `${whole}${fraction}`.replace(/^0+(?=\d)/, "") || "0"
  const currentScale = fraction.length
  const nextScale = currentScale - places
  let shifted: string
  if (nextScale <= 0) {
    shifted = `${digits}${"0".repeat(-nextScale)}`
  } else {
    const padded = digits.padStart(nextScale + 1, "0")
    shifted = `${padded.slice(0, -nextScale)}.${padded.slice(-nextScale)}`
  }
  return negative && shifted !== "0" ? `-${shifted}` : shifted
}

function roundDecimal(raw: string, decimalPlaces: number): { negative: boolean; whole: string; fraction: string } {
  const negative = raw.startsWith("-")
  const unsigned = raw.replace(/^[+-]/, "")
  const [whole = "0", fraction = ""] = unsigned.split(".")
  const paddedFraction = fraction.padEnd(decimalPlaces + 1, "0")
  const retainedFraction = paddedFraction.slice(0, decimalPlaces)
  const shouldRound = Number(paddedFraction[decimalPlaces] ?? "0") >= 5
  const scaleDigits = `${whole}${retainedFraction}`.replace(/^0+(?=\d)/, "") || "0"
  const roundedDigits = (BigInt(scaleDigits) + (shouldRound ? 1n : 0n)).toString()
    .padStart(decimalPlaces + 1, "0")
  const roundedWhole = decimalPlaces === 0 ? roundedDigits : roundedDigits.slice(0, -decimalPlaces)
  const roundedFraction = decimalPlaces === 0 ? "" : roundedDigits.slice(-decimalPlaces)
  const isZero = /^0+$/.test(roundedWhole) && /^0*$/.test(roundedFraction)
  return {negative: negative && !isZero, whole: roundedWhole, fraction: roundedFraction}
}

function getNumberSymbols(locale: string): { group: string; decimal: string } {
  const parts = new Intl.NumberFormat(locale).formatToParts(1000.1)
  return {
    group: parts.find((part) => part.type === "group")?.value ?? ",",
    decimal: parts.find((part) => part.type === "decimal")?.value ?? ".",
  }
}

function formatExactNumber(raw: string, decimalPlaces: number, locale: string): {
  signed: string
  unsigned: string
  negative: boolean
} {
  const rounded = roundDecimal(raw, decimalPlaces)
  const symbols = getNumberSymbols(locale)
  const groupedWhole = rounded.whole.replace(/\B(?=(\d{3})+(?!\d))/g, symbols.group)
  const unsigned = rounded.fraction
    ? `${groupedWhole}${symbols.decimal}${rounded.fraction}`
    : groupedWhole
  return {
    negative: rounded.negative,
    signed: rounded.negative ? `-${unsigned}` : unsigned,
    unsigned,
  }
}

function placeNumberInIntlParts(parts: Intl.NumberFormatPart[], number: {
  unsigned: string
  negative: boolean
}): string {
  let inserted = false
  return parts.map((part) => {
    if (part.type === "minusSign") return number.negative ? part.value : ""
    if (["integer", "group", "decimal", "fraction"].includes(part.type)) {
      if (inserted) return ""
      inserted = true
      return number.unsigned
    }
    return part.value
  }).join("")
}

/** 原子精确标量格式化器，保留 DECIMAL 字符串 BigInt 进位零精度损失。 */
export function formatScalarValue(rawValue: string | number, format: ChartNumberFormat, locale: string): string {
  if (typeof rawValue === "number") {
    if (format.type === "CURRENCY" && format.currency) {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency: format.currency,
        minimumFractionDigits: format.decimalPlaces,
        maximumFractionDigits: format.decimalPlaces,
      }).format(rawValue)
    }
    if (format.type === "PERCENT") {
      const percentValue = format.valueScale === "ALREADY_PERCENT" ? rawValue / 100 : rawValue
      return new Intl.NumberFormat(locale, {
        style: "percent",
        minimumFractionDigits: format.decimalPlaces,
        maximumFractionDigits: format.decimalPlaces,
      }).format(percentValue)
    }
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: format.decimalPlaces,
      maximumFractionDigits: format.decimalPlaces,
    }).format(rawValue)
  }

  let decimalRaw = String(rawValue)
  if (format.type === "PERCENT" && format.valueScale === "FRACTION") {
    decimalRaw = decimalShiftRight(decimalRaw, 2)
  }
  const exact = formatExactNumber(decimalRaw, format.decimalPlaces, locale)
  if (format.type === "NUMBER") return exact.signed

  if (format.type === "CURRENCY" && format.currency) {
    const parts = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: format.currency,
      minimumFractionDigits: format.decimalPlaces,
      maximumFractionDigits: format.decimalPlaces,
    }).formatToParts(exact.negative ? -0 : 0)
    return placeNumberInIntlParts(parts, exact)
  }

  const parts = new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: format.decimalPlaces,
    maximumFractionDigits: format.decimalPlaces,
  }).formatToParts(exact.negative ? -0 : 0)
  return placeNumberInIntlParts(parts, exact)
}

function createValueDatum(
  rawValue: string | number | null,
  sourceIndex: number,
  nullPolicy: ChartSpec["nullPolicy"]
): ChartValueDatum {
  if (rawValue == null) {
    return {
      value: nullPolicy === "ZERO" ? 0 : null,
      rawValue: null,
      sourceIndex,
      wasNull: true,
    }
  }
  return {
    value: Number(rawValue),
    rawValue,
    sourceIndex,
  }
}

function createSeriesValues(column: ExcelSqlChartColumn, spec: ChartSpec): readonly ChartValueDatum[] {
  if (!NUMERIC_COLUMN_TYPES.has(column.type)) {
    throw new Error(`Validated numeric chart column has invalid type: ${column.type}`)
  }
  return column.values.map((value, sourceIndex) => {
    if (typeof value === "boolean" || value instanceof Date) throw new Error("Validated numeric chart column contains a boolean")
    return createValueDatum(value, sourceIndex, spec.nullPolicy)
  })
}

function createSeriesId(series: ChartSeries, index: number): string {
  return `${index}-${series.valueColumn}`
}

/** 将严格校验后的 SQL ChartSpec（V1 或 V2）与列式数据转换为 @workspace/charts 模型。 */
export function toWorkspaceChartModel(
  spec: ChartSpec,
  dataset: ExcelSqlChartDataset,
  options: SqlChartAdapterOptions
): WorkspaceSqlChartModel {
  const base: WorkspaceChartBaseModel = {
    title: spec.title || undefined,
    subtitle: spec.subtitle ?? undefined,
    showLegend: spec.legend,
    dataZoom: spec.dataZoom === "AUTO" ? "auto" : "none",
  }
  const orientation = spec.orientation === "HORIZONTAL" ? "horizontal" as const : "vertical" as const

  if (spec.version === 2) {
    switch (spec.type) {
      case "SCATTER": {
        const xCol = findColumn(dataset, spec.xColumn!)
        const xAxisType = spec.xAxisType === "TIME" ? "time" as const : "value" as const
        const xFormat: ChartNumberFormat = spec.xNumberFormat ?? {type: "NUMBER", decimalPlaces: 2}
        const groupCol = spec.groupColumn ? findColumn(dataset, spec.groupColumn) : undefined
        const sizeCol = spec.sizeColumn ? findColumn(dataset, spec.sizeColumn) : undefined
        const labelCol = spec.labelColumn ? findColumn(dataset, spec.labelColumn) : undefined
        const timeAxisZone = xCol.type === "INSTANT" ? (options.tenantZoneId ?? "UTC") : "UTC"
        const defaultSizeFormat: ChartNumberFormat = {type: "NUMBER", decimalPlaces: 0}

        const buildPoint = (
          rowIdx: number,
          yCol: ExcelSqlChartColumn,
          yFormat: ChartNumberFormat,
          groupLabel?: string,
        ): ChartScatterPoint | null => {
          const rawX = xCol.values[rowIdx]
          if (rawX == null || typeof rawX === "boolean") return null
          const normalizedRawX: string | number =
            rawX instanceof Date ? rawX.toISOString() : rawX
          let xNum: number
          let formattedX: string
          if (xAxisType === "time") {
            const parsed =
              rawX instanceof Date
                ? rawX.getTime()
                : parseTemporalToEpochMs(String(rawX), xCol.type)
            if (parsed == null || !Number.isFinite(parsed)) return null
            xNum = parsed
            formattedX = formatCategoryValue(rawX, xCol.type, options)
          } else {
            xNum = Number(normalizedRawX)
            formattedX = formatScalarValue(normalizedRawX, xFormat, options.locale)
          }
          const rawY = yCol.values[rowIdx]
          if (typeof rawY === "boolean") return null
          const normalizedRawY: string | number | null | undefined =
            rawY instanceof Date ? rawY.toISOString() : rawY
          let yNum: number
          let formattedY: string
          if (normalizedRawY == null) {
            if (spec.nullPolicy !== "ZERO") return null
            yNum = 0
            formattedY = `${formatScalarValue(0, yFormat, options.locale)}${options.messages.zeroFilledSuffix}`
          } else {
            yNum = Number(normalizedRawY)
            formattedY = formatScalarValue(normalizedRawY, yFormat, options.locale)
          }
          const rawSize = sizeCol?.values[rowIdx]
          const normalizedRawSize =
            rawSize instanceof Date ? rawSize.getTime() : rawSize
          const size =
            normalizedRawSize != null && typeof normalizedRawSize !== "boolean"
              ? Number(normalizedRawSize)
              : null
          const formattedSize =
            normalizedRawSize != null && typeof normalizedRawSize !== "boolean"
              ? formatScalarValue(normalizedRawSize, defaultSizeFormat, options.locale)
              : undefined
          const rawLabel = labelCol?.values[rowIdx]
          const label = rawLabel != null ? formatCategoryValue(rawLabel, labelCol!.type, options) : undefined
          return {
            x: xNum,
            y: yNum,
            rawX: normalizedRawX,
            rawY: normalizedRawY,
            formattedX,
            formattedY,
            size,
            formattedSize,
            label,
            group: groupLabel,
            sourceIndex: rowIdx,
          }
        }

        const scatterSeries: ChartScatterSeries[] = []
        if (groupCol) {
          const targetSeries = spec.series[0]!
          const yCol = findColumn(dataset, targetSeries.valueColumn)
          const buckets = new Map<string, ChartScatterPoint[]>()
          for (let i = 0; i < dataset.rowCount; i += 1) {
            const rawGrp = groupCol.values[i]
            const grpName = rawGrp != null && String(rawGrp).trim()
              ? formatCategoryValue(rawGrp, groupCol.type, options)
              : options.messages.nullValue
            const pt = buildPoint(i, yCol, targetSeries.numberFormat, grpName)
            if (!pt) continue
            const arr = buckets.get(grpName)
            if (arr) arr.push(pt)
            else buckets.set(grpName, [pt])
          }
          let gIdx = 0
          for (const [grpName, pts] of buckets.entries()) {
            scatterSeries.push({
              id: `grp-${gIdx}-${grpName}`,
              name: grpName,
              axis: "primary",
              points: pts,
            })
            gIdx += 1
          }
        } else {
          spec.series.forEach((series, index) => {
            const yCol = findColumn(dataset, series.valueColumn)
            const pts: ChartScatterPoint[] = []
            for (let i = 0; i < dataset.rowCount; i += 1) {
              const pt = buildPoint(i, yCol, series.numberFormat)
              if (pt) pts.push(pt)
            }
            scatterSeries.push({
              id: createSeriesId(series, index),
              name: series.name,
              axis: series.axis === "SECONDARY" ? "secondary" : "primary",
              points: pts,
            })
          })
        }

        const primaryYFormat = spec.series[0]!.numberFormat
        return {
          kind: "scatter",
          ...base,
          xAxisType,
          xAxisName: spec.xColumn!,
          yAxisName: spec.series.length === 1 ? spec.series[0]!.name : undefined,
          sizeName: spec.sizeColumn ?? undefined,
          timeAxisZone,
          locale: options.locale,
          formatXAxisTick: xAxisType === "value"
            ? (v: number) => formatScalarValue(v, xFormat, options.locale)
            : undefined,
          formatYAxisTick: (v: number) => formatScalarValue(v, primaryYFormat, options.locale),
          series: scatterSeries,
        }
      }

      case "HEATMAP": {
        const xCol = findColumn(dataset, spec.xColumn!)
        const yCol = findColumn(dataset, spec.yColumn!)
        const targetSeries = spec.series[0]!
        const valCol = findColumn(dataset, targetSeries.valueColumn)
        const xCategories: string[] = []
        const yCategories: string[] = []
        const xIndexMap = new Map<string, number>()
        const yIndexMap = new Map<string, number>()
        const cells: ChartHeatmapCell[] = []

        for (let i = 0; i < dataset.rowCount; i += 1) {
          const xLabel = formatCategoryValue(xCol.values[i] ?? null, xCol.type, options)
          const yLabel = formatCategoryValue(yCol.values[i] ?? null, yCol.type, options)
          let xIdx = xIndexMap.get(xLabel)
          if (xIdx == null) {
            xIdx = xCategories.length
            xCategories.push(xLabel)
            xIndexMap.set(xLabel, xIdx)
          }
          let yIdx = yIndexMap.get(yLabel)
          if (yIdx == null) {
            yIdx = yCategories.length
            yCategories.push(yLabel)
            yIndexMap.set(yLabel, yIdx)
          }
          const rawVal = valCol.values[i]
          if (rawVal == null || typeof rawVal === "boolean") {
            if (spec.nullPolicy === "ZERO") {
              cells.push({
                xIndex: xIdx,
                yIndex: yIdx,
                value: 0,
                formattedValue: `${formatScalarValue(0, targetSeries.numberFormat, options.locale)}${options.messages.zeroFilledSuffix}`,
                sourceIndex: i,
              })
            }
            continue
          }
          const normalizedVal: string | number =
            rawVal instanceof Date ? rawVal.getTime() : rawVal
          cells.push({
            xIndex: xIdx,
            yIndex: yIdx,
            value: Number(normalizedVal),
            formattedValue: formatScalarValue(normalizedVal, targetSeries.numberFormat, options.locale),
            sourceIndex: i,
          })
        }

        return {
          kind: "heatmap",
          ...base,
          xCategories,
          yCategories,
          seriesName: targetSeries.name,
          cells,
          formatScalar: (v: number) => formatScalarValue(v, targetSeries.numberFormat, options.locale),
        }
      }

      case "BOXPLOT": {
        const catCol = findColumn(dataset, spec.categoryColumn!)
        const targetSeries = spec.series[0]!
        const mode = spec.boxplotMode === "PRECOMPUTED" ? "precomputed" as const : "raw" as const
        const fmt = (v: number) => formatScalarValue(v, targetSeries.numberFormat, options.locale)

        if (mode === "precomputed" && spec.boxplotColumns) {
          const minCol = findColumn(dataset, spec.boxplotColumns.minColumn)
          const q1Col = findColumn(dataset, spec.boxplotColumns.q1Column)
          const medCol = findColumn(dataset, spec.boxplotColumns.medianColumn)
          const q3Col = findColumn(dataset, spec.boxplotColumns.q3Column)
          const maxCol = findColumn(dataset, spec.boxplotColumns.maxColumn)
          const precomputedGroups: ChartBoxplotPrecomputedGroup[] = []
          for (let i = 0; i < dataset.rowCount; i += 1) {
            const minRaw = minCol.values[i] as string | number
            const q1Raw = q1Col.values[i] as string | number
            const medRaw = medCol.values[i] as string | number
            const q3Raw = q3Col.values[i] as string | number
            const maxRaw = maxCol.values[i] as string | number
            precomputedGroups.push({
              category: formatCategoryValue(catCol.values[i] ?? null, catCol.type, options),
              min: Number(minRaw),
              q1: Number(q1Raw),
              median: Number(medRaw),
              q3: Number(q3Raw),
              max: Number(maxRaw),
              formattedMin: formatScalarValue(minRaw, targetSeries.numberFormat, options.locale),
              formattedQ1: formatScalarValue(q1Raw, targetSeries.numberFormat, options.locale),
              formattedMedian: formatScalarValue(medRaw, targetSeries.numberFormat, options.locale),
              formattedQ3: formatScalarValue(q3Raw, targetSeries.numberFormat, options.locale),
              formattedMax: formatScalarValue(maxRaw, targetSeries.numberFormat, options.locale),
            })
          }
          return {
            kind: "boxplot",
            ...base,
            seriesName: targetSeries.name,
            mode: "precomputed",
            orientation,
            precomputedGroups,
            formatScalar: fmt,
            boxplotLabels: options.messages.boxplotLabels,
          }
        }

        const valCol = findColumn(dataset, targetSeries.valueColumn)
        const groupMap = new Map<string, number[]>()
        for (let i = 0; i < dataset.rowCount; i += 1) {
          const catLabel = formatCategoryValue(catCol.values[i] ?? null, catCol.type, options)
          const rawVal = valCol.values[i]
          if (rawVal == null || typeof rawVal === "boolean") {
            if (spec.nullPolicy === "ZERO") {
              const arr = groupMap.get(catLabel)
              if (arr) arr.push(0)
              else groupMap.set(catLabel, [0])
            }
            continue
          }
          const num = Number(rawVal)
          const arr = groupMap.get(catLabel)
          if (arr) arr.push(num)
          else groupMap.set(catLabel, [num])
        }
        const rawGroups: ChartBoxplotRawGroup[] = [...groupMap.entries()].map(([category, values]) => ({
          category,
          values,
        }))
        return {
          kind: "boxplot",
          ...base,
          seriesName: targetSeries.name,
          mode: "raw",
          orientation,
          rawGroups,
          formatScalar: fmt,
          boxplotLabels: options.messages.boxplotLabels,
        }
      }

      case "SANKEY": {
        const srcCol = findColumn(dataset, spec.sourceColumn!)
        const dstCol = findColumn(dataset, spec.targetColumn!)
        const targetSeries = spec.series[0]!
        const valCol = findColumn(dataset, targetSeries.valueColumn)
        const edges: ChartSankeyEdge[] = []
        for (let i = 0; i < dataset.rowCount; i += 1) {
          const rawVal = valCol.values[i] as string | number
          edges.push({
            source: formatCategoryValue(srcCol.values[i] ?? null, srcCol.type, options).trim(),
            target: formatCategoryValue(dstCol.values[i] ?? null, dstCol.type, options).trim(),
            value: Number(rawVal),
            formattedValue: formatScalarValue(rawVal, targetSeries.numberFormat, options.locale),
            sourceIndex: i,
          })
        }
        return {
          kind: "sankey",
          ...base,
          seriesName: targetSeries.name,
          edges,
          formatScalar: (v: number) => formatScalarValue(v, targetSeries.numberFormat, options.locale),
          totalFlowLabel: options.messages.sankeyTotalFlow,
        }
      }

      default:
        break
    }
  }

  // T1/T2 单类目多系列族（BAR / LINE / BAR_LINE / STACKED_BAR / PIE / AREA / FUNNEL / RADAR）
  const categoryColumn = findColumn(dataset, spec.categoryColumn!)
  const categories = categoryColumn.values.map((value, sourceIndex) => ({
    key: `${sourceIndex}-${String(value ?? "null")}`,
    label: formatCategoryValue(value, categoryColumn.type, options),
    sourceIndex,
  }))
  const seriesFormats = new Map<string, ChartNumberFormat>()
  const commonSeries = spec.series.map((series, index) => {
    const id = createSeriesId(series, index)
    seriesFormats.set(id, series.numberFormat)
    return {
      id,
      name: series.name,
      axis: series.axis === "SECONDARY" ? "secondary" as const : "primary" as const,
      values: createSeriesValues(findColumn(dataset, series.valueColumn), spec),
    }
  })
  const formatValue = ({datum, series}: ChartValueFormatterContext): string => {
    if (datum.wasNull) {
      if (spec.nullPolicy === "ZERO") {
        const format = seriesFormats.get(series.id)
        const zero = format ? formatScalarValue(0, format, options.locale) : "0"
        return `${zero}${options.messages.zeroFilledSuffix}`
      }
      return options.messages.nullValue
    }
    const format = seriesFormats.get(series.id)
    if (!format || datum.rawValue == null) return options.messages.nullValue
    return formatScalarValue(datum.rawValue, format, options.locale)
  }
  const common: WorkspaceChartCommonModel = {
    categories,
    ...base,
    orientation,
    formatValue,
  }

  switch (spec.type) {
    case "BAR":
      return {kind: "bar", ...common, series: commonSeries.map((series) => ({...series, type: "bar" as const}))}
    case "LINE":
      return {kind: "line", ...common, series: commonSeries.map((series) => ({...series, type: "line" as const}))}
    case "AREA":
      return {
        kind: "area",
        ...common,
        series: commonSeries.map((series, index) => ({
          ...series,
          type: "area" as const,
          stackId: spec.series[index]?.stack ?? undefined,
        })),
      }
    case "BAR_LINE":
      return {
        kind: "bar-line",
        ...common,
        series: commonSeries.map((series, index) => ({
          ...series,
          type: spec.series[index]?.renderType === "LINE" ? "line" as const : "bar" as const,
        })),
      }
    case "STACKED_BAR":
      return {
        kind: "stacked-bar",
        ...common,
        series: commonSeries.map((series, index) => ({
          ...series,
          type: "bar" as const,
          stackId: spec.series[index]?.stack ?? "",
        })),
      }
    case "PIE":
      return {
        kind: "pie",
        categories,
        ...base,
        formatValue,
        series: {...commonSeries[0]!, type: "pie"},
      }
    case "FUNNEL":
      return {
        kind: "funnel",
        categories,
        ...base,
        formatValue,
        series: {...commonSeries[0]!, type: "funnel"},
        sort: spec.version === 2 && spec.funnelSort === "DESCENDING" ? "descending" : "none",
        conversionLabels: options.messages.funnelOverallRate && options.messages.funnelStepRate
          ? {
              overallRate: options.messages.funnelOverallRate,
              stepRate: options.messages.funnelStepRate,
            }
          : undefined,
      }
    case "RADAR":
      return {
        kind: "radar",
        categories,
        ...base,
        formatValue,
        series: commonSeries.map((series) => ({...series, type: "radar" as const})),
      }
    default:
      throw new Error(`Unsupported chart type: ${String(spec.type)}`)
  }
}
