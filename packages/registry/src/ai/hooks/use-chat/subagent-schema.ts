import { z } from "zod";
import type {SubagentTask} from '@lingya-ai/agents-sdk/browser';
import { instantSchema } from "../../../api/schemas/common";
export type {SubagentTask, SubagentTaskResult as SubagentResult} from '@lingya-ai/agents-sdk/browser';

/** 后台子任务的执行状态，与工具提交状态独立。 */
export enum SubagentTaskStatus {
  SUBMITTING = "SUBMITTING",
  PENDING = "PENDING",
  RUNNING = "RUNNING",
  COMPLETED = "COMPLETED",
  FAILED = "FAILED",
  CANCELLED = "CANCELLED",
}

export enum SubagentType {
  GENERAL_PURPOSE = "GENERAL_PURPOSE",
  FORK = "FORK",
}

export enum SubagentNotificationStatus {
  WAITING = "WAITING",
  PENDING = "PENDING",
  QUEUED = "QUEUED",
  DELIVERED = "DELIVERED",
  FAILED = "FAILED",
  NOT_REQUIRED = "NOT_REQUIRED",
}

export enum SubagentDeliveryStatus {
  NOT_APPLICABLE = "NOT_APPLICABLE",
  UNVALIDATED = "UNVALIDATED",
  ACCEPTED = "ACCEPTED",
  ACCEPTED_WITH_WARNINGS = "ACCEPTED_WITH_WARNINGS",
  BLOCKED = "BLOCKED",
}

/** 子智能体列表项的来源类型：后台异步子任务或协作子会话。 */
export enum SubagentListItemKind {
  ASYNC_SUBAGENT = "ASYNC_SUBAGENT",
  COLLABORATION_CHILD = "COLLABORATION_CHILD",
}

/** 协作子会话生命周期。 */
export enum CollaborationLifecycle {
  OPEN = "OPEN",
  CLOSING = "CLOSING",
  CLOSED = "CLOSED",
}

/** 协作子会话暂停派发的原因。 */
export enum CollaborationPauseReason {
  MANUAL_INTERRUPT = "MANUAL_INTERRUPT",
  SESSION_CLOSING = "SESSION_CLOSING",
}

/** 会话执行租约状态；协作子会话只读展示时用于判断是否仍在执行。 */
export enum ConversationExecutionLeaseState {
  IDLE = "IDLE",
  ACQUIRED = "ACQUIRED",
  RUNNING = "RUNNING",
  INTERRUPTING = "INTERRUPTING",
  COMPLETING = "COMPLETING",
  RECOVERING = "RECOVERING",
  SUCCEEDED = "SUCCEEDED",
  FAILED = "FAILED",
  CANCELLED = "CANCELLED",
  EXPIRED = "EXPIRED",
}

/** 协作子会话列表项；SDK 未提供等价类型，这里按后端契约校验。 */
export const collaborationChildSchema = z.object({
  kind: z
    .nativeEnum(SubagentListItemKind)
    .default(SubagentListItemKind.COLLABORATION_CHILD),
  agentId: z.string(),
  parentConversationId: z.string(),
  title: z.string().nullable(),
  lifecycle: z.nativeEnum(CollaborationLifecycle),
  dispatchPaused: z.boolean(),
  pauseReason: z.nativeEnum(CollaborationPauseReason).nullable(),
  executionState: z.nativeEnum(ConversationExecutionLeaseState).nullable(),
  queuedMessageCount: z.number(),
  latestRunId: z.string().nullable(),
  lastUpdateTime: instantSchema,
});
export type CollaborationChild = z.infer<typeof collaborationChildSchema>;

export const subagentSyncInputSchema = z.object({
  cursor: z.string().max(1048576).optional(),
  size: z.number().int().min(1).max(100).default(50),
});

/** 判断子任务是否仍在等待或执行。 */
export function isSubagentActive(task: Pick<SubagentTask, "status">): boolean {
  return (
    task.status === SubagentTaskStatus.SUBMITTING ||
    task.status === SubagentTaskStatus.PENDING ||
    task.status === SubagentTaskStatus.RUNNING
  );
}

/** 判断协作子会话是否仍在执行或仍有排队消息。 */
export function isCollaborationChildActive(
  child: Pick<CollaborationChild, "executionState" | "queuedMessageCount">,
): boolean {
  return (
    child.queuedMessageCount > 0 ||
    (child.executionState !== null &&
      child.executionState !== ConversationExecutionLeaseState.IDLE)
  );
}

/** 统计仍在执行（含等待）的子智能体与协作子会话数量。 */
export function countActiveSubagents(
  tasks: readonly Pick<SubagentTask, "status">[],
  collaborationChildren: readonly Pick<
    CollaborationChild,
    "executionState" | "queuedMessageCount"
  >[],
): number {
  return (
    tasks.filter((task) => isSubagentActive(task)).length +
    collaborationChildren.filter((child) => isCollaborationChildActive(child))
      .length
  );
}

/** 执行中任务优先、等待任务次之，同组按创建时间倒序，避免状态更新打乱列表。 */
export function sortSubagentTasks(
  tasks: readonly SubagentTask[],
): SubagentTask[] {
  const priority = (task: SubagentTask) =>
    task.status === SubagentTaskStatus.RUNNING
      ? 0
      : isSubagentActive(task)
        ? 1
        : 2;
  return [...tasks].sort(
    (a, b) =>
      priority(a) - priority(b) ||
      b.createdTime.getTime() - a.createdTime.getTime() ||
      a.taskId.localeCompare(b.taskId),
  );
}
