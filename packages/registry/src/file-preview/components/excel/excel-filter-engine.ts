import type ExcelJS from 'exceljs'
import {
  MAX_DISTINCT_VALUES,
  MAX_FILTER_SCAN_ROWS,
  MAX_PREVIEW_COLS,
  MAX_PREVIEW_ROWS,
} from "./excel-preview-limits"
import {
  columnLabel,
  hasActiveQuery,
  type ColumnConditionFilter,
  type ColumnFilterRule,
  type ColumnValuesFilter,
  type ExcelColumnMeta,
  type ExcelColumnType,
  type ExcelDistinctValueItem,
  type ExcelDistinctValuesResult,
  type ExcelSheetQueryState,
  type ExcelSheetViewData,
  type ExcelSortState,
} from "./excel-filter-types"

/**
 * @file Excel 全量筛选、排序与去重纯计算引擎
 *
 * 不依赖 DOM，既在 Web Worker 内执行，也在 Worker 不可用时由主线程降级复用。
 */

export type IndexedCellKind = 'empty' | 'string' | 'number' | 'date' | 'boolean'

export interface IndexedCell {
  kind: IndexedCellKind
  /** 统一格式化后的展示文本 */
  text: string
  /** 可比较数值：数字本身、UTC 毫秒时间戳或布尔 0/1 */
  numVal?: number
}

export interface MergeRange {
  /** 0 基起始行 */
  top: number
  /** 0 基结束行 */
  bottom: number
  /** 0 基起始列 */
  left: number
  /** 0 基结束列 */
  right: number
}

/** 单个工作表在 Worker 内缓存的轻量索引 */
export interface IndexedSheet {
  /** 全量扫描出的单元格矩阵（行索引 0 基） */
  rows: IndexedCell[][]
  /** 原始表总行数 */
  totalRows: number
  /** 原始表总列数 */
  totalColumns: number
  /** 实际解析列数 */
  maxCols: number
  /** 是否触发全量扫描行数上限 */
  scanTruncated: boolean
  /** 按原始行归档的横向合并：[col, span] */
  colSpansByRow: Map<number, Array<[number, number]>>
  /** 纵向合并覆盖的子单元格映射：row -> (col -> 锚点单元格) */
  verticalMergeAnchors: Map<number, Map<number, IndexedCell>>
  /** 纵向合并覆盖的起始锚点行：row -> (col -> 锚点行索引) */
  verticalMergeTopRow: Map<number, Map<number, number>>
  /** 自动检测到的表头行（0 基），空表为 null */
  detectedHeaderRowIndex: number | null
  /** 表头来源 */
  headerSource: 'autoFilter' | 'default'
}

const EMPTY_CELL: IndexedCell = {kind: 'empty', text: ''}
const TYPE_SAMPLE_LIMIT = 2000

