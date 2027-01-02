"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  CornerDownRightIcon,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import { Button } from "../../ui/components/button";
import { toast } from "../../ui/components/sonner";
import { cn } from "../../ui/lib/utils";

import {
  Message,
  MessageContent,
  MessageResponse,
} from "../components/message";
import type { UserChatMessage } from "../hooks/use-chat/types";
import { UserMessageImageIntents } from "./image-editor/user-message-image-intents";
import { UserMessageAttachments } from "./user-message-attachments";
import { UserMessageContextRail } from "./user-message-context-rail";
import { UserMessageElementAnnotations } from "./user-message-element-annotations";
import { formatUserMessageCopyText } from "./user-message-summary";

export type UserMessageBubbleVariant = "default" | "steer" | "inspection";

export interface UserMessageBubbleProps {
  message: UserChatMessage;
  variant?: UserMessageBubbleVariant;
  conversationId?: string;
  /** 子会话视图下的父指令角标文案。 */
  badgeLabel?: React.ReactNode;
  createdTime?: string;
  formatTime?: (value: string) => string;
  className?: string;
}

async function copyBubbleText(
  text: string,
  labels: { success: React.ReactNode; failure: React.ReactNode },
): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(labels.success);
  } catch {
    toast.error(labels.failure);
  }
}

/**
 * 用户正文按原文保留换行（覆盖 Streamdown 根节点默认 `whitespace-normal`），超 `160px` 渐变折叠。
 */
function UserBubbleText({ text }: { text: string }) {
  const t = useAgentMessages("agents-chat-message");
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const updateOverflowState = useCallback(() => {
    if (isExpanded) return;
    const content = contentRef.current;
    if (!content) return;
    setIsOverflowing(content.scrollHeight > content.clientHeight + 1);
  }, [isExpanded]);

  useLayoutEffect(() => {
    updateOverflowState();
  }, [text, updateOverflowState]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content || typeof ResizeObserver === "undefined") return;
    const resizeObserver = new ResizeObserver(updateOverflowState);
    resizeObserver.observe(content);
    return () => resizeObserver.disconnect();
  }, [updateOverflowState]);

  const handleToggle = () => {
    setIsExpanded((expanded) => {
      const next = !expanded;
      if (!next) {
        requestAnimationFrame(() => {
          containerRef.current?.scrollIntoView?.({ block: "nearest" });
        });
      }
      return next;
    });
  };

  return (
    <div ref={containerRef} className="flex min-w-0 flex-col items-start gap-1">
      <div
        ref={contentRef}
        className={cn(
          "relative min-w-0 max-w-full [overflow-wrap:anywhere]",
          isExpanded
            ? "max-h-[min(24rem,50vh)] overflow-y-auto pr-1"
            : "max-h-40 overflow-hidden",
        )}
      >
        <MessageResponse mode="static" className="whitespace-pre-wrap">
          {text}
        </MessageResponse>
        {isOverflowing && !isExpanded && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-secondary via-secondary/80 to-transparent"
          />
        )}
      </div>
      {isOverflowing && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-1.5 h-6 gap-1 self-start bg-transparent px-1.5 text-xs text-muted-foreground hover:bg-foreground/10 hover:text-foreground [&_svg]:size-3.5"
          aria-expanded={isExpanded}
          aria-label={
            isExpanded
              ? t.collapseUserMessage.value
              : t.expandUserMessage.value
          }
          onClick={handleToggle}
        >
          {isExpanded ? t.collapseUserMessage : t.expandUserMessage}
          {isExpanded ? (
            <ChevronUpIcon data-icon="inline-end" />
          ) : (
            <ChevronDownIcon data-icon="inline-end" />
          )}
        </Button>
      )}
    </div>
  );
}

/**
 * 全平台统一用户消息气泡原语（五区解剖的 Zone 1–4；Zone 5 状态条由外层消息行提供）。
 *
 * - Zone 1 媒体托盘：附件（单行 ≤4 + "+N"）/ 图片编辑意图
 * - Zone 2 单轮意图胶囊轨：模式（steer 变体不含）→ 本轮技能 → 引用会话
 * - Zone 3 主气泡：子会话来源角标 → 批注触发条 → 正文（按需渲染）
 * - Zone 4 悬停栏：时间 + 复制（主气泡、插队气泡与审计视图共用）
 */
export function UserMessageBubble({
  message,
  variant = "default",
  conversationId,
  badgeLabel,
  createdTime,
  formatTime,
  className,
}: UserMessageBubbleProps) {
  const t = useAgentMessages("agents-chat-message");
  const isInspection = variant === "inspection";
  const isSteer = variant === "steer";

  const visibleText =
    message.text && message.text.trim() ? message.text : undefined;
  const annotations = message.elementAnnotations ?? [];
  const hasAnnotations = annotations.length > 0;
  const copyableText = formatUserMessageCopyText(message);

  const badgeNode = badgeLabel ? (
    <span className="mb-1.5 flex items-center gap-1 text-xs text-muted-foreground">
      <CornerDownRightIcon className="size-3 shrink-0" aria-hidden="true" />
      {badgeLabel}
    </span>
  ) : null;

  const attachments = message.attachments ?? [];
  const imageEditIntents = message.imageEditIntents ?? [];
  const skills = message.selectedSkills ?? [];
  const references = message.referenceConversations ?? [];
  const turnMode = isSteer ? null : (message.turnMode ?? null);

  return (
    <Message
      from="user"
      className={cn(
        "items-end gap-1.5 max-w-[min(85%,42rem)]",
        className,
      )}
    >
      {/* Zone 1 媒体托盘 */}
      {attachments.length > 0 && (
        <UserMessageAttachments
          attachments={attachments}
          readOnly={isInspection}
        />
      )}
      {imageEditIntents.length > 0 && (
        <UserMessageImageIntents
          intents={imageEditIntents}
          conversationId={conversationId}
          readOnly={isInspection}
        />
      )}

      {/* Zone 2 单轮意图胶囊轨 */}
      <UserMessageContextRail
        turnMode={turnMode}
        skills={skills}
        references={references}
      />

      {/* Zone 3 主气泡（仅有正文、批注或来源角标时渲染） */}
      {(visibleText || hasAnnotations || badgeNode) && (
        <MessageContent className={cn(hasAnnotations && "min-w-60")}>
          {badgeNode}
          {hasAnnotations && (
            <UserMessageElementAnnotations
              annotations={annotations}
              hasTrailingText={Boolean(visibleText)}
              className={cn(visibleText && "border-b border-border/70 pb-2")}
            />
          )}
          {visibleText && <UserBubbleText text={visibleText} />}
        </MessageContent>
      )}

      {/* Zone 4 悬停栏（inspection 审计变体不展示聊天态悬停复制条） */}
      {!isInspection && (createdTime || copyableText) && (
        <div className="-mt-0.5 flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1 self-end opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-sm:opacity-100">
          {createdTime ? (
            <time
              dateTime={createdTime}
              className="px-1 text-[11px] leading-none text-muted-foreground tabular-nums whitespace-nowrap"
            >
              {formatTime ? formatTime(createdTime) : createdTime}
            </time>
          ) : null}
          {copyableText ? (
            <button
              type="button"
              onClick={() =>
                void copyBubbleText(copyableText, {
                  success: t.copied,
                  failure: t.copyFailed,
                })
              }
              aria-label={t.copyUserMessage?.value ?? "复制消息"}
              title={t.copyUserMessage?.value ?? "复制消息"}
              className="cursor-pointer rounded p-1 text-muted-foreground transition-opacity hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CopyIcon size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      )}
    </Message>
  );
}
