"use client"

import * as React from "react"
import {Separator as SeparatorPrimitive} from "@base-ui/react/separator"
import {SearchIcon} from "lucide-react"

import {useAgentMessages} from "../../i18n/runtime"

import {cn} from "../lib/utils"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./dialog"

type CommandFilter = (
  value: string,
  search: string,
  keywords?: string[]
) => number

interface RegisteredCommandItem {
  id: string
  value: string
  groupId: string | null
  disabled: boolean
  onSelect?: (value: string) => void
}

interface CommandVisibilityState {
  mounted: boolean
  totalVisible: number
  groupCounts: Record<string, number>
  activeItemId: string | undefined
}

interface CommandContextValue {
  listId: string
  label?: string
  shouldFilter: boolean
  filter: CommandFilter
  search: string
  setSearch: (next: string) => void
  activeValue: string
  setActiveValue: (next: string) => void
  disablePointerSelection: boolean
  listRef: React.RefObject<HTMLDivElement | null>
  visibility: CommandVisibilityState
  registerItem: (key: string, item: RegisteredCommandItem) => void
  unregisterItem: (key: string) => void
}

const CommandContext = React.createContext<CommandContextValue | null>(null)
const CommandGroupContext = React.createContext<string | null>(null)

function useCommandContext(componentName: string): CommandContextValue {
  const ctx = React.useContext(CommandContext)
  if (!ctx) {
    throw new Error(`${componentName} must be used within <Command>`)
  }
  return ctx
}

function extractTextContent(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(extractTextContent).join(" ")
  if (React.isValidElement<{children?: React.ReactNode}>(node)) {
    return extractTextContent(node.props.children)
  }
  return ""
}

