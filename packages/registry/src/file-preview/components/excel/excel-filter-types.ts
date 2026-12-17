/**
 * @file Excel 预览筛选、排序与视图协议共享类型
 *
 * 纯类型与轻量工具函数，不依赖 DOM，供主线程与 Web Worker 共同使用。
 */

/** 推断出的列主数据类型 */
export type ExcelColumnType = 'text' | 'number' | 'date' | 'boolean'

/** 文本列筛选操作符 */
export type TextFilterOperator =
  | 'contains'
  | 'notContains'
  | 'equals'
  | 'notEquals'
  | 'startsWith'
  | 'endsWith'
  | 'isEmpty'
  | 'isNotEmpty'

/** 数值列筛选操作符 */
export type NumberFilterOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'isEmpty'
  | 'isNotEmpty'

/** 日期列筛选操作符 */
export type DateFilterOperator =
  | 'on'
  | 'before'
  | 'after'
  | 'between'
  | 'isEmpty'
  | 'isNotEmpty'

/** 布尔列筛选操作符 */
export type BooleanFilterOperator = 'isTrue' | 'isFalse' | 'isEmpty' | 'isNotEmpty'

export type ColumnFilterOperator =
  | TextFilterOperator
  | NumberFilterOperator
  | DateFilterOperator
  | BooleanFilterOperator

/** 按值多选筛选规则 */
export interface ColumnValuesFilter {
  mode: 'values'
  /**
   * - `include`：仅保留 `values` 内的非空值
   * - `exclude`：保留除 `values` 外的全部非空值（适合全选后取消勾选少量项）
   */
  selectionMode: 'include' | 'exclude'
  values: string[]
  /** 是否保留空白单元格 */
  includeEmpty: boolean
}

/** 按条件筛选规则 */
export interface ColumnConditionFilter {
  mode: 'condition'
  operator: ColumnFilterOperator
  value?: string
  /** `between` 操作符的上限值 */
  valueTo?: string
}

export type ColumnFilterRule = ColumnValuesFilter | ColumnConditionFilter

/** 单列排序状态 */
export interface ExcelSortState {
  col: number
  direction: 'asc' | 'desc'
}

/** 表头行设置：`'auto'` 表示由解析结果自动判定，`null` 表示无表头，数字为 0 基行索引 */
export type ExcelHeaderRowSetting = number | null | 'auto'

/** 工作表查询状态（主线程与 Worker 共享） */
export interface ExcelSheetQueryState {
  headerRowIndex: ExcelHeaderRowSetting
  globalSearch: string
  columnFilters: Record<number, ColumnFilterRule>
  sort?: ExcelSortState
}

/** 单列元信息 */
export interface ExcelColumnMeta {
  /** 0 基列索引 */
  col: number
  /** Excel 列字母（A, B, ..., AA） */
  label: string
  /** 表头行文本（无表头或为空时为空字符串） */
  headerText: string
  /** 基于列数据推断的主类型 */
  inferredType: ExcelColumnType
}

/** 经 Worker 筛选/排序后回传给主线程的工作表视图数据 */
export interface ExcelSheetViewData {
  /** 列定义（长度等于 maxCols） */
  columns: ExcelColumnMeta[]
  /** 当前生效的表头行索引（0 基）；null 表示无表头 */
  headerRowIndex: number | null
  /** 自动检测到的推荐表头行索引（0 基）；空表时为 null */
  detectedHeaderRowIndex: number | null
  /** 推荐表头行来源 */
  headerSource: 'autoFilter' | 'default'
  /** 视图数据行（最多 MAX_PREVIEW_ROWS 行，不含独立展示的固定表头行） */
  rows: string[][]
  /** 与 `rows` 一一对应的原始 Excel 1 基行号 */
  rowNumbers: number[]
  /** 视图内横向合并单元格锚点：[视图行索引(0 基), 列索引(0 基), 跨列数] */
  colSpans: Array<[number, number, number]>
  /** 表头行的横向合并单元格锚点：[列索引(0 基), 跨列数] */
  headerColSpans: Array<[number, number]>
  /** 实际解析列数（已按 MAX_PREVIEW_COLS 截断） */
  maxCols: number
  /** 原工作表总行数 */
  totalRows: number
  /** 原工作表总列数 */
  totalColumns: number
  /** 本次参与扫描的数据总行数（不含固定表头及表头上方标题行） */
  totalDataRows: number
  /** 是否触达扫描行数硬上限 */
  scanTruncated: boolean
  /** 符合当前筛选条件的总数据行数 */
  matchedRows: number
  /** 命中行数是否超过展示上限（MAX_PREVIEW_ROWS） */
  resultTruncated: boolean
}

/** 单列去重候选值条目 */
export interface ExcelDistinctValueItem {
  value: string
  count: number
}

/** 单列去重候选值查询结果 */
export interface ExcelDistinctValuesResult {
  col: number
  items: ExcelDistinctValueItem[]
  /** 空白单元格数量 */
  emptyCount: number
  /** 命中关键字的非空去重值总数 */
  totalDistinct: number
  /** 是否因超过 MAX_DISTINCT_VALUES 发生截断 */
  truncated: boolean
}

/** 创建默认空查询状态 */
export function createDefaultQueryState(): ExcelSheetQueryState {
  return {
    headerRowIndex: 'auto',
    globalSearch: '',
    columnFilters: {},
    sort: undefined,
  }
}

/** 判断查询状态中是否存在任意激活的筛选或排序 */
export function hasActiveQuery(query: ExcelSheetQueryState): boolean {
  return (
    query.globalSearch.trim().length > 0 ||
    Object.keys(query.columnFilters).length > 0 ||
    query.sort !== undefined
  )
}

/** 判断一条按值筛选规则是否等价于“无筛选” */
export function isNoopValuesFilter(rule: ColumnValuesFilter): boolean {
  return rule.selectionMode === 'exclude' && rule.values.length === 0 && rule.includeEmpty
}

/** 列索引转字母（0 -> A, 26 -> AA） */
export function columnLabel(index: number): string {
  let label = ''
  let n = index
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label
    n = Math.floor(n / 26) - 1
  }
  return label
}
