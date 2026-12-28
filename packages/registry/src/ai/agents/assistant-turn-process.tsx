"use client";

import { useRef, type ReactNode } from "react";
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

interface AssistantTurnProcessProps {
  projection: AssistantTurnProjection;
  executing: boolean;
  messageId: string;
  disclosure: MessageDisclosureState;
  toolProps: Omit<ToolEventsBlockProps, "tools">;
  renderStandalone: (event: AssistantStandaloneEvent) => ReactNode;
  /** 插队消息只由父消息事件渲染，渲染细节留在消息组件内。 */
  renderSteer: (event: AiChatUserSteerEvent) => ReactNode;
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
        <div className="max-h-[200px] min-w-0 overflow-y-auto border-l-2 border-border py-0.5 pl-2.5 pr-1 text-xs leading-5 text-foreground/85">
          <CitationMessageResponse className="sd-process">
            {rawText}
          </CitationMessageResponse>
        </div>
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
  toolProps,
  renderStandalone,
  renderSteer,
}: AssistantTurnProcessProps) {
  const processGroupText = useAgentMessages("process-group");
  const renderReply = (reply: AssistantTurnReply) => (
    <MessageContent key={reply.key}>
      <CitationMessageResponse>
        {reply.events.map((event) => event.message).join("")}
      </CitationMessageResponse>
    </MessageContent>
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
        if (item.kind === AssistantTurnSegmentKind.ProcessGroup)
          return (
            <ProcessGroup
              key={`${toolProps.conversationId ?? ""}:${messageId}:${item.key}`}
              summary={item.summary}
              expandable={item.expandable}
              isActive={executing && item.isActive}
              open={
                disclosure.get(messageId, DisclosureScope.Group, item.key) ??
                false
              }
              onOpenChange={(open) =>
                disclosure.set(messageId, DisclosureScope.Group, item.key, open)
              }
            >
              {renderGroupMembers(item.members)}
            </ProcessGroup>
          );
        if (item.kind === AssistantTurnSegmentKind.ProtectedTool)
          return renderMember(item.member);
        if (item.kind === AssistantTurnSegmentKind.SpecialRenderTool)
          return renderMember(item.member);
        if (item.kind === AssistantTurnSegmentKind.Steer)
          return <div key={item.key}>{renderSteer(item.event)}</div>;
        if (item.kind === AssistantTurnSegmentKind.Standalone)
          return <div key={item.key}>{renderStandalone(item.event)}</div>;
        return renderReply(item.reply);
      })}
    </>
  );
}
