import type {ExcelSheetData, ExcelSheetMeta} from "./excel-sheet-data"
import type {
  ExcelWorkerRequest,
  ExcelWorkerRequestPayload,
  ExcelWorkerResponse,
} from "./excel-workbook-protocol"

/**
 * @file Excel 解析客户端
 *
 * 默认把解析丢给 Web Worker，主线程只接收截断后的文本矩阵；
 * Worker 不可用（受限沙箱、CSP、构建未产出）时自动退回主线程动态加载实现。
 */

export interface ExcelWorkbookClient {
  /** 解析工作簿并返回工作表元信息 */
  open(buffer: ArrayBuffer): Promise<ExcelSheetMeta[]>
  /** 读取某个工作表（已按预览上限截断） */
  readSheet(sheetIndex: number): Promise<ExcelSheetData>
  /** 释放 worker 与已解析的工作簿 */
  dispose(): void
}

interface PendingRequest {
  resolve: (response: ExcelWorkerResponse) => void
  reject: (error: Error) => void
}

/** 单个请求的最长等待时间：worker 异常时避免永久挂起 */
const REQUEST_TIMEOUT_MS = 120000

/** 主线程兜底实现：exceljs 走动态导入，不进主包 */
class FallbackExcelWorkbookClient implements ExcelWorkbookClient {
  private modulePromise: Promise<typeof import("./excel-sheet-data")> | undefined
  private workbook: import("./excel-sheet-data").LoadedWorkbook | undefined
  private buffer: ArrayBuffer | undefined

  async open(buffer: ArrayBuffer): Promise<ExcelSheetMeta[]> {
    const mod = await this.loadModule()
    if (this.workbook && this.buffer === buffer) return mod.describeWorkbook(this.workbook)
    this.buffer = buffer
    this.workbook = await mod.loadExcelWorkbook(buffer)
    return mod.describeWorkbook(this.workbook)
  }

  async readSheet(sheetIndex: number): Promise<ExcelSheetData> {
    const mod = await this.loadModule()
    if (!this.workbook) throw new Error('工作簿尚未加载')
    return mod.readSheetData(this.workbook, sheetIndex)
  }

  dispose(): void {
    this.workbook = undefined
    this.modulePromise = undefined
    this.buffer = undefined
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
    try {
      const response = await this.request({type: 'open', buffer})
      if (!response.ok) throw new Error(response.error)
      if (response.result.kind !== 'open') throw new Error('Excel 解析 Worker 返回了非预期的响应')
      return response.result.sheets
    } catch (caughtError: unknown) {
      return this.getFallback(caughtError).open(buffer)
    }
  }

  async readSheet(sheetIndex: number): Promise<ExcelSheetData> {
    try {
      const response = await this.request({type: 'sheet', sheetIndex})
      if (!response.ok) throw new Error(response.error)
      if (response.result.kind !== 'sheet') throw new Error('Excel 解析 Worker 返回了非预期的响应')
      return response.result.data
    } catch (caughtError: unknown) {
      const fallback = this.getFallback(caughtError)
      if (!this.buffer) throw new Error('缺少可回放的工作簿内容')
      await fallback.open(this.buffer)
      return fallback.readSheet(sheetIndex)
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
    const message: ExcelWorkerRequest = payload.type === 'open'
      ? {id, type: 'open', buffer: payload.buffer}
      : {id, type: 'sheet', sheetIndex: payload.sheetIndex}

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
