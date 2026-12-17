import {
  describeWorkbook,
  indexSheetData,
  loadExcelWorkbook,
  querySheetDistinctValues,
  querySheetView,
  type IndexedSheet,
  type LoadedWorkbook,
} from "./excel-sheet-data"
import type {ExcelWorkerRequest, ExcelWorkerResponse} from "./excel-workbook-protocol"

/**
 * @file Excel 解析与全量筛选 Worker
 *
 * exceljs 解析大工作簿及全量扫描筛选属于耗时同步任务，放在主线程会冻结 UI；
 * 这里承担全部解析、索引缓存与筛选计算，主线程只负责展示截断后的视图。
 */

/** worker 作用域的最小接口：避免 DOM 与 webworker 两套 lib 的类型冲突 */
interface WorkerScope {
  onmessage: ((event: MessageEvent<ExcelWorkerRequest>) => void) | null
  postMessage(message: ExcelWorkerResponse): void
}

/** 缓存的工作表索引数量上限：多表大文件时限制内存增长 */
const SHEET_CACHE_LIMIT = 2

const scope = self as unknown as WorkerScope
let workbook: LoadedWorkbook | undefined
const sheetIndexCache = new Map<number, IndexedSheet>()

function reply(response: ExcelWorkerResponse): void {
  scope.postMessage(response)
}

function getOrBuildSheetIndex(sheetIndex: number): IndexedSheet {
  if (!workbook) throw new Error('工作簿尚未加载')
  const cached = sheetIndexCache.get(sheetIndex)
  if (cached) {
    // 刷新 LRU 顺序
    sheetIndexCache.delete(sheetIndex)
    sheetIndexCache.set(sheetIndex, cached)
    return cached
  }
  const indexed = indexSheetData(workbook, sheetIndex)
  if (sheetIndexCache.size >= SHEET_CACHE_LIMIT) {
    const oldestKey = sheetIndexCache.keys().next().value
    if (oldestKey !== undefined) sheetIndexCache.delete(oldestKey)
  }
  sheetIndexCache.set(sheetIndex, indexed)
  return indexed
}

scope.onmessage = (event) => {
  const request = event.data
  void (async () => {
    try {
      if (request.type === 'open') {
        workbook = await loadExcelWorkbook(request.buffer)
        sheetIndexCache.clear()
        reply({id: request.id, ok: true, result: {kind: 'open', sheets: describeWorkbook(workbook)}})
        return
      }

      if (request.type === 'query') {
        const indexed = getOrBuildSheetIndex(request.sheetIndex)
        const data = querySheetView(indexed, request.query)
        reply({id: request.id, ok: true, result: {kind: 'query', data}})
        return
      }

      if (request.type === 'distinct') {
        const indexed = getOrBuildSheetIndex(request.sheetIndex)
        const data = querySheetDistinctValues(indexed, request.col, request.query, request.keyword)
        reply({id: request.id, ok: true, result: {kind: 'distinct', data}})
      }
    } catch (caughtError: unknown) {
      reply({
        id: request.id,
        ok: false,
        error: caughtError instanceof Error ? caughtError.message : String(caughtError),
      })
    }
  })()
}
