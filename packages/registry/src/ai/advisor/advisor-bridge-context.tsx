"use client";

/**
 * 通用 AI 顾问画布协同桥接上下文（纯 React Context + 脏表单注册 Hook，零 i18n 渲染依赖）。
 *
 * 将纯状态桥接与带国际化文案的横幅组件（`PendingNavigationBanner` / `CanvasUndoBanner`）分离，
 * 使业务表单 Hook 可安全导入 `useAdvisorBridgeOptional` / `useRegisterDirtyForm` 而不引入额外依赖。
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

import {
  evaluateNavigationGuard,
  type NavigationGuardResult,
} from "../client-tools/ui-contract";
import type { UndoStepResult } from "../client-tools/undo-stack";
import {
  mergeRegisteredAdvisorNavigationRoutes,
  type AdvisorNavigationRoute,
} from "./advisor-navigation";

export type { AdvisorNavigationRoute };

/** 脏表单登记条目。 */
export interface DirtyFormEntry {
  id: string;
  label: string;
  route: string;
  dirtyFieldNames?: readonly string[];
}

/** 顶栏实时页面上下文展示摘要。 */
export interface AdvisorRouteContextSummary {
  route: string;
  shortLabel: string;
  summary: string;
}

/** 待用户确认的跨页跳转请求。 */
export interface PendingNavigationState {
  targetRoute: string;
  label: string;
  reason?: string;
  dirtyFormLabels: string[];
  dirtyFieldNames: string[];
  createdAt: number;
  onProceed: () => void;
}

/** 画布单步撤销提示条状态。 */
export interface CanvasUndoNoticeState {
  id: string;
  summary?: string;
  createdAt: number;
  onUndo: () => UndoStepResult<Record<string, unknown>> | void;
  lastResult?: UndoStepResult<Record<string, unknown>> | null;
}

export interface RequestGuardedNavigationInput {
  currentRoute: string;
  targetRoute: string;
  currentMode?: string | null;
  targetMode?: string | null;
  label: string;
  reason?: string;
  onNavigate: () => void;
}

export interface AdvisorBridgeContextValue {
  /** 当前 AI 顾问是否已激活可用（可用于控制页面级 bridge hooks 的 `enabled`）。 */
  isAdvisorActive: boolean;
  /** 当前页面上下文摘要（供顶栏 Context Chip 展示）。 */
  routeContext: AdvisorRouteContextSummary | null;
  setRouteContext: (context: AdvisorRouteContextSummary | null) => void;
  /** 页面路由摘要变化计数（驱动顶栏 Chip 轻高亮提示）。 */
  routeChangeTick: number;
  /** 当前已挂载页面/侧栏/页签动态注册的可用导航路由集合（已过滤禁用前缀与非法路径）。 */
  navigationRoutes: readonly AdvisorNavigationRoute[];
  /** 注册一个命名导航源（如侧栏、详情页签），返回注销函数。 */
  registerNavigationSource: (
    sourceId: string,
    routes: readonly AdvisorNavigationRoute[],
  ) => () => void;
  /** 当前已登记的脏表单列表。 */
  dirtyForms: readonly DirtyFormEntry[];
  registerDirtyForm: (entry: DirtyFormEntry) => () => void;
  /** 当前被脏表单守卫拦截的待确认跳转。 */
  pendingNavigation: PendingNavigationState | null;
  setPendingNavigation: (pending: PendingNavigationState | null) => void;
  dismissPendingNavigation: () => void;
  confirmPendingNavigation: () => void;
  /**
   * 评估并执行受脏表单守卫保护的跳转：
   * - 同页同模式返回 `noop_same_route`（放行微调）；
   * - 无脏表单返回 `allow_navigate` 并立即执行 `onNavigate()`；
   * - 有脏表单返回 `blocked_dirty_form`（含 `dirty_form_active`）并激活 `PendingNavigationBanner`。
   */
  requestGuardedNavigation: (
    input: RequestGuardedNavigationInput,
  ) => NavigationGuardResult;
  /** 画布级 AI 修改撤销横幅状态（30s 自动淡出）。 */
  undoNotice: CanvasUndoNoticeState | null;
  showUndoNotice: (notice: {
    id?: string;
    summary?: string;
    onUndo: () => UndoStepResult<Record<string, unknown>> | void;
  }) => void;
  triggerUndoNotice: () => UndoStepResult<Record<string, unknown>> | undefined;
  dismissUndoNotice: () => void;
}