/** 从 ExcelJS 工作表构建可供全量筛选/排序复用的轻量索引 */
export function buildIndexedSheet(worksheet: ExcelJS.Worksheet): IndexedSheet {
  const totalRows = worksheet.rowCount
  const totalColumns = worksheet.columnCount
  const rawScanLimit = worksheet.actualRowCount > 0
    ? Math.max(worksheet.actualRowCount, Math.min(totalRows, MAX_PREVIEW_ROWS))
    : totalRows
  const scanRowCount = Math.min(totalRows, Math.max(rawScanLimit, 0), MAX_FILTER_SCAN_ROWS)
  const scanTruncated = totalRows > MAX_FILTER_SCAN_ROWS
  const maxCols = Math.min(totalColumns, MAX_PREVIEW_COLS)

  const rows: IndexedCell[][] = []
  for (let rowNumber = 1; rowNumber <= scanRowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber)
    const cells: IndexedCell[] = []
    row.eachCell({includeEmpty: false}, (cell, columnNumber) => {
      if (columnNumber > maxCols) return
      const normalized = normalizeCellValue(cell.value)
      if (normalized.kind !== 'empty') {
        cells[columnNumber - 1] = normalized
      }
    })
    rows.push(cells)
  }

  const colSpansByRow = new Map<number, Array<[number, number]>>()
  const verticalMergeAnchors = new Map<number, Map<number, IndexedCell>>()
  const verticalMergeTopRow = new Map<number, Map<number, number>>()

  const merges = worksheet.model?.merges ?? []
  for (const mergeRef of merges) {
    const range = parseMergeRange(mergeRef)
    if (!range) continue
    const topIndex = range.top - 1
    const bottomIndex = Math.min(range.bottom - 1, rows.length - 1)
    const leftIndex = range.left
    const rightIndex = Math.min(range.right, maxCols - 1)
    if (topIndex < 0 || leftIndex < 0 || rightIndex < leftIndex || topIndex >= rows.length) continue

    const span = rightIndex - leftIndex + 1
    if (span > 1) {
      const list = colSpansByRow.get(topIndex) ?? []
      list.push([leftIndex, span])
      colSpansByRow.set(topIndex, list)
    }

    const anchorCell = rows[topIndex]?.[leftIndex] ?? EMPTY_CELL

    for (let rowIndex = topIndex; rowIndex <= bottomIndex; rowIndex += 1) {
      const targetRow = rows[rowIndex]
      if (!targetRow) continue
      for (let colIndex = leftIndex; colIndex <= rightIndex; colIndex += 1) {
        if (rowIndex === topIndex && colIndex === leftIndex) continue
        // 被合并覆盖的单元格原展示位置置空，避免重复显示
        targetRow[colIndex] = EMPTY_CELL

        // 纵向合并的子行（仅记录锚点首列，用于筛选/排序时向下逻辑填充）
        if (rowIndex > topIndex && colIndex === leftIndex && anchorCell.kind !== 'empty') {
          let anchorRowMap = verticalMergeAnchors.get(rowIndex)
          if (!anchorRowMap) {
            anchorRowMap = new Map<number, IndexedCell>()
            verticalMergeAnchors.set(rowIndex, anchorRowMap)
          }
          anchorRowMap.set(colIndex, anchorCell)

          let topRowMap = verticalMergeTopRow.get(rowIndex)
          if (!topRowMap) {
            topRowMap = new Map<number, number>()
            verticalMergeTopRow.set(rowIndex, topRowMap)
          }
          topRowMap.set(colIndex, topIndex)
        }
      }
    }
  }

  const autoFilterRow = extractAutoFilterHeaderRow(worksheet.autoFilter, rows.length)
  const detectedHeaderRowIndex = rows.length === 0
    ? null
    : autoFilterRow !== null
      ? autoFilterRow
      : 0
  const headerSource: 'autoFilter' | 'default' = autoFilterRow !== null ? 'autoFilter' : 'default'

  return {
    rows,
    totalRows,
    totalColumns,
    maxCols,
    scanTruncated,
    colSpansByRow,
    verticalMergeAnchors,
    verticalMergeTopRow,
    detectedHeaderRowIndex,
    headerSource,
  }
}