function defaultCommandFilter(
  value: string,
  search: string,
  keywords?: string[]
): number {
  const normalizedSearch = search.trim().toLowerCase()
  if (!normalizedSearch) return 1

  const haystack = [value, ...(keywords ?? [])]
    .join(" ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()

  if (!haystack) return 0
  if (haystack.includes(normalizedSearch)) return 1

  const terms = normalizedSearch.split(/\s+/).filter(Boolean)
  if (terms.length === 0) return 1
  return terms.every((term) => haystack.includes(term)) ? 0.5 : 0
}

function mergeRefs<T>(
  ...refs: Array<React.Ref<T> | undefined>
): React.RefCallback<T> {
  return (node) => {
    for (const ref of refs) {
      if (!ref) continue
      if (typeof ref === "function") {
        ref(node)
      } else {
        ;(ref as React.MutableRefObject<T | null>).current = node
      }
    }
  }
}

function areGroupCountsEqual(
  a: Record<string, number>,
  b: Record<string, number>
): boolean {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  for (const key of keysA) {
    if (a[key] !== b[key]) return false
  }
  return true
}

function matchesItemValue(itemValue: string, activeValue: string): boolean {
  if (!activeValue) return false
  return (
    itemValue === activeValue ||
    itemValue.toLowerCase() === activeValue.toLowerCase()
  )
}

interface CommandProps extends Omit<React.ComponentProps<"div">, "onChange"> {
  label?: string
  shouldFilter?: boolean
  filter?: CommandFilter
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  loop?: boolean
  disablePointerSelection?: boolean
}

function Command({
  className,
  label,
  shouldFilter = true,
  filter = defaultCommandFilter,
  value: controlledValue,
  defaultValue = "",
  onValueChange,
  loop = true,
  disablePointerSelection = false,
  onKeyDown,
  ...props
}: CommandProps) {
  const listId = React.useId()
  const listRef = React.useRef<HTMLDivElement | null>(null)
  const itemsRef = React.useRef<Map<string, RegisteredCommandItem>>(new Map())

  const [search, setSearch] = React.useState("")
  const [uncontrolledActiveValue, setUncontrolledActiveValue] =
    React.useState(defaultValue)
  const isControlled = controlledValue !== undefined
  const activeValue = isControlled ? controlledValue : uncontrolledActiveValue

  const activeValueRef = React.useRef(activeValue)
  const isControlledRef = React.useRef(isControlled)
  const onValueChangeRef = React.useRef(onValueChange)

  React.useLayoutEffect(() => {
    activeValueRef.current = activeValue
    isControlledRef.current = isControlled
    onValueChangeRef.current = onValueChange
  })

  const setActiveValue = React.useCallback((next: string) => {
    activeValueRef.current = next
    if (!isControlledRef.current) {
      setUncontrolledActiveValue(next)
    }
    onValueChangeRef.current?.(next)
  }, [])

  const [visibility, setVisibility] = React.useState<CommandVisibilityState>({
    mounted: false,
    totalVisible: 0,
    groupCounts: {},
    activeItemId: undefined,
  })

  const syncFromRegistry = React.useCallback(() => {
    const items = itemsRef.current
    const groupCounts: Record<string, number> = {}
    for (const item of items.values()) {
      if (item.groupId) {
        groupCounts[item.groupId] = (groupCounts[item.groupId] ?? 0) + 1
      }
    }

    const enabledDomItems = listRef.current
      ? Array.from(
          listRef.current.querySelectorAll<HTMLElement>(
            '[data-slot="command-item"]:not([data-disabled="true"])'
          )
        )
      : []

    let currentActive = activeValueRef.current
    if (!isControlledRef.current) {
      const hasCurrent = enabledDomItems.some((el) =>
        matchesItemValue(el.getAttribute("data-value") ?? "", currentActive)
      )
      if (!hasCurrent) {
        const firstValue =
          enabledDomItems[0]?.getAttribute("data-value") ?? ""
        if (firstValue !== currentActive) {
          currentActive = firstValue
          activeValueRef.current = firstValue
          setUncontrolledActiveValue(firstValue)
          onValueChangeRef.current?.(firstValue)
        }
      }
    }

    let activeItemId: string | undefined
    if (currentActive) {
      for (const item of items.values()) {
        if (matchesItemValue(item.value, currentActive)) {
          activeItemId = item.id
          break
        }
      }
    }

    const totalVisible = items.size
    setVisibility((prev) => {
      if (
        prev.mounted &&
        prev.totalVisible === totalVisible &&
        prev.activeItemId === activeItemId &&
        areGroupCountsEqual(prev.groupCounts, groupCounts)
      ) {
        return prev
      }
      return {
        mounted: true,
        totalVisible,
        groupCounts,
        activeItemId,
      }
    })
  }, [])

  const registerItem = React.useCallback(
    (key: string, item: RegisteredCommandItem) => {
      itemsRef.current.set(key, item)
      syncFromRegistry()
    },
    [syncFromRegistry]
  )

  const unregisterItem = React.useCallback(
    (key: string) => {
      if (itemsRef.current.delete(key)) {
        syncFromRegistry()
      }
    },
    [syncFromRegistry]
  )

  React.useLayoutEffect(() => {
    syncFromRegistry()
  }, [activeValue, search, shouldFilter, syncFromRegistry])

  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(event)
      if (
        event.defaultPrevented ||
        event.nativeEvent.isComposing ||
        event.keyCode === 229
      ) {
        return
      }

      const listEl = listRef.current
      if (!listEl) return

      const enabledItems = Array.from(
        listEl.querySelectorAll<HTMLElement>(
          '[data-slot="command-item"]:not([data-disabled="true"])'
        )
      )

      if (enabledItems.length === 0) return

      const currentIndex = enabledItems.findIndex((el) =>
        matchesItemValue(
          el.getAttribute("data-value") ?? "",
          activeValueRef.current
        )
      )

      const moveToIndex = (index: number) => {
        const target = enabledItems[index]
        if (!target) return
        const nextValue = target.getAttribute("data-value") ?? ""
        setActiveValue(nextValue)
        target.scrollIntoView?.({block: "nearest"})
      }

      if (event.key === "ArrowDown") {
        event.preventDefault()
        if (currentIndex === -1) {
          moveToIndex(0)
        } else if (currentIndex + 1 < enabledItems.length) {
          moveToIndex(currentIndex + 1)
        } else if (loop) {
          moveToIndex(0)
        }
        return
      }

      if (event.key === "ArrowUp") {
        event.preventDefault()
        if (currentIndex === -1) {
          moveToIndex(enabledItems.length - 1)
        } else if (currentIndex - 1 >= 0) {
          moveToIndex(currentIndex - 1)
        } else if (loop) {
          moveToIndex(enabledItems.length - 1)
        }
        return
      }

      if (event.key === "Home") {
        event.preventDefault()
        moveToIndex(0)
        return
      }

      if (event.key === "End") {
        event.preventDefault()
        moveToIndex(enabledItems.length - 1)
        return
      }

      if (event.key === "Enter") {
        const targetEl = currentIndex >= 0 ? enabledItems[currentIndex] : null
        if (!targetEl) return
        event.preventDefault()
        const targetId = targetEl.id
        for (const item of itemsRef.current.values()) {
          if (item.id === targetId && !item.disabled) {
            item.onSelect?.(item.value)
            break
          }
        }
      }
    },
    [loop, onKeyDown, setActiveValue]
  )

  const contextValue = React.useMemo<CommandContextValue>(
    () => ({
      listId,
      label,
      shouldFilter,
      filter,
      search,
      setSearch,
      activeValue,
      setActiveValue,
      disablePointerSelection,
      listRef,
      visibility,
      registerItem,
      unregisterItem,
    }),
    [
      activeValue,
      disablePointerSelection,
      filter,
      label,
      listId,
      registerItem,
      search,
      setActiveValue,
      shouldFilter,
      unregisterItem,
      visibility,
    ]
  )

  return (
    <CommandContext.Provider value={contextValue}>
      <div
        data-slot="command"
        onKeyDown={handleKeyDown}
        className={cn(
          "bg-popover text-popover-foreground flex h-full w-full flex-col overflow-hidden rounded-md",
          className
        )}
        {...props}
      />
    </CommandContext.Provider>
  )
}

