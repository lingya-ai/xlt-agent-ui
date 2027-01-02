"use client";

import { useState } from "react";
import {
  ArrowUpIcon,
  AtSignIcon,
  Clock3Icon,
  ImageIcon,
  Loader2Icon,
  MessageSquareIcon,
  PaperclipIcon,
  PencilIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import { toast } from "../../ui/components/sonner";
import { cn } from "../../ui/lib/utils";

import {
  Queue,
  QueueItem,
  QueueItemAction,
  QueueItemActions,
  QueueItemContent,
  QueueList,
} from "../components/queue";
import {
  AgentMessageSteerFailure,
  resolveAgentMessageSteerFailure,
} from "../hooks/use-chat/agent-message-placement";
import type { ChatItem } from "../hooks/use-chat/types";
import { resolveQueueAttachmentCount } from "./chat-queue-preview";
import { summarizeUserMessage } from "./user-message-summary";

const QUEUE_ROW_HEIGHT_PX = 24;
const MAX_VISIBLE_QUEUE_ROWS = 2;

interface AgentsChatQueueProps {
  messages: readonly ChatItem[];
  canCancel?: boolean;
  onCancel?: (messageId: string) => Promise<void>;
  /** 是否允许编辑排队消息（删除并写回输入框）。 */
  canEdit?: boolean;
  onEdit?: (message: ChatItem) => Promise<void>;
  /** 是否允许插入当前执行；没有活动回合时由后端拒绝并在调用方提示。 */
  canSteer?: boolean;
  onSteer?: (messageId: string) => Promise<void>;
  /** 嵌入贴片时由父容器提供背景和边框。 */
  variant?: "standalone" | "embedded";
}

/** 输入框上方的持久消息队列，按服务端顺序展示并支持逐条插队、编辑或取消。 */
export function AgentsChatQueue({
  messages,
  onCancel,
  canCancel = true,
  onEdit,
  canEdit = true,
  onSteer,
  canSteer = true,
  variant = "standalone",
}: AgentsChatQueueProps) {
  const t = useAgentMessages("agents-chat-queue");
  const [cancellingMessageIds, setCancellingMessageIds] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const [editingMessageIds, setEditingMessageIds] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const [steeringMessageIds, setSteeringMessageIds] = useState<
    ReadonlySet<string>
  >(() => new Set());

  /** 失败原因由后端业务码决定，拿不到业务码时退回通用文案。 */
  const steerFailureMessage = (error: unknown) => {
    switch (resolveAgentMessageSteerFailure(error)) {
      case AgentMessageSteerFailure.NOT_RUNNING:
        return t.notRunning;
      case AgentMessageSteerFailure.NOT_STEERABLE:
        return t.steerNotSteerable;
      case AgentMessageSteerFailure.AWAITING_USER_ACTION:
        return t.steerAwaitingUserAction;
      default:
        return t.steerFailed;
    }
  };

  if (messages.length === 0) return null;

  const isMessageBusy = (messageId: string) =>
    cancellingMessageIds.has(messageId) ||
    editingMessageIds.has(messageId) ||
    steeringMessageIds.has(messageId);

  const handleCancel = async (messageId: string) => {
    if (!onCancel || isMessageBusy(messageId)) return;

    setCancellingMessageIds((current) => new Set(current).add(messageId));
    try {
      await onCancel(messageId);
    } catch (error) {
      console.error("取消排队消息失败", error);
      toast.error(t.cancelFailed);
    } finally {
      setCancellingMessageIds((current) => {
        const next = new Set(current);
        next.delete(messageId);
        return next;
      });
    }
  };

  const handleEdit = async (message: ChatItem) => {
    if (!onEdit || isMessageBusy(message.id)) return;

    setEditingMessageIds((current) => new Set(current).add(message.id));
    try {
      await onEdit(message);
    } catch (error) {
      console.error("编辑排队消息失败", error);
      toast.error(t.editFailed);
    } finally {
      setEditingMessageIds((current) => {
        const next = new Set(current);
        next.delete(message.id);
        return next;
      });
    }
  };

  const handleSteer = async (messageId: string) => {
    if (!onSteer || isMessageBusy(messageId)) return;

    setSteeringMessageIds((current) => new Set(current).add(messageId));
    try {
      await onSteer(messageId);
    } catch (error) {
      if (
        resolveAgentMessageSteerFailure(error) ===
        AgentMessageSteerFailure.AWAITING_USER_ACTION
      ) {
        toast.warning(steerFailureMessage(error));
      } else {
        console.error("插入排队消息失败", error);
        toast.error(steerFailureMessage(error));
      }
    } finally {
      setSteeringMessageIds((current) => {
        const next = new Set(current);
        next.delete(messageId);
        return next;
      });
    }
  };

  const listHeight =
    Math.min(messages.length, MAX_VISIBLE_QUEUE_ROWS) * QUEUE_ROW_HEIGHT_PX;

  return (
    <Queue className={cn(
      "gap-1 px-2 py-1",
      variant === "embedded"
        ? "rounded-none border-0 bg-transparent shadow-none"
        : "mb-2 rounded-lg",
    )}>
      <div className="flex h-5 items-center gap-2 px-2 text-xs font-medium text-muted-foreground">
        <Clock3Icon className="size-3.5" aria-hidden="true" />
        <span>{t.title({ count: messages.length })}</span>
      </div>
      <QueueList
        className="-mb-0 mt-0"
        overflowXHidden
        style={{ height: listHeight }}
      >
        {messages.map((message) => {
          const attachmentCount = resolveQueueAttachmentCount(message);
          const elementAnnotations = message.user?.elementAnnotations ?? [];
          const annotationCount = elementAnnotations.length;
          const imageIntentCount = message.user?.imageEditIntents?.length ?? 0;
          const skillCount = message.user?.selectedSkills?.length ?? 0;
          const referenceCount = message.user?.referenceConversations?.length ?? 0;
          const text = message.user?.text?.trim();
          const summary = summarizeUserMessage(message.user, {
            submittedAttachmentCount: attachmentCount,
            labels: {
              attachmentFallback:
                attachmentCount > 0
                  ? t.attachmentOnly({ count: attachmentCount }).value
                  : undefined,
              emptyFallback:
                annotationCount > 0
                  ? t.annotationOnly({ count: annotationCount }).value
                  : t.emptyMessage.value,
            },
          });
          const content =
            summary ||
            (annotationCount > 0
              ? t.annotationOnly({ count: annotationCount })
              : attachmentCount > 0
                ? t.attachmentOnly({ count: attachmentCount })
                : t.emptyMessage);
          const cancelling = cancellingMessageIds.has(message.id);
          const editing = editingMessageIds.has(message.id);
          const steering = steeringMessageIds.has(message.id);
          const busy = cancelling || editing || steering;

          return (
            <QueueItem
              className="h-6 flex-row items-center gap-2 px-2 py-0"
              key={message.id}
            >
              <QueueItemContent className="min-w-0 truncate text-xs text-foreground">
                {content}
              </QueueItemContent>
              {text && skillCount > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs text-primary">
                  <SparklesIcon className="size-3" aria-hidden="true" />
                  <span>{skillCount}</span>
                </span>
              )}
              {text && referenceCount > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                  <AtSignIcon className="size-3" aria-hidden="true" />
                  <span>{referenceCount}</span>
                </span>
              )}
              {text && imageIntentCount > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                  <ImageIcon className="size-3" aria-hidden="true" />
                  <span>{imageIntentCount}</span>
                </span>
              )}
              {text && annotationCount > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs text-info">
                  <MessageSquareIcon className="size-3" aria-hidden="true" />
                  <span>{annotationCount}</span>
                </span>
              )}
              {text && attachmentCount > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                  <PaperclipIcon className="size-3" aria-hidden="true" />
                  <span>{attachmentCount}</span>
                </span>
              )}
              <QueueItemActions className="shrink-0">
                {onSteer && (
                  <QueueItemAction
                    aria-label={t.steer.value}
                    className={cn(
                      "opacity-100 [@media(hover:hover)]:opacity-0",
                      "group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100",
                      steering &&
                        "opacity-100 [@media(hover:hover)]:opacity-100",
                    )}
                    disabled={busy || !canSteer}
                    onClick={() => void handleSteer(message.id)}
                    title={t.steer.value}
                  >
                    {steering ? (
                      <Loader2Icon
                        className="animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <ArrowUpIcon aria-hidden="true" />
                    )}
                  </QueueItemAction>
                )}
                {onEdit && (
                  <QueueItemAction
                    aria-label={t.edit.value}
                    className={cn(
                      "opacity-100 [@media(hover:hover)]:opacity-0",
                      "group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100",
                      editing &&
                        "opacity-100 [@media(hover:hover)]:opacity-100",
                    )}
                    disabled={busy || !canEdit}
                    onClick={() => void handleEdit(message)}
                    title={t.edit.value}
                  >
                    {editing ? (
                      <Loader2Icon
                        className="animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <PencilIcon aria-hidden="true" />
                    )}
                  </QueueItemAction>
                )}
                {onCancel && (
                  <QueueItemAction
                    aria-label={t.cancel.value}
                    className={cn(
                      "opacity-100 [@media(hover:hover)]:opacity-0",
                      "group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100",
                      cancelling &&
                        "opacity-100 [@media(hover:hover)]:opacity-100",
                    )}
                    disabled={busy || !canCancel}
                    onClick={() => void handleCancel(message.id)}
                    title={t.cancel.value}
                  >
                    {cancelling ? (
                      <Loader2Icon
                        className="animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <XIcon aria-hidden="true" />
                    )}
                  </QueueItemAction>
                )}
              </QueueItemActions>
            </QueueItem>
          );
        })}
      </QueueList>
    </Queue>
  );
}
