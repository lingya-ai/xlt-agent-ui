import ExcelJS from 'exceljs'
import {
  buildIndexedSheet,
  getIndexedSheetDistinctValues,
  queryIndexedSheet,
  type IndexedSheet,
} from "./excel-filter-engine"
import type {
  ExcelDistinctValuesResult,
  ExcelSheetQueryState,
  ExcelSheetViewData,
} from "./excel-filter-types"

/**
 * @file Excel 解析核心
 *
 * 这里只做纯计算，不接触 DOM，因此同一份逻辑既能在 Web Worker 里跑，
 * 也能在 Worker 不可用时由主线程兜底调用。
 */

/** 已解析的工作簿句柄 */
export type LoadedWorkbook = ExcelJS.Workbook

export type {IndexedSheet}

/** 工作表元信息（不包含单元格内容） */
export interface ExcelSheetMeta {
  name: string
  /** 工作表原始行数 */
  rowCount: number
  /** 工作表原始列数 */
  columnCount: number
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

/** 为指定工作表构建可供全量筛选/排序复用的轻量索引 */
export function indexSheetData(workbook: LoadedWorkbook, sheetIndex: number): IndexedSheet {
  const worksheet = workbook.worksheets[sheetIndex]
  if (!worksheet) throw new Error(`工作表不存在: ${String(sheetIndex)}`)
  return buildIndexedSheet(worksheet)
}

/** 对工作表索引执行筛选、排序并截断输出视图数据 */
export function querySheetView(
  indexed: IndexedSheet,
  query: ExcelSheetQueryState,
): ExcelSheetViewData {
  return queryIndexedSheet(indexed, query)
}

/** 对工作表索引执行某列的级联去重候选值统计 */
export function querySheetDistinctValues(
  indexed: IndexedSheet,
  col: number,
  query: ExcelSheetQueryState,
  keyword: string,
): ExcelDistinctValuesResult {
  return getIndexedSheetDistinctValues(indexed, col, query, keyword)
}