const UNDO_BANNER_AUTO_DISMISS_MS = 30_000;

function isSameAdvisorRouteContext(
  a: AdvisorRouteContextSummary | null,
  b: AdvisorRouteContextSummary | null,
): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  return (
    a.route === b.route &&
    a.shortLabel === b.shortLabel &&
    a.summary === b.summary
  );
}

const AdvisorBridgeContext = createContext<AdvisorBridgeContextValue | null>(
  null,
);

/** 读取画布协同桥接上下文（必须在 `AdvisorBridgeProvider` 内）。 */
export function useAdvisorBridge(): AdvisorBridgeContextValue {
  const ctx = useContext(AdvisorBridgeContext);
  if (ctx === null) {
    throw new Error("useAdvisorBridge 必须在 AdvisorBridgeProvider 内使用");
  }
  return ctx;
}

/** 可选读取画布协同桥接上下文（在 Provider 外或顾问关闭时安全返回 null）。 */
export function useAdvisorBridgeOptional(): AdvisorBridgeContextValue | null {
  return useContext(AdvisorBridgeContext);
}

export interface AdvisorBridgeProviderProps {
  advisorActive?: boolean;
  initialRouteContext?: AdvisorRouteContextSummary | null;
  /** 可选自定义禁止注册的路由前缀列表，默认 `["/admin"]`。 */
  forbiddenRoutePrefixes?: readonly string[];
  children: ReactNode;
}

