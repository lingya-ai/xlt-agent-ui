"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDownIcon, MessageSquareTextIcon } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../ui/components/collapsible";
import { cn } from "../../ui/lib/utils";
import { MessageContent } from "../components/message";
import { CitationMessageResponse } from "../components/citation-message-response";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "../components/reasoning";
import type { AiChatUserSteerEvent } from "../hooks/use-chat/schema";
import type {
  AssistantStandaloneEvent,
  AssistantTurnProjection,
} from "./message-disclosure-policy";
import {
  getProcessMessagePreview,
  isInlineProcessMessage,
} from "./process-activity-summary";
import { ProcessGroup } from "./process-group";
import {
  AssistantTurnSegmentKind,
  buildAssistantTurnSegments,
  ProcessGroupMemberKind,
  type AssistantTurnReply,
  type ProcessGroupMember,
  type ProcessMessageMember,
} from "./assistant-turn-segments";
import { ProcessMemberKind } from "./unified-assistant-turn";
import {
  DisclosureScope,
  type MessageDisclosureState,
} from "./use-message-disclosure-state";
import {
  ToolEventsBlock,
  type ToolEventsBlockProps,
} from "./tool-events-block";
import {
  CURTAIN_FAST_CATCHUP_DURATION_MS,
  CURTAIN_VIEWPORT_BUFFER_PX,
  INITIAL_CURTAIN_MASK,
  INITIAL_CURTAIN_STYLE,
  buildCurtainMaskGradient,
  computeCurtainDurationMs,
  computeCurtainFrontierPx,
  computeCurtainTargetHeight,
} from "./final-reply-curtain";
import {
  buildReplyAnchorKey,
  useIsReplyAnchorRevealing,
  type FinalReplyRevealStore,
} from "./use-final-reply-reveal";

interface AssistantTurnProcessProps {
  projection: AssistantTurnProjection;
  executing: boolean;
  messageId: string;
  disclosure: MessageDisclosureState;
  /** 列表级渐进揭示外部存储（引用恒定不变；仅由目标末尾 Reply 局部订阅）。 */
  revealStore?: FinalReplyRevealStore;
  /** 断线重建重放期标记（用于首帧豁免渐进切片）。 */
  isRebuilding?: boolean;
  toolProps: Omit<ToolEventsBlockProps, "tools">;
  renderStandalone: (event: AssistantStandaloneEvent) => ReactNode;
  /** 插队消息只由父消息事件渲染，渲染细节留在消息组件内。 */
  renderSteer: (event: AiChatUserSteerEvent) => ReactNode;
}

/**
 * 独立叶子组件：终态回复采用一次静态 AST 渲染 + 60fps 直接 DOM 柔性幕布揭示。
 *
 * 揭示全程不触发 React 重渲染、不重跑 Remark/Rehype AST、不引起布局高度抖动；
 * 仅在幕布扫过可见视口（或用户主动向下滚动追平）时做一次 `completeAnchor` 收口。
 */