function CommandDialog({
  title,
  description,
  children,
  className,
  showCloseButton = true,
  ...props
}: Omit<React.ComponentProps<typeof Dialog>, "children"> & {
  title?: string
  description?: string
  children?: React.ReactNode
  className?: string
  showCloseButton?: boolean
}) {
  const t = useAgentMessages("command")
  const finalTitle = title ?? t.title.value
  const finalDescription = description ?? t.description.value

  return (
    <Dialog {...props}>
      <DialogHeader className="sr-only">
        <DialogTitle>{finalTitle}</DialogTitle>
        <DialogDescription>{finalDescription}</DialogDescription>
      </DialogHeader>
      <DialogContent
        className={cn("overflow-hidden p-0", className)}
        showCloseButton={showCloseButton}
      >
        <Command className="**:data-[slot=command-group-heading]:text-muted-foreground **:data-[slot=command-input-wrapper]:h-12 **:data-[slot=command-group-heading]:px-2 **:data-[slot=command-group-heading]:font-medium **:data-[slot=command-group]:px-2 [&_[data-slot=command-group]:not([hidden])_~[data-slot=command-group]]:pt-0 [&_[data-slot=command-input-wrapper]_svg]:h-5 [&_[data-slot=command-input-wrapper]_svg]:w-5 **:data-[slot=command-input]:h-12 **:data-[slot=command-item]:px-2 **:data-[slot=command-item]:py-3 [&_[data-slot=command-item]_svg]:h-5 [&_[data-slot=command-item]_svg]:w-5">
          {children}
        </Command>
      </DialogContent>
    </Dialog>
  )
}

interface CommandInputProps
  extends Omit<React.ComponentProps<"input">, "value"> {
  value?: string
  onValueChange?: (search: string) => void
}

