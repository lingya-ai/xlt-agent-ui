"use client";

import { useEffect, useRef, useState } from "react";
import { useAgentMessages } from "../../../i18n/runtime";
import { toast } from "sonner";
import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";
import {
  CHAT_STOP_CONFIRMATION_MS,
  ChatStopState,
  requestChatStop,
} from "./chat-control-policy";

/** 将停止提交与服务端终态分开，并隔离会话切换后的迟到响应。 */
export function useChatStop(
  client: AgentsClient,
  conversationId: string | undefined,
  messageId: string | null,
  active: boolean,
) {
  const t = useAgentMessages("use-chat-stop");
  const scope = useRef({ client, conversationId, messageId });
  if (
    scope.current.client !== client ||
    scope.current.conversationId !== conversationId ||
    scope.current.messageId !== messageId
  )
    scope.current = { client, conversationId, messageId };
  const current = scope.current;
  const mounted = useRef(true);
  const flight = useRef<{
    scope: typeof current;
    promise: Promise<void>;
  } | null>(null);
  const [state, setState] = useState({
    scope: current,
    value: ChatStopState.Idle,
  });
  const visible = state.scope === current ? state.value : ChatStopState.Idle;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!active) {
      setState({ scope: current, value: ChatStopState.Idle });
      return;
    }
    if (visible !== ChatStopState.AwaitingTerminal) return;
    const timer = setTimeout(() => {
      if (scope.current !== current || !mounted.current) return;
      setState({ scope: current, value: ChatStopState.Idle });
      toast.warning(t.stopUnconfirmed.value, {
        id: `stop:${conversationId}:${messageId}`,
      });
    }, CHAT_STOP_CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [
    active,
    current,
    visible,
    conversationId,
    messageId,
    t.stopUnconfirmed.value,
  ]);

  const stop = (): Promise<void> => {
    if (!conversationId || !active) return Promise.resolve();
    if (flight.current?.scope === current) return flight.current.promise;
    if (visible === ChatStopState.AwaitingTerminal) return Promise.resolve();
    setState({ scope: current, value: ChatStopState.Requesting });
    const promise = requestChatStop(client, conversationId, messageId)
      .then(() => {
        if (mounted.current && scope.current === current)
          setState({ scope: current, value: ChatStopState.AwaitingTerminal });
      })
      .catch((error: unknown) => {
        if (mounted.current && scope.current === current) {
          setState({ scope: current, value: ChatStopState.Idle });
          toast.error(t.stopFailed.value, {
            id: `stop:${conversationId}:${messageId}`,
            description: t.stopRetryHint.value,
          });
        }
        throw error;
      })
      .finally(() => {
        if (flight.current?.scope === current) flight.current = null;
      });
    flight.current = { scope: current, promise };
    return promise;
  };
  return { stop, state: visible, pending: visible !== ChatStopState.Idle };
}
