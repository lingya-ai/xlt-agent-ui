"use client"

import * as React from "react"
import {Switch as SwitchPrimitive} from "@base-ui/react/switch"

import {cn} from "../lib/utils"

function Switch({
                  className,
                  intent = "brand",
                  ...props
                }: SwitchPrimitive.Root.Props & {
                  /** `status` 用于启用/正常类状态开关，采用语义绿；`brand` 用于通用配置项。 */
                  intent?: "brand" | "status"
                }) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer data-unchecked:bg-input focus-visible:border-ring focus-visible:ring-ring inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border border-transparent shadow-xs transition-all outline-none focus-visible:ring-[3px] data-disabled:cursor-not-allowed data-disabled:opacity-50",
        intent === "status"
          ? "data-checked:bg-success"
          : "data-checked:bg-control-active",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "bg-background data-checked:bg-control-active-foreground dark:data-unchecked:bg-foreground pointer-events-none block size-4 rounded-full ring-0 transition-transform data-checked:translate-x-[calc(100%-2px)] data-unchecked:translate-x-0"
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export {Switch}
