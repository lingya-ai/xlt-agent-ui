"use client";

import { useState } from "react";
import {
  ChevronRightIcon,
  MessageSquareIcon,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import { Button } from "../../ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/components/dialog";
import { cn } from "../../ui/lib/utils";

import type { ElementAnnotation } from "../hooks/use-chat/schema";

const MAX_SNIPPET_LENGTH = 36;

/** 将元素路径简化为末尾两段（如 `pages/Home.tsx`），减少气泡内噪音。 */
function formatShortFilePath(file: string): string {
  const normalized = file.replace(/\\/g, "/");
  const segments = normalized.split("/").filter(Boolean);
  if (segments.length <= 2) return normalized;
  return segments.slice(-2).join("/");
}

function truncateInlineText(value: string, maxLength = MAX_SNIPPET_LENGTH): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength)}…`;
}

/**
 * 提取批注列表的紧凑摘要文本（供排队消息、会话首条摘要及后台审计列表兜底展示）。
 */
export function formatElementAnnotationsSummary(
  annotations: readonly ElementAnnotation[] | null | undefined,
): string | undefined {
  if (!annotations || annotations.length === 0) return undefined;
  const firstNote = annotations
    .map((item) => item.note?.trim())
    .find((note): note is string => Boolean(note));
  if (annotations.length === 1) {
    if (firstNote) return firstNote;
    const only = annotations[0]!;
    const label = only.componentName?.trim() || only.tagName?.trim();
    const shortFile = formatShortFilePath(only.file);
    return label
      ? `1 条批注 · <${label}> (${shortFile}:${only.line})`
      : `1 条批注 · ${shortFile}:${only.line}`;
  }
  return firstNote
    ? `${annotations.length} 条批注：${firstNote}`
    : `${annotations.length} 条批注`;
}

/**
 * 拼装带批注用户消息的剪贴板纯文本，供消息气泡复制按钮复用。
 */
export function formatElementAnnotationsCopyText(
  annotations: readonly ElementAnnotation[] | null | undefined,
  text?: string,
): string | undefined {
  const trimmedText = text?.trim() || "";
  if (!annotations || annotations.length === 0) {
    return trimmedText || undefined;
  }

  const lines = annotations.map((item, index) => {
    const label = item.componentName?.trim() || item.tagName?.trim();
    const target = label
      ? `<${label}> ${item.file}:${item.line}`
      : `${item.file}:${item.line}`;
    const note = item.note?.trim();
    return note
      ? `[批注 #${index + 1}] ${target}\n${note}`
      : `[批注 #${index + 1}] ${target}`;
  });

  if (trimmedText) {
    return `${lines.join("\n\n")}\n\n${trimmedText}`;
  }
  return lines.join("\n\n");
}

export interface UserMessageElementAnnotationsProps {
  /** 本条用户消息携带的结构化页面元素批注。 */
  annotations: readonly ElementAnnotation[];
  /** 是否同时存在下方正文文本（保留兼容属性，用于外层决定分割线）。 */
  hasTrailingText?: boolean;
  className?: string;
}

/**
 * 已发送用户消息气泡内的结构化批注触发条 + 详情模态框。
 *
 * - 气泡内始终保持单行紧凑触发条（`💬 N 条批注` + 首条说明精简预览 + 箭头），不撑大消息气泡占用对话视口；
 * - 点击打开模态框集中查看全部关联元素定位、上下文角标与修改说明。
 */
