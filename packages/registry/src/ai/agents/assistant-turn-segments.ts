import type { AssistantMessageEvent } from "./message-disclosure-policy";
import {
  getActivityPreview,
  getReasoningActivityPreview,
  ProcessActivityStatus,
  ProcessActivityKind,
  type ProcessActivity,
  summarizeProcessActivity,
} from "./process-activity-summary";
import {
  isProtectedTool,
  ProcessMemberKind,
  TurnItemKind,
  type ProcessMember,
  type UnifiedTurnItem,
  type UnifiedTurnProjection,
} from "./unified-assistant-turn";

export enum AssistantTurnSegmentKind {
  ProcessGroup = "process-group",
  ProtectedTool = "protected-tool",
  SpecialRenderTool = "special-render-tool",
  Reply = "reply",
  Standalone = "standalone",
  /** 执行中插入的用户消息，不参与过程折叠。 */
  Steer = "steer",
}

export enum ProcessGroupMemberKind {
  Reasoning = "reasoning",
  Tool = "tool",
  Message = "message",
}

export type ProcessMessageMember = {
  kind: ProcessGroupMemberKind.Message;
  key: string;
  events: AssistantMessageEvent[];
  isStreaming: boolean;
};

export type ProcessGroupMember = ProcessMember | ProcessMessageMember;

export type AssistantTurnReply = Extract<
  UnifiedTurnItem,
  { kind: TurnItemKind.Reply }
>;

export type AssistantTurnSegment =
  | {
      kind: AssistantTurnSegmentKind.ProcessGroup;
      key: string;
      /** 过程组按时间线收纳普通工具、思考与过程性中间回复，默认收起、按需展开。 */
      members: ProcessGroupMember[];
      expandable: boolean;
      summary: ReturnType<typeof summarizeProcessActivity>;
      isActive: boolean;
    }
  | {
      kind: AssistantTurnSegmentKind.ProtectedTool;
      key: string;
      member: Extract<ProcessMember, { kind: ProcessMemberKind.Tool }>;
    }
  | {
      kind: AssistantTurnSegmentKind.SpecialRenderTool;
      key: string;
      /** 特殊渲染工具独立展示，不参与过程组折叠。 */
      member: Extract<ProcessMember, { kind: ProcessMemberKind.Tool }>;
    }
  | {
      kind: AssistantTurnSegmentKind.Reply;
      key: string;
      reply: AssistantTurnReply;
    }
  | {
      kind: AssistantTurnSegmentKind.Standalone;
      key: string;
      event: Extract<
        UnifiedTurnItem,
        { kind: TurnItemKind.Standalone }
      >["event"];
    }
  | {
      kind: AssistantTurnSegmentKind.Steer;
      key: string;
      event: Extract<UnifiedTurnItem, { kind: TurnItemKind.Steer }>["event"];
    };

interface AssistantTurnSegmentOptions {
  executing: boolean;
  messageInterrupted?: boolean;
}

