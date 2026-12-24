"use client";

/**
 * 根目录共享 AI 顾问常驻宿主（`RootAdvisorHost`）与鉴权工作区身份同步器（`WorkspaceAdvisorSync`）：
 *
 * - `RootAdvisorHost` 挂载在应用根布局外层，永久包裹 `AgentMessagesProvider` → `TooltipProvider` →
 *   `ClientToolProvider` → `AdvisorBridgeProvider` → `FloatingAdvisorStateProvider`，业务 `{children}` 永远处于不变 React 树层级；
 * - 登录页、无租户页、403/404 未挂载 `WorkspaceAdvisorSync`，或后端返回 `visible: false` / `enabled: false`
 *   / `configured: false` 时，零悬浮窗 DOM、零签票请求、`--xlt-ai-dock-width` 强制归零；
 * - 鉴权通过并挂载 `<WorkspaceAdvisorSync />` 后，按 `key="${productKey}:${tenantId}:${userId}"`
 *   严格隔离跨产品/跨租户/跨用户运行时实例。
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

import {
  AgentMessagesProvider,
  type AgentLocale,
  type AgentMessageOverrides,
} from "../../i18n/runtime";
import { TooltipProvider } from "../../ui/components/tooltip";
import { ClientToolRegistry } from "../client-tools/client-tool-registry";
import { ClientToolProvider } from "../client-tools/hooks";
import type { ClientToolExecutionRecord } from "../client-tools/types";
import { AdvisorBridgeProvider } from "./advisor-bridge";
import {
  FloatingAdvisorStateProvider,
  FloatingAdvisorWindow,
} from "./advisor-floating-window";
import {
  AdvisorRuntimeProvider,
  isAdvisorBootstrapReady,
  type AdvisorSystemBootstrap,
} from "./advisor-provider";

/** 当前已激活的鉴权工作区身份作用域。 */
export interface WorkspaceAdvisorScope {
  token: number;
  productKey: string;
  tenantId: string;
  userId: string;
  bootstrapOverride?: AdvisorSystemBootstrap;
}

interface RootAdvisorScopeApi {
  registerScope: (scope: Omit<WorkspaceAdvisorScope, "token">) => () => void;
}

const RootAdvisorScopeContext = createContext<RootAdvisorScopeApi | null>(null);

export interface WorkspaceAdvisorSyncProps {
  /** 产品路由段标识（如 `studio` / `portal` / `lingfang` / `lingqu-console`）。 */
  productKey: string;
  /** 租户 ID（跨租户实例隔离键）。 */
  tenantId: string | number;
  /** 用户 ID（跨用户实例隔离键）。 */
  userId: string | number;
  /** 可选覆盖根宿主引导配置（例如从鉴权后的 `/bootstrap` 接口动态下发）。 */
  bootstrap?: AdvisorSystemBootstrap;
  /** 可选启用开关，默认 `true`。 */
  enabled?: boolean;
}

/**
 * 鉴权工作区布局权威身份上报组件：
 * 仅在鉴权通过后的受保护布局内渲染；离开受保护路由或卸载时自动释放顾问运行时。
 */
export function WorkspaceAdvisorSync({
  productKey,
  tenantId,
  userId,
  bootstrap,
  enabled = true,
}: WorkspaceAdvisorSyncProps) {
  const api = useContext(RootAdvisorScopeContext);
  const registerScope = api?.registerScope;

  const normalizedTenantId = String(tenantId).trim();
  const normalizedUserId = String(userId).trim();

  const bEnabled = bootstrap?.enabled;
  const bVisible = bootstrap?.visible;
  const bConfigured = bootstrap?.configured;
  const bBaseUrl = bootstrap?.baseUrl ?? null;
  const bChannelId = bootstrap?.channelId ?? null;
  const bApiBasePath = bootstrap?.apiBasePath ?? null;
  const bTokenEndpoint = bootstrap?.tokenEndpoint;
  const hasBootstrapOverride = bootstrap !== undefined;

  useEffect(() => {
    if (
      !enabled ||
      registerScope === undefined ||
      productKey.trim() === "" ||
      normalizedTenantId === "" ||
      normalizedUserId === ""
    ) {
      return;
    }
    const bootstrapOverride: AdvisorSystemBootstrap | undefined =
      hasBootstrapOverride
        ? {
            enabled: bEnabled === true,
            visible: bVisible,
            configured: bConfigured,
            baseUrl: bBaseUrl,
            channelId: bChannelId,
            apiBasePath: bApiBasePath,
            tokenEndpoint: bTokenEndpoint,
          }
        : undefined;

    return registerScope({
      productKey,
      tenantId: normalizedTenantId,
      userId: normalizedUserId,
      bootstrapOverride,
    });
  }, [
    enabled,
    registerScope,
    productKey,
    normalizedTenantId,
    normalizedUserId,
    hasBootstrapOverride,
    bEnabled,
    bVisible,
    bConfigured,
    bBaseUrl,
    bChannelId,
    bApiBasePath,
    bTokenEndpoint,
  ]);

  return null;
}