/** 按当前查询条件筛选、排序并返回视图数据（最多 MAX_PREVIEW_ROWS 行） */
export function queryIndexedSheet(
  sheet: IndexedSheet,
  query: ExcelSheetQueryState,
): ExcelSheetViewData {
  const headerRowIndex = resolveHeaderRowIndex(sheet, query.headerRowIndex)
  const dataStartRow = headerRowIndex === null ? 0 : headerRowIndex + 1
  const activeQuery = hasActiveQuery(query)

  const columns = buildColumnsMeta(sheet, headerRowIndex, dataStartRow)
  const headerColSpans = headerRowIndex !== null
    ? (sheet.colSpansByRow.get(headerRowIndex) ?? [])
    : []

  const compiledFilters = compileColumnFilters(query.columnFilters, columns)
  const searchNeedle = query.globalSearch.trim().toLowerCase()

  const matchedRowIndices: number[] = []
  let totalDataRows = 0

  // 表头上方的大标题行：仅在未触发任何筛选/排序时保留展示在数据区前
  const preHeaderIndices: number[] = []
  if (!activeQuery && headerRowIndex !== null && headerRowIndex > 0) {
    for (let rowIndex = 0; rowIndex < headerRowIndex; rowIndex += 1) {
      preHeaderIndices.push(rowIndex)
    }
  }

  for (let rowIndex = dataStartRow; rowIndex < sheet.rows.length; rowIndex += 1) {
    totalDataRows += 1
    if (matchesRow(sheet, rowIndex, searchNeedle, compiledFilters)) {
      matchedRowIndices.push(rowIndex)
    }
  }

  if (query.sort && query.sort.col >= 0 && query.sort.col < sheet.maxCols) {
    sortRowIndices(sheet, matchedRowIndices, query.sort)
  }

  const matchedRows = matchedRowIndices.length
  const combinedIndices = preHeaderIndices.length > 0
    ? [...preHeaderIndices, ...matchedRowIndices]
    : matchedRowIndices

  const resultTruncated = matchedRows > MAX_PREVIEW_ROWS
  const outputIndices = combinedIndices.slice(0, MAX_PREVIEW_ROWS)

  const rows: string[][] = []
  const rowNumbers: number[] = []
  const colSpans: Array<[number, number, number]> = []

  // 记录视图中每一行的原始行号，用于判断纵向合并子行是否需要补显锚点值
  let previousSourceRow = -2

  for (let viewRow = 0; viewRow < outputIndices.length; viewRow += 1) {
    const sourceRow = outputIndices[viewRow]!
    const sourceCells = sheet.rows[sourceRow] ?? []
    const anchorRowMap = sheet.verticalMergeAnchors.get(sourceRow)
    const topRowMap = sheet.verticalMergeTopRow.get(sourceRow)

    const outCells: string[] = []
    for (let col = 0; col < sheet.maxCols; col += 1) {
      const directCell = sourceCells[col]
      if (directCell && directCell.kind !== 'empty') {
        outCells[col] = directCell.text
        continue
      }
      // 筛选/排序后行序中断，若纵向合并子行被独立展示，回填锚点文本以便理解命中原因
      if (activeQuery && anchorRowMap && topRowMap) {
        const anchorCell = anchorRowMap.get(col)
        const topRow = topRowMap.get(col)
        if (anchorCell && topRow !== undefined && previousSourceRow !== sourceRow - 1) {
          outCells[col] = anchorCell.text
          continue
        }
      }
      outCells[col] = ''
    }

    rows.push(outCells)
    rowNumbers.push(sourceRow + 1)

    const rowSpans = sheet.colSpansByRow.get(sourceRow)
    if (rowSpans) {
      for (const [col, span] of rowSpans) {
        colSpans.push([viewRow, col, span])
      }
    }

    previousSourceRow = sourceRow
  }

  return {
    columns,
    headerRowIndex,
    detectedHeaderRowIndex: sheet.detectedHeaderRowIndex,
    headerSource: sheet.headerSource,
    rows,
    rowNumbers,
    colSpans,
    headerColSpans,
    maxCols: sheet.maxCols,
    totalRows: sheet.totalRows,
    totalColumns: sheet.totalColumns,
    totalDataRows,
    scanTruncated: sheet.scanTruncated,
    matchedRows,
    resultTruncated,
  }
}

/**
 * 计算指定列的去重候选值（级联语义：自动应用除目标列外的其他筛选条件）
 */
