"use client"

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"

import {cn} from "../lib/utils"
import {Tooltip, TooltipContent, TooltipTrigger} from "./tooltip"

export type OverflowTooltipProps = Omit<ComponentProps<"span">, "children"> & {
  children: ReactNode
  focusable?: boolean
  measurementMode?: "resize" | "interaction"
  multiline?: boolean
  tooltipContent?: ReactNode
  tooltipClassName?: string
}

/** 仅在文本实际溢出时显示 Tooltip，支持单行截断和多行 line-clamp。 */
export function OverflowTooltip({
  children,
  className,
  focusable = true,
  measurementMode = "resize",
  multiline = false,
  tooltipContent,
  tooltipClassName,
  ...props
}: OverflowTooltipProps) {
  const contentRef = useRef<HTMLSpanElement>(null)
  const interactionTooltipRef = useRef<HTMLSpanElement>(null)
  const interactionFocusedRef = useRef(false)
  const [isOverflowing, setIsOverflowing] = useState(false)

  const measureOverflow = useCallback(() => {
    const element = contentRef.current
    return Boolean(
      element && (element.scrollWidth > element.clientWidth || (multiline && element.scrollHeight > element.clientHeight)),
    )
  }, [multiline])

  const updateOverflowState = useCallback(() => {
    setIsOverflowing(measureOverflow())
  }, [measureOverflow])

  useLayoutEffect(() => {
    if (measurementMode !== "resize") return

    updateOverflowState()
    const element = contentRef.current
    if (!element || typeof ResizeObserver === "undefined") return

    const resizeObserver = new ResizeObserver(updateOverflowState)
    resizeObserver.observe(element)
    return () => resizeObserver.disconnect()
  }, [children, measurementMode, updateOverflowState])

  const setInteractionVisibility = useCallback((visible: boolean) => {
    const trigger = contentRef.current
    const tooltip = interactionTooltipRef.current
    if (!trigger || !tooltip) return

    if (!visible || !measureOverflow()) {
      trigger.removeAttribute("data-overflowing")
      tooltip.removeAttribute("data-visible")
      tooltip.setAttribute("aria-hidden", "true")
      return
    }

    const rect = trigger.getBoundingClientRect()
    const maxWidth = Math.min(320, Math.max(160, window.innerWidth - 16))
    const left = Math.min(
      Math.max(rect.left, 8),
      Math.max(8, window.innerWidth - maxWidth - 8),
    )
    const showAbove = rect.top >= 64

    tooltip.style.left = `${left}px`
    tooltip.style.maxWidth = `${maxWidth}px`
    tooltip.style.top = `${showAbove ? rect.top - 6 : rect.bottom + 6}px`
    tooltip.style.transform = showAbove ? "translateY(-100%)" : "none"
    trigger.setAttribute("data-overflowing", "true")
    tooltip.setAttribute("data-visible", "true")
    tooltip.setAttribute("aria-hidden", "false")
  }, [measureOverflow])

  const handleInteractionPointerEnter = useCallback(() => {
    setInteractionVisibility(true)
  }, [setInteractionVisibility])

  const handleInteractionPointerLeave = useCallback(() => {
    if (!interactionFocusedRef.current) setInteractionVisibility(false)
  }, [setInteractionVisibility])

  const handleInteractionFocus = useCallback(() => {
    interactionFocusedRef.current = true
    setInteractionVisibility(true)
  }, [setInteractionVisibility])

  const handleInteractionBlur = useCallback(() => {
    interactionFocusedRef.current = false
    setInteractionVisibility(false)
  }, [setInteractionVisibility])

  const content = (
    <span
      {...props}
      ref={contentRef}
      className={cn("block min-w-0", multiline ? "overflow-hidden" : "truncate", className)}
      tabIndex={
        focusable && (measurementMode === "interaction" || isOverflowing)
          ? 0
          : undefined
      }
    >
      {children}
    </span>
  )

  if (measurementMode === "resize" && !isOverflowing) return content

  if (measurementMode === "interaction") {
    return (
      <>
        <span
          {...props}
          ref={contentRef}
          className={cn("block min-w-0", multiline ? "overflow-hidden" : "truncate", className)}
          tabIndex={focusable ? 0 : undefined}
          onBlur={handleInteractionBlur}
          onFocus={handleInteractionFocus}
          onPointerEnter={handleInteractionPointerEnter}
          onPointerLeave={handleInteractionPointerLeave}
        >
          {children}
        </span>
        <span
          ref={interactionTooltipRef}
          role="tooltip"
          aria-hidden="true"
          className={cn(
            "pointer-events-none invisible fixed z-50 w-fit max-w-xs rounded-md bg-foreground px-3 py-1.5 text-left text-xs text-background opacity-0 shadow-md transition-opacity data-[visible=true]:visible data-[visible=true]:opacity-100",
            tooltipClassName,
          )}
        >
          {tooltipContent ?? children}
        </span>
      </>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger render={content} />
      <TooltipContent
        align="start"
        className={cn(
          "max-w-xs whitespace-normal break-words text-left",
          tooltipClassName,
        )}
        side="top"
        sideOffset={6}
      >
        {tooltipContent ?? children}
      </TooltipContent>
    </Tooltip>
  )
}
