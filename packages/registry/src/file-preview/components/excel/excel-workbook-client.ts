import type {
  ExcelDistinctValuesResult,
  ExcelSheetQueryState,
  ExcelSheetViewData,
} from "./excel-filter-types"
import type {ExcelSheetMeta, IndexedSheet} from "./excel-sheet-data"
import type {
  ExcelWorkerRequest,
  ExcelWorkerRequestPayload,
  ExcelWorkerResponse,
} from "./excel-workbook-protocol"

/**
 * @file Excel 解析与筛选客户端
 *
 * 默认把解析、索引与全量筛选丢给 Web Worker，主线程只接收截断后的视图数据；
 * Worker 不可用（受限沙箱、CSP、构建未产出）时自动退回主线程动态加载实现。
 */

export interface ExcelWorkbookClient {
  /** 解析工作簿并返回工作表元信息 */
  open(buffer: ArrayBuffer): Promise<ExcelSheetMeta[]>
  /** 在指定工作表上执行筛选/排序并返回视图数据（最多 MAX_PREVIEW_ROWS 行） */
  querySheet(sheetIndex: number, query: ExcelSheetQueryState): Promise<ExcelSheetViewData>
  /** 获取指定列的级联去重候选值 */
  getDistinctValues(
    sheetIndex: number,
    col: number,
    query: ExcelSheetQueryState,
    keyword: string,
  ): Promise<ExcelDistinctValuesResult>
  /** 释放 worker 与已解析的工作簿 */
  dispose(): void
}

interface PendingRequest {
  resolve: (response: ExcelWorkerResponse) => void
  reject: (error: Error) => void
}

/** 单个请求的最长等待时间：worker 异常时避免永久挂起 */
const REQUEST_TIMEOUT_MS = 120000
/** 降级模式下同样限制缓存的工作表索引数量 */
const FALLBACK_CACHE_LIMIT = 2

/** 主线程兜底实现：exceljs 走动态导入，不进主包 */
class FallbackExcelWorkbookClient implements ExcelWorkbookClient {
  private modulePromise: Promise<typeof import("./excel-sheet-data")> | undefined
  private workbook: import("./excel-sheet-data").LoadedWorkbook | undefined
  private buffer: ArrayBuffer | undefined
  private readonly sheetIndexCache = new Map<number, IndexedSheet>()

  async open(buffer: ArrayBuffer): Promise<ExcelSheetMeta[]> {
    const mod = await this.loadModule()
    if (this.workbook && this.buffer === buffer) return mod.describeWorkbook(this.workbook)
    this.buffer = buffer
    this.sheetIndexCache.clear()
    this.workbook = await mod.loadExcelWorkbook(buffer)
    return mod.describeWorkbook(this.workbook)
  }

  async querySheet(sheetIndex: number, query: ExcelSheetQueryState): Promise<ExcelSheetViewData> {
    const mod = await this.loadModule()
    const indexed = this.getOrBuildIndex(mod, sheetIndex)
    return mod.querySheetView(indexed, query)
  }

  async getDistinctValues(
    sheetIndex: number,
    col: number,
    query: ExcelSheetQueryState,
    keyword: string,
  ): Promise<ExcelDistinctValuesResult> {
    const mod = await this.loadModule()
    const indexed = this.getOrBuildIndex(mod, sheetIndex)
    return mod.querySheetDistinctValues(indexed, col, query, keyword)
  }

  dispose(): void {
    this.workbook = undefined
    this.modulePromise = undefined
    this.buffer = undefined
    this.sheetIndexCache.clear()
  }

  private getOrBuildIndex(
    mod: typeof import("./excel-sheet-data"),
    sheetIndex: number,
  ): IndexedSheet {
    if (!this.workbook) throw new Error('工作簿尚未加载')
    const cached = this.sheetIndexCache.get(sheetIndex)
    if (cached) {
      this.sheetIndexCache.delete(sheetIndex)
      this.sheetIndexCache.set(sheetIndex, cached)
      return cached
    }
    const indexed = mod.indexSheetData(this.workbook, sheetIndex)
    if (this.sheetIndexCache.size >= FALLBACK_CACHE_LIMIT) {
      const oldestKey = this.sheetIndexCache.keys().next().value
      if (oldestKey !== undefined) this.sheetIndexCache.delete(oldestKey)
    }
    this.sheetIndexCache.set(sheetIndex, indexed)
    return indexed
  }

  private loadModule(): Promise<typeof import("./excel-sheet-data")> {
    this.modulePromise ??= import("./excel-sheet-data")
    return this.modulePromise
  }
}

/** Worker 实现 */
class WorkerExcelWorkbookClient implements ExcelWorkbookClient {
  private worker: Worker | undefined
  private readonly pending = new Map<number, PendingRequest>()
  private nextRequestId = 1
  private buffer: ArrayBuffer | undefined
  private fallback: FallbackExcelWorkbookClient | undefined

