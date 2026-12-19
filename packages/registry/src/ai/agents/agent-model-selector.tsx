'use client'

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {useAgentMessages} from "../../i18n/runtime"
import {BrainIcon, CheckIcon, ChevronDownIcon} from 'lucide-react'

import {Badge} from "../../ui/components/badge"
import {Button} from "../../ui/components/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "../../ui/components/command"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../ui/components/dropdown-menu"
import {Popover, PopoverContent, PopoverTrigger} from "../../ui/components/popover"
import {cn} from "../../ui/lib/utils"

import {getDefaultModelSelectionKey} from "../hooks/use-chat/use-agents-config"
import {
  getFallbackEnabledThinkingLevel,
  getSupportedLevelsOrdered,
  getThinkingControlMode,
  normalizeThinkingCapabilityConfig,
  resolveThinkingSelectionForModel,
  ThinkingLevel,
  type ThinkingCapabilityConfig,
} from "../lib/thinking"
import {useAiChatConfigContext} from "./config"

// ============ Types ============

/** 级联选择器选项 */
export interface CascaderOption {
  /** 选项唯一标识 */
  value: string
  /** 选项显示文本 */
  label: string
  /** 选项描述 */
  description?: string
  /** 制造商/来源，显示在选项右侧 */
  maker?: string
  /** 是否支持思考模式（用于展示能力提示并回传给父组件） */
  thinkingMode?: boolean
  /** 思考能力配置（用于回传给父组件渲染档位控件） */
  thinkingConfig?: ThinkingCapabilityConfig | null
}

/** 级联选择器分组 */
export interface CascaderGroup {
  /** 分组唯一标识 */
  id: string | number
  /** 分组显示文本 */
  label: string
  /** 分组下的选项列表 */
  options: CascaderOption[]
}

/** 已选中的模型信息，回传给父组件 */
export interface SelectedModel {
  /** 密钥组 ID */
  keyGroupId: number
  /** 模型名称 */
  model: string
  /** 是否支持思考模式 */
  thinkingMode: boolean
  /** 思考能力配置 */
  thinkingConfig?: ThinkingCapabilityConfig | null
}

/** 统一模型与思考选择状态（模型 + 思考开关 + 思考等级原子组合） */
export interface AgentModelSelection {
  /** 当前选中的模型信息（无可用模型时为 undefined） */
  model: SelectedModel | undefined
  /** 是否开启深度思考 */
  thinking: boolean
  /** 当前选中的思考等级（关闭思考或纯开关模型时为 null） */
  thinkingLevel: ThinkingLevel | null
}

/** 受控两步级联模型选择器属性 */
export interface CascaderModelSelectorProps {
  /** 级联分组列表（密钥组 → 模型） */
  groups: CascaderGroup[]
  /** 当前已确认选中的分组 ID（受控） */
  selectedGroupId?: string | number
  /** 当前已确认选中的模型值（受控） */
  selectedModelValue?: string
  /** 最终选中模型时触发（中间浏览切换分组不会触发） */
  onSelect?: (groupId: string | number, option: CascaderOption) => void
  /** 触发器占位文本 */
  placeholder?: string
  /** 触发器文本展示模式：model 仅显示模型名（默认），groupAndModel 显示「密钥组 / 模型名」 */
  displayMode?: 'model' | 'groupAndModel'
  /** 触发器按钮变体（默认 ghost） */
  triggerVariant?: 'ghost' | 'outline'
  /** 触发器按钮尺寸（默认 sm） */
  triggerSize?: 'sm' | 'default'
  /** 下拉弹窗内容容器样式覆盖 */
  contentClassName?: string
  disabled?: boolean
  className?: string
}

/**
 * 统一模型与思考选择器属性
 *
 * 从 AiChatConfigContext 读取模型数据，自包含处理模型切换、默认配置初始化、
 * 思考开关与思考等级原子钳位及会话内按模型记忆偏好。
 */
