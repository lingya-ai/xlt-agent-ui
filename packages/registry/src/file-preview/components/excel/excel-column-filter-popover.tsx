'use client'

import {
  ArrowDownAZ,
  ArrowLeft,
  ArrowUpAZ,
  Search,
  X,
} from 'lucide-react'
import {useAgentMessages} from "../../../i18n/runtime"
import {useEffect, useMemo, useRef, useState} from 'react'
import {Badge} from "../../../ui/components/badge"
import {Button} from "../../../ui/components/button"
import {Checkbox} from "../../../ui/components/checkbox"
import {Input} from "../../../ui/components/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../ui/components/select"
import {Spinner} from "../../../ui/components/spinner"
import {Tabs, TabsContent, TabsList, TabsTrigger} from "../../../ui/components/tabs"
import {cn} from "../../../ui/lib/utils"
import {FILTER_DEBOUNCE_MS, MAX_DISTINCT_VALUES} from "./excel-preview-limits"
import {
  isNoopValuesFilter,
  type ColumnConditionFilter,
  type ColumnFilterOperator,
  type ColumnFilterRule,
  type ColumnValuesFilter,
  type ExcelColumnMeta,
  type ExcelColumnType,
  type ExcelDistinctValuesResult,
  type ExcelSortState,
} from "./excel-filter-types"

export interface ExcelColumnFilterPanelProps {
  column: ExcelColumnMeta
  currentRule: ColumnFilterRule | undefined
  sort: ExcelSortState | undefined
  fetchDistinctValues: (col: number, keyword: string) => Promise<ExcelDistinctValuesResult>
  onApplyRule: (rule: ColumnFilterRule | undefined) => void
  onChangeSort: (sort: ExcelSortState | undefined) => void
  onClose: () => void
  /** 在“添加筛选”双步流中显示返回列列表按钮 */
  onBack?: () => void
}

const OPERATORS_BY_TYPE: Record<ExcelColumnType, ColumnFilterOperator[]> = {
  text: [
    'contains',
    'notContains',
    'equals',
    'notEquals',
    'startsWith',
    'endsWith',
    'isEmpty',
    'isNotEmpty',
  ],
  number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'isEmpty', 'isNotEmpty'],
  date: ['on', 'before', 'after', 'between', 'isEmpty', 'isNotEmpty'],
  boolean: ['isTrue', 'isFalse', 'isEmpty', 'isNotEmpty'],
}

const NO_VALUE_OPERATORS = new Set<ColumnFilterOperator>([
  'isEmpty',
  'isNotEmpty',
  'isTrue',
  'isFalse',
])

function getDefaultOperator(colType: ExcelColumnType): ColumnFilterOperator {
  return OPERATORS_BY_TYPE[colType][0] ?? 'contains'
}

function createInitialValuesDraft(rule: ColumnFilterRule | undefined): ColumnValuesFilter {
  if (rule?.mode === 'values') {
    return {
      mode: 'values',
      selectionMode: rule.selectionMode,
      values: [...rule.values],
      includeEmpty: rule.includeEmpty,
    }
  }
  return {
    mode: 'values',
    selectionMode: 'exclude',
    values: [],
    includeEmpty: true,
  }
}

function createInitialConditionDraft(
  rule: ColumnFilterRule | undefined,
  colType: ExcelColumnType,
): ColumnConditionFilter {
  if (rule?.mode === 'condition') {
    return {
      mode: 'condition',
      operator: rule.operator,
      value: rule.value ?? '',
      valueTo: rule.valueTo ?? '',
    }
  }
  return {
    mode: 'condition',
    operator: getDefaultOperator(colType),
    value: '',
    valueTo: '',
  }
}

/**
 * 单列筛选与快捷排序配置面板（支持草稿态 + 点击“应用”提交）。
 *
 * 被列头 Popover 与顶部工具栏“列筛选”抽屉共同复用。
 */
