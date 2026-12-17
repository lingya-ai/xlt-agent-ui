'use client'

import {Filter, RotateCcw, Search, TableProperties, X} from 'lucide-react'
import {useAgentMessages} from "../../../i18n/runtime"
import {useMemo, useState} from 'react'
import {Badge} from "../../../ui/components/badge"
import {Button} from "../../../ui/components/button"
import {Input} from "../../../ui/components/input"
import {Popover, PopoverContent, PopoverTrigger} from "../../../ui/components/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../ui/components/select"
import {Spinner} from "../../../ui/components/spinner"
import {cn} from "../../../ui/lib/utils"
import {ExcelColumnFilterPanel} from "./excel-column-filter-popover"
import {MAX_HEADER_ROW_OPTION} from "./excel-preview-limits"
import type {
  ColumnFilterRule,
  ExcelColumnMeta,
  ExcelDistinctValuesResult,
  ExcelHeaderRowSetting,
  ExcelSheetViewData,
  ExcelSortState,
} from "./excel-filter-types"

export interface ExcelFilterToolbarProps {
  viewData: ExcelSheetViewData
  searchDraft: string
  headerRowSetting: ExcelHeaderRowSetting
  columnFilters: Record<number, ColumnFilterRule>
  sort: ExcelSortState | undefined
  isFiltered: boolean
  querying: boolean
  /** 受控列筛选弹窗开关（位于 zoom 之外，供工具栏、Chips 和 zoom !== 1 时的列头复用） */
  columnPopoverOpen: boolean
  activeFilterCol: number | null
  onColumnPopoverOpenChange: (open: boolean) => void
  onSelectFilterCol: (col: number | null) => void
  onSearchDraftChange: (value: string) => void
  onCommitSearchNow: (value?: string) => void
  onClearSearch: () => void
  onHeaderRowChange: (setting: ExcelHeaderRowSetting) => void
  onApplyColumnFilter: (col: number, rule: ColumnFilterRule | undefined) => void
  onChangeSort: (sort: ExcelSortState | undefined) => void
  onResetAll: () => void
  fetchDistinctValues: (col: number, keyword: string) => Promise<ExcelDistinctValuesResult>
}

/**
 * Excel 顶部筛选主工具栏。
 *
 * 位于 ScrollArea 与 zoom 容器外部，彻底规避横向滚动丢失筛选入口与
 * Chromium 102 下 zoom !== 1 导致的 Popover 锚点偏移问题。
 */
