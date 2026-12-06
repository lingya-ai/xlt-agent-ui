'use client'

import {useEffect, useState, type ComponentType} from 'react'

import type {FileKind, PreviewerKind, PreviewerProps} from "../types"
import {usePreviewer} from "../contexts/previewer-context"
import {resolvePreviewer} from "../registry/previewer-registry"
import {PreviewError} from "./preview-error"
import {PreviewLoading} from "./preview-loading"
import {PreviewUnsupported} from "./preview-unsupported"

export interface PreviewRouterProps extends PreviewerProps {
  kind: PreviewerKind
}

/** 内置预览器的异步加载器：每个类别独立成块，首次渲染到该类别时才请求。 */
type PreviewerLoader = () => Promise<{default: ComponentType<PreviewerProps>}>

const BUILT_IN_PREVIEWERS: Partial<Record<FileKind, PreviewerLoader>> = {
  pdf: () => import("./pdf/pdf-preview").then((module) => ({default: module.PdfPreview})),
  pptx: () => import("./pptx/pptx-preview").then((module) => ({default: module.PptxPreview})),
  docx: () => import("./docx/docx-preview").then((module) => ({default: module.DocxPreview})),
  excel: () => import("./excel/excel-preview").then((module) => ({default: module.ExcelPreview})),
  image: () => import("./image/image-preview").then((module) => ({default: module.ImagePreview})),
  text: () => import("./text/text-preview").then((module) => ({default: module.TextPreview})),
  code: () => import("./text/code-preview").then((module) => ({default: module.CodePreview})),
  markdown: () =>
    import("./markdown/markdown-preview").then((module) => ({default: module.MarkdownPreview})),
  html: () => import("./html/html-preview").then((module) => ({default: module.HtmlPreview})),
  video: () => import("./video/video-preview").then((module) => ({default: module.VideoPreview})),
  audio: () => import("./audio/audio-preview").then((module) => ({default: module.AudioPreview})),
}

/** 已解析过的内置预览器，避免同一类别重复请求 chunk。 */
const loadedPreviewers = new Map<string, ComponentType<PreviewerProps>>()

function resolveBuiltInLoader(kind: PreviewerKind): PreviewerLoader | undefined {
  return Object.prototype.hasOwnProperty.call(BUILT_IN_PREVIEWERS, kind)
    ? BUILT_IN_PREVIEWERS[kind as FileKind]
    : undefined
}

type BuiltInState =
  | {status: 'skipped'}
  | {status: 'loading'}
  | {status: 'failed'}
  | {status: 'ready'; Component: ComponentType<PreviewerProps>}

/**
 * 按类别按需加载内置预览器。
 *
 * 不使用 `React.lazy`：workspace 包内的 lazy 在 Turbopack 下曾出现依赖不 resolve、
 * 页面永久停在 Suspense fallback 的问题。这里自己持有加载状态，失败可回落到错误态，
 * 也能在已解析时同步命中缓存、不产生额外一次 loading 渲染。
 */
function useBuiltInPreviewer(kind: PreviewerKind, enabled: boolean): BuiltInState {
  const loader = enabled ? resolveBuiltInLoader(kind) : undefined
  const [state, setState] = useState<BuiltInState>(() => {
    if (!loader) return {status: 'skipped'}
    const cached = loadedPreviewers.get(kind)
    return cached ? {status: 'ready', Component: cached} : {status: 'loading'}
  })

  useEffect(() => {
    if (!loader) {
      setState({status: 'skipped'})
      return
    }

    const cached = loadedPreviewers.get(kind)
    if (cached) {
      setState({status: 'ready', Component: cached})
      return
    }

    let active = true
    setState({status: 'loading'})

    loader().then(
      (module) => {
        loadedPreviewers.set(kind, module.default)
        if (active) setState({status: 'ready', Component: module.default})
      },
      () => {
        if (active) setState({status: 'failed'})
      },
    )

    return () => {
      active = false
    }
  }, [kind, loader])

  return state
}

/**
 * 预览器路由分发（优先使用已注册预览器，再按内置 FileKind 按需加载）
 *
 * 内置预览器全部走 `import()`：pdfjs、exceljs、docx-preview、pptx 体积很大，
 * 静态导入会随 `file-preview` 一起进入首屏 chunk 组（见
 * docs/plans/portal-first-load-js-optimization.md §2 R5/R6）。按需加载后，
 * 这些库只在用户真正打开对应格式时才请求。
 */
export function PreviewRouter({kind, ...rest}: PreviewRouterProps) {
  const contextualPreviewer = usePreviewer(kind)
  const registeredPreviewer = contextualPreviewer ?? resolvePreviewer(kind)
  const builtIn = useBuiltInPreviewer(kind, registeredPreviewer === undefined)

  if (registeredPreviewer) {
    const RegisteredPreviewer = registeredPreviewer.Component
    return <RegisteredPreviewer {...rest} />
  }

  switch (builtIn.status) {
    case 'ready': {
      const BuiltInPreviewer = builtIn.Component
      return <BuiltInPreviewer {...rest} />
    }
    case 'failed':
      return <PreviewError variant="load" className={rest.className} />
    case 'loading':
      return <PreviewLoading className={rest.className} />
    default:
      return (
        <PreviewUnsupported
          fileName={rest.fileName}
          onDownload={rest.onDownload}
          className={rest.className}
          showInlineDownload={false}
        />
      )
  }
}
