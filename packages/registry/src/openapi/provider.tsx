"use client";
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { clearChatClientCache } from "../ai/lib/chat-client-cache-key";
import { toast } from "sonner";
import { TooltipProvider } from "../ui/components/tooltip";
import { setApiNotifier } from "../api/hooks/use-api-request";
import { AiChatContextProvider, type AiChatContextOptions } from "../ai/agents/context";
import { AgentMessagesProvider, AgentLocale, type AgentMessageOverrides } from "../i18n/runtime";
import {
  ClientToolDispatcher,
  ClientToolProvider,
  ClientToolRegistry,
  type ClientToolExecutionRecord,
} from "./client-tools";
import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";

let nextScope = 0;

export interface AgentProviderProps {
  client: AgentsClient;
  /** 用户或渠道变化时必须变化，强制释放旧聊天子树。 */
  identityKey: string;
  locale?: AgentLocale;
  messages?: AgentMessageOverrides;
  options?: Omit<AiChatContextOptions, "httpClient">;
  /** 可选外部客户端工具注册表；省略时自动为当前身份作用域创建独立注册表。 */
  clientToolRegistry?: ClientToolRegistry;
  /** 客户端工具本地调度执行记录回调（可用于页内操作轨迹或审计面板）。 */
  onClientToolExecution?: (record: ClientToolExecutionRecord) => void;
  children: ReactNode;
}

function Session({
  client,
  options,
  clientToolRegistry,
  onClientToolExecution,
  children,
}: Pick<AgentProviderProps, "client" | "options" | "clientToolRegistry" | "onClientToolExecution" | "children">) {
  const lifecycle = useRef(0);
  const controller = useMemo(() => new AbortController(), [client]);
  const registry = useMemo(
    () => clientToolRegistry ?? new ClientToolRegistry(),
    [clientToolRegistry, client],
  );
  const onExecutionRef = useRef(onClientToolExecution);
  onExecutionRef.current = onClientToolExecution;

  const dispatcher = useMemo(
    () =>
      new ClientToolDispatcher({
        client,
        registry,
        signal: controller.signal,
        fetchStatus: (callId, params) =>
          client.interactions.getClientToolStatus(callId, params),
        submitResult: (payload, opts) =>
          client.interactions.submitClientToolResult(payload, opts),
        onExecutionRecord: (record) => onExecutionRef.current?.(record),
      }),
    [client, registry, controller],
  );

  useEffect(() => {
    ++lifecycle.current;
    return () => {
      const generation = ++lifecycle.current;
      // StrictMode 会立即重新执行 effect；真正卸载才释放网络资源与调度器。
      queueMicrotask(() => {
        if (lifecycle.current === generation) {
          dispatcher.dispose();
          controller.abort();
          clearChatClientCache(controller.signal);
        }
      });
    };
  }, [client, controller, dispatcher]);

  useEffect(() => {
    setApiNotifier({ error: toast.error, warning: toast.warning, success: toast.success });
  }, []);

  const customResolveInteraction = options?.resolveClientInteraction;
  const customAwaitingClientAction = options?.onAwaitingClientAction;

  const resolveClientInteraction = useCallback<
    NonNullable<AiChatContextOptions["resolveClientInteraction"]>
  >(
    (modeOptions) => {
      const fromRegistry = registry.resolveInteraction(modeOptions);
      const fromCustom = customResolveInteraction?.(modeOptions);
      if (!fromCustom) return fromRegistry;
      return {
        clientTools: fromCustom.clientTools ?? fromRegistry.clientTools,
        clientContext: fromCustom.clientContext !== undefined ? fromCustom.clientContext : fromRegistry.clientContext,
      };
    },
    [registry, customResolveInteraction],
  );

  const handleAwaitingClientAction = useCallback<
    NonNullable<AiChatContextOptions["onAwaitingClientAction"]>
  >(
    async (event, context) => {
      await dispatcher.dispatch(event, context);
      await customAwaitingClientAction?.(event, context);
    },
    [dispatcher, customAwaitingClientAction],
  );

  return (
    <ClientToolProvider registry={registry}>
      <AiChatContextProvider
        value={{
          ...options,
          httpClient: client,
          signal: controller.signal,
          streamTransport: options?.streamTransport ?? "sse",
          resolveClientInteraction,
          onAwaitingClientAction: handleAwaitingClientAction,
        }}
      >
        {children}
      </AiChatContextProvider>
    </ClientToolProvider>
  );
}

/** 身份或渠道切换重建状态并释放旧请求；外部客户端仍可独立使用。 */
export function AgentProvider({
  client,
  identityKey,
  locale,
  messages,
  options,
  clientToolRegistry,
  onClientToolExecution,
  children,
}: AgentProviderProps) {
  const scope = useMemo(() => ({ client, key: ++nextScope }), [client, identityKey]);
  return (
    <AgentMessagesProvider locale={locale} messages={messages}>
      <TooltipProvider>
        <Session
          key={scope.key}
          client={scope.client}
          options={options}
          clientToolRegistry={clientToolRegistry}
          onClientToolExecution={onClientToolExecution}
        >
          {children}
        </Session>
      </TooltipProvider>
    </AgentMessagesProvider>
  );
}