export function ExcelFilterToolbar({
  viewData,
  searchDraft,
  headerRowSetting,
  columnFilters,
  sort,
  isFiltered,
  querying,
  columnPopoverOpen,
  activeFilterCol,
  onColumnPopoverOpenChange,
  onSelectFilterCol,
  onSearchDraftChange,
  onCommitSearchNow,
  onClearSearch,
  onHeaderRowChange,
  onApplyColumnFilter,
  onChangeSort,
  onResetAll,
  fetchDistinctValues,
}: ExcelFilterToolbarProps) {
  const t = useAgentMessages('excel-preview')
  const [columnKeyword, setColumnKeyword] = useState('')

  const activeColumnCount = Object.keys(columnFilters).length + (sort ? 1 : 0)

  const filteredColumns = useMemo(() => {
    const needle = columnKeyword.trim().toLowerCase()
    if (!needle) return viewData.columns
    return viewData.columns.filter((col) => {
      const labelMatch = col.label.toLowerCase().includes(needle)
      const headerMatch = col.headerText.toLowerCase().includes(needle)
      return labelMatch || headerMatch
    })
  }, [columnKeyword, viewData.columns])

  const selectedColumn: ExcelColumnMeta | undefined = activeFilterCol !== null
    ? viewData.columns[activeFilterCol]
    : undefined

  const headerSelectValue = headerRowSetting === 'auto'
    ? 'auto'
    : headerRowSetting === null
      ? 'none'
      : `row:${String(headerRowSetting)}`

  const maxHeaderChoices = Math.min(viewData.totalRows, MAX_HEADER_ROW_OPTION)

  const handleHeaderSelectChange = (value: string) => {
    if (value === 'auto') {
      onHeaderRowChange('auto')
      return
    }
    if (value === 'none') {
      onHeaderRowChange(null)
      return
    }
    if (value.startsWith('row:')) {
      const parsed = Number(value.slice(4))
      if (Number.isInteger(parsed) && parsed >= 0) {
        onHeaderRowChange(parsed)
      }
    }
  }

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-background px-3 py-2">
      {/* 左侧控制组：全局搜索 + 列筛选 + 表头行选择 */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <div className="relative w-full min-w-[180px] max-w-xs flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"/>
          <Input
            value={searchDraft}
            onChange={(event) => onSearchDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onCommitSearchNow()
              if (event.key === 'Escape' && searchDraft.length > 0) onClearSearch()
            }}
            placeholder={t.searchPlaceholder.value}
            className="h-8 pr-7 pl-8 text-xs"
          />
          {searchDraft.length > 0 ? (
            <button
              type="button"
              onClick={onClearSearch}
              aria-label={t.clearSearch.value}
              className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5"/>
            </button>
          ) : null}
        </div>

        {/* 列筛选（双步流：选列 -> 配条件/去重值） */}
        <Popover
          open={columnPopoverOpen}
          onOpenChange={(open) => {
            onColumnPopoverOpenChange(open)
            if (!open) {
              setColumnKeyword('')
            }
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (!columnPopoverOpen) onSelectFilterCol(null)
              }}
              className={cn(
                'h-8 gap-1.5 text-xs',
                activeColumnCount > 0 && 'border-primary/40 bg-muted text-foreground',
              )}
            >
              <Filter className={cn('size-3.5', activeColumnCount > 0 && 'text-primary')}/>
              <span>{t.addFilter}</span>
              {activeColumnCount > 0 ? (
                <Badge variant="brand" className="h-4 min-w-4 px-1 text-[10px] tabular-nums">
                  {activeColumnCount}
                </Badge>
              ) : null}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-auto p-3">
            {selectedColumn ? (
              <ExcelColumnFilterPanel
                column={selectedColumn}
                currentRule={columnFilters[selectedColumn.col]}
                sort={sort}
                fetchDistinctValues={fetchDistinctValues}
                onApplyRule={(rule) => onApplyColumnFilter(selectedColumn.col, rule)}
                onChangeSort={onChangeSort}
                onClose={() => onColumnPopoverOpenChange(false)}
                onBack={() => onSelectFilterCol(null)}
              />
            ) : (
              <div className="flex w-72 flex-col gap-2.5">
                <span className="text-xs font-medium text-foreground">
                  {t.selectColumnTitle}
                </span>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"/>
                  <Input
                    value={columnKeyword}
                    onChange={(event) => setColumnKeyword(event.target.value)}
                    placeholder={t.searchColumnsPlaceholder.value}
                    className="h-8 pl-8 text-xs"
                  />
                </div>
                <div className="max-h-64 overflow-y-auto rounded-md border border-border/70 p-1">
                  {filteredColumns.length === 0 ? (
                    <div className="py-6 text-center text-xs text-muted-foreground">
                      {t.noMatchingColumns}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-0.5">
                      {filteredColumns.map((col) => {
                        const hasColFilter = Boolean(columnFilters[col.col]) || sort?.col === col.col
                        return (
                          <button
                            key={col.col}
                            type="button"
                            onClick={() => onSelectFilterCol(col.col)}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-muted"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="w-6 shrink-0 font-mono text-[11px] text-muted-foreground">
                                {col.label}
                              </span>
                              <span className="truncate text-foreground" title={col.headerText || col.label}>
                                {col.headerText || col.label}
                              </span>
                            </span>
                            {hasColFilter ? (
                              <span className="size-1.5 shrink-0 rounded-full bg-primary"/>
                            ) : null}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </PopoverContent>
        </Popover>

        {/* 表头行选择 */}
        {viewData.totalRows > 0 ? (
          <div className="flex items-center gap-1.5">
            <TableProperties className="size-3.5 shrink-0 text-muted-foreground"/>
            <span className="text-xs text-muted-foreground">{t.headerRowLabel}</span>
            <Select value={headerSelectValue} onValueChange={handleHeaderSelectChange}>
              <SelectTrigger size="sm" className="h-8 min-w-[112px] text-xs">
                <SelectValue/>
              </SelectTrigger>
              <SelectContent>
                {viewData.detectedHeaderRowIndex !== null ? (
                  <SelectItem value="auto" className="text-xs">
                    {t.headerRowAuto({row: String(viewData.detectedHeaderRowIndex + 1)})}
                  </SelectItem>
                ) : null}
                <SelectItem value="none" className="text-xs">
                  {t.headerRowNone}
                </SelectItem>
                {Array.from({length: maxHeaderChoices}).map((_, idx) => (
                  <SelectItem key={idx} value={`row:${String(idx)}`} className="text-xs">
                    {t.headerRowNumber({row: String(idx + 1)})}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      {/* 右侧状态区：局部加载态 + 命中统计 + 重置 */}
      <div className="flex shrink-0 items-center gap-2">
        {querying ? <Spinner className="size-3.5 text-muted-foreground"/> : null}
        <span className="text-xs text-muted-foreground tabular-nums">
          {isFiltered
            ? t.matchedRowsCount({
              matched: String(viewData.matchedRows),
              total: String(viewData.totalDataRows),
            })
            : t.totalRowsCount({total: String(viewData.totalDataRows)})}
        </span>
        {isFiltered ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onResetAll}
            className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3.5"/>
            {t.resetFilters}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
