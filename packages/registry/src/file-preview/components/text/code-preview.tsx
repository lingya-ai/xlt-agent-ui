'use client'

import {useEffect, useState} from 'react'
import {Download, FileWarning} from 'lucide-react'
import {useAgentMessages} from "../../../i18n/runtime"
import type {BundledLanguage, BundledTheme, Highlighter} from 'shiki'
import {Button} from "../../../ui/components/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../../ui/components/empty"
import {ScrollArea} from "../../../ui/components/scroll-area"
import {cn} from "../../../ui/lib/utils"
import {usePreviewControls} from "../../contexts/preview-controls-context"
import {useDarkTheme} from "../../hooks/use-dark-theme"
import type {PreviewerProps} from "../../types"
import {extractExtension} from "../../utils/detect-file-kind"
import {PreviewError} from "../preview-error"
import {PreviewLoading} from "../preview-loading"

export type CodePreviewProps = PreviewerProps

interface ShikiToken {
  content: string
  color?: string
  bgColor?: string
  fontStyle?: number
}

interface ShikiResult {
  tokens: ShikiToken[][]
  fg: string
}

const MAX_CODE_BYTES = 2 * 1024 * 1024 // 2MB
const MAX_JSON_BYTES = 100 * 1024 // 100KB

/**
 * 「语言 + 主题」维度的 highlighter 缓存。
 *
 * 单主题方案下切换深浅色会换一个主题，若每次都 `createHighlighter`，主题来回切换
 * 就要重复加载语法包；按 key 复用后同一组合只创建一次。失败不缓存，允许重试。
 */
const highlighterCache = new Map<string, Promise<Highlighter>>()

function loadHighlighter(lang: BundledLanguage, theme: BundledTheme): Promise<Highlighter> {
  const cacheKey = `${lang}::${theme}`
  const cached = highlighterCache.get(cacheKey)
  if (cached) return cached

  // 动态导入 shiki（peerDependency），首次真正用到时才请求
  const created = import('shiki').then(({createHighlighter}) =>
    createHighlighter({themes: [theme], langs: [lang]}),
  )
  highlighterCache.set(cacheKey, created)
  created.catch(() => {
    highlighterCache.delete(cacheKey)
  })
  return created
}

const EXT_TO_LANG: Record<string, BundledLanguage> = {
  js: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx',
  mjs: 'javascript', cjs: 'javascript', mts: 'typescript', cts: 'typescript',
  json: 'json', json5: 'json', jsonc: 'json',
  html: 'html', htm: 'html', css: 'css', scss: 'scss', sass: 'sass',
  less: 'less', vue: 'vue', svelte: 'svelte', astro: 'astro',
  py: 'python', rb: 'ruby', php: 'php', java: 'java',
  kt: 'kotlin', kotlin: 'kotlin', kts: 'kotlin', swift: 'swift',
  go: 'go', rs: 'rust', rust: 'rust', c: 'c', cpp: 'cpp', cxx: 'cpp',
  cs: 'csharp', scala: 'scala', dart: 'dart', lua: 'lua',
  r: 'r', sql: 'sql',
  groovy: 'groovy', gradle: 'groovy', gvy: 'groovy', gsh: 'groovy',
  yaml: 'yaml', yml: 'yaml', toml: 'toml', ini: 'ini', properties: 'properties',
  sh: 'bash', bash: 'bash', zsh: 'bash',
  dockerfile: 'docker',
  xml: 'xml', svg: 'xml',
}

/**
 * 代码预览器（基于 shiki 语法高亮）
 *
 * shiki 作为 peerDependency，使用动态 import 避免影响未使用代码预览的页面。
 * JSON 文件在高亮前格式化；超过 100KB 时不再解析和渲染，避免阻塞页面主线程。
 *
 * 主题策略：按 `html.dark` 单主题着色。聊天里的 `@workspace/ai` 代码块用的是
 * 「双主题 + `--shiki-dark` CSS 变量 + `dark:!text-[var(--shiki-dark)]`」方案，
 * 但那条链路依赖 Tailwind 为依赖产物生成工具类；预览器这里不引入全局 CSS，
 * 直接按当前主题取色，主题切换时重新着色一次，行为与视觉效果都可预期。
 */
