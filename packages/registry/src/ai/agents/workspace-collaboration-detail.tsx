"use client";

import { useAgentMessages } from "../../i18n/runtime";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "../../ui/components/alert";
import { Button } from "../../ui/components/button";
import { Empty, EmptyHeader, EmptyTitle } from "../../ui/components/empty";
import { Skeleton } from "../../ui/components/skeleton";
import { useCollaborationConversation } from "../hooks/use-chat/use-collaboration-conversation";
import { AgentsChatMessage } from "./agents-chat-message";
import { useAiChatContext } from "./context";
import { useAiChatContextEvent } from "./events";
import { useWorkspaceController } from "./workspace-controller";

/** 协作子会话的只读摘要与消息历史；不提供写操作。 */
export function WorkspaceCollaborationChildDetail({
  agentId,
}: {
  agentId: string;
}) {
  const t = useAgentMessages("workspace-collaboration-detail");
  const { subagents } = useWorkspaceController();
  const { httpClient } = useAiChatContext();
  const { conversationId } = useAiChatContextEvent();
  const child = subagents?.collaborationChildren.find(
    (item) => item.agentId === agentId,
  );
  const active = Boolean(
    child && (child.queuedMessageCount > 0 || child.executionState !== null),
  );
  const history = useCollaborationConversation({
    httpClient,
    parentConversationId: conversationId,
    childAgentId: agentId,
    active,
  });
  if (!child)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t.unavailable}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-2 border-b px-4 pb-3 pt-3">
        <h3 className="break-words text-sm font-medium">
          {child.title ?? child.agentId}
        </h3>
        <p className="text-xs text-muted-foreground">{t.description}</p>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">{t.lifecycle}</dt>
          <dd>{child.lifecycle}</dd>
          <dt className="text-muted-foreground">{t.execution}</dt>
          <dd>{child.executionState ?? "-"}</dd>
          <dt className="text-muted-foreground">{t.queued}</dt>
          <dd>{child.queuedMessageCount}</dd>
          <dt className="text-muted-foreground">{t.latestRun}</dt>
          <dd className="break-all font-mono">{child.latestRunId ?? "-"}</dd>
          <dt className="text-muted-foreground">{t.updated}</dt>
          <dd>
            <time dateTime={child.lastUpdateTime}>
              {new Date(child.lastUpdateTime).toLocaleString()}
            </time>
          </dd>
        </dl>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {history.error ? (
          <div className="p-3">
            <Alert variant="destructive">
              <AlertTitle>{t.historyError}</AlertTitle>
              <AlertDescription>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void history.reload()}
                >
                  {t.historyRetry}
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        ) : !conversationId ? (
          <p className="p-3 text-sm text-muted-foreground">{t.historyEmpty}</p>
        ) : !history.loaded && history.chatList.length === 0 ? (
          <div
            role="status"
            aria-label={t.historyLoading.value}
            className="flex flex-col gap-3 p-3"
          >
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : history.chatList.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">{t.historyEmpty}</p>
        ) : (
          <AgentsChatMessage
            chatList={history.chatList}
            conversationId={agentId}
            conversationRole="child"
            isExecuting={active}
            hasOlderMessages={history.hasOlder}
            isLoadingOlder={history.loadingOlder}
            onLoadOlderMessages={() => void history.loadOlder()}
            showMessageNavigator={false}
            messageView={{ defaultMode: "full", switchable: false }}
          />
        )}
      </div>
    </div>
  );
}