export function getIndexedSheetDistinctValues(
  sheet: IndexedSheet,
  targetCol: number,
  query: ExcelSheetQueryState,
  keyword: string,
): ExcelDistinctValuesResult {
  const headerRowIndex = resolveHeaderRowIndex(sheet, query.headerRowIndex)
  const dataStartRow = headerRowIndex === null ? 0 : headerRowIndex + 1
  const columns = buildColumnsMeta(sheet, headerRowIndex, dataStartRow)

  const otherFilters: Record<number, ColumnFilterRule> = {}
  for (const [colKey, rule] of Object.entries(query.columnFilters)) {
    const colIndex = Number(colKey)
    if (colIndex !== targetCol) {
      otherFilters[colIndex] = rule
    }
  }
  const compiledFilters = compileColumnFilters(otherFilters, columns)
  const searchNeedle = query.globalSearch.trim().toLowerCase()
  const keywordNeedle = keyword.trim().toLowerCase()

  let emptyCount = 0
  const counts = new Map<string, {count: number; numVal?: number}>()

  for (let rowIndex = dataStartRow; rowIndex < sheet.rows.length; rowIndex += 1) {
    if (!matchesRow(sheet, rowIndex, searchNeedle, compiledFilters)) continue
    const cell = getEffectiveCell(sheet, rowIndex, targetCol)
    if (cell.kind === 'empty' || cell.text === '') {
      emptyCount += 1
      continue
    }
    if (keywordNeedle && !cell.text.toLowerCase().includes(keywordNeedle)) continue
    const existing = counts.get(cell.text)
    if (existing) {
      existing.count += 1
    } else {
      counts.set(cell.text, {count: 1, numVal: cell.numVal})
    }
  }

  const colType = columns[targetCol]?.inferredType ?? 'text'
  const sortedEntries = Array.from(counts.entries()).sort(([textA, metaA], [textB, metaB]) => {
    if (
      (colType === 'number' || colType === 'date') &&
      metaA.numVal !== undefined &&
      metaB.numVal !== undefined &&
      metaA.numVal !== metaB.numVal
    ) {
      return metaA.numVal - metaB.numVal
    }
    return textA.localeCompare(textB, undefined, {numeric: true, sensitivity: 'base'})
  })

  const totalDistinct = sortedEntries.length
  const truncated = totalDistinct > MAX_DISTINCT_VALUES
  const items: ExcelDistinctValueItem[] = sortedEntries
    .slice(0, MAX_DISTINCT_VALUES)
    .map(([value, meta]) => ({value, count: meta.count}))

  return {
    col: targetCol,
    items,
    emptyCount,
    totalDistinct,
    truncated,
  }
}

function resolveHeaderRowIndex(
  sheet: IndexedSheet,
  setting: ExcelSheetQueryState['headerRowIndex'],
): number | null {
  if (sheet.rows.length === 0) return null
  if (setting === 'auto') return sheet.detectedHeaderRowIndex
  if (setting === null) return null
  if (setting < 0 || setting >= sheet.rows.length) return 0
  return setting
}

function buildColumnsMeta(
  sheet: IndexedSheet,
  headerRowIndex: number | null,
  dataStartRow: number,
): ExcelColumnMeta[] {
  const headerCells = headerRowIndex !== null ? (sheet.rows[headerRowIndex] ?? []) : []
  const columns: ExcelColumnMeta[] = []
  for (let col = 0; col < sheet.maxCols; col += 1) {
    const headerText = headerCells[col]?.text.trim() ?? ''
    columns.push({
      col,
      label: columnLabel(col),
      headerText,
      inferredType: inferColumnType(sheet, col, dataStartRow),
    })
  }
  return columns
}

function inferColumnType(
  sheet: IndexedSheet,
  col: number,
  dataStartRow: number,
): ExcelColumnType {
  let sampled = 0
  let numberCount = 0
  let dateCount = 0
  let booleanCount = 0

  for (let rowIndex = dataStartRow; rowIndex < sheet.rows.length && sampled < TYPE_SAMPLE_LIMIT; rowIndex += 1) {
    const cell = getEffectiveCell(sheet, rowIndex, col)
    if (cell.kind === 'empty') continue
    sampled += 1
    if (cell.kind === 'number') numberCount += 1
    else if (cell.kind === 'date') dateCount += 1
    else if (cell.kind === 'boolean') booleanCount += 1
  }

  if (sampled === 0) return 'text'
  const threshold = sampled * 0.8
  if (numberCount >= threshold) return 'number'
  if (dateCount >= threshold) return 'date'
  if (booleanCount >= threshold) return 'boolean'
  return 'text'
}

