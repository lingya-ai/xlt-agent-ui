import type {ExcelSheetData, ExcelSheetMeta} from "./excel-sheet-data"

/**
 * @file 主线程与 Excel 解析 Worker 之间的消息协议
 */

export type ExcelWorkerRequestPayload =
  | {type: 'open'; buffer: ArrayBuffer}
  | {type: 'sheet'; sheetIndex: number}

export type ExcelWorkerRequest = ExcelWorkerRequestPayload & {id: number}

export type ExcelWorkerSuccess =
  | {kind: 'open'; sheets: ExcelSheetMeta[]}
  | {kind: 'sheet'; data: ExcelSheetData}

export type ExcelWorkerResponse =
  | {id: number; ok: true; result: ExcelWorkerSuccess}
  | {id: number; ok: false; error: string}
