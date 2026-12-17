'use client'

import {ArrowDownAZ, ArrowUpAZ, Filter, X} from 'lucide-react'
import {useAgentMessages} from "../../../i18n/runtime"
import {Button} from "../../../ui/components/button"
import type {
  ColumnFilterOperator,
  ColumnFilterRule,
  ExcelColumnMeta,
  ExcelSortState,
} from "./excel-filter-types"

export interface ExcelActiveFiltersProps {
  columns: ExcelColumnMeta[]
  columnFilters: Record<number, ColumnFilterRule>
  sort: ExcelSortState | undefined
  onEditColumn: (col: number) => void
  onRemoveColumnFilter: (col: number) => void
  onClearSort: () => void
  onClearAll: () => void
}

/**
 * 已生效筛选与排序条件 Chip 栏。
 *
 * 严格遵循 Chromium 102 对比度规范，采用中性 muted 底色 + 边框 + 语义色图标/文字。
 */
export function ExcelActiveFilters({
  columns,
  columnFilters,
  sort,
  onEditColumn,
  onRemoveColumnFilter,
  onClearSort,
  onClearAll,
}: ExcelActiveFiltersProps) {
  const t = useAgentMessages('excel-preview')
  const filterEntries = Object.entries(columnFilters)
    .map(([colKey, rule]) => ({col: Number(colKey), rule}))
    .filter((entry) => Number.isInteger(entry.col) && columns[entry.col] !== undefined)

  if (filterEntries.length === 0 && !sort) return null

  const operatorLabels: Record<ColumnFilterOperator, string> = {
    contains: t.opContains.value,
    notContains: t.opNotContains.value,
    equals: t.opEquals.value,
    notEquals: t.opNotEquals.value,
    startsWith: t.opStartsWith.value,
    endsWith: t.opEndsWith.value,
    isEmpty: t.opIsEmpty.value,
    isNotEmpty: t.opIsNotEmpty.value,
    eq: t.opEq.value,
    neq: t.opNeq.value,
    gt: t.opGt.value,
    gte: t.opGte.value,
    lt: t.opLt.value,
    lte: t.opLte.value,
    between: t.opBetween.value,
    on: t.opOn.value,
    before: t.opBefore.value,
    after: t.opAfter.value,
    isTrue: t.opIsTrue.value,
    isFalse: t.opIsFalse.value,
  }

  const formatColumnTitle = (col: number): string => {
    const meta = columns[col]
    if (!meta) return ''
    return meta.headerText ? `${meta.label}·${meta.headerText}` : meta.label
  }

  const summarizeRule = (rule: ColumnFilterRule): string => {
    if (rule.mode === 'values') {
      if (rule.selectionMode === 'exclude') {
        const excludedCount = rule.values.length + (rule.includeEmpty ? 0 : 1)
        return t.excludedCountSummary({count: String(excludedCount)}).value
      }
      const labels = [...rule.values]
      if (rule.includeEmpty) labels.push(t.blankValue.value)
      if (labels.length <= 2) return labels.join('、')
      return t.selectedCountSummary({count: String(labels.length)}).value
    }

    const opText = operatorLabels[rule.operator]
    if (
      rule.operator === 'isEmpty' ||
      rule.operator === 'isNotEmpty' ||
      rule.operator === 'isTrue' ||
      rule.operator === 'isFalse'
    ) {
      return opText
    }
    if (rule.operator === 'between') {
      return `${opText} ${rule.value ?? ''} ~ ${rule.valueTo ?? ''}`
    }
    return `${opText} ${rule.value ?? ''}`
  }

  const sortColTitle = sort ? formatColumnTitle(sort.col) : ''

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/60 bg-muted/40 px-3 py-1.5">
      <span className="text-xs text-muted-foreground">{t.activeFiltersLabel}:</span>

      {filterEntries.map(({col, rule}) => {
        const title = formatColumnTitle(col)
        const summary = summarizeRule(rule)
        return (
          <div
            key={col}
            className="inline-flex max-w-full items-center gap-1 rounded-md border border-primary/40 bg-muted px-2 py-0.5 text-xs text-foreground"
          >
            <button
              type="button"
              onClick={() => onEditColumn(col)}
              className="flex min-w-0 cursor-pointer items-center gap-1 hover:underline"
              title={`${title}: ${summary}`}
            >
              <Filter className="size-3 shrink-0 text-primary"/>
              <span className="max-w-[140px] truncate font-medium">{title}:</span>
              <span className="max-w-[180px] truncate text-muted-foreground">{summary}</span>
            </button>
            <button
              type="button"
              onClick={() => onRemoveColumnFilter(col)}
              aria-label={`${t.clearColumnFilter.value} ${title}`}
              className="ml-0.5 shrink-0 cursor-pointer rounded-xs text-muted-foreground hover:text-foreground"
            >
              <X className="size-3"/>
            </button>
          </div>
        )
      })}

      {sort && sortColTitle ? (
        <div className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 text-xs text-foreground">
          <button
            type="button"
            onClick={() => onEditColumn(sort.col)}
            className="flex cursor-pointer items-center gap-1 hover:underline"
          >
            {sort.direction === 'asc' ? (
              <ArrowUpAZ className="size-3 shrink-0 text-primary"/>
            ) : (
              <ArrowDownAZ className="size-3 shrink-0 text-primary"/>
            )}
            <span>
              {sort.direction === 'asc'
                ? t.sortChipAsc({column: sortColTitle})
                : t.sortChipDesc({column: sortColTitle})}
            </span>
          </button>
          <button
            type="button"
            onClick={onClearSort}
            aria-label={t.resetFilters.value}
            className="ml-0.5 shrink-0 cursor-pointer rounded-xs text-muted-foreground hover:text-foreground"
          >
            <X className="size-3"/>
          </button>
        </div>
      ) : null}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onClearAll}
        className="ml-auto h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
      >
        {t.clearAllFilters}
      </Button>
    </div>
  )
}