/** 获取参与筛选/排序的有效单元格（纵向合并覆盖区域自动取锚点值） */
function getEffectiveCell(sheet: IndexedSheet, rowIndex: number, col: number): IndexedCell {
  const direct = sheet.rows[rowIndex]?.[col]
  if (direct && direct.kind !== 'empty') return direct
  const anchor = sheet.verticalMergeAnchors.get(rowIndex)?.get(col)
  return anchor ?? EMPTY_CELL
}

interface CompiledColumnFilter {
  col: number
  colType: ExcelColumnType
  rule: ColumnFilterRule
  valueSet?: Set<string>
  numA?: number
  numB?: number
  needleLower?: string
}

function compileColumnFilters(
  filters: Record<number, ColumnFilterRule>,
  columns: ExcelColumnMeta[],
): CompiledColumnFilter[] {
  const compiled: CompiledColumnFilter[] = []
  for (const [colKey, rule] of Object.entries(filters)) {
    const col = Number(colKey)
    if (!Number.isInteger(col) || col < 0 || col >= columns.length) continue
    const colType = columns[col]?.inferredType ?? 'text'

    if (rule.mode === 'values') {
      compiled.push({
        col,
        colType,
        rule,
        valueSet: new Set(rule.values),
      })
      continue
    }

    const entry: CompiledColumnFilter = {col, colType, rule}
    if (colType === 'number') {
      entry.numA = parseFiniteNumber(rule.value)
      entry.numB = parseFiniteNumber(rule.valueTo)
    } else if (colType === 'date') {
      entry.numA = parseDateInputToUtcDay(rule.value)
      entry.numB = parseDateInputToUtcDay(rule.valueTo)
    } else {
      entry.needleLower = (rule.value ?? '').toLowerCase()
    }
    compiled.push(entry)
  }
  return compiled
}

function matchesRow(
  sheet: IndexedSheet,
  rowIndex: number,
  searchNeedle: string,
  compiledFilters: CompiledColumnFilter[],
): boolean {
  for (const filter of compiledFilters) {
    const cell = getEffectiveCell(sheet, rowIndex, filter.col)
    if (!matchesColumnFilter(cell, filter)) return false
  }

  if (searchNeedle.length > 0) {
    let hit = false
    for (let col = 0; col < sheet.maxCols; col += 1) {
      const cell = getEffectiveCell(sheet, rowIndex, col)
      if (cell.kind !== 'empty' && cell.text.toLowerCase().includes(searchNeedle)) {
        hit = true
        break
      }
    }
    if (!hit) return false
  }

  return true
}

function matchesColumnFilter(cell: IndexedCell, filter: CompiledColumnFilter): boolean {
  if (filter.rule.mode === 'values') {
    return matchesValuesFilter(cell, filter.rule, filter.valueSet)
  }
  return matchesConditionFilter(cell, filter)
}

function matchesValuesFilter(
  cell: IndexedCell,
  rule: ColumnValuesFilter,
  valueSet: Set<string> | undefined,
): boolean {
  const isEmpty = cell.kind === 'empty' || cell.text === ''
  if (isEmpty) return rule.includeEmpty
  const inSet = valueSet?.has(cell.text) ?? false
  return rule.selectionMode === 'include' ? inSet : !inSet
}

