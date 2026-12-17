import * as React from "react"
import {cva, type VariantProps} from "class-variance-authority"

import {cn} from "../lib/utils"

const alertVariants = cva(
  // 始终保留 16px 图标列，避免 :has() 不支持时（Chromium <105）图标被挤压为 0 宽不可见
  // 无图标时左边会留 16px 空白，视觉可接受
  "relative w-full rounded-xl border px-4 py-3 text-sm grid grid-cols-[calc(var(--spacing)*4)_1fr] gap-x-3 gap-y-0.5 items-start [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current",
  {
    variants: {
      variant: {
        default: "bg-card text-card-foreground",
        warning:
          "bg-warning-soft text-foreground border-border border-l-[3px] border-l-warning [&>svg]:text-warning",
        destructive:
          "text-destructive bg-card border-border border-l-[3px] border-l-destructive [&>svg]:text-current *:data-[slot=alert-description]:text-destructive",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Alert({
                 className,
                 variant,
                 ...props
               }: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({variant}), className)}
      {...props}
    />
  )
}

function AlertTitle({className, ...props}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight",
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({
                            className,
                            ...props
                          }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "text-muted-foreground col-start-2 grid justify-items-start gap-1 text-sm [&_p]:leading-relaxed",
        className
      )}
      {...props}
    />
  )
}

export {Alert, AlertTitle, AlertDescription}
