"use client"

import * as React from "react"
import {ScrollArea as ScrollAreaPrimitive} from "@base-ui/react/scroll-area"

import {cn} from "../lib/utils"

interface ScrollAreaProps extends ScrollAreaPrimitive.Root.Props {
  /** 隐藏横向溢出，强制内容在视口内换行 */
  overflowXHidden?: boolean
  /** 启用横向滚动条；与 overflowXHidden 同时传入时不生效 */
  horizontalScrollbar?: boolean
}

function ScrollArea({
  className,
  children,
  overflowXHidden,
  horizontalScrollbar,
  ...props
}: ScrollAreaProps) {
  const showHorizontalScrollbar = horizontalScrollbar && !overflowXHidden

  // 将直接作为 children 传入的 <ScrollBar /> 提到 Root 层，避免被放进 Viewport 内容区随内容滚动
  const contentChildren: React.ReactNode[] = []
  const extraScrollBars: React.ReactNode[] = []
  let hasHorizontalChildScrollBar = false

  React.Children.forEach(children, (child) => {
    if (
      React.isValidElement<ScrollAreaPrimitive.Scrollbar.Props>(child) &&
      child.type === ScrollBar
    ) {
      if (child.props.orientation === "horizontal") {
        hasHorizontalChildScrollBar = true
      }
      extraScrollBars.push(child)
    } else {
      contentChildren.push(child)
    }
  })

  return (
    <ScrollAreaPrimitive.Root
      data-slot="scroll-area"
      className={cn("relative", className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        data-slot="scroll-area-viewport"
        className={cn(
          "focus-visible:ring-ring/50 size-full rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:outline-1",
          overflowXHidden && "min-w-0 overflow-x-hidden"
        )}
      >
        <ScrollAreaPrimitive.Content
          data-slot="scroll-area-content"
          style={overflowXHidden ? {minWidth: 0} : undefined}
          className={cn(overflowXHidden && "w-full min-w-0")}
        >
          {contentChildren}
        </ScrollAreaPrimitive.Content>
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
      {showHorizontalScrollbar && !hasHorizontalChildScrollBar ? (
        <ScrollBar orientation="horizontal" />
      ) : null}
      {extraScrollBars}
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}

function ScrollBar({
  className,
  orientation = "vertical",
  ...props
}: ScrollAreaPrimitive.Scrollbar.Props) {
  return (
    <ScrollAreaPrimitive.Scrollbar
      data-slot="scroll-area-scrollbar"
      orientation={orientation}
      className={cn(
        "flex touch-none p-px transition-colors select-none",
        orientation === "vertical" &&
          "h-full w-2.5 border-l border-l-transparent",
        orientation === "horizontal" &&
          "h-2.5 flex-col border-t border-t-transparent",
        className
      )}
      {...props}
    >
      <ScrollAreaPrimitive.Thumb
        data-slot="scroll-area-thumb"
        className="bg-border relative flex-1 rounded-full"
      />
    </ScrollAreaPrimitive.Scrollbar>
  )
}

export {ScrollArea, ScrollBar}
