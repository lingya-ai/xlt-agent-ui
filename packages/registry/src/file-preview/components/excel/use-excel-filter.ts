import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {FILTER_DEBOUNCE_MS} from "./excel-preview-limits"
import {
  createDefaultQueryState,
  hasActiveQuery,
  isNoopValuesFilter,
  type ColumnFilterRule,
  type ExcelDistinctValuesResult,
  type ExcelHeaderRowSetting,
  type ExcelSheetQueryState,
  type ExcelSheetViewData,
  type ExcelSortState,
} from "./excel-filter-types"

interface UseExcelFilterParams {
  enabled: boolean
  workbookVersion: number
  sheetCount: number
  activeSheet: number
  querySheet: (sheetIndex: number, query: ExcelSheetQueryState) => Promise<ExcelSheetViewData>
  getDistinctValues: (
    sheetIndex: number,
    col: number,
    query: ExcelSheetQueryState,
    keyword: string,
  ) => Promise<ExcelDistinctValuesResult>
}

export interface UseExcelFilterResult {
  /** 当前激活工作表的视图数据（首次加载未完成时为 undefined） */
  viewData: ExcelSheetViewData | undefined
  /** 当前工作表是否正在首次加载 */
  initialLoading: boolean
  /** 已有视图数据时正在执行增量筛选/排序 */
  querying: boolean
  /** 查询错误 */
  queryError: Error | undefined
  /** 当前激活工作表的查询状态 */
  query: ExcelSheetQueryState
  /** 是否存在任意激活的筛选或排序条件 */
  isFiltered: boolean
  /** 搜索框即时输入草稿值 */
  searchDraft: string
  /** 记录哪些工作表存在激活的筛选或排序（用于 Tab 提示点） */
  activeFilterSheetSet: Set<number>
  /** 当前视图页码（0 基） */
  pageIndex: number
  setPageIndex: (page: number) => void
  setSearchDraft: (value: string) => void
  commitSearchNow: (value?: string) => void
  clearSearch: () => void
  setHeaderRowIndex: (setting: ExcelHeaderRowSetting) => void
  setColumnFilter: (col: number, rule: ColumnFilterRule | undefined) => void
  removeColumnFilter: (col: number) => void
  setSort: (sort: ExcelSortState | undefined) => void
  resetAllFilters: () => void
  fetchDistinctValues: (col: number, keyword: string) => Promise<ExcelDistinctValuesResult>
}

function toError(caughtError: unknown): Error {
  return caughtError instanceof Error ? caughtError : new Error(String(caughtError))
}

/**
 * 管理每个工作表独立的筛选/排序/表头行查询状态，并与 Worker 全量查询协同。
 *
 * - 切换工作表保留各自筛选状态；切换文件（workbookVersion 变化）清空全部状态。
 * - 使用递增请求版本号丢弃过期并发响应，避免快速输入时出现结果回跳。
 * - 筛选/排序/表头行/工作表变化时自动将分页重置到第 1 页。
 */
