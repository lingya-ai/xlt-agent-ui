"use client";

/**
 * 共享内置 AI 顾问运行时 Provider（`AdvisorRuntimeProvider`）：
 * - 基于 `@lingya-ai/agents-sdk/browser` 的 `AgentsClient` 驱动（支持同源签票引导与外部 `AgentsClient` 注入双模式）；
 * - 签票模式下每次 HTTP/SSE 请求前实时申领一次性 `op1.*` 令牌并注入 `X-OpenAPI-Token`，绝不缓存令牌；
 * - 强制锁定 `streamTransport="sse"` 与 `enableStreamProbe=false`，杜绝消耗一次性令牌的无谓探针与 WS 握手；
 * - 内置 `ClientToolRegistry`、`ClientToolDispatcher`、`AiChatContextProvider` 与活动态追踪（`ready`/`isStreaming`/`configReady`/`unreadCount`）。
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";
import { toast } from "sonner";

import { setApiNotifier } from "../../api/hooks/use-api-request";
import {
  AiChatContextProvider,
  type AiChatContextOptions,
} from "../agents/context";
import { ClientToolDispatcher } from "../client-tools/client-tool-dispatcher";
import { ClientToolRegistry } from "../client-tools/client-tool-registry";
import { ClientToolProvider } from "../client-tools/hooks";
import type { ClientToolExecutionRecord } from "../client-tools/types";
import { clearChatClientCache } from "../lib/chat-client-cache-key";
import {
  createAdvisorAgentsClient,
  requestAdvisorToken,
  resolveAdvisorTokenEndpoint,
  type AdvisorTokenResponse,
} from "./advisor-token-client";

/** 系统级/租户级内置 AI 顾问非敏感引导元数据（严禁包含任何 AK/SK 或静态令牌）。 */
export interface AdvisorSystemBootstrap {
  enabled: boolean;
  /** 后端未开启或核心模型/`docs-mcp` 未配齐时为 `false`，前端必须零渲染。 */
  visible?: boolean;
  configured?: boolean;
  /** OpenAPI 网关源站或前缀（与 `channelId` 配合使用，推荐外部 OpenAPI 宿主使用）。 */
  baseUrl?: string | null;
  channelId?: string | null;
  /** 兼容上游 OpenAPI 渠道基础路径（如 `/api/agents/channel/openapi/v1/{channelId}`，不含尾部 `/chat`）。 */
  apiBasePath?: string | null;
  /** 可选自定义签票端点，缺省自动按 `productKey` 推导为 `/api/{productKey}/advisor/token`。 */
  tokenEndpoint?: string;
}

/** 判断引导元数据是否允许激活内置 AI 顾问。 */
export function isAdvisorBootstrapReady(
  bootstrap: AdvisorSystemBootstrap | null | undefined,
  options?: { hasExternalClient?: boolean },
): boolean {
  if (!bootstrap) return false;
  if (
    bootstrap.enabled !== true ||
    bootstrap.visible === false ||
    bootstrap.configured !== true
  ) {
    return false;
  }
  if (options?.hasExternalClient) {
    return true;
  }
  const hasApiBasePath =
    typeof bootstrap.apiBasePath === "string" &&
    bootstrap.apiBasePath.trim().length > 0;
  const hasExplicitChannel =
    typeof bootstrap.baseUrl === "string" &&
    bootstrap.baseUrl.trim().length > 0 &&
    typeof bootstrap.channelId === "string" &&
    bootstrap.channelId.trim().length > 0;
  return hasApiBasePath || hasExplicitChannel;
}

const DEFAULT_BOOTSTRAP: AdvisorSystemBootstrap = {
  enabled: false,
  visible: false,
  configured: false,
};

const AdvisorBootstrapContext =
  createContext<AdvisorSystemBootstrap>(DEFAULT_BOOTSTRAP);

/** 读取当前内置 AI 顾问的启停与配置就绪元数据。 */
export function useAdvisorBootstrap(): AdvisorSystemBootstrap {
  return useContext(AdvisorBootstrapContext);
}

export interface UseAdvisorBootstrapProbeOptions {
  /** 产品路由段（如 `studio` / `portal` / `lingfang` / `lingqu-console`）。 */
  productKey: string;
  /** 当前鉴权租户 ID（缺失时不发起探测）。 */
  tenantId?: string | number | null;
  /** 当前鉴权用户 ID（缺失时不发起探测）。 */
  userId?: string | number | null;
  /** 可选自定义签票端点（默认按 `productKey` 推导）。 */
  tokenEndpoint?: string;
  /** 是否允许探测（例如接入 `NEXT_PUBLIC_ADVISOR_DISABLED !== "true"` 与登录状态）。 */
  enabled?: boolean;
  /** 可选自定义 `fetch` 实现（用于测试注入）。 */
  fetchImpl?: typeof fetch;
}

