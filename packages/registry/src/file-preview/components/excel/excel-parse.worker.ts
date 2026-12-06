import {
  describeWorkbook,
  loadExcelWorkbook,
  readSheetData,
  type ExcelSheetData,
  type LoadedWorkbook,
} from "./excel-sheet-data"
import type {ExcelWorkerRequest, ExcelWorkerResponse} from "./excel-workbook-protocol"

/**
 * @file Excel 解析 Worker
 *
 * exceljs 解析大工作簿是单次同步长任务，放在主线程会把 UI 冻住十几秒；
 * 这里承担全部解析工作，主线程只负责渲染。
 */

/** worker 作用域的最小接口：避免 DOM 与 webworker 两套 lib 的类型冲突 */
interface WorkerScope {
  onmessage: ((event: MessageEvent<ExcelWorkerRequest>) => void) | null
  postMessage(message: ExcelWorkerResponse): void
}

/** 缓存的工作表数量上限：多表大文件时限制内存增长 */
const SHEET_CACHE_LIMIT = 2

const scope = self as unknown as WorkerScope
let workbook: LoadedWorkbook | undefined
const sheetCache = new Map<number, ExcelSheetData>()

function reply(response: ExcelWorkerResponse): void {
  scope.postMessage(response)
}

scope.onmessage = (event) => {
  const request = event.data
  void (async () => {
    try {
      if (request.type === 'open') {
        workbook = await loadExcelWorkbook(request.buffer)
        sheetCache.clear()
        reply({id: request.id, ok: true, result: {kind: 'open', sheets: describeWorkbook(workbook)}})
        return
      }

      if (!workbook) throw new Error('工作簿尚未加载')
      const cached = sheetCache.get(request.sheetIndex)
      if (cached) {
        reply({id: request.id, ok: true, result: {kind: 'sheet', data: cached}})
        return
      }

      const data = readSheetData(workbook, request.sheetIndex)
      if (sheetCache.size >= SHEET_CACHE_LIMIT) sheetCache.clear()
      sheetCache.set(request.sheetIndex, data)
      reply({id: request.id, ok: true, result: {kind: 'sheet', data}})
    } catch (caughtError: unknown) {
      reply({
        id: request.id,
        ok: false,
        error: caughtError instanceof Error ? caughtError.message : String(caughtError),
      })
    }
  })()
}