export interface RootAdvisorHostProps {
  /** 应用隔离键（如 `studio` / `portal` / `lingfang` / `lingqu`）。 */
  appKey: string;
  /** 应用解析好的品牌标题（如「智能体 AI 顾问」），避免共享包硬编码品牌名。 */
  title: string;
  /** 根布局可选默认引导配置（可由 `WorkspaceAdvisorSync` 覆盖）。 */
  systemBootstrap?: AdvisorSystemBootstrap;
  /** 可选外部已创建的 `AgentsClient`（直接注入模式，便于自定义客户端或本地演示）。 */
  client?: AgentsClient;
  /** 可选按激活作用域创建 `AgentsClient` 的工厂函数。 */
  createClient?: (
    scope: WorkspaceAdvisorScope,
    bootstrap: AdvisorSystemBootstrap,
  ) => AgentsClient;
  /** 可选共享客户端工具注册表；缺省自动创建并永久常驻根宿主。 */
  clientToolRegistry?: ClientToolRegistry;
  /** 可选语言设置（默认中文）。 */
  locale?: AgentLocale;
  /** 可选双语字典局部覆盖。 */
  messages?: AgentMessageOverrides;
  /** 可选禁止导航的受保护路由前缀列表，默认 `["/admin"]`。 */
  forbiddenRoutePrefixes?: readonly string[];
  /** 可选空态标题。 */
  emptyTitle?: string;
  /** 可选空态描述。 */
  emptyDescription?: string;
  /** 可选输入框占位符。 */
  inputPlaceholder?: string;
  /** 是否允许悬浮窗附件上传，默认 `true`。 */
  showAttachments?: boolean;
  /** 是否允许悬浮窗工作区入口，默认 `true`。 */
  showWorkspace?: boolean;
  /** 是否展示悬浮窗模型选择器，默认 `true`。 */
  showModelSelector?: boolean;
  /** 是否展示悬浮窗思考等级控制，默认 `true`。 */
  showThinkingToggle?: boolean;
  /** 是否展示最近会话按钮，默认 `true`。 */
  showHistory?: boolean;
  /** 激活态下挂载产品专属客户端工具与桥接适配器的插槽。 */
  renderWorkspaceTools?: (scope: WorkspaceAdvisorScope) => ReactNode;
  /** 客户端工具执行记录回调。 */
  onClientToolExecution?: (record: ClientToolExecutionRecord) => void;
  /** 可选自定义 `fetch` 实现（用于测试注入）。 */
  fetchImpl?: typeof fetch;
  children: ReactNode;
}

const DISABLED_BOOTSTRAP: AdvisorSystemBootstrap = {
  enabled: false,
  visible: false,
  configured: false,
};

