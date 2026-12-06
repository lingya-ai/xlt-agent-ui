import ExcelJS from 'exceljs'
import {MAX_PREVIEW_COLS, MAX_PREVIEW_ROWS} from "./excel-preview-limits"

/**
 * @file Excel 解析核心
 *
 * 这里只做纯计算，不接触 DOM，因此同一份逻辑既能在 Web Worker 里跑，
 * 也能在 Worker 不可用时由主线程兜底调用。
 */

/** 已解析的工作簿句柄 */
export type LoadedWorkbook = ExcelJS.Workbook

/** 工作表元信息（不包含单元格内容） */
export interface ExcelSheetMeta {
  name: string
  /** 工作表原始行数 */
  rowCount: number
  /** 工作表原始列数 */
  columnCount: number
}

/** 截断后的工作表内容 */
export interface ExcelSheetData {
  /**
   * 单元格文本，按行存放；被合并区域覆盖的单元格已置空，
   * 越界或稀疏位置为 undefined。
   */
  rows: string[][]
  /** 合并单元格锚点：[行索引(0 基), 列索引(0 基), 跨列数] */
  colSpans: Array<[number, number, number]>
  /** 实际解析出的列数（已按上限截断） */
  maxCols: number
  /** 工作表原始行数 */
  totalRows: number
  /** 工作表原始列数 */
  totalColumns: number
}

/** 解析工作簿（zip 解压 + XML 解析），耗时与内存主要集中在这里 */
export async function loadExcelWorkbook(buffer: ArrayBuffer): Promise<LoadedWorkbook> {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(buffer)
  return workbook
}

/** 读取工作表名称与原始行列数 */
export function describeWorkbook(workbook: LoadedWorkbook): ExcelSheetMeta[] {
  return workbook.worksheets.map((sheet) => ({
    name: sheet.name,
    rowCount: sheet.rowCount,
    columnCount: sheet.columnCount,
  }))
}

/** 按预览上限读取单个工作表 */
export function readSheetData(workbook: LoadedWorkbook, sheetIndex: number): ExcelSheetData {
  const worksheet = workbook.worksheets[sheetIndex]
  if (!worksheet) throw new Error(`工作表不存在: ${String(sheetIndex)}`)

  const totalRows = worksheet.rowCount
  const totalColumns = worksheet.columnCount
  const rowCount = Math.min(totalRows, MAX_PREVIEW_ROWS)
  const maxCols = Math.min(totalColumns, MAX_PREVIEW_COLS)

  const rows: string[][] = []
  for (let rowNumber = 1; rowNumber <= rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber)
    const cells: string[] = []
    row.eachCell({includeEmpty: true}, (cell, columnNumber) => {
      if (columnNumber > maxCols) return
      cells[columnNumber - 1] = formatCellValue(cell)
    })
    rows.push(cells)
  }

  // ExcelJS model.merges 是 "A1:B2" 格式的字符串数组，left/right 为 0 基索引
  const colSpans: Array<[number, number, number]> = []
  const merges = worksheet.model?.merges ?? []
  for (const mergeRef of merges) {
    const range = parseMergeRange(mergeRef)
    if (!range) continue
    const topIndex = range.top - 1
    const bottomIndex = Math.min(range.bottom, rowCount) - 1
    const leftIndex = range.left
    const rightIndex = Math.min(range.right, maxCols - 1)
    if (topIndex < 0 || leftIndex < 0 || rightIndex < leftIndex || topIndex >= rows.length) continue

    colSpans.push([topIndex, leftIndex, rightIndex - leftIndex + 1])
    for (let rowIndex = topIndex; rowIndex <= bottomIndex; rowIndex += 1) {
      const targetRow = rows[rowIndex]
      if (!targetRow) continue
      for (let column = leftIndex; column <= rightIndex; column += 1) {
        if (rowIndex === topIndex && column === leftIndex) continue
        targetRow[column] = ''
      }
    }
  }

  return {rows, colSpans, maxCols, totalRows, totalColumns}
}

function formatCellValue(cell: ExcelJS.Cell): string {
  const value = cell.value
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (value instanceof Date) return value.toLocaleString()
  if (typeof value === 'object') {
    // Hyperlink
    if ('text' in value && typeof (value as { text: unknown }).text === 'string') {
      return (value as { text: string }).text
    }
    // RichText
    if ('richText' in value && Array.isArray((value as { richText: unknown[] }).richText)) {
      return (value as { richText: { text: string }[] }).richText
        .map((r) => r.text)
        .join('')
    }
    // Formula result
    if ('result' in value) {
      const result = (value as { result: unknown }).result
      return result === null || result === undefined ? '' : String(result)
    }
  }
  return String(value)
}

/**
 * 解析 ExcelJS 合并区域字符串（如 "A1:B2"）为行列范围
 * @returns 行列范围；解析失败返回 null
 */
function parseMergeRange(ref: string): { top: number; left: number; bottom: number; right: number } | null {
  const match = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(ref.trim().toUpperCase())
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

/**
 * 列字母转 0 基索引（A -> 0, Z -> 25, AA -> 26）
 */
function letterToIndex(letters: string): number {
  let index = 0
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64)
  }
  return index - 1
}
