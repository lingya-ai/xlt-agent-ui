import {useCallback, useEffect, useRef, useState} from 'react'
import {MAX_NORMALIZE_BYTES} from "./excel-preview-limits"
import type {
  ExcelDistinctValuesResult,
  ExcelSheetQueryState,
  ExcelSheetViewData,
} from "./excel-filter-types"
import type {ExcelSheetMeta} from "./excel-sheet-data"
import {createExcelWorkbookClient, type ExcelWorkbookClient} from "./excel-workbook-client"
import {normalizeExcelComments} from "../../utils/normalize-excel-comments"

export interface ExcelPreviewSourceState {
  /** 工作表元信息列表 */
  sheets: ExcelSheetMeta[]
  /** 正在打开工作簿 */
  opening: boolean
  /** 打开工作簿失败的错误 */
  openError: Error | undefined
  /** 当前工作簿实例序号（切换 source 后递增） */
  workbookVersion: number
  /** 当前激活的工作表索引 */
  activeSheet: number
  setActiveSheet: (index: number) => void
  /** 在当前工作簿上查询指定工作表视图数据 */
  querySheet: (sheetIndex: number, query: ExcelSheetQueryState) => Promise<ExcelSheetViewData>
  /** 获取指定工作表某列的级联去重候选值 */
  getDistinctValues: (
    sheetIndex: number,
    col: number,
    query: ExcelSheetQueryState,
    keyword: string,
  ) => Promise<ExcelDistinctValuesResult>
}

function toError(caughtError: unknown): Error {
  return caughtError instanceof Error ? caughtError : new Error(String(caughtError))
}

/**
 * 加载 Excel 工作簿并暴露受管的 Worker 查询通道
 *
 * 解析与全量筛选均在 Web Worker 中进行，主线程只接收截断后的视图数据；
 * 批注归一化依赖 DOMParser，只能留在主线程，且仅对小文件执行。
 *
 * @param source 工作簿二进制内容
 * @param enabled 是否允许解析（超过体积上限时传 false，组件直接展示下载提示）
 */
export function useExcelPreviewSource(source: ArrayBuffer, enabled: boolean): ExcelPreviewSourceState {
  const clientRef = useRef<ExcelWorkbookClient | undefined>(undefined)
  const [sheets, setSheets] = useState<ExcelSheetMeta[]>([])
  const [activeSheet, setActiveSheet] = useState(0)
  const [opening, setOpening] = useState(enabled)
  const [openError, setOpenError] = useState<Error>()
  const [workbookVersion, setWorkbookVersion] = useState(0)

  // 打开工作簿：只解析一次，后续按工作表按需索引和筛选
  useEffect(() => {
    setSheets([])
    setActiveSheet(0)
    setOpenError(undefined)
    setOpening(enabled)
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
        setWorkbookVersion((version) => version + 1)
        setOpening(false)
      } catch (caughtError: unknown) {
        if (cancelled) return
        setOpenError(toError(caughtError))
        setOpening(false)
      }
    })()

    return () => {
      cancelled = true
      client.dispose()
      if (clientRef.current === client) clientRef.current = undefined
    }
  }, [enabled, source])

  const querySheet = useCallback(
    async (sheetIndex: number, query: ExcelSheetQueryState): Promise<ExcelSheetViewData> => {
      const client = clientRef.current
      if (!client) throw new Error('工作簿客户端未就绪')
      return client.querySheet(sheetIndex, query)
    },
    [],
  )

  const getDistinctValues = useCallback(
    async (
      sheetIndex: number,
      col: number,
      query: ExcelSheetQueryState,
      keyword: string,
    ): Promise<ExcelDistinctValuesResult> => {
      const client = clientRef.current
      if (!client) throw new Error('工作簿客户端未就绪')
      return client.getDistinctValues(sheetIndex, col, query, keyword)
    },
    [],
  )

  return {
    sheets,
    opening,
    openError,
    workbookVersion,
    activeSheet,
    setActiveSheet,
    querySheet,
    getDistinctValues,
  }
}