/** 构造单一默认展示的过程段；工具实体及原始投影保持不变。 */
export function buildAssistantTurnSegments(
  projection: UnifiedTurnProjection,
  { executing, messageInterrupted = false }: AssistantTurnSegmentOptions,
): AssistantTurnSegment[] {
  const segments: AssistantTurnSegment[] = [];
  let members: ProcessGroupMember[] = [];
  let activityMembers: ProcessMember[] = [];
  let textActivity: ProcessActivity | undefined;
  let streamingText = false;
  let groupKey: string | undefined;
  let preview: string | undefined;
  const flush = () => {
    if (members.length > 0 && groupKey !== undefined) {
      const summary = summarizeProcessActivity(activityMembers);
      const status = messageInterrupted
        ? ProcessActivityStatus.Settled
        : streamingText && summary.status !== ProcessActivityStatus.Attention
          ? ProcessActivityStatus.Running
          : summary.status;
      segments.push({
        kind: AssistantTurnSegmentKind.ProcessGroup,
        key: groupKey,
        members,
        expandable: true,
        summary: {
          ...summary,
          activity: textActivity ?? summary.activity,
          latestActivity: textActivity ?? summary.latestActivity,
          status,
          preview: preview ?? summary.preview,
        },
        isActive: false,
      });
    }
    members = [];
    activityMembers = [];
    textActivity = undefined;
    streamingText = false;
    groupKey = undefined;
    preview = undefined;
  };

  for (const item of projection.items) {
    if (item.kind === TurnItemKind.ProcessGroup) {
      for (const member of item.members) {
        // 专用结果必须显露在折叠组外；中断回放也保留这一展示边界。
        if (
          member.kind === ProcessMemberKind.Tool &&
          member.tool.specialRender === true
        ) {
          flush();
          segments.push({
            kind: AssistantTurnSegmentKind.SpecialRenderTool,
            key: member.key,
            member,
          });
          continue;
        }
        // 交互待决与中断未决的重点工具同样穿透折叠组，中断回放保留展示边界。
        if (
          member.kind === ProcessMemberKind.Tool &&
          isProtectedTool(member.tool)
        ) {
          flush();
          segments.push({
            kind: AssistantTurnSegmentKind.ProtectedTool,
            key: member.key,
            member,
          });
          continue;
        }
        // 沿用既有单段身份；拆组首段和再次合并都能恢复原有用户选择。
        groupKey ??= `${item.key}:${member.key}`;
        activityMembers.push(member);
        members.push(member);
        textActivity = undefined;
        streamingText = false;
        if (member.kind === ProcessMemberKind.Reasoning) {
          const reasoningPreview = member.isStreaming
            ? getReasoningActivityPreview(
                member.events.map((event) => event.message).join(""),
              )
            : undefined;
          preview = reasoningPreview;
          continue;
        }
        preview = undefined;
      }
      continue;
    }
    // 插队消息是可见边界，必须先收掉当前过程组，不参与折叠。
    if (item.kind === TurnItemKind.Steer) {
      flush();
      segments.push({
        kind: AssistantTurnSegmentKind.Steer,
        key: item.key,
        event: item.event,
      });
      continue;
    }
    if (item.kind === TurnItemKind.Reply) {
      if (!item.events.some((event) => event.message.trim())) continue;
      const replyText = item.events.map((event) => event.message).join("");
      const replyPreview = getActivityPreview(replyText);
      if (members.length > 0)
        preview = replyPreview ?? preview;
      // 方案 3B：执行期所有模型文本（无论首行是否带加粗/标题）统一收纳为阶段过程，
      // 仅在回合完成（!executing）时将末条非空正文独立显露并衔接置顶柔性幕布，根除双轨割裂与中途跳变。
      const protectedReply =
        !executing && item.key === projection.lastNonEmptyReplyKey;
      // 执行中的末条文字仍可能是阶段说明，用过程消息折叠项承接，避免下一阶段到来后拆组再合并。
      if (!protectedReply) {
        textActivity = {
          kind: ProcessActivityKind.Text,
          key: item.key,
          detail: replyPreview,
        };
        streamingText = item.isStreaming;
        groupKey ??= `process:${item.key}`;
        preview = replyPreview ?? preview;
        members.push({
          kind: ProcessGroupMemberKind.Message,
          key: item.key,
          events: item.events,
          isStreaming: item.isStreaming,
        });
        continue;
      }
      flush();
      segments.push({
        kind: AssistantTurnSegmentKind.Reply,
        key: item.key,
        reply: item,
      });
      continue;
    }
    flush();
    segments.push({
      kind: AssistantTurnSegmentKind.Standalone,
      key: item.key,
      event: item.event,
    });
  }
  flush();
  // 最新段在整轮执行期间保持活动，单个工具完成不意味着过程组已经结束。
  const tail = segments[segments.length - 1];
  if (
    executing &&
    !messageInterrupted &&
    tail?.kind === AssistantTurnSegmentKind.ProcessGroup
  )
    tail.isActive = true;
  // 消息已进入执行态但后端尚未返回任何可见事件（含仅收到 Start/UserQuery 或纯空白），
  // 用不可展开的「正在思考」摘要行承接等待期，首个真实事件到达后无缝切换。
  if (segments.length === 0 && executing && !messageInterrupted) {
    segments.push({
      kind: AssistantTurnSegmentKind.ProcessGroup,
      key: "waiting-for-events",
      members: [],
      expandable: false,
      summary: {
        activity: { kind: ProcessActivityKind.Reasoning },
        latestActivity: { kind: ProcessActivityKind.Reasoning },
        categories: [],
        observedToolCalls: 0,
        status: ProcessActivityStatus.Running,
      },
      isActive: true,
    });
  }
  return segments;
}
