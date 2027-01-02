'use client'

import {Component, createElement, type ComponentProps, type ComponentType, type ReactNode, useEffect, useMemo, useState} from 'react'
import {cjk} from '@streamdown/cjk'
import {useAgentMessages} from "../../../i18n/runtime"
import {cn} from "../../../ui/lib/utils"
import {ScrollArea} from "../../../ui/components/scroll-area"
import type {PreviewerProps} from "../../types"
import {usePreviewControls} from "../../contexts/preview-controls-context"
import {useDarkTheme} from "../../hooks/use-dark-theme"
import {buildMermaidRenderConfig} from "../../utils/mermaid-config"
import {PreviewError} from "../preview-error"
import {PreviewLoading} from "../preview-loading"
import type {MermaidDiagramBlockProps, MermaidDiagramLabels} from "./mermaid-diagram-block"

export type MarkdownPreviewProps = PreviewerProps

const MAX_MARKDOWN_BYTES = 2 * 1024 * 1024 // 2MB

type StreamdownModule = typeof import('streamdown')
type StreamdownComponent = ComponentType<ComponentProps<StreamdownModule['Streamdown']>>
type StreamdownRehypePlugins = NonNullable<ComponentProps<StreamdownModule['Streamdown']>['rehypePlugins']>
type StreamdownPluginSet = NonNullable<ComponentProps<StreamdownModule['Streamdown']>['plugins']>

interface MarkdownRichFeatures {
  code: boolean
  mermaid: boolean
}

const NO_RICH_FEATURES: MarkdownRichFeatures = {
  code: false,
  mermaid: false,
}