function ProgressiveReplyContent({
  messageId,
  conversationId,
  reply,
  isTailReply,
  isStreaming,
  isInterrupted,
  isRebuilding,
  revealStore,
}: {
  messageId: string;
  conversationId?: string;
  reply: AssistantTurnReply;
  isTailReply: boolean;
  isStreaming: boolean;
  isInterrupted: boolean;
  isRebuilding: boolean;
  revealStore?: FinalReplyRevealStore;
}) {
  const fullText = reply.events.map((event) => event.message).join("");
  const anchorKey = buildReplyAnchorKey(messageId, reply.key);
  const isCurtainRevealing = useIsReplyAnchorRevealing(revealStore, anchorKey, {
    messageId,
    conversationId,
    isTailReply,
    isStreaming,
    isInterrupted,
    isRebuilding,
    textLength: fullText.length,
  });
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = anchorRef.current;
    if (!el) return;

    const applyMask = (gradient: string) => {
      if (gradient) {
        el.style.setProperty("-webkit-mask-image", gradient);
        el.style.setProperty("mask-image", gradient);
      } else {
        el.style.removeProperty("-webkit-mask-image");
        el.style.removeProperty("mask-image");
      }
    };

    if (!isCurtainRevealing || !revealStore) {
      applyMask("");
      return;
    }

    let rafId: number | undefined;
    const viewport = el.closest("[data-chat-scroll]")?.parentElement ?? null;
    const startTime = performance.now();
    let acceleratedStartTime: number | null = null;
    let acceleratedStartFrontier = 0;

    const step = (now: number) => {
      const contentHeight = Math.max(el.offsetHeight, el.scrollHeight);
      const vpRect = viewport ? viewport.getBoundingClientRect() : null;
      const elRect = vpRect ? el.getBoundingClientRect() : null;

      // 若本轮中间富结果超一屏导致最终回复完全落在视口底边下方，无需在不可见区空跑幕布，直接收口。
      if (vpRect && elRect && vpRect.height > 0 && elRect.top >= vpRect.bottom) {
        applyMask("");
        revealStore.completeAnchor(anchorKey);
        return;
      }

      // 扣除视口顶部保留的本轮用户消息与过程摘要高度，精确按回复在当前视口内的可见高度计算幕布行程。
      const visibleViewportSpan =
        vpRect && elRect && vpRect.height > 0
          ? Math.max(1, vpRect.bottom - elRect.top)
          : viewport?.clientHeight || 0;
      const targetHeight = computeCurtainTargetHeight(
        contentHeight,
        visibleViewportSpan,
      );

      // 幕布推进期间若用户主动向下滚动（锚点顶边已滑过视口顶边上方），快速平滑追平至当前视口底边，避免滚入空白区域。
      if (vpRect && elRect && acceleratedStartTime === null) {
        if (vpRect.height > 0 && elRect.top < vpRect.top - 16) {
          acceleratedStartTime = now;
          const normalDuration = computeCurtainDurationMs(targetHeight);
          acceleratedStartFrontier = computeCurtainFrontierPx(
            targetHeight,
            normalDuration,
            now - startTime,
          ).frontierPx;
        }
      }

      if (acceleratedStartTime !== null) {
        const visibleBottomInEl = viewport
          ? Math.max(
              targetHeight,
              viewport.getBoundingClientRect().bottom -
                el.getBoundingClientRect().top +
                CURTAIN_VIEWPORT_BUFFER_PX,
            )
          : contentHeight;
        const catchupTarget = Math.min(contentHeight, visibleBottomInEl);
        const catchupProgress = Math.min(
          1,
          (now - acceleratedStartTime) / CURTAIN_FAST_CATCHUP_DURATION_MS,
        );
        const eased = 1 - (1 - catchupProgress) ** 2;
        const frontier =
          acceleratedStartFrontier +
          (catchupTarget + 12 - acceleratedStartFrontier) * eased;
        if (catchupProgress >= 1) {
          applyMask("");
          revealStore.completeAnchor(anchorKey);
          return;
        }
        applyMask(buildCurtainMaskGradient(frontier));
        rafId = window.requestAnimationFrame(step);
        return;
      }

      const durationMs = computeCurtainDurationMs(targetHeight);
      const { frontierPx, done } = computeCurtainFrontierPx(
        targetHeight,
        durationMs,
        now - startTime,
      );

      if (done) {
        applyMask("");
        revealStore.completeAnchor(anchorKey);
        return;
      }

      applyMask(buildCurtainMaskGradient(frontierPx));
      rafId = window.requestAnimationFrame(step);
    };

    applyMask(INITIAL_CURTAIN_MASK);
    rafId = window.requestAnimationFrame(step);

    return () => {
      if (rafId !== undefined) {
        window.cancelAnimationFrame(rafId);
      }
      applyMask("");
    };
  }, [anchorKey, isCurtainRevealing, revealStore]);

  return (
    <MessageContent
      ref={anchorRef}
      data-chat-reply-anchor={reply.key}
      data-chat-reply-revealing={isCurtainRevealing ? "true" : undefined}
      style={isCurtainRevealing ? INITIAL_CURTAIN_STYLE : undefined}
    >
      <CitationMessageResponse mode={isStreaming ? "streaming" : "static"}>
        {fullText}
      </CitationMessageResponse>
    </MessageContent>
  );
}