  constructor() {
    if (typeof Worker === 'undefined') throw new Error('当前环境不支持 Web Worker')
    // Turbopack 会把 worker 入口编译成经典 worker（内部用 importScripts 串联 chunk），
    // 因此不要传 `type: 'module'`，否则浏览器会按模块 worker 解析并拒绝 importScripts。
    this.worker = new Worker(new URL('./excel-parse.worker.ts', import.meta.url))
    this.worker.onmessage = (event: MessageEvent<ExcelWorkerResponse>) => {
      const response = event.data
      const request = this.pending.get(response.id)
      if (!request) return
      this.pending.delete(response.id)
      request.resolve(response)
    }
    this.worker.onerror = (event: ErrorEvent) => {
      this.rejectAll(new Error(`Excel 解析 Worker 异常: ${event.message}`))
    }
    this.worker.onmessageerror = () => {
      this.rejectAll(new Error('Excel 解析 Worker 消息无法反序列化'))
    }
  }

  async open(buffer: ArrayBuffer): Promise<ExcelSheetMeta[]> {
    this.buffer = buffer
    if (this.fallback) return this.fallback.open(buffer)
    try {
      const response = await this.request({type: 'open', buffer})
      if (!response.ok) throw new Error(response.error)
      if (response.result.kind !== 'open') throw new Error('Excel 解析 Worker 返回了非预期的响应')
      return response.result.sheets
    } catch (caughtError: unknown) {
      return this.getFallback(caughtError).open(buffer)
    }
  }

  async querySheet(sheetIndex: number, query: ExcelSheetQueryState): Promise<ExcelSheetViewData> {
    if (this.fallback) return this.fallback.querySheet(sheetIndex, query)
    try {
      const response = await this.request({type: 'query', sheetIndex, query})
      if (!response.ok) throw new Error(response.error)
      if (response.result.kind !== 'query') throw new Error('Excel 解析 Worker 返回了非预期的响应')
      return response.result.data
    } catch (caughtError: unknown) {
      const fallback = this.getFallback(caughtError)
      if (!this.buffer) throw new Error('缺少可回放的工作簿内容')
      await fallback.open(this.buffer)
      return fallback.querySheet(sheetIndex, query)
    }
  }

  async getDistinctValues(
    sheetIndex: number,
    col: number,
    query: ExcelSheetQueryState,
    keyword: string,
  ): Promise<ExcelDistinctValuesResult> {
    if (this.fallback) return this.fallback.getDistinctValues(sheetIndex, col, query, keyword)
    try {
      const response = await this.request({type: 'distinct', sheetIndex, col, query, keyword})
      if (!response.ok) throw new Error(response.error)
      if (response.result.kind !== 'distinct') throw new Error('Excel 解析 Worker 返回了非预期的响应')
      return response.result.data
    } catch (caughtError: unknown) {
      const fallback = this.getFallback(caughtError)
      if (!this.buffer) throw new Error('缺少可回放的工作簿内容')
      await fallback.open(this.buffer)
      return fallback.getDistinctValues(sheetIndex, col, query, keyword)
    }
  }

  dispose(): void {
    this.rejectAll(new Error('Excel 解析 Worker 已释放'))
    this.worker?.terminate()
    this.worker = undefined
    this.fallback?.dispose()
    this.fallback = undefined
    this.buffer = undefined
  }

  /** 首次失败后降级到主线程实现，并复用同一次打开的工作簿内容 */
  private getFallback(caughtError: unknown): FallbackExcelWorkbookClient {
    console.warn('[ExcelPreview] Web Worker 解析不可用，已回退主线程', caughtError)
    this.rejectAll(new Error('Excel 解析 Worker 已降级'))
    this.worker?.terminate()
    this.worker = undefined
    this.fallback ??= new FallbackExcelWorkbookClient()
    return this.fallback
  }

  private request(payload: ExcelWorkerRequestPayload): Promise<ExcelWorkerResponse> {
    const worker = this.worker
    if (!worker) return Promise.reject(new Error('Excel 解析 Worker 未就绪'))
    const id = this.nextRequestId++
    const message: ExcelWorkerRequest = {...payload, id}

    return new Promise<ExcelWorkerResponse>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id)
        reject(new Error('Excel 解析超时'))
      }, REQUEST_TIMEOUT_MS)
      this.pending.set(id, {
        resolve: (response) => {
          window.clearTimeout(timer)
          resolve(response)
        },
        reject: (error) => {
          window.clearTimeout(timer)
          reject(error)
        },
      })
      worker.postMessage(message)
    })
  }

  private rejectAll(error: Error): void {
    for (const request of this.pending.values()) request.reject(error)
    this.pending.clear()
  }
}

/**
 * 创建 Excel 解析客户端
 *
 * 优先 Web Worker；构造阶段就失败时直接返回主线程实现。
 */
export function createExcelWorkbookClient(): ExcelWorkbookClient {
  try {
    return new WorkerExcelWorkbookClient()
  } catch (caughtError: unknown) {
    console.warn('[ExcelPreview] 无法创建 Web Worker，已回退主线程', caughtError)
    return new FallbackExcelWorkbookClient()
  }
}