export function UserMessageElementAnnotations({
  annotations,
  className,
}: UserMessageElementAnnotationsProps) {
  const t = useAgentMessages("agents-chat-message");
  const [open, setOpen] = useState(false);

  if (annotations.length === 0) return null;

  const firstNotePreview = annotations
    .map((item) => item.note?.trim())
    .find((note): note is string => Boolean(note));

  return (
    <div
      data-testid="user-message-element-annotations"
      className={cn("min-w-0 w-full", className)}
    >
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          "flex w-full items-center justify-between gap-2 text-left text-xs",
          "rounded-md py-0.5 transition-opacity hover:opacity-85",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )}
      >
        <span className="inline-flex min-w-0 flex-1 items-center gap-1.5">
          <MessageSquareIcon
            className="size-3.5 shrink-0 text-info"
            aria-hidden="true"
          />
          <span className="shrink-0 font-medium text-info">
            {t.elementAnnotationsCount({ count: annotations.length })}
          </span>
          {firstNotePreview ? (
            <span className="min-w-0 truncate text-muted-foreground">
              · {truncateInlineText(firstNotePreview, 28)}
            </span>
          ) : null}
        </span>
        <ChevronRightIcon
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-3 p-5 sm:max-w-xl">
          <DialogHeader className="gap-1 pr-6 text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              <MessageSquareIcon
                className="size-4 shrink-0 text-info"
                aria-hidden="true"
              />
              <span>
                {t.elementAnnotationsDialogTitle({ count: annotations.length })}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t.elementAnnotationsDialogDesc}
            </DialogDescription>
          </DialogHeader>

          <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto pr-1">
            {annotations.map((annotation, index) => {
              const label =
                annotation.componentName?.trim() || annotation.tagName?.trim();
              const shortFile = formatShortFilePath(annotation.file);
              const snippet = annotation.text
                ? truncateInlineText(annotation.text)
                : "";
              const note = annotation.note?.trim();
              const roleLabel =
                annotation.targetKind === "definition"
                  ? t.elementAnnotationDefinition
                  : annotation.targetKind === "callsite"
                    ? t.elementAnnotationCallsite
                    : null;
              const instance = annotation.instance;
              const hasMultiInstance = Boolean(
                instance &&
                  ((instance.occurrenceTotal != null &&
                    instance.occurrenceTotal > 1 &&
                    instance.occurrenceIndex != null) ||
                    instance.itemKey?.trim()),
              );

              return (
                <li
                  key={annotation.id || `${annotation.file}:${annotation.line}:${index}`}
                  className="rounded-lg border border-border/70 bg-muted/35 px-3 py-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="shrink-0 font-mono text-[11px] font-medium text-info tabular-nums">
                        #{index + 1}
                      </span>
                      {roleLabel && (
                        <span className="shrink-0 rounded bg-background px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground">
                          {roleLabel}
                        </span>
                      )}
                      {label && (
                        <span className="truncate font-mono text-[11px] font-medium text-foreground">
                          &lt;{label}&gt;
                        </span>
                      )}
                      <span
                        className="truncate font-mono text-[11px] text-muted-foreground"
                        title={`${annotation.file}:${annotation.line}`}
                      >
                        {shortFile}:{annotation.line}
                      </span>
                    </div>
                  </div>

                  {(snippet || hasMultiInstance || annotation.routePath) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      {snippet && (
                        <span className="max-w-full truncate">
                          &ldquo;{snippet}&rdquo;
                        </span>
                      )}
                      {instance?.itemKey?.trim() && (
                        <span className="rounded bg-background px-1.5 py-0.5 font-mono text-[10px] leading-none">
                          key={truncateInlineText(instance.itemKey, 20)}
                        </span>
                      )}
                      {instance?.occurrenceIndex != null &&
                        instance.occurrenceTotal != null &&
                        instance.occurrenceTotal > 1 && (
                          <span className="rounded bg-background px-1.5 py-0.5 text-[10px] leading-none tabular-nums">
                            {t.elementAnnotationInstanceOf({
                              index: instance.occurrenceIndex,
                              total: instance.occurrenceTotal,
                            })}
                          </span>
                        )}
                      {annotation.routePath?.trim() && (
                        <span className="truncate font-mono text-[10px] text-muted-foreground/80">
                          {annotation.routePath}
                        </span>
                      )}
                    </div>
                  )}

                  {note ? (
                    <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground">
                      {note}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      {t.elementAnnotationAnchorOnly}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen(false)}
            >
              {t.elementAnnotationsClose}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
