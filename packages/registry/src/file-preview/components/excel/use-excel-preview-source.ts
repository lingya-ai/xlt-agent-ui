import {useEffect, useRef, useState} from 'react'
import {MAX_NORMALIZE_BYTES} from "./excel-preview-limits"
import type {ExcelSheetData, ExcelSheetMeta} from "./excel-sheet-data"
import {createExcelWorkbookClient, type ExcelWorkbookClient} from "./excel-workbook-client"
import {normalizeExcelComments} from "../../utils/normalize-excel-comments"

interface ExcelPreviewSourceState {
  /** 工作表元信息列表 */
  sheets: ExcelSheetMeta[]
  /** 当前工作表内容（尚未就绪时为 undefined） */
  sheet: ExcelSheetData | undefined
  /** 正在解析（主线程不受影响，仅供界面展示加载态） */
  loading: boolean
  error: Error | undefined
  /** 当前激活的工作表索引 */
  activeSheet: number
  setActiveSheet: (index: number) => void
}

function toError(caughtError: unknown): Error {
  return caughtError instanceof Error ? caughtError : new Error(String(caughtError))
}

/**
 * 加载 Excel 工作簿与工作表内容
 *
 * 解析全部在 Web Worker 中进行，主线程只接收截断后的文本矩阵；
 * 批注归一化依赖 DOMParser，只能留在主线程，且仅对小文件执行。
 *
 * @param source 工作簿二进制内容
 * @param enabled 是否允许解析（超过体积上限时传 false，组件直接展示下载提示）
 */
export function useExcelPreviewSource(source: ArrayBuffer, enabled: boolean): ExcelPreviewSourceState {
  const clientRef = useRef<ExcelWorkbookClient | undefined>(undefined)
  const [sheets, setSheets] = useState<ExcelSheetMeta[]>([])
  const [sheetCache, setSheetCache] = useState<Record<number, ExcelSheetData>>({})
  const [activeSheet, setActiveSheet] = useState(0)
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<Error>()

  // 打开工作簿：只解析一次，后续按工作表按需读取
  useEffect(() => {
    setSheets([])
    setSheetCache({})
    setActiveSheet(0)
    setError(undefined)
    setLoading(enabled)
    if (!enabled) return

    const client = createExcelWorkbookClient()
    clientRef.current = client
    let cancelled = false

    void (async () => {
      try {
        // 批注归一化需要 DOMParser，只能在主线程执行；大文件跳过以免自身成为长任务
        const buffer = source.byteLength > MAX_NORMALIZE_BYTES
          ? source
          : await normalizeExcelComments(source)
        if (cancelled) return
        const metas = await client.open(buffer)
        if (cancelled) return
        setSheets(metas)
        setLoading(false)
      } catch (caughtError: unknown) {
        if (cancelled) return
        setError(toError(caughtError))
        setLoading(false)
      }
    })()

    return () => {
      cancelled = true
      client.dispose()
      if (clientRef.current === client) clientRef.current = undefined
    }
  }, [enabled, source])

  // 读取当前激活的工作表
  useEffect(() => {
    const client = clientRef.current
    if (!enabled || !client || sheets.length === 0) return
    if (sheetCache[activeSheet]) return

    let cancelled = false
    setLoading(true)

    void (async () => {
      try {
        const data = await client.readSheet(activeSheet)
        if (cancelled) return
        setSheetCache((current) => ({...current, [activeSheet]: data}))
        setLoading(false)
      } catch (caughtError: unknown) {
        if (cancelled) return
        setError(toError(caughtError))
        setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [activeSheet, enabled, sheetCache, sheets])

  return {
    sheets,
    sheet: sheetCache[activeSheet],
    loading,
    error,
    activeSheet,
    setActiveSheet,
  }
}