const FENCE_PATTERN = /(?:```|~~~)[^\n]*/g
const MERMAID_FENCE_PATTERN = /\bmermaid\b/i
const MERMAID_PATTERN =
  /\b(?:flowchart|sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|journey|gitGraph|mindmap|timeline|quadrantChart|graph\s+(?:TD|TB|LR|RL|BT))\b/

function detectMarkdownRichFeatures(content: string): MarkdownRichFeatures {
  if (!content) return NO_RICH_FEATURES

  let code = false
  let mermaid = false

  FENCE_PATTERN.lastIndex = 0
  let fence = FENCE_PATTERN.exec(content)
  while (fence !== null) {
    if (MERMAID_FENCE_PATTERN.test(fence[0])) {
      mermaid = true
    } else {
      code = true
    }
    if (code && mermaid) break
    fence = FENCE_PATTERN.exec(content)
  }

  return {
    code,
    mermaid: mermaid || MERMAID_PATTERN.test(content),
  }
}

type OptionalPluginKey = keyof MarkdownRichFeatures

let loadedMermaidRenderer: ComponentType<MermaidDiagramBlockProps> | null = null

const pluginLoaders: Record<OptionalPluginKey, () => Promise<unknown>> = {
  code: () => import('@streamdown/code').then((module) => module.code),
  mermaid: async () => {
    const [mermaidMod, rendererMod] = await Promise.all([
      import('@streamdown/mermaid'),
      import("./mermaid-diagram-block"),
    ])
    loadedMermaidRenderer = rendererMod.MermaidDiagramBlock
    return mermaidMod.mermaid
  },
}

interface LoadedStreamdownCore {
  Component: StreamdownComponent
  rehypePlugins: StreamdownRehypePlugins
}

let cachedStreamdownCore: LoadedStreamdownCore | null = null
let streamdownCorePromise: Promise<LoadedStreamdownCore> | null = null
const loadedPlugins = new Map<OptionalPluginKey, unknown>()

function loadStreamdownCore(): Promise<LoadedStreamdownCore> {
  if (cachedStreamdownCore) return Promise.resolve(cachedStreamdownCore)
  if (!streamdownCorePromise) {
    streamdownCorePromise = import('streamdown').then((module) => {
      // 移除 rehype-raw，避免 `<Dialog>`、`Array<string>` 等尖括号文本被 HTML5 规则吞掉或破坏段落结构。
      const rehypePlugins = Object.entries(module.defaultRehypePlugins)
        .filter(([name]) => name !== 'raw')
        .map(([, plugin]) => plugin) as StreamdownRehypePlugins
      cachedStreamdownCore = {
        Component: module.Streamdown,
        rehypePlugins,
      }
      return cachedStreamdownCore
    })
  }
  return streamdownCorePromise
}

function readLoadedPlugins(): Partial<Record<OptionalPluginKey, unknown>> {
  return Object.fromEntries(loadedPlugins) as Partial<Record<OptionalPluginKey, unknown>>
}

/**
 * 跨包单次幂等安装 Mermaid 滚轮防误缩放守卫。
 * 与 `@workspace/ai` 共享 `data-xlt-mermaid-wheel-guard` 标记，避免同页重复绑定监听器。
 */
function useMermaidWheelGuard(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return
    const root = document.documentElement
    if (root.dataset.xltMermaidWheelGuard === '1') return
    root.dataset.xltMermaidWheelGuard = '1'

    document.addEventListener(
      'wheel',
      (event) => {
        const target = event.target
        if (
          target instanceof Element &&
          target.closest('[data-streamdown="mermaid-block"]')
        ) {
          event.stopPropagation()
        }
      },
      {capture: true, passive: true},
    )
  }, [enabled])
}

/**
 * Markdown 预览器（基于 streamdown，peerDependency）
 *
 * 按需加载 `code` 与 `mermaid` 插件并默认挂 `cjk`；同步宿主亮暗主题与 `.sd-compact` 样式作用域，
 * 并移除 `rehype-raw` 保留尖括号字面文本。
 */
export function MarkdownPreview({source, config, className}: MarkdownPreviewProps) {
  const [markdown, setMarkdown] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error>()
  const previewState = usePreviewControls({zoom: config.initialZoom ?? 1})

  useEffect(() => {
    let cancelled = false

    setLoading(true)
    setError(undefined)

    Promise.resolve()
      .then(() => {
        if (source.byteLength > MAX_MARKDOWN_BYTES) {
          return (
            new TextDecoder('utf-8', {fatal: false}).decode(
              new Uint8Array(source, 0, MAX_MARKDOWN_BYTES),
            ) + '\n\n... (文件过大，仅显示前 2MB 内容)'
          )
        }
        return new TextDecoder('utf-8', {fatal: false}).decode(new Uint8Array(source))
      })
      .then((text) => {
        if (!cancelled) {
          setMarkdown(text)
          setLoading(false)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error(String(err)))
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [source])

  if (loading) return <PreviewLoading className={className}/>
  if (error) return <PreviewError error={error} variant="parse" className={className}/>

  return (
    <div className={cn('flex flex-col min-h-0', className)}>
      {/* 同文本预览：包装层改为块级，正文、代码块和表格都按面板宽度换行，不再撑宽后被裁切 */}
      <ScrollArea overflowXHidden className="flex-1 min-h-0 bg-background">
        <div
          className="markdown-preview p-6 max-w-4xl mx-auto wrap-break-word [&_pre]:whitespace-pre-wrap [&_pre]:wrap-break-word"
          style={{
            fontSize: `${Math.round(15 * previewState.zoom)}px`,
            lineHeight: 1.7,
          }}
        >
          <StreamdownMarkdown content={markdown ?? ''} onError={setError}/>
        </div>
      </ScrollArea>
    </div>
  )
}

function LocalizedFilePreviewMermaid(props: Omit<MermaidDiagramBlockProps, 'labels'>) {
  const t = useAgentMessages('mermaid-diagram-block')
  const labels = useMemo<MermaidDiagramLabels>(
    () => ({
      label: t.label.value,
      scrollHint: t.scrollHint.value,
      scrollVerticalHint: t.scrollVerticalHint.value,
      scrollBothHint: t.scrollBothHint.value,
      zoomIn: t.zoomIn.value,
      zoomOut: t.zoomOut.value,
      resetZoom: t.resetZoom.value,
      copyCode: t.copyCode.value,
      copied: t.copied.value,
      downloadSvg: t.downloadSvg.value,
      viewFullscreen: t.viewFullscreen.value,
      fullscreenTitle: t.fullscreenTitle.value,
      fullscreenHint: t.fullscreenHint.value,
      rendering: t.rendering.value,
      renderError: t.renderError.value,
    }),
    [t],
  )
  if (!loadedMermaidRenderer) return null
  return createElement(loadedMermaidRenderer, {...props, labels})
}

const FILE_PREVIEW_MERMAID_RENDERERS = [
  {language: 'mermaid', component: LocalizedFilePreviewMermaid},
]

function StreamdownMarkdown({
  content,
  onError,
}: {
  content: string
  onError: (err: Error) => void
}) {
  const isDark = useDarkTheme()
  const features = useMemo(() => detectMarkdownRichFeatures(content), [content])
  const [core, setCore] = useState<LoadedStreamdownCore | null>(() => cachedStreamdownCore)
  const [optionalPlugins, setOptionalPlugins] = useState<Partial<Record<OptionalPluginKey, unknown>>>(
    readLoadedPlugins,
  )

  useMermaidWheelGuard(features.mermaid)

  useEffect(() => {
    if (core) return
    let active = true
    void loadStreamdownCore()
      .then((loaded) => {
        if (active) setCore(loaded)
      })
      .catch((err: unknown) => {
        if (active) onError(err instanceof Error ? err : new Error(String(err)))
      })
    return () => {
      active = false
    }
  }, [core, onError])

  const {code, mermaid} = features
  useEffect(() => {
    const wanted: OptionalPluginKey[] = []
    if (code) wanted.push('code')
    if (mermaid) wanted.push('mermaid')
    const needed = wanted.filter((key) => !loadedPlugins.has(key))
    if (needed.length === 0) {
      const cached = readLoadedPlugins()
      setOptionalPlugins((previous) =>
        Object.keys(cached).length === Object.keys(previous).length
          ? previous
          : {...previous, ...cached},
      )
      return
    }

    let active = true
    void Promise.all(
      needed.map(async (key) => {
        const plugin = await pluginLoaders[key]()
        loadedPlugins.set(key, plugin)
        return [key, plugin] as const
      }),
    )
      .then((entries) => {
        if (active) {
          setOptionalPlugins((previous) => ({...previous, ...Object.fromEntries(entries)}))
        }
      })
      .catch(() => {
        // 富文本插件加载失败时保持轻量正文渲染，不阻塞预览。
      })

    return () => {
      active = false
    }
  }, [code, mermaid])

  const plugins = useMemo(() => {
    const base: Record<string, unknown> = {cjk, ...optionalPlugins}
    if (optionalPlugins.mermaid && loadedMermaidRenderer) {
      base.renderers = FILE_PREVIEW_MERMAID_RENDERERS
    }
    return base as StreamdownPluginSet
  }, [optionalPlugins])
  const mermaidOptions = useMemo(
    () => ({config: buildMermaidRenderConfig(isDark)}),
    [isDark],
  )

  if (!core) return null

  const StreamdownComponent = core.Component
  const remountKey = features.mermaid ? `md-${isDark ? 'dark' : 'light'}` : undefined

  return (
    <ErrorBoundary onError={onError}>
      <StreamdownComponent
        key={remountKey}
        className="sd-compact size-full"
        plugins={plugins}
        mermaid={mermaidOptions}
        rehypePlugins={core.rehypePlugins}
      >
        {content}
      </StreamdownComponent>
    </ErrorBoundary>
  )
}

interface ErrorBoundaryProps {
  children: ReactNode
  onError: (err: Error) => void
}

class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  { hasError: boolean }
> {
  override state = {hasError: false}

  static getDerivedStateFromError() {
    return {hasError: true}
  }

  override componentDidCatch(error: Error) {
    this.props.onError(error)
  }

  override render() {
    if (this.state.hasError) return null
    return this.props.children
  }
}
