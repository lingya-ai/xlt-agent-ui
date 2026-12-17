'use client'

import type {ComponentType, ReactNode} from 'react'

/**
 * 文件类别枚举
 * - pdf: PDF 文档
 * - pptx: PowerPoint 演示文稿 (.pptx)
 * - docx: Word 文档 (.docx)
 * - excel: Excel 表格 (.xlsx/.xls)
 * - image: 图片
 * - text: 纯文本
 * - code: 代码（含语法高亮）
 * - markdown: Markdown
 * - html: HTML 页面（安全沙箱渲染）
 * - video: 视频
 * - audio: 音频
 * - unsupported: 不支持的格式（提供下载）
 */
export type FileKind =
  | 'pdf'
  | 'pptx'
  | 'docx'
  | 'excel'
  | 'image'
  | 'text'
  | 'code'
  | 'markdown'
  | 'html'
  | 'video'
  | 'audio'
  | 'unsupported'

/**
 * 可预览文件类别。
 *
 * 除内置 FileKind 外，外部调用方可通过 FilePreview 的 previewers 入参声明任意字符串类别。
 * 'auto' 为 FilePreview 的保留值，不应作为自定义类别注册。
 */
export type PreviewerKind = FileKind | (string & {})

/** 自动识别标识，配合 FilePreview 的 fileKind="auto" 使用 */
export type FileKindOrAuto = PreviewerKind | 'auto'

/** URL 形式文件源（可携带鉴权头） */
export interface FileSourceUrl {
  url: string
  headers?: HeadersInit
  /** 是否需要带 cookie，默认 false */
  withCredentials?: boolean
}

/** 二进制形式文件源（已加载到内存的文件） */
export interface FileSourceBuffer {
  data: ArrayBuffer | Blob
  /** 文件名，用于推断格式 */
  name?: string
  /** MIME 类型，用于推断格式 */
  mimeType?: string
}

/** 文件源：URL 字符串 / URL 对象 / 二进制对象 */
export type FileSource = string | FileSourceUrl | FileSourceBuffer

/** 工具栏配置 */
export interface ToolbarConfig {
  /** 显示缩放控制（PDF/图片等） */
  zoom: boolean
  /** 显示下载按钮 */
  download: boolean
  /** 显示全屏按钮 */
  fullscreen: boolean
  /** 显示旋转按钮（图片） */
  rotate: boolean
}

/** 归一化图片选区矩形（范围 [0, 1]）。 */
export interface ImagePreviewMaskBox {
  x: number
  y: number
  width: number
  height: number
}

/** 图片预览蒙版极性模式：`highlight-selected` 高亮选区；`dim-unselected` 暗化未选区并保持选区清晰。 */
export type ImagePreviewMaskMode = 'highlight-selected' | 'dim-unselected'

/**
 * 图片预览叠加蒙版层配置。
 *
 * 叠加层与图片共享同一套适配尺寸、缩放与旋转变换，不篡改原始图片源与下载内容。
 */
export interface ImagePreviewOverlay {
  /** 蒙版可视化极性，默认 `'highlight-selected'`。 */
  mode?: ImagePreviewMaskMode
  /** 归一化矩形选区列表（[0, 1] 坐标系）。 */
  maskBoxes?: readonly ImagePreviewMaskBox[]
  /** 像素级二值蒙版图源（`FileSource`，如 Blob/ArrayBuffer/URL）。 */
  maskSrc?: FileSource
  /**
   * 像素蒙版图源的透明通道语义：
   * - `'transparent-selected'`（默认）：透明像素（`alpha < 128`）表示待编辑区，不透明像素（`alpha >= 128`）表示保留/锁定区；
   * - `'opaque-selected'`：不透明像素表示高亮选区，透明像素表示非选区。
   */
  maskAlphaSemantics?: 'transparent-selected' | 'opaque-selected'
  /** 可选自定义叠加内容（铺满图片实际渲染区域，随缩放和旋转同步变换）。 */
  render?: ReactNode
}

/** 预览通用配置 */
export interface PreviewConfig {
  /** 初始缩放，1 = 100% */
  initialZoom?: number
  /** 是否显示工具栏 */
  toolbar?: Partial<ToolbarConfig>
  /** 自定义不支持的格式提示 */
  unsupportedMessage?: string
  /** 图片预览叠加蒙版层配置（仅 `image` 类别生效） */
  imageOverlay?: ImagePreviewOverlay
}

/** 各预览器统一接收的 props */
export interface PreviewerProps {
  /** 已加载到内存的二进制数据 */
  source: ArrayBuffer
  /** 文件名 */
  fileName?: string
  /** MIME 类型 */
  mimeType?: string
  /** 配置项 */
  config: PreviewConfig
  /** 下载回调（由父级注入） */
  onDownload?: () => void
  /** 错误回调 */
  onError?: (error: Error) => void
  /** 自定义 className */
  className?: string
}

/** 预览器组件类型 */
export type PreviewerComponent = ComponentType<PreviewerProps>

/** 预览器定义（用于 FilePreview 的 previewers 入参或注册表） */
export interface PreviewerDefinition {
  /** 对应的文件类别 */
  kind: PreviewerKind
  /** 支持的文件扩展名（小写、不含点） */
  extensions: string[]
  /** 支持的 MIME 类型 */
  mimeTypes: string[]
  /** 预览器组件 */
  Component: PreviewerComponent
}

/** 加载状态 */
export type LoadStatus = 'idle' | 'loading' | 'success' | 'error'
