"use client"

import * as React from "react"
import {Checkbox as CheckboxPrimitive} from "@base-ui/react/checkbox"
import {CheckIcon, MinusIcon} from "lucide-react"

import {cn} from "../lib/utils"

function Checkbox({
                    className,
                    ...props
                  }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer border-input bg-surface dark:data-unchecked:bg-surface-raised data-checked:bg-control-active data-checked:text-control-active-foreground data-checked:border-control-active data-indeterminate:bg-control-active data-indeterminate:text-control-active-foreground data-indeterminate:border-control-active focus-visible:border-ring focus-visible:ring-ring aria-invalid:ring-destructive aria-invalid:border-destructive size-4 shrink-0 rounded-[4px] border shadow-xs transition-shadow outline-none focus-visible:ring-[3px] data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="group grid place-content-center text-current transition-none"
      >
        <CheckIcon className="size-3.5 group-data-indeterminate:hidden"/>
        <MinusIcon className="hidden size-3.5 group-data-indeterminate:block"/>
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export {Checkbox}