/** 根目录常驻 AI 顾问宿主页壳。 */
export function RootAdvisorHost({
  appKey,
  title,
  systemBootstrap,
  client,
  createClient,
  clientToolRegistry: externalRegistry,
  locale,
  messages,
  forbiddenRoutePrefixes,
  emptyTitle,
  emptyDescription,
  inputPlaceholder,
  showAttachments = true,
  showWorkspace = true,
  showModelSelector = true,
  showThinkingToggle = true,
  showHistory = true,
  renderWorkspaceTools,
  onClientToolExecution,
  fetchImpl,
  children,
}: RootAdvisorHostProps) {
  const nextTokenRef = useRef(0);
  const [activeScope, setActiveScope] = useState<WorkspaceAdvisorScope | null>(
    null,
  );
  const [runtimeRevokedKey, setRuntimeRevokedKey] = useState<string | null>(
    null,
  );

  const registerScope = useCallback(
    (scope: Omit<WorkspaceAdvisorScope, "token">) => {
      const token = ++nextTokenRef.current;
      setActiveScope({ token, ...scope });
      return () => {
        // 仅当当前激活令牌仍是本次注册时才清空，杜绝 StrictMode 与跨租户切换清理竞态
        setActiveScope((current) =>
          current !== null && current.token === token ? null : current,
        );
      };
    },
    [],
  );

  const scopeKey =
    activeScope !== null
      ? `${activeScope.productKey}:${activeScope.tenantId}:${activeScope.userId}`
      : null;

  const hasExternalClient =
    client !== undefined || createClient !== undefined;

  const effectiveBootstrap: AdvisorSystemBootstrap = useMemo(() => {
    if (activeScope === null) return DISABLED_BOOTSTRAP;
    if (scopeKey !== null && runtimeRevokedKey === scopeKey) {
      return DISABLED_BOOTSTRAP;
    }
    return (
      activeScope.bootstrapOverride ?? systemBootstrap ?? DISABLED_BOOTSTRAP
    );
  }, [activeScope, runtimeRevokedKey, scopeKey, systemBootstrap]);

  const isActive =
    activeScope !== null &&
    isAdvisorBootstrapReady(effectiveBootstrap, { hasExternalClient });

  const handleTokenUnavailable = useCallback(() => {
    if (scopeKey !== null) {
      setRuntimeRevokedKey(scopeKey);
    }
  }, [scopeKey]);

  const scopeApi = useMemo<RootAdvisorScopeApi>(
    () => ({ registerScope }),
    [registerScope],
  );
  const clientToolRegistry = useMemo(
    () => externalRegistry ?? new ClientToolRegistry(),
    [externalRegistry],
  );

  const runtimeCreateClient = useMemo(() => {
    if (!createClient || activeScope === null) return undefined;
    const scopeSnapshot = activeScope;
    return (bootstrap: AdvisorSystemBootstrap) =>
      createClient(scopeSnapshot, bootstrap);
  }, [activeScope, createClient]);

  return (
    <AgentMessagesProvider locale={locale} messages={messages}>
      <TooltipProvider>
        <RootAdvisorScopeContext.Provider value={scopeApi}>
          <ClientToolProvider registry={clientToolRegistry}>
            <AdvisorBridgeProvider
              advisorActive={isActive}
              forbiddenRoutePrefixes={forbiddenRoutePrefixes}
            >
              <FloatingAdvisorStateProvider
                appKey={appKey}
                enabled={effectiveBootstrap.enabled}
                visible={effectiveBootstrap.visible !== false}
                configured={effectiveBootstrap.configured === true}
                active={isActive}
              >
                {children}
                {isActive && activeScope !== null && scopeKey !== null ? (
                  <AdvisorRuntimeProvider
                    key={scopeKey}
                    productKey={activeScope.productKey}
                    bootstrap={effectiveBootstrap}
                    client={client}
                    createClient={runtimeCreateClient}
                    clientToolRegistry={clientToolRegistry}
                    onClientToolExecution={onClientToolExecution}
                    onTokenUnavailable={handleTokenUnavailable}
                    fetchImpl={fetchImpl}
                  >
                    {renderWorkspaceTools?.(activeScope)}
                    <FloatingAdvisorWindow
                      title={title}
                      appKey={appKey}
                      emptyTitle={emptyTitle}
                      emptyDescription={emptyDescription}
                      inputPlaceholder={inputPlaceholder}
                      showAttachments={showAttachments}
                      showWorkspace={showWorkspace}
                      showModelSelector={showModelSelector}
                      showThinkingToggle={showThinkingToggle}
                      showHistory={showHistory}
                    />
                  </AdvisorRuntimeProvider>
                ) : null}
              </FloatingAdvisorStateProvider>
            </AdvisorBridgeProvider>
          </ClientToolProvider>
        </RootAdvisorScopeContext.Provider>
      </TooltipProvider>
    </AgentMessagesProvider>
  );
}