export interface AgentModelSelectorProps {
  /** 统一选择变更回调（模型、思考开关与思考等级同步原子更新） */
  onSelectionChange?: (selection: AgentModelSelection) => void
  /** 模型变更回调（兼容保留，模型初始化或切换时同步触发） */
  onModelChange?: (selected: SelectedModel | undefined) => void
  /** 是否允许切换模型（默认 true） */
  showModelSelection?: boolean
  /** 是否允许配置思考开关与等级（默认 true） */
  showThinkingControl?: boolean
  /** 触发器占位文本 */
  placeholder?: string
  disabled?: boolean
  className?: string
}

type Step = 'group' | 'option'

function getModelMemoryKey(keyGroupId: number, model: string): string {
  return `${keyGroupId}:${model}`
}

/**
 * 受控两步级联模型选择器（选密钥组 → 选模型）。
 *
 * 供内部工具配置弹窗等表单场景复用：
 * - 第一步搜索并选择密钥组；
 * - 第二步顶栏返回 + 搜索并选择模型（右侧展示模型供应商 `maker`）；
 * - 中间浏览不会修改外部状态，仅点击最终模型项时触发 `onSelect`。
 */
export function CascaderModelSelector({
  groups,
  selectedGroupId,
  selectedModelValue,
  onSelect,
  placeholder,
  displayMode = 'model',
  triggerVariant = 'ghost',
  triggerSize = 'sm',
  contentClassName,
  disabled,
  className,
}: CascaderModelSelectorProps): React.ReactElement {
  const t = useAgentMessages('agent-model-selector')

  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('group')
  const [activeGroupId, setActiveGroupId] = useState<string | number | undefined>()

  // 当前活跃分组（内部浏览用）
  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId),
    [groups, activeGroupId],
  )

  // 已确认选中的分组
  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId),
    [groups, selectedGroupId],
  )

  // 已确认选中的选项
  const selectedOption = useMemo(
    () => selectedGroup?.options.find((o) => o.value === selectedModelValue),
    [selectedGroup, selectedModelValue],
  )

  const hasSelection = Boolean(selectedOption || selectedModelValue)

  // 触发器文本
  const triggerText = useMemo(() => {
    if (displayMode === 'groupAndModel') {
      if (selectedGroup && selectedModelValue) {
        const modelLabel = selectedOption?.label ?? selectedModelValue
        return `${selectedGroup.label} / ${modelLabel}`
      }
      if (selectedOption) return selectedOption.label
      if (selectedModelValue) return selectedModelValue
      return placeholder ?? t.placeholder.value
    }
    if (selectedOption) return selectedOption.label
    if (selectedModelValue) return selectedModelValue
    return placeholder ?? t.placeholder.value
  }, [displayMode, selectedGroup, selectedOption, selectedModelValue, placeholder, t])

  // Popover 开关：打开时初始化步骤（若当前选中分组在列表中有效则直接进入模型列表）
  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen)
      if (nextOpen) {
        const hasValidSelectedGroup =
          selectedGroupId !== undefined && groups.some((g) => g.id === selectedGroupId)
        setStep(hasValidSelectedGroup ? 'option' : 'group')
        setActiveGroupId(hasValidSelectedGroup ? selectedGroupId : undefined)
      }
    },
    [groups, selectedGroupId],
  )

  // 选择分组 → 进入选项步骤
  const handleSelectGroup = useCallback((id: string | number) => {
    setActiveGroupId(id)
    setStep('option')
  }, [])

  // 选择选项 → 提交选中状态
  const handleSelectOption = useCallback(
    (option: CascaderOption) => {
      if (activeGroupId === undefined) return
      onSelect?.(activeGroupId, option)
      setOpen(false)
    },
    [activeGroupId, onSelect],
  )

  // 返回分组列表
  const handleBack = useCallback(() => setStep('group'), [])

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={triggerVariant}
          size={triggerSize}
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            triggerVariant === 'ghost'
              ? 'min-w-0 max-w-40 shrink-0 justify-between px-2 font-normal text-xs text-muted-foreground shadow-none hover:bg-muted hover:text-foreground'
              : 'h-9 w-full min-w-0 justify-between px-3 font-normal text-xs',
            triggerVariant === 'outline' && !hasSelection && 'text-muted-foreground',
            className,
          )}
        >
          <span className="truncate">{triggerText}</span>
          <ChevronDownIcon className="ml-1 size-3 shrink-0 opacity-60" aria-hidden="true"/>
        </Button>
      </PopoverTrigger>
      <PopoverContent className={cn('p-0', contentClassName)} align="start">
        {step === 'group' ? (
          <Command shouldFilter>
            <CommandInput placeholder={t.searchMaker.value}/>
            <CommandList>
              {groups.length === 0 ? (
                <div className="flex items-center justify-center py-6">
                  <span className="text-xs text-muted-foreground">{t.noMakers}</span>
                </div>
              ) : (
                <CommandGroup>
                  {groups.map((g) => (
                    <CommandItem
                      key={g.id}
                      value={g.label}
                      onSelect={() => handleSelectGroup(g.id)}
                      className="text-xs"
                    >
                      <span className="truncate">{g.label}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        ) : (
          <div className="flex flex-col">
            {/* 顶栏：返回 + 分组名称 */}
            <div className="flex items-center gap-2 border-b px-3 py-2">
              <Button type="button" variant="ghost" size="icon" className="h-6 w-6 shrink-0" onClick={handleBack}>
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="m15 18-6-6 6-6"/>
                </svg>
              </Button>
              <span className="truncate text-xs font-medium">{activeGroup?.label ?? ''}</span>
            </div>
            {/* 选项列表 */}
            {(activeGroup?.options ?? []).length === 0 ? (
              <div className="flex items-center justify-center py-6">
                <span className="text-xs text-muted-foreground">{t.noModels}</span>
              </div>
            ) : (
              <Command shouldFilter>
                <CommandInput placeholder={t.searchModel.value}/>
                <CommandList>
                  <CommandEmpty>
                    <span className="text-xs">{t.noModels}</span>
                  </CommandEmpty>
                  <CommandGroup>
                    {activeGroup?.options.map((opt) => (
                      <CommandItem
                        key={opt.value}
                        value={`${opt.value} ${opt.label ?? ''} ${opt.maker ?? ''}`}
                        onSelect={() => handleSelectOption(opt)}
                        className="text-xs"
                      >
                        <span className="truncate">{opt.label}</span>
                        {opt.maker && (
                          <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">{opt.maker}</span>
                        )}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

/**
 * 统一聊天模型与思考选择器 — 一体双段胶囊（左：单层平铺跨组模型列表；右：轻量思考开关/档位菜单）。
 *
 * 采用主流开源与旗舰 AI 客户端标准交互：
 * - 左段「模型选择」：单层按密钥组分组 + 全局跨组搜索，点击任意模型立即生效并自动关闭；
 * - 右段「思考控制」：仅当前模型支持思考时紧邻呈现，纯开关模型 1 次点击直切，分级模型展开紧凑档位菜单点选即关；
 * - 状态收敛：以 `(model, thinking, thinkingLevel)` 为单一事实源，并在当前会话内按模型记忆用户的思考档位偏好。
 */
export function AgentModelSelector({
  onSelectionChange,
  onModelChange,
  showModelSelection = true,
  showThinkingControl = true,
  placeholder,
  disabled,
  className,
}: AgentModelSelectorProps): React.ReactElement | null {
  const {config} = useAiChatConfigContext()
  const t = useAgentMessages('agent-model-selector')

  const [modelPopoverOpen, setModelPopoverOpen] = useState(false)

  // 过滤空组后的可用模型分组
  const groups: CascaderGroup[] = useMemo(
    () =>
      config.modelConfig.modelKeyGroups
        .filter((group) => group.models.length > 0)
        .map((group) => ({
          id: group.keyGroupId,
          label: group.keyGroupName,
          options: group.models.map((m) => ({
            value: m.modelName,
            label: m.modelLabel || m.modelName,
            description: m.modelDescription,
            maker: m.maker,
            thinkingMode: m.thinkingMode,
            thinkingConfig: m.thinkingConfig ?? null,
          })),
        })),
    [config],
  )

  const totalOptionsCount = useMemo(
    () => groups.reduce((sum, g) => sum + g.options.length, 0),
    [groups],
  )

  const {defaultModel: defaultModelConfig} = config.modelConfig
  const defaultModelSelectionKey = getDefaultModelSelectionKey(defaultModelConfig)
  const initSyncKey = `${defaultModelSelectionKey}|${totalOptionsCount > 0 ? 'ready' : 'empty'}`

  const [selection, setSelection] = useState<AgentModelSelection>(() => ({
    model: undefined,
    thinking: defaultModelConfig?.thinking === true,
    thinkingLevel:
      defaultModelConfig?.thinking === true
        ? (defaultModelConfig.thinkingLevel ?? null)
        : null,
  }))
  const selectionRef = useRef<AgentModelSelection>(selection)
  const initializedSyncKeyRef = useRef<string | undefined>(undefined)
  // 会话内按「密钥组:模型」记忆用户手动调整过的思考开关与档位
  const modelThinkingMemoryRef = useRef<
    Map<string, {thinking: boolean; thinkingLevel: ThinkingLevel | null}>
  >(new Map())

  // 有效默认配置变化或模型列表首次就绪时原子初始化；普通列表刷新不覆盖用户手动选择。
  useEffect(() => {
    if (initializedSyncKeyRef.current === initSyncKey) return
    modelThinkingMemoryRef.current.clear()

    if (groups.length === 0 || totalOptionsCount === 0) {
      const emptySelection: AgentModelSelection = {
        model: undefined,
        thinking: false,
        thinkingLevel: null,
      }
      selectionRef.current = emptySelection
      setSelection(emptySelection)
      onSelectionChange?.(emptySelection)
      onModelChange?.(undefined)
      initializedSyncKeyRef.current = initSyncKey
      return
    }

    const defaultCfg = defaultModelConfig
    let targetGroup = groups[0]!
    let targetOption = targetGroup.options[0]

    if (defaultCfg) {
      const matchedGroup = groups.find((g) => g.id === defaultCfg.keyGroupId)
      if (matchedGroup?.options.length) {
        targetGroup = matchedGroup
        // 优先精确匹配 defaultCfg.model，匹配不到时回退到该组的第一个模型
        targetOption =
          matchedGroup.options.find((o) => o.value === defaultCfg.model) ??
          matchedGroup.options[0]!
      }
    }

    if (!targetOption) return

    const targetModel: SelectedModel = {
      keyGroupId: Number(targetGroup.id),
      model: targetOption.value,
      thinkingMode: Boolean(targetOption.thinkingMode),
      thinkingConfig: targetOption.thinkingConfig ?? null,
    }
    const resolvedThinking = resolveThinkingSelectionForModel(
      targetModel,
      defaultCfg
        ? {
            thinking: defaultCfg.thinking ?? null,
            thinkingLevel: defaultCfg.thinkingLevel ?? null,
          }
        : null,
    )
    const nextSelection: AgentModelSelection = {
      model: targetModel,
      thinking: resolvedThinking.thinking,
      thinkingLevel: resolvedThinking.thinkingLevel,
    }

    selectionRef.current = nextSelection
    setSelection(nextSelection)
    onSelectionChange?.(nextSelection)
    onModelChange?.(targetModel)
    initializedSyncKeyRef.current = initSyncKey
  }, [defaultModelConfig, groups, initSyncKey, onModelChange, onSelectionChange, totalOptionsCount])

  const handleSelectModel = useCallback(
    (groupId: string | number, option: CascaderOption) => {
      const numericGroupId = Number(groupId)
      const nextModel: SelectedModel = {
        keyGroupId: numericGroupId,
        model: option.value,
        thinkingMode: Boolean(option.thinkingMode),
        thinkingConfig: option.thinkingConfig ?? null,
      }
      const remembered = modelThinkingMemoryRef.current.get(
        getModelMemoryKey(numericGroupId, option.value),
      )
      const inheritedThinking = selectionRef.current.model?.thinkingMode
        ? {
            thinking: selectionRef.current.thinking,
            thinkingLevel: selectionRef.current.thinkingLevel,
          }
        : null
      const resolvedThinking = resolveThinkingSelectionForModel(
        nextModel,
        remembered ?? inheritedThinking,
      )
      const nextSelection: AgentModelSelection = {
        model: nextModel,
        thinking: resolvedThinking.thinking,
        thinkingLevel: resolvedThinking.thinkingLevel,
      }
      selectionRef.current = nextSelection
      setSelection(nextSelection)
      onSelectionChange?.(nextSelection)
      onModelChange?.(nextModel)
      setModelPopoverOpen(false)
    },
    [onModelChange, onSelectionChange],
  )

  const handleThinkingChange = useCallback(
    (nextThinking: {thinking: boolean; thinkingLevel: ThinkingLevel | null}) => {
      const currentModel = selectionRef.current.model
      if (!currentModel) return
      const resolved = resolveThinkingSelectionForModel(currentModel, nextThinking)
      modelThinkingMemoryRef.current.set(
        getModelMemoryKey(currentModel.keyGroupId, currentModel.model),
        resolved,
      )
      const nextSelection: AgentModelSelection = {
        model: currentModel,
        thinking: resolved.thinking,
        thinkingLevel: resolved.thinkingLevel,
      }
      selectionRef.current = nextSelection
      setSelection(nextSelection)
      onSelectionChange?.(nextSelection)
    },
    [onSelectionChange],
  )

  const selectedModel = selection.model
  const thinkingModeState = showThinkingControl
    ? getThinkingControlMode(selectedModel?.thinkingMode, selectedModel?.thinkingConfig)
    : 'HIDDEN'
  const canShowModel = showModelSelection && totalOptionsCount > 0
  const canSwitchModel = showModelSelection && totalOptionsCount > 1
  const canShowThinking = showThinkingControl && thinkingModeState !== 'HIDDEN'

  // 无可用模型，或模型展示与思考控制均关闭时隐藏触发器（初始化逻辑已在上方执行）
  if (totalOptionsCount === 0 || (!canShowModel && !canShowThinking)) {
    return null
  }

  const selectedOption = groups
    .find((g) => g.id === selectedModel?.keyGroupId)
    ?.options.find((o) => o.value === selectedModel?.model)
  const selectedModelLabel =
    selectedOption?.label ?? selectedModel?.model ?? placeholder ?? t.placeholder.value

  const normalizedThinkingConfig = normalizeThinkingCapabilityConfig(selectedModel?.thinkingConfig)
  const supportedLevels = getSupportedLevelsOrdered(normalizedThinkingConfig)
  const isThinkingActive =
    thinkingModeState === 'LEVELS_ALWAYS_ON' ||
    thinkingModeState === 'ALWAYS_ON_READONLY' ||
    selection.thinking
  const activeLevel =
    isThinkingActive &&
    selection.thinkingLevel &&
    supportedLevels.includes(selection.thinkingLevel)
      ? selection.thinkingLevel
      : isThinkingActive
        ? (normalizedThinkingConfig.defaultLevel ??
          getFallbackEnabledThinkingLevel(supportedLevels))
        : null

  const getLevelLabel = (level: ThinkingLevel): string => {
    switch (level) {
      case ThinkingLevel.MINIMAL:
        return t.levels.MINIMAL.value
      case ThinkingLevel.LOW:
        return t.levels.LOW.value
      case ThinkingLevel.MEDIUM:
        return t.levels.MEDIUM.value
      case ThinkingLevel.HIGH:
        return t.levels.HIGH.value
      case ThinkingLevel.XHIGH:
        return t.levels.XHIGH.value
      case ThinkingLevel.MAX:
        return t.levels.MAX.value
    }
  }

  const activeLevelLabel = activeLevel ? getLevelLabel(activeLevel) : null

  const thinkingAriaLabel = (() => {
    if (thinkingModeState === 'ALWAYS_ON_READONLY') {
      return t.alwaysOnHint.value
    }
    if (thinkingModeState === 'TOGGLE') {
      return `${t.thinking.value}`
    }
    if (!isThinkingActive) {
      return `${t.thinkingLevelLabel.value}: ${t.off.value}`
    }
    return activeLevelLabel
      ? `${t.thinkingLevelLabel.value}: ${activeLevelLabel}`
      : t.thinkingLevelLabel.value
  })()

  // 模型选择段：多模型可切换时为平铺跨组 Popover；单模型但开启模型展示时为静态模型名
  const modelSegment = canSwitchModel ? (
    <Popover open={modelPopoverOpen} onOpenChange={setModelPopoverOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={modelPopoverOpen}
          aria-label={selectedModelLabel}
          title={selectedModelLabel}
          disabled={disabled}
          className="inline-flex h-8 min-w-0 flex-1 items-center justify-between gap-1 rounded-md px-2 text-xs font-normal text-muted-foreground shadow-none transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
        >
          <span className="min-w-0 truncate">{selectedModelLabel}</span>
          <ChevronDownIcon className="size-3 shrink-0 opacity-60" aria-hidden="true"/>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="end">
        <Command shouldFilter>
          <CommandInput placeholder={t.searchModel.value}/>
          <CommandList className="max-h-72">
            <CommandEmpty>
              <span className="text-xs">{t.noModels}</span>
            </CommandEmpty>
            {groups.map((group) => (
              <CommandGroup
                key={group.id}
                heading={groups.length > 1 ? group.label : undefined}
              >
                {group.options.map((opt) => {
                  const isSelected =
                    group.id === selectedModel?.keyGroupId && opt.value === selectedModel?.model
                  return (
                    <CommandItem
                      key={`${group.id}:${opt.value}`}
                      value={`${group.label} ${opt.value} ${opt.label} ${opt.maker ?? ''}`}
                      onSelect={() => handleSelectModel(group.id, opt)}
                      className="gap-1.5 text-xs"
                    >
                      <CheckIcon
                        className={cn(
                          'size-3.5 shrink-0 text-primary',
                          isSelected ? 'opacity-100' : 'opacity-0',
                        )}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 truncate">{opt.label}</span>
                      <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-2">
                        {opt.thinkingMode && (
                          <BrainIcon
                            className="size-3 shrink-0 text-muted-foreground/80"
                            aria-hidden="true"
                          />
                        )}
                        {opt.maker && (
                          <span className="text-[11px] text-muted-foreground">{opt.maker}</span>
                        )}
                      </span>
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  ) : showModelSelection ? (
    <span
      title={selectedModelLabel}
      className="inline-flex h-8 min-w-0 items-center truncate px-2 text-xs text-muted-foreground"
    >
      <span className="min-w-0 truncate">{selectedModelLabel}</span>
    </span>
  ) : null

  // 思考控制段：按 5 种形态精准匹配（纯开关 1-click 直切，分级模型紧凑 DropdownMenu）
  const thinkingSegment = (() => {
    if (!canShowThinking) return null

    if (thinkingModeState === 'TOGGLE') {
      return (
        <button
          type="button"
          aria-label={thinkingAriaLabel}
          aria-pressed={selection.thinking}
          title={
            selection.thinking
              ? `${t.thinking.value}`
              : `${t.thinking.value}: ${t.off.value}`
          }
          disabled={disabled}
          onClick={() =>
            handleThinkingChange({
              thinking: !selection.thinking,
              thinkingLevel: null,
            })
          }
          className={cn(
            'inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md px-2 text-xs font-normal shadow-none transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
            selection.thinking
              ? 'text-muted-foreground'
              : 'text-muted-foreground/60',
          )}
        >
          <BrainIcon className="size-3.5 shrink-0" aria-hidden="true"/>
          <span className="whitespace-nowrap">
            {selection.thinking ? t.on.value : t.off.value}
          </span>
        </button>
      )
    }

    if (thinkingModeState === 'ALWAYS_ON_READONLY') {
      return (
        <span
          role="status"
          aria-label={thinkingAriaLabel}
          title={t.alwaysOnHint.value}
          className="inline-flex h-8 shrink-0 cursor-default items-center justify-center gap-1 rounded-md px-2 text-xs font-normal text-muted-foreground"
        >
          <BrainIcon className="size-3.5 shrink-0" aria-hidden="true"/>
          <span className="whitespace-nowrap">{t.alwaysOnBadge.value}</span>
        </span>
      )
    }

    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={thinkingAriaLabel}
            aria-pressed={isThinkingActive}
            title={thinkingAriaLabel}
            disabled={disabled}
            className={cn(
              'inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-normal shadow-none transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
              isThinkingActive
                ? 'text-muted-foreground'
                : 'text-muted-foreground/60',
            )}
          >
            <BrainIcon className="size-3.5 shrink-0" aria-hidden="true"/>
            <span className="whitespace-nowrap">
              {isThinkingActive ? (activeLevelLabel ?? t.on.value) : t.off.value}
            </span>
            <ChevronDownIcon className="size-3 shrink-0 opacity-65" aria-hidden="true"/>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-36">
          <DropdownMenuLabel className="flex items-center justify-between gap-2 text-xs font-normal text-muted-foreground">
            <span>{t.thinkingLevelLabel.value}</span>
            {thinkingModeState === 'LEVELS_ALWAYS_ON' && (
              <Badge variant="secondary" className="h-4 px-1 text-[10px] font-normal">
                {t.alwaysOnBadge.value}
              </Badge>
            )}
          </DropdownMenuLabel>
          {thinkingModeState === 'LEVELS_OPTIONAL' && (
            <>
              <DropdownMenuItem
                onSelect={() => handleThinkingChange({thinking: false, thinkingLevel: null})}
                className="flex items-center justify-between text-xs"
              >
                <span>{t.off.value}</span>
                {!selection.thinking && (
                  <CheckIcon className="size-3.5 text-primary" aria-hidden="true"/>
                )}
              </DropdownMenuItem>
              <DropdownMenuSeparator/>
            </>
          )}
          {supportedLevels.map((level) => {
            const selected = isThinkingActive && activeLevel === level
            return (
              <DropdownMenuItem
                key={level}
                onSelect={() => handleThinkingChange({thinking: true, thinkingLevel: level})}
                className="flex items-center justify-between text-xs"
              >
                <span>{getLevelLabel(level)}</span>
                {selected && <CheckIcon className="size-3.5 text-primary" aria-hidden="true"/>}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    )
  })()

  // 仅模型选择且无思考段时保持轻量无边框外观；包含思考段时以统一圆角胶囊包裹
  if (!thinkingSegment) {
    return (
      <div className={cn('inline-flex min-w-0 max-w-44 shrink-0 items-center', className)}>
        {modelSegment}
      </div>
    )
  }

  return (
    <div
      className={cn(
        'inline-flex h-8 min-w-0 max-w-60 shrink-0 items-center gap-0.5',
        className,
      )}
    >
      {modelSegment}
      {modelSegment && (
        <span className="h-3.5 w-px shrink-0 bg-border/60" aria-hidden="true"/>
      )}
      {thinkingSegment}
    </div>
  )
}