function matchesConditionFilter(cell: IndexedCell, filter: CompiledColumnFilter): boolean {
  const rule = filter.rule as ColumnConditionFilter
  const isEmpty = cell.kind === 'empty' || cell.text === ''

  if (rule.operator === 'isEmpty') return isEmpty
  if (rule.operator === 'isNotEmpty') return !isEmpty
  if (isEmpty) return false

  if (rule.operator === 'isTrue') {
    return cell.kind === 'boolean' ? cell.numVal === 1 : cell.text.toUpperCase() === 'TRUE'
  }
  if (rule.operator === 'isFalse') {
    return cell.kind === 'boolean' ? cell.numVal === 0 : cell.text.toUpperCase() === 'FALSE'
  }

  if (filter.colType === 'number') {
    const cellNum = cell.numVal ?? parseFiniteNumber(cell.text)
    if (cellNum === undefined || filter.numA === undefined) return false
    switch (rule.operator) {
      case 'eq':
        return cellNum === filter.numA
      case 'neq':
        return cellNum !== filter.numA
      case 'gt':
        return cellNum > filter.numA
      case 'gte':
        return cellNum >= filter.numA
      case 'lt':
        return cellNum < filter.numA
      case 'lte':
        return cellNum <= filter.numA
      case 'between':
        if (filter.numB === undefined) return false
        return cellNum >= Math.min(filter.numA, filter.numB) && cellNum <= Math.max(filter.numA, filter.numB)
      default:
        return true
    }
  }

  if (filter.colType === 'date') {
    const cellDay = cell.kind === 'date' && cell.numVal !== undefined
      ? toUtcDayStart(cell.numVal)
      : parseDateInputToUtcDay(cell.text)
    if (cellDay === undefined || filter.numA === undefined) return false
    switch (rule.operator) {
      case 'on':
        return cellDay === filter.numA
      case 'before':
        return cellDay < filter.numA
      case 'after':
        return cellDay > filter.numA
      case 'between':
        if (filter.numB === undefined) return false
        return cellDay >= Math.min(filter.numA, filter.numB) && cellDay <= Math.max(filter.numA, filter.numB)
      default:
        return true
    }
  }

  const textLower = cell.text.toLowerCase()
  const needle = filter.needleLower ?? ''
  switch (rule.operator) {
    case 'contains':
      return textLower.includes(needle)
    case 'notContains':
      return !textLower.includes(needle)
    case 'equals':
      return textLower === needle
    case 'notEquals':
      return textLower !== needle
    case 'startsWith':
      return textLower.startsWith(needle)
    case 'endsWith':
      return textLower.endsWith(needle)
    default:
      return true
  }
}

function sortRowIndices(
  sheet: IndexedSheet,
  indices: number[],
  sort: ExcelSortState,
): void {
  const dir = sort.direction === 'asc' ? 1 : -1
  indices.sort((rowA, rowB) => {
    const cellA = getEffectiveCell(sheet, rowA, sort.col)
    const cellB = getEffectiveCell(sheet, rowB, sort.col)
    const emptyA = cellA.kind === 'empty' || cellA.text === ''
    const emptyB = cellB.kind === 'empty' || cellB.text === ''
    // 无论升序或降序，空值始终置底
    if (emptyA && emptyB) return rowA - rowB
    if (emptyA) return 1
    if (emptyB) return -1

    if (cellA.numVal !== undefined && cellB.numVal !== undefined && cellA.numVal !== cellB.numVal) {
      return (cellA.numVal - cellB.numVal) * dir
    }

    const cmp = cellA.text.localeCompare(cellB.text, undefined, {numeric: true, sensitivity: 'base'})
    return cmp !== 0 ? cmp * dir : rowA - rowB
  })
}

/** 规范化 ExcelJS 单元格值为展示文本 + 原始可比较类型 */
export function normalizeCellValue(value: ExcelJS.CellValue): IndexedCell {
  if (value === null || value === undefined) return EMPTY_CELL
  if (typeof value === 'string') {
    return value.length === 0 ? EMPTY_CELL : {kind: 'string', text: value}
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return {kind: 'string', text: String(value)}
    return {kind: 'number', text: String(value), numVal: value}
  }
  if (typeof value === 'boolean') {
    return {kind: 'boolean', text: value ? 'TRUE' : 'FALSE', numVal: value ? 1 : 0}
  }
  if (value instanceof Date) {
    const time = value.getTime()
    if (Number.isNaN(time)) return EMPTY_CELL
    return {kind: 'date', text: formatUtcDate(value), numVal: time}
  }
  if (typeof value === 'object') {
    // Error value
    if ('error' in value && typeof (value as {error: unknown}).error === 'string') {
      return {kind: 'string', text: (value as {error: string}).error}
    }
    // Hyperlink
    if ('text' in value && typeof (value as {text: unknown}).text === 'string') {
      const text = (value as {text: string}).text
      return text.length === 0 ? EMPTY_CELL : {kind: 'string', text}
    }
    // RichText
    if ('richText' in value && Array.isArray((value as {richText: unknown[]}).richText)) {
      const text = (value as {richText: Array<{text: string}>}).richText
        .map((segment) => segment.text)
        .join('')
      return text.length === 0 ? EMPTY_CELL : {kind: 'string', text}
    }
    // Formula result（递归保留结果原始类型）
    if ('result' in value) {
      const result = (value as {result: ExcelJS.CellValue}).result
      return normalizeCellValue(result)
    }
  }
  const fallback = String(value)
  return fallback.length === 0 ? EMPTY_CELL : {kind: 'string', text: fallback}
}

