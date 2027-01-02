"use client"

import {type ComponentProps, memo} from "react"
import {Streamdown} from "streamdown"
import {cn} from "../../ui/lib/utils"
import {rehypeKnowledgeCitation} from "../lib/rehype-knowledge-citation"
import {KnowledgeCitationBadge} from "./knowledge-citation-badge"
import {DEFAULT_MESSAGE_REHYPE_PLUGINS} from "./message"
import {detectRichMarkdown, useStreamdownPlugins} from "./streamdown-plugins"
import {useMermaidOptions} from "./mermaid-options"
import {linkSafetyConfig} from "./link-safety"

const CITATION_REHYPE_PLUGINS = [
  ...DEFAULT_MESSAGE_REHYPE_PLUGINS,
  rehypeKnowledgeCitation,
]

const CITATION_STREAMDOWN_COMPONENTS = {span: CitationSpan}

export type CitationMessageResponseProps = ComponentProps<typeof Streamdown>

/**
 * 自定义 span 渲染：检测 km-citation 类名后渲染引用徽章
 *
 * rehype 插件直接在 hast 层设置 properties，
 * Streamdown 会将其作为 React props 传递给自定义组件。
 */
function CitationSpan(props: React.ComponentProps<"span"> & { node?: unknown }) {
  const {className, node: _, ...rest} = props

  if (className === "km-citation" && "data-keys" in rest) {
    return (
      <KnowledgeCitationBadge
        dataKeys={(rest as Record<string, unknown>)["data-keys"] as string}
      />
    )
  }

  return <span className={className} {...rest}/>
}

/**
 * 引用消息响应组件
 *
 * 封装 MessageResponse，注入 rehypeKnowledgeCitation 插件
 * 和自定义 span → CitationSpan 组件映射。
 *
 * @author 思追(shaco)
 */
export const CitationMessageResponse: React.MemoExoticComponent<
  (props: CitationMessageResponseProps) => React.ReactElement
> = memo(
  function CitationMessageResponse({
                                     className,
                                     children,
                                     ...props
                                   }: CitationMessageResponseProps) {
    const features = detectRichMarkdown(children)
    const plugins = useStreamdownPlugins(features)
    const {theme: mermaidTheme, options: mermaidOptions} = useMermaidOptions()
    const remountKey = features.mermaid ? `md-${mermaidTheme}` : undefined

    return (
      <Streamdown key={remountKey}
        className={cn(
          "sd-compact size-full",
          className
        )}
        plugins={plugins}
        mermaid={mermaidOptions}
        linkSafety={linkSafetyConfig}
        rehypePlugins={CITATION_REHYPE_PLUGINS}
        components={CITATION_STREAMDOWN_COMPONENTS}
        {...props}
      >
        {children}
      </Streamdown>
    )
  },
  (prevProps, nextProps) =>
    prevProps.children === nextProps.children &&
    prevProps.mode === nextProps.mode &&
    prevProps.className === nextProps.className
)
