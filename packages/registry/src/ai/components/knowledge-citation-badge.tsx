"use client";

import { BookOpenTextIcon } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import { cn } from "../../ui/lib/utils";

import {
  type CitationKey,
  useCitationContext,
} from "../hooks/use-chat/citation-context";
import { InlineCitation } from "./inline-citation";

export type KnowledgeCitationBadgeProps = {
  /** 逗号分隔的引用 key，如 "chunk:123,entity:456" */
  dataKeys: string;
  className?: string;
};

/**
 * 知识库行内引用（方案 A 权威白名单渲染）。
 *
 * - 终态收到权威白名单（`authoritativeKeys != null`）：仅渲染命中白名单的引用，全部不在白名单内时返回 `null`；
 * - 流式输出阶段（`isStreaming === true`）：仅渲染已在工具步元数据中确认的引用，未确认引用静默隐藏（不渲染 `[?]` 死按钮）；
 * - 历史消息（`authoritativeKeys == null && !isStreaming`）：向后兼容既有编号逻辑，仍不渲染无效 `[?]` 死按钮。
 *
 * @author 思追(shaco)
 */
export function KnowledgeCitationBadge({
  dataKeys,
  className,
}: KnowledgeCitationBadgeProps): React.JSX.Element | null {
  const t = useAgentMessages("knowledge-citation-badge");
  const {
    citationMap,
    citationNumberMap,
    authoritativeKeys = null,
    isStreaming = false,
    openCitationSheet,
  } = useCitationContext();

  const keys = dataKeys.split(",").filter(Boolean) as CitationKey[];
  if (keys.length === 0) {
    return null;
  }

  let renderKeys: CitationKey[];
  if (authoritativeKeys !== null) {
    renderKeys = keys.filter((key) => authoritativeKeys.has(key));
  } else if (isStreaming) {
    renderKeys = keys.filter(
      (key) => citationMap.has(key) && citationNumberMap.has(key),
    );
  } else {
    renderKeys = keys.filter((key) => citationNumberMap.has(key));
  }

  if (renderKeys.length === 0) {
    return null;
  }

  const numbers = renderKeys
    .map((key) => citationNumberMap.get(key))
    .filter((number): number is number => number != null);

  if (numbers.length === 0) {
    return null;
  }

  const visibleLabel = `[${numbers.join(",")}]`;

  return (
    <InlineCitation className={className}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t.openReferences({ numbers: visibleLabel }).value}
        className={cn(
          "ml-0.5 inline-flex cursor-pointer items-center gap-0.5 rounded-sm border border-transparent",
          "px-1 py-0.5 align-baseline font-mono text-[10px] font-medium leading-none text-muted-foreground",
          "transition-colors hover:border-border hover:bg-muted hover:text-foreground focus-visible:outline-none",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
        )}
        onClick={() => openCitationSheet(renderKeys)}
      >
        <BookOpenTextIcon aria-hidden="true" className="size-2.5" />
        <span>{visibleLabel}</span>
      </button>
    </InlineCitation>
  );
}
