/**
 * Excel 预览的规模限制。
 *
 * 这些常量同时被主线程组件和 Web Worker 使用，必须放在不依赖 DOM 的独立模块里。
 */

/**
 * 在线预览的体积上限（5 MB）。
 *
 * 依据：一份 31.3 MB 的报表工作簿（单表 85163 行 × 63 列、约 537 万个单元格）在 Node 里
 * 用同版本 exceljs 解析就需要约 21 秒、1.5 GB 堆内存；浏览器还要额外承担 DOM 与样式开销，
 * 实测 JS 堆冲到 3.5 GB 后渲染进程停止响应。超过该体积直接提示下载，不再进解析流程。
 */
export const MAX_PREVIEW_BYTES = 5 * 1024 * 1024

/**
 * 跳过批注归一化的体积上限（2 MB）。
 *
 * `normalizeExcelComments` 会用 JSZip 先把整个工作簿解压一遍；体积较大时这一步本身就是
 * 一次长任务。批注属于次要信息，超过该体积时放弃归一化，优先保证预览可用。
 */
export const MAX_NORMALIZE_BYTES = 2 * 1024 * 1024

/** 单个工作表最多返回给主线程渲染的行数，避免为超长表格构建百万级 DOM 数据。 */
export const MAX_PREVIEW_ROWS = 2000

/** 单个工作表最多解析的列数。 */
export const MAX_PREVIEW_COLS = 100

/** 每页渲染的行数：控制单次提交给 React 的单元格数量（每页行数 × 列数）。 */
export const ROWS_PER_PAGE = 200

/** Worker 侧全量筛选允许扫描的最大行数，防止极端稀疏空行表阻塞解析线程。 */
export const MAX_FILTER_SCAN_ROWS = 100_000

/** 单列“按值筛选”最多返回的去重候选值数量，防止高基数列撑爆下拉列表 DOM。 */
export const MAX_DISTINCT_VALUES = 500

/** 筛选搜索输入的防抖时间（毫秒）。 */
export const FILTER_DEBOUNCE_MS = 250

/** 表头行手动选择的最大行号（1 基）。 */
export const MAX_HEADER_ROW_OPTION = 10