export function useExcelFilter({
  enabled,
  workbookVersion,
  sheetCount,
  activeSheet,
  querySheet,
  getDistinctValues,
}: UseExcelFilterParams): UseExcelFilterResult {
  const [queriesBySheet, setQueriesBySheet] = useState<Record<number, ExcelSheetQueryState>>({})
  const [viewsBySheet, setViewsBySheet] = useState<Record<number, ExcelSheetViewData>>({})
  const [searchDraft, setSearchDraftState] = useState('')
  const [querying, setQuerying] = useState(false)
  const [queryError, setQueryError] = useState<Error>()
  const [pageIndex, setPageIndex] = useState(0)

  const queryVersionRef = useRef(0)
  const debounceTimerRef = useRef<number | undefined>(undefined)

  const query = useMemo(
    () => queriesBySheet[activeSheet] ?? createDefaultQueryState(),
    [queriesBySheet, activeSheet],
  )
  const viewData = viewsBySheet[activeSheet]

  // 切换工作簿（新文件）时清空所有工作表的查询状态与视图缓存
  useEffect(() => {
    window.clearTimeout(debounceTimerRef.current)
    queryVersionRef.current += 1
    setQueriesBySheet({})
    setViewsBySheet({})
    setSearchDraftState('')
    setQueryError(undefined)
    setQuerying(false)
    setPageIndex(0)
  }, [workbookVersion])

  // 切换工作表时同步该表的搜索草稿并回到第 1 页
  useEffect(() => {
    window.clearTimeout(debounceTimerRef.current)
    const sheetQuery = queriesBySheet[activeSheet]
    setSearchDraftState(sheetQuery?.globalSearch ?? '')
    setPageIndex(0)
  }, [activeSheet]) // eslint-disable-line react-hooks/exhaustive-deps

  // 卸载清理防抖定时器
  useEffect(() => {
    return () => {
      window.clearTimeout(debounceTimerRef.current)
    }
  }, [])

  // 执行当前工作表的 Worker 查询
  useEffect(() => {
    if (!enabled || workbookVersion === 0 || sheetCount === 0) return

    const requestVersion = ++queryVersionRef.current
    setQuerying(true)
    setQueryError(undefined)

    void (async () => {
      try {
        const result = await querySheet(activeSheet, query)
        if (queryVersionRef.current !== requestVersion) return
        setViewsBySheet((prev) => ({...prev, [activeSheet]: result}))
        setQuerying(false)
      } catch (caughtError: unknown) {
        if (queryVersionRef.current !== requestVersion) return
        setQueryError(toError(caughtError))
        setQuerying(false)
      }
    })()
  }, [activeSheet, enabled, query, querySheet, sheetCount, workbookVersion])

  const updateCurrentSheetQuery = useCallback(
    (updater: (current: ExcelSheetQueryState) => ExcelSheetQueryState) => {
      setQueriesBySheet((prev) => {
        const current = prev[activeSheet] ?? createDefaultQueryState()
        return {
          ...prev,
          [activeSheet]: updater(current),
        }
      })
      setPageIndex(0)
    },
    [activeSheet],
  )

  const setSearchDraft = useCallback(
    (value: string) => {
      setSearchDraftState(value)
      window.clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = window.setTimeout(() => {
        updateCurrentSheetQuery((current) =>
          current.globalSearch === value ? current : {...current, globalSearch: value},
        )
      }, FILTER_DEBOUNCE_MS)
    },
    [updateCurrentSheetQuery],
  )

  const commitSearchNow = useCallback(
    (overrideValue?: string) => {
      window.clearTimeout(debounceTimerRef.current)
      const nextValue = overrideValue ?? searchDraft
      if (overrideValue !== undefined) setSearchDraftState(overrideValue)
      updateCurrentSheetQuery((current) =>
        current.globalSearch === nextValue ? current : {...current, globalSearch: nextValue},
      )
    },
    [searchDraft, updateCurrentSheetQuery],
  )

  const clearSearch = useCallback(() => {
    commitSearchNow('')
  }, [commitSearchNow])

  const setHeaderRowIndex = useCallback(
    (setting: ExcelHeaderRowSetting) => {
      // 切换表头行会改变列类型与数据起始行，重置列级条件和排序以避免错配
      updateCurrentSheetQuery((current) => ({
        ...current,
        headerRowIndex: setting,
        columnFilters: {},
        sort: undefined,
      }))
    },
    [updateCurrentSheetQuery],
  )

  const setColumnFilter = useCallback(
    (col: number, rule: ColumnFilterRule | undefined) => {
      updateCurrentSheetQuery((current) => {
        const nextFilters = {...current.columnFilters}
        if (!rule || (rule.mode === 'values' && isNoopValuesFilter(rule))) {
          delete nextFilters[col]
        } else {
          nextFilters[col] = rule
        }
        return {...current, columnFilters: nextFilters}
      })
    },
    [updateCurrentSheetQuery],
  )

  const removeColumnFilter = useCallback(
    (col: number) => {
      setColumnFilter(col, undefined)
    },
    [setColumnFilter],
  )

  const setSort = useCallback(
    (sort: ExcelSortState | undefined) => {
      updateCurrentSheetQuery((current) => ({...current, sort}))
    },
    [updateCurrentSheetQuery],
  )

  const resetAllFilters = useCallback(() => {
    window.clearTimeout(debounceTimerRef.current)
    setSearchDraftState('')
    updateCurrentSheetQuery((current) => ({
      headerRowIndex: current.headerRowIndex,
      globalSearch: '',
      columnFilters: {},
      sort: undefined,
    }))
  }, [updateCurrentSheetQuery])

  const fetchDistinctValues = useCallback(
    (col: number, keyword: string) => getDistinctValues(activeSheet, col, query, keyword),
    [activeSheet, getDistinctValues, query],
  )

  const activeFilterSheetSet = useMemo(() => {
    const result = new Set<number>()
    for (const [sheetKey, sheetQuery] of Object.entries(queriesBySheet)) {
      if (hasActiveQuery(sheetQuery)) result.add(Number(sheetKey))
    }
    return result
  }, [queriesBySheet])

  const isFiltered = hasActiveQuery(query)
  const initialLoading = !viewData && querying

  return {
    viewData,
    initialLoading,
    querying,
    queryError,
    query,
    isFiltered,
    searchDraft,
    activeFilterSheetSet,
    pageIndex,
    setPageIndex,
    setSearchDraft,
    commitSearchNow,
    clearSearch,
    setHeaderRowIndex,
    setColumnFilter,
    removeColumnFilter,
    setSort,
    resetAllFilters,
    fetchDistinctValues,
  }
}
