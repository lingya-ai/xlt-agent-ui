"use client"

import * as React from "react"
import {Progress as ProgressPrimitive} from "@base-ui/react/progress"

import {cn} from "../lib/utils"

function Progress({
                    className,
                    value = null,
                    ...props
                  }: Omit<ProgressPrimitive.Root.Props, "value"> & {
  value?: number | null | undefined
}) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      className={cn("relative w-full", className)}
      {...props}
    >
      <ProgressPrimitive.Track
        data-slot="progress-track"
        className="bg-control-active-soft dark:bg-primary/20 relative h-2 w-full overflow-hidden rounded-full"
      >
        <ProgressPrimitive.Indicator
          data-slot="progress-indicator"
          className="bg-control-active h-full transition-all"
        />
      </ProgressPrimitive.Track>
    </ProgressPrimitive.Root>
  )
}

export {Progress}