export function ExcelColumnFilterPanel({
  column,
  currentRule,
  sort,
  fetchDistinctValues,
  onApplyRule,
  onChangeSort,
  onClose,
  onBack,
}: ExcelColumnFilterPanelProps) {
  const t = useAgentMessages('excel-preview')
  const [activeTab, setActiveTab] = useState<'values' | 'condition'>(
    currentRule?.mode === 'condition' ? 'condition' : 'values',
  )
  const [valuesDraft, setValuesDraft] = useState<ColumnValuesFilter>(() =>
    createInitialValuesDraft(currentRule),
  )
  const [conditionDraft, setConditionDraft] = useState<ColumnConditionFilter>(() =>
    createInitialConditionDraft(currentRule, column.inferredType),
  )
  const [validationError, setValidationError] = useState<string | null>(null)

  // 去重候选值状态
  const [valueKeyword, setValueKeyword] = useState('')
  const [distinctResult, setDistinctResult] = useState<ExcelDistinctValuesResult | null>(null)
  const [distinctLoading, setDistinctLoading] = useState(false)
  const distinctRequestRef = useRef(0)

  // 切换列或外部规则变动时同步草稿态
  useEffect(() => {
    setActiveTab(currentRule?.mode === 'condition' ? 'condition' : 'values')
    setValuesDraft(createInitialValuesDraft(currentRule))
    setConditionDraft(createInitialConditionDraft(currentRule, column.inferredType))
    setValueKeyword('')
    setValidationError(null)
  }, [column.col, column.inferredType, currentRule])

  // 按需拉取当前列的级联去重候选值（带防抖与竞态保护）
  useEffect(() => {
    if (activeTab !== 'values') return
    const reqId = ++distinctRequestRef.current
    setDistinctLoading(true)

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const result = await fetchDistinctValues(column.col, valueKeyword)
          if (distinctRequestRef.current !== reqId) return
          setDistinctResult(result)
          setDistinctLoading(false)
        } catch {
          if (distinctRequestRef.current !== reqId) return
          setDistinctLoading(false)
        }
      })()
    }, valueKeyword.length === 0 ? 0 : FILTER_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
    }
  }, [activeTab, column.col, fetchDistinctValues, valueKeyword])

  const valueSet = useMemo(() => new Set(valuesDraft.values), [valuesDraft.values])

  const isValueChecked = (value: string): boolean => {
    return valuesDraft.selectionMode === 'include'
      ? valueSet.has(value)
      : !valueSet.has(value)
  }

  const toggleValue = (value: string) => {
    setValuesDraft((prev) => {
      const set = new Set(prev.values)
      if (set.has(value)) set.delete(value)
      else set.add(value)
      return {...prev, values: Array.from(set)}
    })
  }

  const toggleBlank = () => {
    setValuesDraft((prev) => ({...prev, includeEmpty: !prev.includeEmpty}))
  }

  const handleSelectAll = () => {
    if (valueKeyword.trim().length > 0 && distinctResult) {
      // 有搜索关键字时，仅选中当前搜索命中的候选项
      setValuesDraft({
        mode: 'values',
        selectionMode: 'include',
        values: distinctResult.items.map((item) => item.value),
        includeEmpty: false,
      })
      return
    }
    setValuesDraft({
      mode: 'values',
      selectionMode: 'exclude',
      values: [],
      includeEmpty: true,
    })
  }

  const handleClearSelection = () => {
    setValuesDraft({
      mode: 'values',
      selectionMode: 'include',
      values: [],
      includeEmpty: false,
    })
  }

  const isSortedAsc = sort?.col === column.col && sort.direction === 'asc'
  const isSortedDesc = sort?.col === column.col && sort.direction === 'desc'

  const handleToggleSort = (direction: 'asc' | 'desc') => {
    if (sort?.col === column.col && sort.direction === direction) {
      onChangeSort(undefined)
    } else {
      onChangeSort({col: column.col, direction})
    }
  }

  const handleApply = () => {
    if (activeTab === 'values') {
      if (isNoopValuesFilter(valuesDraft)) {
        onApplyRule(undefined)
      } else {
        onApplyRule(valuesDraft)
      }
      onClose()
      return
    }

    const op = conditionDraft.operator
    if (NO_VALUE_OPERATORS.has(op)) {
      setValidationError(null)
      onApplyRule({mode: 'condition', operator: op})
      onClose()
      return
    }

    const val = (conditionDraft.value ?? '').trim()
    const valTo = (conditionDraft.valueTo ?? '').trim()

    if (val.length === 0 || (op === 'between' && valTo.length === 0)) {
      setValidationError(t.requiredValueError.value)
      return
    }

    if (column.inferredType === 'number') {
      const numA = Number(val)
      if (!Number.isFinite(numA)) {
        setValidationError(t.invalidNumberError.value)
        return
      }
      if (op === 'between') {
        const numB = Number(valTo)
        if (!Number.isFinite(numB)) {
          setValidationError(t.invalidNumberError.value)
          return
        }
        if (numA > numB) {
          setValidationError(t.invalidRangeError.value)
          return
        }
      }
    }

    if (column.inferredType === 'date' && op === 'between' && val > valTo) {
      setValidationError(t.invalidRangeError.value)
      return
    }

    setValidationError(null)
    onApplyRule({
      mode: 'condition',
      operator: op,
      value: val,
      valueTo: op === 'between' ? valTo : undefined,
    })
    onClose()
  }

  const handleClearColumn = () => {
    onApplyRule(undefined)
    onClose()
  }

  const columnDisplayName = column.headerText
    ? `${column.label} · ${column.headerText}`
    : column.label

  const typeLabelMap: Record<ExcelColumnType, string> = {
    text: t.typeText.value,
    number: t.typeNumber.value,
    date: t.typeDate.value,
    boolean: t.typeBoolean.value,
  }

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

  const availableOperators = OPERATORS_BY_TYPE[column.inferredType]
  const showSingleInput = !NO_VALUE_OPERATORS.has(conditionDraft.operator)
  const showSecondInput = conditionDraft.operator === 'between'
  const inputType = column.inferredType === 'number'
    ? 'number'
    : column.inferredType === 'date'
      ? 'date'
      : 'text'

  return (
    <div className="flex w-72 flex-col gap-3">
      {/* 顶部列标识与推断类型 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {onBack ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-6 shrink-0"
              onClick={onBack}
              aria-label={t.backToColumns.value}
            >
              <ArrowLeft className="size-3.5"/>
            </Button>
          ) : null}
          <span className="truncate text-sm font-medium text-foreground" title={columnDisplayName}>
            {columnDisplayName}
          </span>
        </div>
        <Badge variant="secondary" className="shrink-0 text-[11px]">
          {typeLabelMap[column.inferredType]}
        </Badge>
      </div>

      {/* 快捷排序 */}
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={isSortedAsc ? 'default' : 'outline'}
          className="h-7 justify-center gap-1 text-xs"
          onClick={() => handleToggleSort('asc')}
        >
          <ArrowUpAZ className="size-3.5"/>
          {t.sortAsc}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={isSortedDesc ? 'default' : 'outline'}
          className="h-7 justify-center gap-1 text-xs"
          onClick={() => handleToggleSort('desc')}
        >
          <ArrowDownAZ className="size-3.5"/>
          {t.sortDesc}
        </Button>
      </div>

      {/* 按值筛选 / 按条件筛选 */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          setActiveTab(val === 'condition' ? 'condition' : 'values')
          setValidationError(null)
        }}
      >
        <TabsList className="grid h-8 w-full grid-cols-2">
          <TabsTrigger value="values" className="text-xs">
            {t.tabByValue}
          </TabsTrigger>
          <TabsTrigger value="condition" className="text-xs">
            {t.tabByCondition}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="values" className="mt-2.5 flex flex-col gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"/>
            <Input
              value={valueKeyword}
              onChange={(event) => setValueKeyword(event.target.value)}
              placeholder={t.searchValuesPlaceholder.value}
              className="h-8 pr-7 pl-8 text-xs"
            />
            {valueKeyword.length > 0 ? (
              <button
                type="button"
                onClick={() => setValueKeyword('')}
                aria-label={t.clearSearch.value}
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5"/>
              </button>
            ) : null}
          </div>

          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                className="cursor-pointer text-primary hover:underline"
              >
                {t.selectAll}
              </button>
              <button
                type="button"
                onClick={handleClearSelection}
                className="cursor-pointer text-muted-foreground hover:text-foreground hover:underline"
              >
                {t.clearSelection}
              </button>
            </div>
            {distinctLoading ? <Spinner className="size-3.5 text-muted-foreground"/> : null}
          </div>

          <div className="max-h-52 overflow-y-auto rounded-md border border-border/70 p-1">
            {distinctLoading && !distinctResult ? (
              <div className="flex h-20 items-center justify-center">
                <Spinner className="size-4 text-muted-foreground"/>
              </div>
            ) : !distinctResult || (distinctResult.items.length === 0 && distinctResult.emptyCount === 0) ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                {t.noDistinctValues}
              </div>
            ) : (
              <div className="flex flex-col gap-0.5">
                {distinctResult.emptyCount > 0 && valueKeyword.trim().length === 0 ? (
                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1 text-xs hover:bg-muted">
                    <span className="flex min-w-0 items-center gap-2">
                      <Checkbox
                        checked={valuesDraft.includeEmpty}
                        onCheckedChange={toggleBlank}
                      />
                      <span className="truncate italic text-muted-foreground">{t.blankValue}</span>
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                      {distinctResult.emptyCount}
                    </span>
                  </label>
                ) : null}

                {distinctResult.items.map((item) => (
                  <label
                    key={item.value}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1 text-xs hover:bg-muted"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Checkbox
                        checked={isValueChecked(item.value)}
                        onCheckedChange={() => toggleValue(item.value)}
                      />
                      <span className="truncate text-foreground" title={item.value}>
                        {item.value}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                      {item.count}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {distinctResult?.truncated ? (
            <p className="text-[11px] leading-snug text-muted-foreground">
              {t.distinctTruncatedNotice({
                shown: String(MAX_DISTINCT_VALUES),
                total: String(distinctResult.totalDistinct),
              })}
            </p>
          ) : null}
        </TabsContent>

        <TabsContent value="condition" className="mt-2.5 flex flex-col gap-2.5">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">{t.operatorLabel}</span>
            <Select
              value={conditionDraft.operator}
              onValueChange={(nextOp) => {
                setConditionDraft((prev) => ({
                  ...prev,
                  operator: nextOp as ColumnFilterOperator,
                }))
                setValidationError(null)
              }}
            >
              <SelectTrigger size="sm" className="w-full text-xs">
                <SelectValue/>
              </SelectTrigger>
              <SelectContent>
                {availableOperators.map((op) => (
                  <SelectItem key={op} value={op} className="text-xs">
                    {operatorLabels[op]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {showSingleInput ? (
            <div className={cn('flex gap-2', showSecondInput ? 'items-center' : 'flex-col')}>
              <Input
                type={inputType}
                value={conditionDraft.value ?? ''}
                onChange={(event) => {
                  setConditionDraft((prev) => ({...prev, value: event.target.value}))
                  setValidationError(null)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') handleApply()
                }}
                placeholder={showSecondInput ? t.minValuePlaceholder.value : t.valuePlaceholder.value}
                className="h-8 text-xs"
              />
              {showSecondInput ? (
                <>
                  <span className="shrink-0 text-xs text-muted-foreground">{t.rangeSeparator}</span>
                  <Input
                    type={inputType}
                    value={conditionDraft.valueTo ?? ''}
                    onChange={(event) => {
                      setConditionDraft((prev) => ({...prev, valueTo: event.target.value}))
                      setValidationError(null)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') handleApply()
                    }}
                    placeholder={t.maxValuePlaceholder.value}
                    className="h-8 text-xs"
                  />
                </>
              ) : null}
            </div>
          ) : null}

          {validationError ? (
            <p className="text-xs text-destructive">{validationError}</p>
          ) : null}
        </TabsContent>
      </Tabs>

      {/* 底部操作区 */}
      <div className="flex items-center justify-between border-t border-border/60 pt-2.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!currentRule}
          onClick={handleClearColumn}
          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          {t.clearColumnFilter}
        </Button>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="h-7 px-2.5 text-xs"
          >
            {t.cancel}
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handleApply}
            className="h-7 px-2.5 text-xs"
          >
            {t.apply}
          </Button>
        </div>
      </div>
    </div>
  )
}