interface ProcessMessageBlockProps {
  member: ProcessMessageMember;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fallbackTitle: string;
}

/** 过程性中间回复：单行短纯文本直接轻量展示；长/多行/富文本默认收起，点开后再挂载 Markdown。 */
function ProcessMessageBlock({
  member,
  open,
  onOpenChange,
  fallbackTitle,
}: ProcessMessageBlockProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const rawText = member.events.map((event) => event.message).join("");
  const inlineOnly = isInlineProcessMessage(rawText, {
    isStreaming: member.isStreaming,
  });

  if (inlineOnly) {
    const inlineText = rawText.trim();
    return (
      <div className="not-prose flex min-h-6 min-w-0 w-full max-w-full items-center gap-2 py-0.5 text-left text-[14px] leading-5 text-foreground/80">
        <span
          aria-hidden="true"
          className="flex size-3.5 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-3.5 [&_svg]:text-current"
        >
          <MessageSquareTextIcon />
        </span>
        <span className="min-w-0 break-words">{inlineText}</span>
      </div>
    );
  }

  const previewTitle =
    getProcessMessagePreview(rawText, { isStreaming: member.isStreaming }) ??
    fallbackTitle;
  const triggerLabel = open ? fallbackTitle : previewTitle;

  const handleOpenChange = (next: boolean) => {
    if (!next) triggerRef.current?.focus();
    onOpenChange(next);
  };

  return (
    <Collapsible
      open={open}
      onOpenChange={handleOpenChange}
      className="not-prose min-w-0 w-full"
    >
      <CollapsibleTrigger
        ref={triggerRef}
        aria-label={triggerLabel}
        className="flex min-h-6 min-w-0 w-full max-w-full items-center gap-2 rounded-sm py-0.5 text-left text-[14px] leading-5 text-foreground/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          aria-hidden="true"
          className="flex size-3.5 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-3.5 [&_svg]:text-current"
        >
          <MessageSquareTextIcon />
        </span>
        <span className="min-w-0 truncate" title={triggerLabel}>
          {triggerLabel}
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform",
            open && "rotate-180",
          )}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="min-w-0 pt-1">
        {open ? (
          <div className="max-h-[200px] min-w-0 overflow-y-auto border-l-2 border-border py-0.5 pl-2.5 pr-1 text-xs leading-5 text-foreground/85">
            <CitationMessageResponse
              mode={member.isStreaming ? "streaming" : "static"}
              className="sd-process"
            >
              {rawText}
            </CitationMessageResponse>
          </div>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** 统一按重点收敛普通工具、思考与过程性中间回复，点击展开后按需渲染内容。 */
export function AssistantTurnProcess({
  projection,
  executing,
  messageId,
  disclosure,
  revealStore,
  isRebuilding = false,
  toolProps,
  renderStandalone,
  renderSteer,
}: AssistantTurnProcessProps) {
  const processGroupText = useAgentMessages("process-group");
  const renderReply = (reply: AssistantTurnReply) => (
    <ProgressiveReplyContent
      key={reply.key}
      messageId={messageId}
      conversationId={toolProps.conversationId}
      reply={reply}
      isTailReply={projection.lastNonEmptyReplyKey === reply.key}
      isStreaming={executing}
      isInterrupted={Boolean(toolProps.messageInterrupted)}
      isRebuilding={isRebuilding}
      revealStore={revealStore}
    />
  );
  const renderMember = (member: ProcessGroupMember): ReactNode => {
    if (member.kind === ProcessMemberKind.Tool)
      return (
        <ToolEventsBlock
          key={member.key}
          {...toolProps}
          tools={[member.tool]}
          getToolOpen={(id) =>
            disclosure.get(messageId, DisclosureScope.Tool, id)
          }
          onToolOpenChange={(id, open) =>
            disclosure.set(messageId, DisclosureScope.Tool, id, open)
          }
          getSubAgentMessagesOpen={(id) =>
            disclosure.get(messageId, DisclosureScope.SubAgentMessages, id)
          }
          onSubAgentMessagesOpenChange={(id, open) =>
            disclosure.set(
              messageId,
              DisclosureScope.SubAgentMessages,
              id,
              open,
            )
          }
        />
      );
    if (member.kind === ProcessGroupMemberKind.Message)
      return (
        <ProcessMessageBlock
          key={member.key}
          member={member}
          open={
            disclosure.get(messageId, DisclosureScope.Message, member.key) ??
            false
          }
          onOpenChange={(open) =>
            disclosure.set(messageId, DisclosureScope.Message, member.key, open)
          }
          fallbackTitle={processGroupText.processMessageFallback.value}
        />
      );
    return (
      <Reasoning
        key={member.key}
        className="mb-0"
        isStreaming={member.isStreaming}
        open={
          disclosure.get(messageId, DisclosureScope.Reasoning, member.key) ??
          false
        }
        onOpenChange={(open) =>
          disclosure.set(messageId, DisclosureScope.Reasoning, member.key, open)
        }
      >
        <ReasoningTrigger />
        <ReasoningContent>
          {member.events.map((event) => event.message).join("")}
        </ReasoningContent>
      </Reasoning>
    );
  };
  const isSubAgentMember = (member: ProcessGroupMember): boolean =>
    member.kind === ProcessMemberKind.Tool &&
    Boolean(member.tool.derived.subAgentInfo);

  /** 将连续 >= 2 个并发子智能体收束为双列紧凑泳道，单成员维持纵向排列。 */
  const renderGroupMembers = (members: ProcessGroupMember[]): ReactNode[] => {
    const nodes: ReactNode[] = [];
    let index = 0;
    while (index < members.length) {
      const current = members[index]!;
      if (isSubAgentMember(current)) {
        const run: ProcessGroupMember[] = [current];
        while (
          index + run.length < members.length &&
          isSubAgentMember(members[index + run.length]!)
        ) {
          run.push(members[index + run.length]!);
        }
        if (run.length >= 2) {
          nodes.push(
            <div
              key={`sub-agent-grid:${run.map((item) => item.key).join(",")}`}
              className="grid grid-cols-1 gap-2 md:grid-cols-2"
            >
              {run.map(renderMember)}
            </div>,
          );
          index += run.length;
          continue;
        }
      }
      nodes.push(renderMember(current));
      index += 1;
    }
    return nodes;
  };
  const segments = buildAssistantTurnSegments(projection, {
    executing,
    messageInterrupted: toolProps.messageInterrupted,
  });
  return (
    <>
      {segments.map((item) => {
        if (item.kind === AssistantTurnSegmentKind.ProcessGroup) {
          const groupOpen =
            disclosure.get(messageId, DisclosureScope.Group, item.key) ?? false;
          return (
            <ProcessGroup
              key={`${toolProps.conversationId ?? ""}:${messageId}:${item.key}`}
              summary={item.summary}
              expandable={item.expandable}
              isActive={executing && item.isActive}
              open={groupOpen}
              onOpenChange={(open) =>
                disclosure.set(messageId, DisclosureScope.Group, item.key, open)
              }
            >
              {groupOpen ? renderGroupMembers(item.members) : null}
            </ProcessGroup>
          );
        }
        if (item.kind === AssistantTurnSegmentKind.ProtectedTool)
          return (
            <div
              key={item.key}
              data-chat-reply-anchor={item.key}
              className="min-w-0"
            >
              {renderMember(item.member)}
            </div>
          );
        if (item.kind === AssistantTurnSegmentKind.SpecialRenderTool)
          return (
            <div
              key={item.key}
              data-chat-reply-anchor={item.key}
              className="min-w-0"
            >
              {renderMember(item.member)}
            </div>
          );
        if (item.kind === AssistantTurnSegmentKind.Steer)
          return <div key={item.key}>{renderSteer(item.event)}</div>;
        if (item.kind === AssistantTurnSegmentKind.Standalone)
          return (
            <div key={item.key} data-chat-reply-anchor={item.key}>
              {renderStandalone(item.event)}
            </div>
          );
        return renderReply(item.reply);
      })}
    </>
  );
}
