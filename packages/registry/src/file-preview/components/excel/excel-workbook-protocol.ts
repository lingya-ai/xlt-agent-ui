import type {
  ExcelDistinctValuesResult,
  ExcelSheetQueryState,
  ExcelSheetViewData,
} from "./excel-filter-types"
import type {ExcelSheetMeta} from "./excel-sheet-data"

/**
 * @file 主线程与 Excel 解析 Worker 之间的消息协议
 */

export type ExcelWorkerRequestPayload =
  | {type: 'open'; buffer: ArrayBuffer}
  | {type: 'query'; sheetIndex: number; query: ExcelSheetQueryState}
  | {
    type: 'distinct'
    sheetIndex: number
    col: number
    query: ExcelSheetQueryState
    keyword: string
  }

export type ExcelWorkerRequest = ExcelWorkerRequestPayload & {id: number}

export type ExcelWorkerSuccess =
  | {kind: 'open'; sheets: ExcelSheetMeta[]}
  | {kind: 'query'; data: ExcelSheetViewData}
  | {kind: 'distinct'; data: ExcelDistinctValuesResult}

export type ExcelWorkerResponse =
  | {id: number; ok: true; result: ExcelWorkerSuccess}
  | {id: number; ok: false; error: string}