function CommandInput({
  className,
  value: controlledValue,
  onValueChange,
  onChange,
  "aria-label": ariaLabel,
  ...props
}: CommandInputProps) {
  const {listId, label: rootLabel, search, setSearch, visibility} =
    useCommandContext("CommandInput")

  const isControlled = controlledValue !== undefined
  const inputValue = isControlled ? controlledValue : search

  React.useLayoutEffect(() => {
    if (controlledValue !== undefined) {
      setSearch(controlledValue)
    }
  }, [controlledValue, setSearch])

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value
    setSearch(next)
    onValueChange?.(next)
    onChange?.(event)
  }

  return (
    <div
      data-slot="command-input-wrapper"
      className="flex h-9 items-center gap-2 border-b px-3"
    >
      <SearchIcon className="size-4 shrink-0 opacity-50" />
      <input
        data-slot="command-input"
        type="text"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={true}
        aria-controls={listId}
        aria-activedescendant={visibility.activeItemId}
        aria-label={ariaLabel ?? rootLabel}
        value={inputValue}
        onChange={handleChange}
        className={cn(
          "placeholder:text-muted-foreground flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-hidden disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
      />
    </div>
  )
}

interface CommandListProps extends React.ComponentProps<"div"> {
  label?: string
}

function CommandList({
  className,
  label,
  id,
  ref,
  ...props
}: CommandListProps) {
  const {listId, label: rootLabel, listRef} = useCommandContext("CommandList")

  return (
    <div
      ref={mergeRefs(listRef, ref)}
      id={id ?? listId}
      role="listbox"
      aria-label={label ?? rootLabel}
      data-slot="command-list"
      className={cn(
        "max-h-[300px] scroll-py-1 overflow-x-hidden overflow-y-auto",
        className
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const {shouldFilter, visibility} = useCommandContext("CommandEmpty")

  if (shouldFilter) {
    if (!visibility.mounted || visibility.totalVisible > 0) {
      return null
    }
  } else if (visibility.totalVisible > 0) {
    return null
  }

  return (
    <div
      role="presentation"
      data-slot="command-empty"
      className={cn("py-6 text-center text-sm", className)}
      {...props}
    />
  )
}

interface CommandGroupProps extends React.ComponentProps<"div"> {
  heading?: React.ReactNode
  forceMount?: boolean
}

function CommandGroup({
  className,
  heading,
  forceMount = false,
  children,
  ...props
}: CommandGroupProps) {
  const groupId = React.useId()
  const headingId = React.useId()
  const {shouldFilter, visibility} = useCommandContext("CommandGroup")

  const visibleInGroup = visibility.groupCounts[groupId] ?? 0
  const isHidden =
    !forceMount && shouldFilter && visibility.mounted && visibleInGroup === 0

  return (
    <CommandGroupContext.Provider value={groupId}>
      <div
        role="group"
        aria-labelledby={heading && !isHidden ? headingId : undefined}
        hidden={isHidden}
        data-slot="command-group"
        className={cn("text-foreground overflow-hidden p-1", className)}
        {...props}
      >
        {heading && !isHidden && (
          <div
            id={headingId}
            aria-hidden="true"
            data-slot="command-group-heading"
            className="text-muted-foreground px-2 py-1.5 text-xs font-medium"
          >
            {heading}
          </div>
        )}
        <div role="presentation" data-slot="command-group-items">
          {children}
        </div>
      </div>
    </CommandGroupContext.Provider>
  )
}

function CommandSeparator({
  className,
  ...props
}: SeparatorPrimitive.Props & {alwaysRender?: boolean}) {
  const {alwaysRender = false, ...restProps} = props
  const {shouldFilter, search} = useCommandContext("CommandSeparator")

  if (!alwaysRender && shouldFilter && search.trim().length > 0) {
    return null
  }

  return (
    <SeparatorPrimitive
      data-slot="command-separator"
      className={cn("bg-border -mx-1 h-px", className)}
      {...restProps}
    />
  )
}

interface CommandItemProps extends Omit<React.ComponentProps<"div">, "onSelect"> {
  value?: string
  keywords?: string[]
  disabled?: boolean
  forceMount?: boolean
  onSelect?: (value: string) => void
}

function CommandItem({
  className,
  value,
  keywords,
  disabled = false,
  forceMount = false,
  onSelect,
  onClick,
  onPointerMove,
  children,
  id,
  "aria-selected": ariaSelected,
  ...props
}: CommandItemProps) {
  const itemKey = React.useId()
  const itemId = id ?? itemKey
  const groupId = React.useContext(CommandGroupContext)
  const {
    shouldFilter,
    filter,
    search,
    activeValue,
    setActiveValue,
    disablePointerSelection,
    registerItem,
    unregisterItem,
  } = useCommandContext("CommandItem")

  const resolvedValue = React.useMemo(() => {
    const raw = value ?? extractTextContent(children)
    return raw.trim()
  }, [value, children])

  const isVisible =
    forceMount || !shouldFilter || filter(resolvedValue, search, keywords) > 0

  const onSelectRef = React.useRef(onSelect)
  React.useLayoutEffect(() => {
    onSelectRef.current = onSelect
  })

  React.useLayoutEffect(() => {
    if (!isVisible) {
      unregisterItem(itemKey)
      return
    }
    registerItem(itemKey, {
      id: itemId,
      value: resolvedValue,
      groupId,
      disabled,
      onSelect: (selectedValue) => onSelectRef.current?.(selectedValue),
    })
    return () => {
      unregisterItem(itemKey)
    }
  }, [
    disabled,
    groupId,
    isVisible,
    itemId,
    itemKey,
    registerItem,
    resolvedValue,
    unregisterItem,
  ])

  if (!isVisible) {
    return null
  }

  const isActive = !disabled && matchesItemValue(resolvedValue, activeValue)

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    onClick?.(event)
    if (disabled || event.defaultPrevented) return
    setActiveValue(resolvedValue)
    onSelect?.(resolvedValue)
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(event)
    if (disabled || disablePointerSelection) return
    if (!isActive) {
      setActiveValue(resolvedValue)
    }
  }

  return (
    <div
      id={itemId}
      role="option"
      data-slot="command-item"
      data-value={resolvedValue}
      data-selected={isActive ? "true" : "false"}
      data-disabled={disabled ? "true" : undefined}
      aria-selected={ariaSelected ?? isActive}
      aria-disabled={Boolean(disabled)}
      onClick={handleClick}
      onPointerMove={handlePointerMove}
      className={cn(
        "data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&_svg:not([class*='text-'])]:text-muted-foreground relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

function CommandShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn(
        "text-muted-foreground ml-auto text-xs tracking-widest",
        className
      )}
      {...props}
    />
  )
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
}
