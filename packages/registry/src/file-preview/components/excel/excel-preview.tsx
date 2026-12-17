'use client'

import {
  ArrowDownAZ,
  ArrowUpAZ,
  ChevronLeft,
  ChevronRight,
  Filter,
  Info,
  SearchX,
} from 'lucide-react'
import {useAgentMessages} from "../../../i18n/runtime"
import {type ReactNode, useMemo, useState} from 'react'
import {Button} from "../../../ui/components/button"
import {Popover, PopoverContent, PopoverTrigger} from "../../../ui/components/popover"
import {ScrollArea} from "../../../ui/components/scroll-area"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../../ui/components/table"
import {Tabs, TabsList, TabsTrigger} from "../../../ui/components/tabs"
import {cn} from "../../../ui/lib/utils"
import {usePreviewControls} from "../../contexts/preview-controls-context"
import type {PreviewerProps} from "../../types"
import {ExcelActiveFilters} from "./excel-active-filters"
import {ExcelColumnFilterPanel} from "./excel-column-filter-popover"
import {ExcelFilterToolbar} from "./excel-filter-toolbar"
import {
  MAX_FILTER_SCAN_ROWS,
  MAX_PREVIEW_BYTES,
  MAX_PREVIEW_COLS,
  MAX_PREVIEW_ROWS,
  ROWS_PER_PAGE,
} from "./excel-preview-limits"
import {ExcelPreviewTooLarge} from "./excel-preview-too-large"
import {useExcelFilter} from "./use-excel-filter"
import {useExcelPreviewSource} from "./use-excel-preview-source"
import {PreviewError} from "../preview-error"
import {PreviewLoading} from "../preview-loading"

export type ExcelPreviewProps = PreviewerProps

/**
 * Excel (.xlsx/.xls) 预览器（基于 exceljs + Web Worker 全量筛选）
 *
 * 大表格防护分四层：体积上限拦在解析之前、解析与全量筛选放进 Web Worker 不占主线程、
 * 行列上限截断视图传输量、分页限制单次提交给 React 的单元格数量。
 */