/** 按 UTC 确定性格式化 Excel 日期，避免受宿主本地时区与 locale 影响 */
function formatUtcDate(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  const hours = date.getUTCHours()
  const minutes = date.getUTCMinutes()
  const seconds = date.getUTCSeconds()
  if (hours === 0 && minutes === 0 && seconds === 0) {
    return `${year}-${month}-${day}`
  }
  const hh = String(hours).padStart(2, '0')
  const mm = String(minutes).padStart(2, '0')
  const ss = String(seconds).padStart(2, '0')
  return `${year}-${month}-${day} ${hh}:${mm}:${ss}`
}

function toUtcDayStart(timestamp: number): number {
  const date = new Date(timestamp)
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

function parseDateInputToUtcDay(raw: string | undefined): number | undefined {
  if (!raw) return undefined
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw.trim())
  if (!match) return undefined
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!Number.isInteger(year) || month < 1 || month > 12 || day < 1 || day > 31) return undefined
  return Date.UTC(year, month - 1, day)
}

function parseFiniteNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (trimmed.length === 0) return undefined
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : undefined
}

/** 解析工作表原生 autoFilter，返回 0 基表头行索引 */
function extractAutoFilterHeaderRow(
  autoFilter: ExcelJS.AutoFilter | undefined,
  rowCount: number,
): number | null {
  if (!autoFilter || rowCount <= 0) return null

  let startRow1Based: number | null = null
  if (typeof autoFilter === 'string') {
    const range = parseMergeRange(autoFilter)
    if (range) startRow1Based = range.top
  } else if (typeof autoFilter === 'object' && autoFilter.from) {
    if (typeof autoFilter.from === 'string') {
      const cell = parseCellRef(autoFilter.from)
      if (cell) startRow1Based = cell.row
    } else if (typeof autoFilter.from === 'object' && typeof autoFilter.from.row === 'number') {
      startRow1Based = autoFilter.from.row
    }
  }

  if (startRow1Based === null || startRow1Based < 1) return null
  const index = startRow1Based - 1
  return index < rowCount ? index : null
}

function parseCellRef(ref: string): {row: number; col: number} | null {
  const match = /^\$?([A-Z]+)\$?(\d+)$/.exec(ref.trim().toUpperCase())
  if (!match || !match[1] || !match[2]) return null
  return {row: Number(match[2]), col: letterToIndex(match[1])}
}

/** 解析 ExcelJS 区域字符串（如 "A1:B2" 或 "$A$1:$B$2"）为行列范围 */
export function parseMergeRange(ref: string): {top: number; left: number; bottom: number; right: number} | null {
  const match = /^\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/.exec(ref.trim().toUpperCase())
  if (!match) return null
  const [, startCol, startRow, endCol, endRow] = match
  if (!startCol || !startRow || !endCol || !endRow) return null
  return {
    top: Number(startRow),
    left: letterToIndex(startCol),
    bottom: Number(endRow),
    right: letterToIndex(endCol),
  }
}

/** 列字母转 0 基索引（A -> 0, Z -> 25, AA -> 26） */
function letterToIndex(letters: string): number {
  let index = 0
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64)
  }
  return index - 1
}
