'use client'

import {AlertTriangle, Download} from 'lucide-react'
import {useAgentMessages} from "../../../i18n/runtime"
import {Button} from "../../../ui/components/button"
import {cn} from "../../../ui/lib/utils"
import {formatFileSize} from "../../utils/format-size"

export interface ExcelPreviewTooLargeProps {
  /** 文件名（用于提示文案） */
  fileName?: string
  /** 实际文件体积（字节） */
  byteLength: number
  /** 在线预览的体积上限（字节） */
  limitByteLength: number
  /** 下载回调（不传则隐藏按钮） */
  onDownload?: () => void
  className?: string
}

/**
 * @file Excel 文件超过在线预览体积上限时的占位
 *
 * 大工作簿在主线程全量解析会让渲染进程占用数 GB 内存并停止响应，
 * 所以这里不进入解析流程，只提供下载入口。
 */
export function ExcelPreviewTooLarge(
  {
    fileName,
    byteLength,
    limitByteLength,
    onDownload,
    className,
  }: ExcelPreviewTooLargeProps,
) {
  const t = useAgentMessages('excel-preview-too-large')

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-4 w-full h-full',
        'bg-muted/30 text-muted-foreground p-6 text-center',
        className,
      )}
    >
      <AlertTriangle className="size-10 text-destructive"/>
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{t.title}</p>
        <p className="text-xs text-muted-foreground break-all max-w-md">
          {t.description({
            fileName: fileName ?? t.unknownFileName.value,
            size: formatFileSize(byteLength),
            limit: formatFileSize(limitByteLength),
          })}
        </p>
      </div>
      {onDownload ? (
        <Button variant="default" size="sm" onClick={onDownload}>
          <Download className="size-4"/>
          {t.download}
        </Button>
      ) : null}
    </div>
  )
}