export function ExcelPreview({source, fileName, config, onDownload, className}: ExcelPreviewProps) {
  const t = useAgentMessages('excel-preview')
  const previewState = usePreviewControls({zoom: config.initialZoom ?? 1})
  const tooLarge = source.byteLength > MAX_PREVIEW_BYTES

  const {
    sheets,
    opening,
    openError,
    workbookVersion,
    activeSheet,
    setActiveSheet,
    querySheet,
    getDistinctValues,
  } = useExcelPreviewSource(source, !tooLarge)

  const {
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
  } = useExcelFilter({
    enabled: !tooLarge,
    workbookVersion,
    sheetCount: sheets.length,
    activeSheet,
    querySheet,
    getDistinctValues,
  })

  // 顶部工具栏的受控列筛选弹窗状态（zoom !== 1 时列头点击与 Chip 点击统一复用该入口）
  const [toolbarFilterOpen, setToolbarFilterOpen] = useState(false)
  const [toolbarFilterCol, setToolbarFilterCol] = useState<number | null>(null)
  // 列头就近 Popover 仅在 zoom === 1 时使用，避免 Chromium 102 下 zoom 容器内弹层定位偏移
  const [inlinePopoverCol, setInlinePopoverCol] = useState<number | null>(null)

  const colSpanByCell = useMemo(() => {
    const map = new Map<number, number>()
    if (!viewData) return map
    for (const [row, column, span] of viewData.colSpans) {
      map.set(row * viewData.maxCols + column, span)
    }
    return map
  }, [viewData])

  const openColumnFilterInToolbar = (col: number) => {
    setInlinePopoverCol(null)
    setToolbarFilterCol(col)
    setToolbarFilterOpen(true)
  }

  if (tooLarge) {
    return (
      <ExcelPreviewTooLarge
        fileName={fileName}
        byteLength={source.byteLength}
        limitByteLength={MAX_PREVIEW_BYTES}
        onDownload={onDownload}
        className={className}
      />
    )
  }

  const fatalError = openError ?? queryError
  if (fatalError) return <PreviewError error={fatalError} variant="parse" className={className}/>
  if (opening || initialLoading || !viewData) return <PreviewLoading className={className}/>

  const isDefaultZoom = Math.abs(previewState.zoom - 1) < 0.001
  const totalPages = Math.max(1, Math.ceil(viewData.rows.length / ROWS_PER_PAGE))
  const safePageIndex = Math.min(pageIndex, totalPages - 1)
  const startRow = safePageIndex * ROWS_PER_PAGE
  const visibleRows = viewData.rows.slice(startRow, startRow + ROWS_PER_PAGE)
  const searchNeedle = query.globalSearch.trim()

  const defaultTruncated = !isFiltered && (
    viewData.totalRows > MAX_PREVIEW_ROWS || viewData.totalColumns > MAX_PREVIEW_COLS
  )
  const filteredTruncated = isFiltered && viewData.resultTruncated
  const showNoticeBar = viewData.scanTruncated || filteredTruncated || defaultTruncated

  const rangeFrom = viewData.rows.length === 0 ? 0 : startRow + 1
  const rangeTo = Math.min(startRow + visibleRows.length, viewData.rows.length)

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      {sheets.length > 1 ? (
        <Tabs
          value={String(activeSheet)}
          onValueChange={(value) => {
            setInlinePopoverCol(null)
            setToolbarFilterOpen(false)
            setActiveSheet(Number(value))
          }}
          className="border-b bg-background/95"
        >
          <div className="w-full overflow-x-auto">
            <TabsList className="h-9 rounded-none bg-transparent p-0">
              {sheets.map((meta, idx) => (
                <TabsTrigger
                  key={`${meta.name}-${String(idx)}`}
                  value={String(idx)}
                  className="gap-1.5 rounded-none border-b-2 border-transparent data-[state=active]:border-primary"
                >
                  <span>{meta.name || `${t.sheetSwitch.value} ${String(idx + 1)}`}</span>
                  {activeFilterSheetSet.has(idx) ? (
                    <span className="size-1.5 rounded-full bg-primary"/>
                  ) : null}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        </Tabs>
      ) : null}

      {/* 顶部筛选工具栏（置于 zoom 与滚动区之外） */}
      <ExcelFilterToolbar
        viewData={viewData}
        searchDraft={searchDraft}
        headerRowSetting={query.headerRowIndex}
        columnFilters={query.columnFilters}
        sort={query.sort}
        isFiltered={isFiltered}
        querying={querying}
        columnPopoverOpen={toolbarFilterOpen}
        activeFilterCol={toolbarFilterCol}
        onColumnPopoverOpenChange={setToolbarFilterOpen}
        onSelectFilterCol={setToolbarFilterCol}
        onSearchDraftChange={setSearchDraft}
        onCommitSearchNow={commitSearchNow}
        onClearSearch={clearSearch}
        onHeaderRowChange={setHeaderRowIndex}
        onApplyColumnFilter={setColumnFilter}
        onChangeSort={setSort}
        onResetAll={resetAllFilters}
        fetchDistinctValues={fetchDistinctValues}
      />

      {/* 已生效筛选/排序条件 Chip 栏 */}
      <ExcelActiveFilters
        columns={viewData.columns}
        columnFilters={query.columnFilters}
        sort={query.sort}
        onEditColumn={openColumnFilterInToolbar}
        onRemoveColumnFilter={removeColumnFilter}
        onClearSort={() => setSort(undefined)}
        onClearAll={resetAllFilters}
      />

      {/* 截断与扫描范围提示条 */}
      {showNoticeBar ? (
        <div className="flex shrink-0 items-start gap-2 border-b border-border/60 bg-muted px-3 py-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0"/>
          <span>
            {viewData.scanTruncated
              ? t.scanTruncatedNotice({scanLimit: String(MAX_FILTER_SCAN_ROWS)})
              : filteredTruncated
                ? t.filteredTruncatedNotice({
                  matchedRows: String(viewData.matchedRows),
                  rows: String(MAX_PREVIEW_ROWS),
                })
                : t.truncatedNotice({
                  rows: String(Math.min(viewData.totalRows, MAX_PREVIEW_ROWS)),
                  cols: String(Math.min(viewData.totalColumns, MAX_PREVIEW_COLS)),
                  totalRows: String(viewData.totalRows),
                  totalColumns: String(viewData.totalColumns),
                })}
          </span>
        </div>
      ) : null}

      <ScrollArea
        type="auto"
        horizontalScrollbar
        className="min-h-0 min-w-0 flex-1 bg-muted/20"
      >
        <div
          className={cn(
            'p-4 transition-opacity',
            querying && 'pointer-events-none opacity-60',
          )}
          style={{
            zoom: previewState.zoom,
          }}
        >
          {viewData.maxCols === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-md border bg-background py-14 text-sm text-muted-foreground">
              <span>{t.emptySheetTitle}</span>
            </div>
          ) : (
            <Table
              containerClassName="w-max min-w-full overflow-visible"
              className="w-max min-w-full border bg-background"
            >
              <TableHeader className="sticky top-0 z-20 bg-background">
                <TableRow className="bg-muted/60 hover:bg-muted/60">
                  <TableHead className="sticky left-0 z-30 w-12 border-r bg-muted/80 text-center text-muted-foreground">
                    #
                  </TableHead>
                  {viewData.columns.map((column) => {
                    const hasColFilter = Boolean(query.columnFilters[column.col])
                    const isSorted = query.sort?.col === column.col
                    const sortDir = isSorted ? query.sort?.direction : undefined
                    const columnTitle = column.headerText
                      ? `${column.label} · ${column.headerText}`
                      : column.label

                    const triggerButton = (
                      <button
                        type="button"
                        aria-label={t.columnFilterAriaLabel({column: columnTitle}).value}
                        onClick={
                          isDefaultZoom
                            ? undefined
                            : () => openColumnFilterInToolbar(column.col)
                        }
                        className={cn(
                          'inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm transition-colors',
                          hasColFilter || isSorted
                            ? 'bg-muted text-primary ring-1 ring-primary/40'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                        )}
                      >
                        {sortDir === 'asc' ? (
                          <ArrowUpAZ className="size-3.5"/>
                        ) : sortDir === 'desc' ? (
                          <ArrowDownAZ className="size-3.5"/>
                        ) : (
                          <Filter className="size-3"/>
                        )}
                      </button>
                    )

                    return (
                      <TableHead
                        key={column.col}
                        className="min-w-[120px] max-w-[260px] border-r px-2 py-1.5 text-left align-middle last:border-r-0"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex min-w-0 flex-col">
                            <span className="font-mono text-[10px] leading-tight text-muted-foreground">
                              {column.label}
                            </span>
                            {viewData.headerRowIndex !== null ? (
                              <span
                                className="truncate text-xs font-semibold text-foreground"
                                title={column.headerText || column.label}
                              >
                                {column.headerText || '—'}
                              </span>
                            ) : null}
                          </div>

                          {isDefaultZoom ? (
                            <Popover
                              open={inlinePopoverCol === column.col}
                              onOpenChange={(open) =>
                                setInlinePopoverCol(open ? column.col : null)
                              }
                            >
                              <PopoverTrigger asChild>{triggerButton}</PopoverTrigger>
                              <PopoverContent align="end" className="w-auto p-3">
                                <ExcelColumnFilterPanel
                                  column={column}
                                  currentRule={query.columnFilters[column.col]}
                                  sort={query.sort}
                                  fetchDistinctValues={fetchDistinctValues}
                                  onApplyRule={(rule) => setColumnFilter(column.col, rule)}
                                  onChangeSort={setSort}
                                  onClose={() => setInlinePopoverCol(null)}
                                />
                              </PopoverContent>
                            </Popover>
                          ) : (
                            triggerButton
                          )}
                        </div>
                      </TableHead>
                    )
                  })}
                </TableRow>
              </TableHeader>

              <TableBody>
                {visibleRows.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={viewData.maxCols + 1} className="py-12 text-center">
                      <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                        <SearchX className="size-7 text-muted-foreground"/>
                        <span className="text-sm">
                          {isFiltered ? t.emptyFilterTitle : t.emptySheetTitle}
                        </span>
                        {isFiltered ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={resetAllFilters}
                            className="mt-1 h-7 text-xs"
                          >
                            {t.emptyFilterAction}
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  visibleRows.map((row, rowIdx) => {
                    const viewRow = startRow + rowIdx
                    const sourceRowNumber = viewData.rowNumbers[viewRow] ?? viewRow + 1
                    const cells: ReactNode[] = []

                    // 遇到横向合并单元格时跳过同行被覆盖列，避免多渲染空 <td>
                    for (let col = 0; col < viewData.maxCols;) {
                      const rawSpan = colSpanByCell.get(viewRow * viewData.maxCols + col) ?? 1
                      const span = Math.min(Math.max(rawSpan, 1), viewData.maxCols - col)
                      const text = row[col] ?? ''
                      cells.push(
                        <TableCell
                          key={col}
                          colSpan={span}
                          className="min-w-[120px] max-w-[360px] truncate border-r last:border-r-0"
                          title={text.length > 24 ? text : undefined}
                        >
                          {searchNeedle.length > 0 ? renderHighlightedText(text, searchNeedle) : text}
                        </TableCell>,
                      )
                      col += span
                    }

                    return (
                      <TableRow key={`${String(sourceRowNumber)}-${String(viewRow)}`}>
                        <TableCell className="sticky left-0 z-10 border-r bg-background text-center text-xs text-muted-foreground tabular-nums">
                          {sourceRowNumber}
                        </TableCell>
                        {cells}
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          )}
        </div>
      </ScrollArea>

      {/* 底部分页与命中范围栏 */}
      {totalPages > 1 || (isFiltered && viewData.matchedRows > 0) ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/60 px-3 py-2">
          <span className="text-xs text-muted-foreground tabular-nums">
            {viewData.rows.length > 0
              ? t.pageRangeSummary({
                from: String(rangeFrom),
                to: String(rangeTo),
                matched: String(viewData.matchedRows),
              })
              : null}
          </span>

          {totalPages > 1 ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground tabular-nums">
                {t.pageIndicator({current: String(safePageIndex + 1), total: String(totalPages)})}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={safePageIndex === 0}
                onClick={() => setPageIndex(Math.max(0, safePageIndex - 1))}
              >
                <ChevronLeft className="size-4"/>
                {t.previousPage}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={safePageIndex >= totalPages - 1}
                onClick={() => setPageIndex(Math.min(totalPages - 1, safePageIndex + 1))}
              >
                {t.nextPage}
                <ChevronRight className="size-4"/>
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** 安全切分高亮搜索关键字（不使用 dangerouslySetInnerHTML） */
function renderHighlightedText(text: string, needle: string): ReactNode {
  if (!text || !needle) return text
  const lowerText = text.toLowerCase()
  const lowerNeedle = needle.toLowerCase()
  const firstIdx = lowerText.indexOf(lowerNeedle)
  if (firstIdx === -1) return text

  const parts: ReactNode[] = []
  let cursor = 0
  let matchIdx = firstIdx
  let segmentKey = 0

  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      parts.push(text.slice(cursor, matchIdx))
    }
    const endIdx = matchIdx + needle.length
    parts.push(
      <mark
        key={segmentKey++}
        className="rounded-xs bg-accent px-0.5 font-medium text-accent-foreground underline decoration-primary"
      >
        {text.slice(matchIdx, endIdx)}
      </mark>,
    )
    cursor = endIdx
    matchIdx = lowerText.indexOf(lowerNeedle, cursor)
  }

  if (cursor < text.length) {
    parts.push(text.slice(cursor))
  }
  return parts
}
