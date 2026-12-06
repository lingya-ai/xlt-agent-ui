'use client'

import {ChevronLeft, ChevronRight, Info} from 'lucide-react'
import {useAgentMessages} from "../../../i18n/runtime"
import {useEffect, useState} from 'react'
import {Button} from "../../../ui/components/button"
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
import {MAX_PREVIEW_BYTES, MAX_PREVIEW_COLS, MAX_PREVIEW_ROWS, ROWS_PER_PAGE} from "./excel-preview-limits"
import {ExcelPreviewTooLarge} from "./excel-preview-too-large"
import {useExcelPreviewSource} from "./use-excel-preview-source"
import {PreviewError} from "../preview-error"
import {PreviewLoading} from "../preview-loading"

export type ExcelPreviewProps = PreviewerProps

/**
 * Excel (.xlsx/.xls) 预览器（基于 exceljs）
 *
 * 大表格防护分四层：体积上限拦在解析之前、解析放进 Web Worker 不占主线程、
 * 行列上限截断解析量、分页限制单次渲染的单元格数量。
 */
export function ExcelPreview({source, fileName, config, onDownload, className}: ExcelPreviewProps) {
  const t = useAgentMessages('excel-preview')
  const previewState = usePreviewControls({zoom: config.initialZoom ?? 1})
  const [pageIndex, setPageIndex] = useState(0)
  const tooLarge = source.byteLength > MAX_PREVIEW_BYTES
  const {sheets, sheet, loading, error, activeSheet, setActiveSheet} = useExcelPreviewSource(source, !tooLarge)

  // 切换工作表后回到第一页
  useEffect(() => {
    setPageIndex(0)
  }, [activeSheet, source])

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

  if (error) return <PreviewError error={error} variant="parse" className={className}/>
  if (!sheet || loading) return <PreviewLoading className={className}/>

  const truncated = sheet.totalRows > MAX_PREVIEW_ROWS || sheet.totalColumns > MAX_PREVIEW_COLS
  const totalPages = Math.max(1, Math.ceil(sheet.rows.length / ROWS_PER_PAGE))
  const safePageIndex = Math.min(pageIndex, totalPages - 1)
  const startRow = safePageIndex * ROWS_PER_PAGE
  const visibleRows = sheet.rows.slice(startRow, startRow + ROWS_PER_PAGE)

  // 合并单元格信息转为「全局行号 * 列数 + 列号」索引，避免渲染时逐格查找数组
  const colSpanByCell = new Map<number, number>()
  for (const [row, column, span] of sheet.colSpans) {
    colSpanByCell.set(row * sheet.maxCols + column, span)
  }

  return (
    <div className={cn('flex flex-col min-h-0', className)}>
      {sheets.length > 1 ? (
        <Tabs
          value={String(activeSheet)}
          onValueChange={(value) => setActiveSheet(Number(value))}
          className="border-b bg-background/95"
        >
          <div className="w-full overflow-x-auto">
            <TabsList className="bg-transparent h-9 rounded-none p-0">
              {sheets.map((meta, idx) => (
                <TabsTrigger
                  key={meta.name}
                  value={String(idx)}
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary"
                >
                  {meta.name || `${t.sheetSwitch} ${idx + 1}`}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        </Tabs>
      ) : null}

      {truncated ? (
        <div className="flex items-start gap-2 border-b border-border/60 bg-muted px-3 py-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0"/>
          <span>
            {t.truncatedNotice({
              rows: String(Math.min(sheet.totalRows, MAX_PREVIEW_ROWS)),
              cols: String(Math.min(sheet.totalColumns, MAX_PREVIEW_COLS)),
              totalRows: String(sheet.totalRows),
              totalColumns: String(sheet.totalColumns),
            })}
          </span>
        </div>
      ) : null}

      <ScrollArea
        type="auto"
        horizontalScrollbar
        className="flex-1 min-h-0 min-w-0 bg-muted/20"
      >
        <div
          className="p-4"
          style={{
            zoom: previewState.zoom,
          }}
        >
          <Table
            containerClassName="w-max min-w-full overflow-visible"
            className="w-max min-w-full bg-background border"
          >
            <TableHeader>
              <TableRow>
                <TableHead className="w-12 text-center text-muted-foreground sticky left-0 bg-background">
                  #
                </TableHead>
                {Array.from({length: sheet.maxCols}).map((_, col) => (
                  <TableHead
                    key={col}
                    className="text-center text-muted-foreground min-w-[100px]"
                  >
                    {columnLabel(col)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleRows.map((row, rowIdx) => {
                const globalRow = startRow + rowIdx
                return (
                  <TableRow key={globalRow}>
                    <TableCell className="text-center text-muted-foreground sticky left-0 bg-background">
                      {globalRow + 1}
                    </TableCell>
                    {Array.from({length: sheet.maxCols}).map((_, col) => (
                      <TableCell
                        key={col}
                        colSpan={colSpanByCell.get(globalRow * sheet.maxCols + col) ?? 1}
                        className={cn(
                          'min-w-[100px]',
                          globalRow === 0 && 'font-semibold bg-muted/50',
                        )}
                      >
                        {row[col] ?? ''}
                      </TableCell>
                    ))}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      </ScrollArea>

      {totalPages > 1 ? (
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/60 px-3 py-2">
          <span className="text-xs text-muted-foreground">
            {t.pageIndicator({current: String(safePageIndex + 1), total: String(totalPages)})}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={safePageIndex === 0}
            onClick={() => setPageIndex(Math.max(0, safePageIndex - 1))}
          >
            <ChevronLeft className="size-4"/>
            {t.previousPage}
          </Button>
          <Button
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
  )
}

/**
 * 列索引转字母（0 -> A, 26 -> AA）
 */
function columnLabel(index: number): string {
  let label = ''
  let n = index
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label
    n = Math.floor(n / 26) - 1
  }
  return label
}