export function CodePreview({source, fileName, mimeType, config, className, onDownload}: CodePreviewProps) {
  const t = useAgentMessages('code-preview')
  const [highlighted, setHighlighted] = useState<ShikiResult>()
  const [rawText, setRawText] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error>()
  const previewState = usePreviewControls({zoom: config.initialZoom ?? 1})
  // 主题跟随应用：Studio/Portal 通过 next-themes 在 <html> 上切换 dark 类。
  const isDarkTheme = useDarkTheme()
  const shikiTheme: BundledTheme = isDarkTheme ? 'github-dark' : 'github-light'
  const extension = extractExtension(fileName)
  const normalizedMimeType = mimeType?.split(';', 1)[0]?.trim().toLowerCase()
  const isJson = extension === 'json' || normalizedMimeType === 'application/json'
  const isJsonTooLarge = isJson && source.byteLength > MAX_JSON_BYTES

  useEffect(() => {
    let cancelled = false

    setHighlighted(undefined)
    setRawText(undefined)
    setLoading(true)
    setError(undefined)

    if (isJsonTooLarge) {
      setLoading(false)
      return () => {
        cancelled = true
      }
    }

    try {
      const decodedText =
        source.byteLength > MAX_CODE_BYTES
          ? new TextDecoder('utf-8', {fatal: false}).decode(
          new Uint8Array(source, 0, MAX_CODE_BYTES),
        ) + '\n\n... (文件过大，仅显示前 2MB 内容)'
          : new TextDecoder('utf-8', {fatal: false}).decode(new Uint8Array(source))
      const text = isJson
        ? JSON.stringify(JSON.parse(decodedText), null, 2)
        : decodedText

      setRawText(text)

      // 未知扩展名 fallback 到 typescript（语法宽泛，对任意代码兼容）
      const lang: BundledLanguage = (extension && EXT_TO_LANG[extension]) || 'typescript'
      loadHighlighter(lang, shikiTheme)
        .then(async (highlighter) => {
          if (cancelled) return
          try {
            // 单主题着色：token 直接带 color，不依赖双主题的 --shiki-dark CSS 变量
            const result = highlighter.codeToTokens(text, {
              lang,
              theme: shikiTheme,
            })
            if (cancelled) return
            setHighlighted({
              tokens: result.tokens as unknown as ShikiToken[][],
              fg: result.fg ?? 'inherit',
            })
            setLoading(false)
          } catch (caughtError: unknown) {
            if (cancelled) return
            // 高亮失败回退到纯文本
            setLoading(false)
            console.warn('Code highlight failed:', caughtError)
          }
        })
        .catch((caughtError: unknown) => {
          if (cancelled) return
          setError(caughtError instanceof Error ? caughtError : new Error(String(caughtError)))
          setLoading(false)
        })
    } catch (caughtError: unknown) {
      setError(caughtError instanceof Error ? caughtError : new Error(String(caughtError)))
      setLoading(false)
    }

    return () => {
      cancelled = true
    }
  }, [extension, isJson, isJsonTooLarge, shikiTheme, source])

  if (isJsonTooLarge) {
    return (
      <Empty className={cn('h-full rounded-none border-0 bg-muted/30', className)}>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileWarning/>
          </EmptyMedia>
          <EmptyTitle>{t.jsonTooLargeTitle}</EmptyTitle>
          <EmptyDescription>{t.jsonTooLargeDescription}</EmptyDescription>
        </EmptyHeader>
        {onDownload ? (
          <EmptyContent>
            <Button type="button" size="sm" onClick={onDownload}>
              <Download data-icon="inline-start"/>
              {t.download}
            </Button>
          </EmptyContent>
        ) : null}
      </Empty>
    )
  }

  if (loading && !rawText) return <PreviewLoading className={className}/>
  if (error) return <PreviewError error={error} variant="parse" className={className}/>

  return (
    <div className={cn('flex flex-col min-h-0', className)}>
      {/* 窄容器下代码需要软换行：ScrollArea 默认只裁剪横向溢出，长行会被直接截断 */}
      <ScrollArea overflowXHidden className="flex-1 min-h-0 bg-background">
        <pre
          className="p-4 m-0 whitespace-pre-wrap wrap-break-word"
          style={{
            // 背景沿用面板的 bg-background，只让文字颜色跟随当前主题
            color: highlighted?.fg ?? 'inherit',
            fontSize: `${Math.round(13 * previewState.zoom)}px`,
            lineHeight: 1.6,
            fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
          }}
        >
          <code className="font-mono">
            {(highlighted?.tokens ?? parsePlain(rawText ?? '')).map((line, lineIdx) => (
              <span key={lineIdx} className="block">
                {line.length === 0 ? (
                  '\n'
                ) : (
                  line.map((token, tokenIdx) => (
                    <span
                      key={tokenIdx}
                      style={{
                        color: token.color,
                        backgroundColor: token.bgColor,
                      }}
                    >
                      {token.content}
                    </span>
                  ))
                )}
              </span>
            ))}
          </code>
        </pre>
      </ScrollArea>
    </div>
  )
}

function parsePlain(text: string): ShikiToken[][] {
  return text.split('\n').map((line) =>
    line === ''
      ? []
      : [
        {
          content: line,
          color: 'inherit',
        },
      ],
  )
}
