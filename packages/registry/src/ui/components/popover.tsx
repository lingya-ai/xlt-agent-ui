"use client"

import * as React from "react"
import {Popover as PopoverPrimitive} from "@base-ui/react/popover"
import {mergeProps} from "@base-ui/react/merge-props"
import {useRender} from "@base-ui/react/use-render"

import {cn} from "../lib/utils"

interface PopoverAnchorContextValue {
  anchor: HTMLElement | null
  setAnchor: (element: HTMLElement | null) => void
}

const PopoverAnchorContext = React.createContext<PopoverAnchorContextValue | null>(null)

function Popover({...props}: PopoverPrimitive.Root.Props) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null)
  const contextValue = React.useMemo(
    () => ({anchor, setAnchor}),
    [anchor]
  )

  return (
    <PopoverAnchorContext.Provider value={contextValue}>
      <PopoverPrimitive.Root data-slot="popover" {...props} />
    </PopoverAnchorContext.Provider>
  )
}

function PopoverTrigger({...props}: PopoverPrimitive.Trigger.Props) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />
}

function PopoverContent({
  className,
  align = "center",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  anchor,
  collisionBoundary,
  collisionPadding,
  collisionAvoidance,
  ...props
}: PopoverPrimitive.Popup.Props &
  Pick<
    PopoverPrimitive.Positioner.Props,
    | "align"
    | "alignOffset"
    | "side"
    | "sideOffset"
    | "anchor"
    | "collisionBoundary"
    | "collisionPadding"
    | "collisionAvoidance"
  >) {
  const anchorContext = React.useContext(PopoverAnchorContext)
  const resolvedAnchor = anchor ?? anchorContext?.anchor ?? undefined

  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        anchor={resolvedAnchor}
        collisionBoundary={collisionBoundary}
        collisionPadding={collisionPadding}
        collisionAvoidance={collisionAvoidance}
        className="isolate z-50"
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn(
            "bg-popover text-popover-foreground data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-open:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 w-72 origin-(--transform-origin) rounded-xl border border-border dark:border-border-strong p-4 shadow-md outline-hidden",
            className
          )}
          {...props}
        />
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  )
}

function PopoverAnchor({
  render,
  ref,
  ...props
}: useRender.ComponentProps<"div">) {
  const anchorContext = React.useContext(PopoverAnchorContext)
  const setAnchor = anchorContext?.setAnchor

  const mergedRef = React.useCallback(
    (node: HTMLElement | null) => {
      setAnchor?.(node)
      if (typeof ref === "function") {
        ref(node as HTMLDivElement | null)
      } else if (ref && "current" in ref) {
        ;(ref as React.MutableRefObject<HTMLDivElement | null>).current =
          node as HTMLDivElement | null
      }
    },
    [ref, setAnchor]
  )

  return useRender({
    defaultTagName: "div",
    render,
    ref: mergedRef,
    props: mergeProps<"div">(
      {"data-slot": "popover-anchor"} as React.ComponentProps<"div">,
      props
    ),
  })
}

export {Popover, PopoverTrigger, PopoverContent, PopoverAnchor}