/**
 * 在鉴权工作区挂载时向第一方同源签票端点探测内置 AI 顾问可用性：
 * - 未登录、缺租户/用户身份或 `enabled=false` 时零网络请求并返回隐藏态；
 * - 后端返回 `enabled: false` / `visible: false` / `configured: false` 或 HTTP 异常时静默降级为隐藏态，绝不干扰主业务流；
 * - 探测成功时仅提取非敏感引导元数据（`baseUrl` / `channelId` / `apiBasePath`），不缓存一次性 `token`。
 */
export function useAdvisorBootstrapProbe({
  productKey,
  tenantId,
  userId,
  tokenEndpoint,
  enabled = true,
  fetchImpl,
}: UseAdvisorBootstrapProbeOptions): AdvisorSystemBootstrap {
  const [bootstrap, setBootstrap] =
    useState<AdvisorSystemBootstrap>(DEFAULT_BOOTSTRAP);

  const normalizedProduct = productKey.trim();
  const normalizedTenantId =
    tenantId !== null && tenantId !== undefined ? String(tenantId).trim() : "";
  const normalizedUserId =
    userId !== null && userId !== undefined ? String(userId).trim() : "";
  const endpoint =
    tokenEndpoint?.trim() || resolveAdvisorTokenEndpoint(normalizedProduct);

  useEffect(() => {
    if (
      !enabled ||
      normalizedProduct === "" ||
      normalizedTenantId === "" ||
      normalizedUserId === ""
    ) {
      setBootstrap(DEFAULT_BOOTSTRAP);
      return;
    }

    const controller = new AbortController();
    let active = true;

    void requestAdvisorToken({
      endpoint,
      signal: controller.signal,
      fetchImpl,
    })
      .then((res) => {
        if (!active) return;
        setBootstrap({
          enabled: res.enabled,
          visible: res.visible,
          configured: res.configured,
          baseUrl: res.baseUrl ?? null,
          channelId: res.channelId ?? null,
          apiBasePath: res.apiBasePath ?? null,
          tokenEndpoint: endpoint,
        });
      })
      .catch(() => {
        if (!active) return;
        setBootstrap(DEFAULT_BOOTSTRAP);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    enabled,
    endpoint,
    fetchImpl,
    normalizedProduct,
    normalizedTenantId,
    normalizedUserId,
  ]);

  return bootstrap;
}

/** AI 顾问后台运行态（驱动收起态 FAB 流式脉冲、未读角标与 `openAndSubmit` 就绪冲刷）。 */
export interface AdvisorActivityState {
  /** 运行时客户端是否已就绪（涵盖签票模式与外部 `AgentsClient` 注入模式）。 */
  ready: boolean;
  isStreaming: boolean;
  configReady: boolean;
  currentConversationId: string | undefined;
  unreadCount: number;
  lastToolStatus: ClientToolExecutionRecord["status"] | null;
  clearUnread: () => void;
  setWindowVisible: (visible: boolean) => void;
}

const DEFAULT_ACTIVITY: AdvisorActivityState = {
  ready: false,
  isStreaming: false,
  configReady: false,
  currentConversationId: undefined,
  unreadCount: 0,
  lastToolStatus: null,
  clearUnread: () => undefined,
  setWindowVisible: () => undefined,
};

const AdvisorActivityContext =
  createContext<AdvisorActivityState>(DEFAULT_ACTIVITY);

/** 读取 AI 顾问运行态与未读提醒状态。 */
export function useAdvisorActivity(): AdvisorActivityState {
  return useContext(AdvisorActivityContext);
}

export interface AdvisorRuntimeProviderProps {
  /** 产品路由段标识（如 `studio` / `portal` / `lingfang` / `lingqu-console`）。 */
  productKey: string;
  /** 引导元数据（`enabled`/`visible`/`configured`/`baseUrl`/`channelId`/`apiBasePath`）。 */
  bootstrap: AdvisorSystemBootstrap;
  /** 可选外部已创建的 `AgentsClient`（直接注入模式，跳过内置签票客户端构建）。 */
  client?: AgentsClient;
  /** 可选外部 `AgentsClient` 工厂（每次激活作用域时按需构建客户端）。 */
  createClient?: (bootstrap: AdvisorSystemBootstrap) => AgentsClient;
  /** 可选自定义签票端点（优先级高于 `bootstrap.tokenEndpoint` 与默认路径）。 */
  tokenEndpoint?: string;
  /** 共享客户端工具注册表（由 `RootAdvisorHost` 注入，使业务页可直接注册工具与表单桥接）。 */
  clientToolRegistry?: ClientToolRegistry;
  /** 客户端工具执行轨迹回调。 */
  onClientToolExecution?: (record: ClientToolExecutionRecord) => void;
  /** 签票返回不可用（`enabled:false` / `visible:false` / `configured:false`）时的通知回调。 */
  onTokenUnavailable?: (response: AdvisorTokenResponse) => void;
  /** 可选额外聊天上下文回调。 */
  chatOptions?: Omit<
    AiChatContextOptions,
    "httpClient" | "signal" | "streamTransport" | "enableStreamProbe"
  >;
  /** 可选自定义 `fetch` 实现（用于测试注入）。 */
  fetchImpl?: typeof fetch;
  children: ReactNode;
}

/**
 * 内置 AI 顾问运行时 Provider：
 * - 就绪态：创建或复用 `AgentsClient` + `ClientToolDispatcher` + `AiChatContextProvider`；
 * - 未开启/不可见/未配齐：不创建客户端、零网络请求，直接透传 `{children}`。
 */
export function AdvisorRuntimeProvider({
  productKey,
  bootstrap,
  client: externalClient,
  createClient,
  tokenEndpoint,
  clientToolRegistry,
  onClientToolExecution,
  onTokenUnavailable,
  chatOptions,
  fetchImpl,
  children,
}: AdvisorRuntimeProviderProps) {
  const [isStreaming, setIsStreaming] = useState(false);
  const [configReady, setConfigReady] = useState(false);
  const [currentConversationId, setCurrentConversationId] = useState<
    string | undefined
  >(undefined);
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastToolStatus, setLastToolStatus] = useState<
    ClientToolExecutionRecord["status"] | null
  >(null);

  const windowVisibleRef = useRef(false);
  const lifecycleStateRef = useRef({ count: 0 });
  const onExecutionRef = useRef(onClientToolExecution);
  onExecutionRef.current = onClientToolExecution;
  const onTokenUnavailableRef = useRef(onTokenUnavailable);
  onTokenUnavailableRef.current = onTokenUnavailable;

  const hasExternalClient =
    externalClient !== undefined || createClient !== undefined;
  const isReady = isAdvisorBootstrapReady(bootstrap, { hasExternalClient });
  const effectiveTokenEndpoint =
    tokenEndpoint ??
    bootstrap.tokenEndpoint ??
    resolveAdvisorTokenEndpoint(productKey);
  const baseUrl = bootstrap.baseUrl ?? null;
  const channelId = bootstrap.channelId ?? null;
  const apiBasePath = bootstrap.apiBasePath ?? null;

  const registry = useMemo(
    () => clientToolRegistry ?? new ClientToolRegistry(),
    [clientToolRegistry],
  );

  const runtime = useMemo(() => {
    if (!isReady) return null;
    const controller = new AbortController();
    const resolvedClient =
      externalClient ??
      (createClient
        ? createClient(bootstrap)
        : createAdvisorAgentsClient({
            baseUrl,
            channelId,
            apiBasePath,
            tokenEndpoint: effectiveTokenEndpoint,
            fetchImpl,
            onTokenUnavailable: (res) => onTokenUnavailableRef.current?.(res),
          }));
    const dispatcher = new ClientToolDispatcher({
      client: resolvedClient,
      registry,
      signal: controller.signal,
      fetchStatus: (callId, params) =>
        resolvedClient.interactions.getClientToolStatus(callId, params),
      submitResult: (payload, opts) =>
        resolvedClient.interactions.submitClientToolResult(payload, opts),
      onExecutionRecord: (record) => {
        setLastToolStatus(record.status);
        if (record.status === "REJECTED" && !windowVisibleRef.current) {
          setUnreadCount((count) => count + 1);
        }
        onExecutionRef.current?.(record);
      },
    });
    return { controller, client: resolvedClient, dispatcher };
  }, [
    isReady,
    externalClient,
    createClient,
    bootstrap,
    baseUrl,
    channelId,
    apiBasePath,
    effectiveTokenEndpoint,
    fetchImpl,
    registry,
  ]);

  useEffect(() => {
    if (!runtime) return;
    const lifecycle = lifecycleStateRef.current;
    lifecycle.count += 1;
    return () => {
      lifecycle.count += 1;
      const generation = lifecycle.count;
      // StrictMode 会立即重新执行 effect；仅在真正卸载或切换运行时释放资源。
      queueMicrotask(() => {
        if (lifecycle.count === generation) {
          runtime.dispatcher.dispose();
          runtime.controller.abort();
          clearChatClientCache(runtime.controller.signal);
        }
      });
    };
  }, [runtime]);

  useEffect(() => {
    setApiNotifier({
      error: toast.error,
      warning: toast.warning,
      success: toast.success,
    });
  }, []);

  const clearUnread = useCallback(() => {
    setUnreadCount(0);
  }, []);

  const setWindowVisible = useCallback((visible: boolean) => {
    windowVisibleRef.current = visible;
    if (visible) {
      setUnreadCount(0);
    }
  }, []);

  const customResolveInteraction = chatOptions?.resolveClientInteraction;
  const customAwaitingClientAction = chatOptions?.onAwaitingClientAction;
  const customOnConfigReadyChange = chatOptions?.onConfigReadyChange;
  const customOnConversationIdChange = chatOptions?.onConversationIdChange;
  const customOnConversationStart = chatOptions?.onConversationStart;
  const customOnConversationComplete = chatOptions?.onConversationComplete;

  const resolveClientInteraction = useCallback<
    NonNullable<AiChatContextOptions["resolveClientInteraction"]>
  >(
    (modeOptions) => {
      const fromRegistry = registry.resolveInteraction(modeOptions);
      const fromCustom = customResolveInteraction?.(modeOptions);
      if (!fromCustom) return fromRegistry;
      return {
        clientTools: fromCustom.clientTools ?? fromRegistry.clientTools,
        clientContext:
          fromCustom.clientContext !== undefined
            ? fromCustom.clientContext
            : fromRegistry.clientContext,
      };
    },
    [registry, customResolveInteraction],
  );

  const handleAwaitingClientAction = useCallback<
    NonNullable<AiChatContextOptions["onAwaitingClientAction"]>
  >(
    async (event, context) => {
      await runtime?.dispatcher.dispatch(event, context);
      await customAwaitingClientAction?.(event, context);
    },
    [runtime, customAwaitingClientAction],
  );

  const handleConfigReadyChange = useCallback(
    (ready: boolean) => {
      setConfigReady(ready);
      customOnConfigReadyChange?.(ready);
    },
    [customOnConfigReadyChange],
  );

  const handleConversationIdChange = useCallback(
    (conversationId: string | undefined) => {
      setCurrentConversationId(conversationId);
      customOnConversationIdChange?.(conversationId);
    },
    [customOnConversationIdChange],
  );

  const handleConversationStart = useCallback<
    NonNullable<AiChatContextOptions["onConversationStart"]>
  >(
    async (conversationId, messageId, info) => {
      setIsStreaming(true);
      await customOnConversationStart?.(conversationId, messageId, info);
    },
    [customOnConversationStart],
  );

  const handleConversationComplete = useCallback<
    NonNullable<AiChatContextOptions["onConversationComplete"]>
  >(
    async (hasError, conversationId, messageId, errorMessage) => {
      setIsStreaming(false);
      if (!windowVisibleRef.current) {
        setUnreadCount((count) => count + 1);
      }
      await customOnConversationComplete?.(
        hasError,
        conversationId,
        messageId,
        errorMessage,
      );
    },
    [customOnConversationComplete],
  );

  const chatContextValue = useMemo<AiChatContextOptions | null>(() => {
    if (!runtime) return null;
    return {
      ...chatOptions,
      httpClient: runtime.client,
      signal: runtime.controller.signal,
      // 强制锁定 SSE 且关闭 /chat/stream-probe，避免 WS 握手及消耗一次性令牌的冗余探测
      streamTransport: "sse",
      enableStreamProbe: false,
      resolveClientInteraction,
      onAwaitingClientAction: handleAwaitingClientAction,
      onConfigReadyChange: handleConfigReadyChange,
      onConversationIdChange: handleConversationIdChange,
      onConversationStart: handleConversationStart,
      onConversationComplete: handleConversationComplete,
    };
  }, [
    runtime,
    chatOptions,
    resolveClientInteraction,
    handleAwaitingClientAction,
    handleConfigReadyChange,
    handleConversationIdChange,
    handleConversationStart,
    handleConversationComplete,
  ]);

  const activityValue = useMemo<AdvisorActivityState>(
    () => ({
      ready: runtime !== null,
      isStreaming,
      configReady,
      currentConversationId,
      unreadCount,
      lastToolStatus,
      clearUnread,
      setWindowVisible,
    }),
    [
      runtime,
      isStreaming,
      configReady,
      currentConversationId,
      unreadCount,
      lastToolStatus,
      clearUnread,
      setWindowVisible,
    ],
  );

  return (
    <AdvisorBootstrapContext.Provider value={bootstrap}>
      <AdvisorActivityContext.Provider value={activityValue}>
        {chatContextValue !== null ? (
          <ClientToolProvider registry={registry}>
            <AiChatContextProvider value={chatContextValue}>
              {children}
            </AiChatContextProvider>
          </ClientToolProvider>
        ) : (
          children
        )}
      </AdvisorActivityContext.Provider>
    </AdvisorBootstrapContext.Provider>
  );
}