/** 根目录常驻画布协同桥接 Provider。 */
export function AdvisorBridgeProvider({
  advisorActive = false,
  initialRouteContext = null,
  forbiddenRoutePrefixes,
  children,
}: AdvisorBridgeProviderProps) {
  const [routeContext, setRouteContextState] =
    useState<AdvisorRouteContextSummary | null>(initialRouteContext);
  const [routeChangeTick, setRouteChangeTick] = useState(0);
  const [navigationRoutes, setNavigationRoutes] = useState<
    AdvisorNavigationRoute[]
  >([]);
  const navigationSourcesRef = useRef<
    Map<string, readonly AdvisorNavigationRoute[]>
  >(new Map());
  const forbiddenPrefixesRef = useRef(forbiddenRoutePrefixes);
  forbiddenPrefixesRef.current = forbiddenRoutePrefixes;
  const [dirtyForms, setDirtyForms] = useState<DirtyFormEntry[]>([]);
  const [pendingNavigation, setPendingNavigation] =
    useState<PendingNavigationState | null>(null);
  const [undoNotice, setUndoNotice] = useState<CanvasUndoNoticeState | null>(
    null,
  );

  const dirtyFormsRef = useRef(dirtyForms);
  dirtyFormsRef.current = dirtyForms;
  const routeKeyRef = useRef<string | null>(initialRouteContext?.route ?? null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextUndoIdRef = useRef(0);

  const clearUndoTimer = useCallback(() => {
    if (undoTimerRef.current !== null) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, []);

  const scheduleUndoDismiss = useCallback(() => {
    clearUndoTimer();
    undoTimerRef.current = setTimeout(() => {
      undoTimerRef.current = null;
      setUndoNotice(null);
    }, UNDO_BANNER_AUTO_DISMISS_MS);
  }, [clearUndoTimer]);

  useEffect(() => {
    return () => {
      clearUndoTimer();
    };
  }, [clearUndoTimer]);

  const setRouteContext = useCallback(
    (next: AdvisorRouteContextSummary | null) => {
      setRouteContextState((prev) =>
        isSameAdvisorRouteContext(prev, next) ? prev : next,
      );
      const nextKey = next?.route ?? null;
      if (nextKey !== null && nextKey !== routeKeyRef.current) {
        routeKeyRef.current = nextKey;
        setRouteChangeTick((tick) => tick + 1);
      } else if (nextKey === null) {
        routeKeyRef.current = null;
      }
    },
    [],
  );

  const registerNavigationSource = useCallback(
    (sourceId: string, routes: readonly AdvisorNavigationRoute[]) => {
      navigationSourcesRef.current.set(sourceId, routes);
      setNavigationRoutes(
        mergeRegisteredAdvisorNavigationRoutes(
          navigationSourcesRef.current.values(),
          { forbiddenPrefixes: forbiddenPrefixesRef.current },
        ),
      );
      return () => {
        if (navigationSourcesRef.current.get(sourceId) === routes) {
          navigationSourcesRef.current.delete(sourceId);
          setNavigationRoutes(
            mergeRegisteredAdvisorNavigationRoutes(
              navigationSourcesRef.current.values(),
              { forbiddenPrefixes: forbiddenPrefixesRef.current },
            ),
          );
        }
      };
    },
    [],
  );

  const registerDirtyForm = useCallback((entry: DirtyFormEntry) => {
    setDirtyForms((prev) => {
      const filtered = prev.filter((item) => item.id !== entry.id);
      return [...filtered, entry];
    });
    return () => {
      setDirtyForms((prev) => prev.filter((item) => item.id !== entry.id));
    };
  }, []);

  const dismissPendingNavigation = useCallback(() => {
    setPendingNavigation(null);
  }, []);

  const confirmPendingNavigation = useCallback(() => {
    setPendingNavigation((current) => {
      if (current) {
        queueMicrotask(() => {
          current.onProceed();
        });
      }
      return null;
    });
  }, []);

  const requestGuardedNavigation = useCallback(
    (input: RequestGuardedNavigationInput): NavigationGuardResult => {
      const currentDirtyForms = dirtyFormsRef.current;
      const dirtyLabels = currentDirtyForms.map((item) => item.label);
      const dirtyFieldNames = Array.from(
        new Set(
          currentDirtyForms.flatMap((item) => item.dirtyFieldNames ?? []),
        ),
      );

      const guard = evaluateNavigationGuard({
        currentRoute: input.currentRoute,
        targetRoute: input.targetRoute,
        currentMode: input.currentMode,
        targetMode: input.targetMode,
        dirtyForms: dirtyLabels,
        dirtyFieldNames,
        hasUnsavedChanges: currentDirtyForms.length > 0,
      });

      if (guard.decision === "blocked_dirty_form") {
        setPendingNavigation({
          targetRoute: guard.targetRoute,
          label: input.label,
          reason: input.reason,
          dirtyFormLabels: guard.dirtyForms,
          dirtyFieldNames: guard.dirtyFieldNames,
          createdAt: Date.now(),
          onProceed: input.onNavigate,
        });
        return guard;
      }

      if (guard.decision === "allow_navigate") {
        setPendingNavigation(null);
        input.onNavigate();
      }
      return guard;
    },
    [],
  );

  const showUndoNotice = useCallback(
    (notice: {
      id?: string;
      summary?: string;
      onUndo: () => UndoStepResult<Record<string, unknown>> | void;
    }) => {
      const id = notice.id ?? `undo-${++nextUndoIdRef.current}`;
      setUndoNotice({
        id,
        summary: notice.summary,
        createdAt: Date.now(),
        onUndo: notice.onUndo,
        lastResult: null,
      });
      scheduleUndoDismiss();
    },
    [scheduleUndoDismiss],
  );

  const dismissUndoNotice = useCallback(() => {
    clearUndoTimer();
    setUndoNotice(null);
  }, [clearUndoTimer]);

  const triggerUndoNotice = useCallback(():
    | UndoStepResult<Record<string, unknown>>
    | undefined => {
    let captured: UndoStepResult<Record<string, unknown>> | undefined;
    setUndoNotice((current) => {
      if (!current) return null;
      const result = current.onUndo();
      if (!result) {
        clearUndoTimer();
        return null;
      }
      captured = result;
      scheduleUndoDismiss();
      return {
        ...current,
        lastResult: result,
      };
    });
    return captured;
  }, [clearUndoTimer, scheduleUndoDismiss]);

  const value = useMemo<AdvisorBridgeContextValue>(
    () => ({
      isAdvisorActive: advisorActive,
      routeContext,
      setRouteContext,
      routeChangeTick,
      navigationRoutes,
      registerNavigationSource,
      dirtyForms,
      registerDirtyForm,
      pendingNavigation,
      setPendingNavigation,
      dismissPendingNavigation,
      confirmPendingNavigation,
      requestGuardedNavigation,
      undoNotice,
      showUndoNotice,
      triggerUndoNotice,
      dismissUndoNotice,
    }),
    [
      advisorActive,
      routeContext,
      setRouteContext,
      routeChangeTick,
      navigationRoutes,
      registerNavigationSource,
      dirtyForms,
      registerDirtyForm,
      pendingNavigation,
      dismissPendingNavigation,
      confirmPendingNavigation,
      requestGuardedNavigation,
      undoNotice,
      showUndoNotice,
      triggerUndoNotice,
      dismissUndoNotice,
    ],
  );

  return (
    <AdvisorBridgeContext.Provider value={value}>
      {children}
    </AdvisorBridgeContext.Provider>
  );
}

/** 脏表单登记入参。 */
export interface RegisterDirtyFormOptions {
  /** 表单唯一标识（同页多个表单/弹窗互不覆盖）。 */
  id: string;
  /** 面向用户与 AI 展示的表单名称。 */
  label: string;
  /** 当前所在路由路径（缺省读取 `window.location.pathname`）。 */
  route?: string;
  /** 当前是否存在未保存修改。 */
  isDirty: boolean;
  /** 可选：递归展平后的脏字段点路径列表（最多上报 50 项）。 */
  dirtyFieldNames?: readonly string[];
  /** 是否同时挂载浏览器 `beforeunload` 兜底提示（默认 true）。 */
  warnBeforeUnload?: boolean;
}

/**
 * 将业务表单未保存修改状态注册到全局画布桥接层：
 * - 拦截跨页/跨模式 AI 自动跳转，改为展示 `PendingNavigationBanner`；
 * - 可选挂载浏览器 `beforeunload` 兜底；
 * - 未在 `AdvisorBridgeProvider` 内时静默无副作用。
 */
export function useRegisterDirtyForm({
  id,
  label,
  route,
  isDirty,
  dirtyFieldNames,
  warnBeforeUnload = true,
}: RegisterDirtyFormOptions): void {
  const bridge = useAdvisorBridgeOptional();
  const registerDirtyForm = bridge?.registerDirtyForm;
  const dirtyFieldsKey = dirtyFieldNames
    ? dirtyFieldNames.slice(0, 50).join(",")
    : "";

  useEffect(() => {
    if (!isDirty || registerDirtyForm === undefined) return;
    const effectiveRoute =
      route ??
      (typeof window !== "undefined" ? window.location.pathname : "/");
    const normalizedDirtyFields =
      dirtyFieldsKey === "" ? undefined : dirtyFieldsKey.split(",");
    return registerDirtyForm({
      id,
      label,
      route: effectiveRoute,
      ...(normalizedDirtyFields === undefined
        ? {}
        : { dirtyFieldNames: normalizedDirtyFields }),
    });
  }, [dirtyFieldsKey, id, isDirty, label, route, registerDirtyForm]);

  useEffect(() => {
    if (!isDirty || !warnBeforeUnload || typeof window === "undefined") return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty, warnBeforeUnload]);
}

/**
 * 将当前已挂载导航组件（主侧栏、租户管理侧栏、详情页签等）实际可见且通过 RBAC 校验的菜单项
 * 动态注册到全局 `AdvisorBridgeProvider`；组件卸载或菜单变化时自动同步。
 *
 * 未在 `AdvisorBridgeProvider` 内使用时静默无副作用。
 */
export function useRegisterAdvisorNavigation(
  sourceId: string,
  routes: readonly AdvisorNavigationRoute[],
  enabled = true,
): void {
  const bridge = useAdvisorBridgeOptional();
  const registerNavigationSource = bridge?.registerNavigationSource;

  const signature = routes
    .map(
      (item) =>
        `${item.path}\u0001${item.label}\u0001${item.group ?? ""}\u0001${item.exactOnly ? "1" : "0"}`,
    )
    .join("\u0002");

  const routesRef = useRef(routes);
  routesRef.current = routes;

  useEffect(() => {
    if (!enabled || registerNavigationSource === undefined) return;
    const snapshot = routesRef.current.map((item) => ({ ...item }));
    if (snapshot.length === 0) return;
    return registerNavigationSource(sourceId, snapshot);
  }, [enabled, registerNavigationSource, signature, sourceId]);
}
