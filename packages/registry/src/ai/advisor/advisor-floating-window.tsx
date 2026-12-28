"use client";

/**
 * 共享三态悬浮 AI 顾问窗口（`FloatingAdvisorStateProvider` + `FloatingAdvisorWindow` + `AdvisorTriggerButton`）：
 * - 全量使用 shadcn 语义令牌 + 内置双语字典（零任意色值、零硬编码产品名）；
 * - 100% 兼容 Chromium 102（纯 `px` 与 `vh`，零 `dvh` / `:has()` / `color-mix()` / 同色相低对比组合）；
 * - 单一常驻 `<AgentsChat />` 精简模式实例（`goal={{ enabled: false }}`、独立 `workspaceStateKey` 与 `draftScopeKey`、
 *   收起态仅视觉隐藏永不断流）；
 * - 当后端返回 `enabled: false` / `visible: false` / `configured: false` 时彻底零 DOM、零请求且 `--xlt-ai-dock-width` 归零。
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";
import {
  GripHorizontal,
  History,
  MapPin,
  MessageSquarePlus,
  Minus,
  PanelRight,
  PictureInPicture2,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

import { useAgentMessages } from "../../i18n/runtime";
import { Button } from "../../ui/components/button";
import { cn } from "../../ui/lib/utils";

import { AgentsChat, type AgentsChatInstance } from "../agents/agents-chat";
import { ConversationList } from "../agents/conversation-list";
import { useAdvisorBridgeOptional } from "./advisor-bridge";
import {
  AdvisorDrawerContext,
  useAdvisorDrawer,
  type AdvisorDrawerContextValue,
} from "./advisor-drawer-context";
import {
  ADVISOR_DOCK_WIDTH_CSS_VAR,
  clampDockWidth,
  clampFabPosition,
  clampFloatingRect,
  computeResizedRect,
  DEFAULT_DOCK_WIDTH,
  DESKTOP_DOCK_BREAKPOINT,
  FAB_DRAG_THRESHOLD_PX,
  getAdvisorPrefsStorageKey,
  getDefaultFloatingPrefs,
  getDefaultFloatingRect,
  MOBILE_BREAKPOINT,
  parseFloatingWindowPrefs,
  serializeFloatingWindowPrefs,
  shouldSnapToDock,
  type FabPosition,
  type FloatingWindowMode,
  type FloatingWindowPrefs,
  type FloatingWindowRect,
  type ResizeDirection,
  type ViewportSize,
} from "./advisor-geometry";
import {
  isAdvisorBootstrapReady,
  useAdvisorActivity,
  useAdvisorBootstrap,
} from "./advisor-provider";

const FALLBACK_VIEWPORT: ViewportSize = { width: 1440, height: 900 };

/**
 * 局部将 `ConversationList` 内部使用的 `--sidebar-*` 重映射到当前卡片表面语义令牌，
 * 避免与产品主侧栏色板冲突并自动适配亮/暗主题。
 */
const CONVERSATION_LIST_SURFACE_VARS = {
  "--sidebar": "var(--card)",
  "--sidebar-foreground": "var(--foreground)",
  "--sidebar-muted-foreground": "var(--muted-foreground)",
  "--sidebar-active": "var(--accent)",
  "--sidebar-active-foreground": "var(--accent-foreground)",
  "--sidebar-hover": "var(--muted)",
  "--sidebar-accent": "var(--accent)",
  "--sidebar-accent-foreground": "var(--accent-foreground)",
  "--sidebar-primary": "var(--primary)",
  "--sidebar-primary-foreground": "var(--primary-foreground)",
  "--sidebar-border": "var(--border)",
  "--sidebar-ring": "var(--ring)",
} as CSSProperties;

export { useAdvisorDrawer, type AdvisorDrawerContextValue };

interface FloatingAdvisorControllerValue {
  mounted: boolean;
  prefs: FloatingWindowPrefs;
  setPrefs: Dispatch<SetStateAction<FloatingWindowPrefs>>;
  prefsRef: RefObject<FloatingWindowPrefs>;
  persistPrefs: (next: FloatingWindowPrefs) => void;
  viewport: ViewportSize;
  viewportRef: RefObject<ViewportSize>;
  isMobileViewport: boolean;
  canDock: boolean;
  effectiveMode: FloatingWindowMode;
  isOpen: boolean;
  effectiveDockWidth: number;
  open: () => void;
  close: () => void;
  setMode: (mode: FloatingWindowMode) => void;
  openAndSubmit: (text: string) => void;
  queuedPrompt: string | null;
  clearQueuedPrompt: () => void;
  windowContainerRef: RefObject<HTMLDivElement | null>;
}

const FloatingAdvisorControllerContext =
  createContext<FloatingAdvisorControllerValue | null>(null);

/** 顶栏实时页面感知 Context Chip + 脏表单保护徽标。 */
function WindowContextChipBar() {
  const bridge = useAdvisorBridgeOptional();
  const t = useAgentMessages("ai-advisor");
  const [highlighted, setHighlighted] = useState(false);

  const routeContext = bridge?.routeContext ?? null;
  const routeChangeTick = bridge?.routeChangeTick ?? 0;
  const dirtyForms = bridge?.dirtyForms ?? [];

  useEffect(() => {
    if (routeChangeTick === 0) return;
    setHighlighted(true);
    const timer = window.setTimeout(() => setHighlighted(false), 850);
    return () => window.clearTimeout(timer);
  }, [routeChangeTick]);

  if (routeContext === null && dirtyForms.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="ai-context-chip-bar"
      className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border bg-muted px-3 py-1.5 text-xs"
    >
      {routeContext !== null ? (
        <span
          data-testid="ai-context-chip"
          className={cn(
            "inline-flex max-w-[200px] items-center gap-1 rounded-full border px-2 py-0.5 font-medium transition-colors duration-300",
            highlighted
              ? "border-primary bg-accent text-accent-foreground"
              : "border-border bg-card text-foreground",
          )}
          title={routeContext.summary}
        >
          <MapPin aria-hidden="true" className="size-3 shrink-0 text-primary" />
          <span className="truncate">{routeContext.shortLabel}</span>
        </span>
      ) : null}

      {dirtyForms.length > 0 ? (
        <span
          data-testid="ai-dirty-guard-chip"
          className="inline-flex max-w-[220px] items-center gap-1 rounded-full border border-warning/40 bg-card px-2 py-0.5 font-medium text-warning"
          title={t
            .dirtyGuardTooltip({
              forms: dirtyForms.map((item) => item.label).join("、"),
            })
            .value}
        >
          <ShieldAlert aria-hidden="true" className="size-3 shrink-0" />
          <span className="truncate">{t.dirtyGuardChip}</span>
        </span>
      ) : null}
    </div>
  );
}

export interface FloatingAdvisorStateProviderProps {
  /** 应用隔离键（如 `studio` / `portal` / `lingfang` / `lingqu`），用于隔离 `localStorage` 偏好。 */
  appKey: string;
  enabled: boolean;
  visible: boolean;
  configured: boolean;
  /** 当前是否处于已鉴权工作区会话（决定是否响应快捷键与同步停靠留白）。 */
  active: boolean;
  children: ReactNode;
}

/**
 * 常驻根目录的悬浮窗状态 Provider（包裹业务 `{children}`，绝不因登录或切换租户重挂载业务树）。
 */
export function FloatingAdvisorStateProvider({
  appKey,
  enabled,
  visible,
  configured,
  active,
  children,
}: FloatingAdvisorStateProviderProps) {
  const storageKey = useMemo(() => getAdvisorPrefsStorageKey(appKey), [appKey]);
  const [mounted, setMounted] = useState(false);
  const [viewport, setViewport] = useState<ViewportSize>(FALLBACK_VIEWPORT);
  const [prefs, setPrefs] = useState<FloatingWindowPrefs>(() =>
    getDefaultFloatingPrefs(FALLBACK_VIEWPORT),
  );
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);

  const windowContainerRef = useRef<HTMLDivElement | null>(null);
  const lastOpenModeRef = useRef<"floating" | "docked">("floating");
  const prefsRef = useRef<FloatingWindowPrefs>(prefs);
  prefsRef.current = prefs;
  const viewportRef = useRef<ViewportSize>(viewport);
  viewportRef.current = viewport;

  const isAdvisorVisible = enabled && visible && configured && active;

  const persistPrefs = useCallback(
    (next: FloatingWindowPrefs) => {
      setPrefs(next);
      prefsRef.current = next;
      if (next.mode === "floating" || next.mode === "docked") {
        lastOpenModeRef.current = next.mode;
      }
      try {
        window.localStorage.setItem(
          storageKey,
          serializeFloatingWindowPrefs(next),
        );
      } catch {
        // 忽略受限存储环境异常
      }
    },
    [storageKey],
  );

  // 客户端挂载：按 appKey 隔离读取持久化几何偏好（首次默认 minimized FAB）。
  useEffect(() => {
    const currentViewport: ViewportSize = {
      width: window.innerWidth,
      height: window.innerHeight,
    };
    setViewport(currentViewport);
    viewportRef.current = currentViewport;
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(storageKey);
    } catch {
      raw = null;
    }
    const restored = parseFloatingWindowPrefs(raw, currentViewport);
    setPrefs(restored);
    prefsRef.current = restored;
    if (restored.mode === "floating" || restored.mode === "docked") {
      lastOpenModeRef.current = restored.mode;
    }
    setMounted(true);
  }, [storageKey]);

  // 监听视口变化，自动钳制悬浮窗矩形与停靠宽度（保障主画布 >= 520px）。
  useEffect(() => {
    if (!mounted) return;
    const handleResize = () => {
      const nextViewport: ViewportSize = {
        width: window.innerWidth,
        height: window.innerHeight,
      };
      setViewport(nextViewport);
      viewportRef.current = nextViewport;
      setPrefs((prev) => {
        const clamped = clampFloatingRect(prev, nextViewport);
        const clampedFab = clampFabPosition(
          { x: prev.fabX, y: prev.fabY },
          nextViewport,
        );
        const nextDockWidth = clampDockWidth(
          prev.dockWidth,
          nextViewport.width,
        );
        const next: FloatingWindowPrefs = {
          ...prev,
          ...clamped,
          dockWidth: nextDockWidth,
          fabX: clampedFab.x,
          fabY: clampedFab.y,
        };
        prefsRef.current = next;
        return next;
      });
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [mounted]);

  // 离开鉴权作用域或隐藏顾问时清空待发队列。
  useEffect(() => {
    if (!isAdvisorVisible) {
      setQueuedPrompt(null);
    }
  }, [isAdvisorVisible]);

  const isMobileViewport = mounted && viewport.width < MOBILE_BREAKPOINT;
  const canDock = mounted && viewport.width >= DESKTOP_DOCK_BREAKPOINT;
  const effectiveMode: FloatingWindowMode =
    prefs.mode === "docked" && !canDock ? "floating" : prefs.mode;
  const isOpen = isAdvisorVisible && effectiveMode !== "minimized";
  const effectiveDockWidth = clampDockWidth(prefs.dockWidth, viewport.width);

  // 停靠态同步 `--xlt-ai-dock-width`，供宿主主工作区布局留白；隐藏/未激活时强制归零。
  useEffect(() => {
    const root = document.documentElement;
    if (mounted && isAdvisorVisible && effectiveMode === "docked" && canDock) {
      root.style.setProperty(
        ADVISOR_DOCK_WIDTH_CSS_VAR,
        `${effectiveDockWidth}px`,
      );
    } else {
      root.style.setProperty(ADVISOR_DOCK_WIDTH_CSS_VAR, "0px");
    }
    return () => {
      root.style.setProperty(ADVISOR_DOCK_WIDTH_CSS_VAR, "0px");
    };
  }, [
    canDock,
    effectiveDockWidth,
    effectiveMode,
    isAdvisorVisible,
    mounted,
  ]);

  const setMode = useCallback(
    (nextMode: FloatingWindowMode) => {
      const cur = prefsRef.current;
      const clampedRect = clampFloatingRect(cur, viewportRef.current);
      persistPrefs({ ...cur, ...clampedRect, mode: nextMode });
    },
    [persistPrefs],
  );

  const open = useCallback(() => {
    const preferred =
      lastOpenModeRef.current === "docked" &&
      viewportRef.current.width >= DESKTOP_DOCK_BREAKPOINT
        ? "docked"
        : "floating";
    setMode(preferred);
  }, [setMode]);

  const close = useCallback(() => {
    setMode("minimized");
  }, [setMode]);

  const toggle = useCallback(() => {
    if (prefsRef.current.mode === "minimized") {
      open();
    } else {
      close();
    }
  }, [close, open]);

  // 全局快捷键：Ctrl+Shift+K / Cmd+Shift+K 切换展开收起；窗内焦点 Esc 收起。
  useEffect(() => {
    if (!isAdvisorVisible) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        toggle();
        return;
      }
      if (event.key === "Escape" && prefsRef.current.mode !== "minimized") {
        const container = windowContainerRef.current;
        const activeEl = document.activeElement;
        if (
          container === null ||
          activeEl === null ||
          !container.contains(activeEl)
        ) {
          return;
        }
        if (
          document.querySelector(
            '[role="dialog"][data-open], [data-slot="popover-content"][data-open], [data-slot="dropdown-menu-content"][data-open], [data-slot="context-menu-content"][data-open], [data-slot="select-content"][data-open]',
          )
        ) {
          return;
        }
        event.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [close, isAdvisorVisible, toggle]);

  const openAndSubmit = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (trimmed === "" || !isAdvisorVisible) return;
      open();
      setQueuedPrompt(trimmed);
    },
    [isAdvisorVisible, open],
  );

  const clearQueuedPrompt = useCallback(() => {
    setQueuedPrompt(null);
  }, []);

  const publicValue = useMemo<AdvisorDrawerContextValue>(
    () => ({
      enabled: enabled && active,
      visible: isAdvisorVisible,
      configured: configured && active,
      isOpen,
      mode: effectiveMode,
      open,
      close,
      toggle,
      setMode,
      openAndSubmit,
    }),
    [
      active,
      close,
      configured,
      effectiveMode,
      enabled,
      isAdvisorVisible,
      isOpen,
      open,
      openAndSubmit,
      setMode,
      toggle,
    ],
  );

  const controllerValue = useMemo<FloatingAdvisorControllerValue>(
    () => ({
      mounted,
      prefs,
      setPrefs,
      prefsRef,
      persistPrefs,
      viewport,
      viewportRef,
      isMobileViewport,
      canDock,
      effectiveMode,
      isOpen,
      effectiveDockWidth,
      open,
      close,
      setMode,
      openAndSubmit,
      queuedPrompt,
      clearQueuedPrompt,
      windowContainerRef,
    }),
    [
      canDock,
      clearQueuedPrompt,
      close,
      effectiveDockWidth,
      effectiveMode,
      isMobileViewport,
      isOpen,
      mounted,
      open,
      openAndSubmit,
      persistPrefs,
      prefs,
      queuedPrompt,
      setMode,
      viewport,
    ],
  );

  return (
    <AdvisorDrawerContext.Provider value={publicValue}>
      <FloatingAdvisorControllerContext.Provider value={controllerValue}>
        {children}
      </FloatingAdvisorControllerContext.Provider>
    </AdvisorDrawerContext.Provider>
  );
}

export interface FloatingAdvisorWindowProps {
  /** 应用解析好的品牌标题（由消费端传入）。 */
  title: string;
  /** 应用标识键（如 `studio` / `portal` / `lingfang` / `lingqu`），用于隔离草稿与工作区状态作用域。 */
  appKey: string;
  /** 可选自定义空态标题（缺省使用 `title`）。 */
  emptyTitle?: string;
  /** 可选自定义空态描述。 */
  emptyDescription?: string;
  /** 可选自定义输入框占位符。 */
  inputPlaceholder?: string;
  /** 是否在悬浮窗内允许附件上传，默认 `true`。 */
  showAttachments?: boolean;
  /** 是否在悬浮窗内展示工作区入口，默认 `true`。 */
  showWorkspace?: boolean;
  /** 是否在悬浮窗内展示模型选择器，默认 `true`。 */
  showModelSelector?: boolean;
  /** 是否在悬浮窗内展示思考等级开关，默认 `true`。 */
  showThinkingToggle?: boolean;
  /** 是否在顶栏展示最近会话切换按钮，默认 `true`。 */
  showHistory?: boolean;
  /** 可选额外头部区域内容。 */
  headerExtra?: ReactNode;
}

/**
 * 三态悬浮 AI 顾问渲染体（挂载在 `AdvisorRuntimeProvider` 内部）：
 * - 后端返回 `enabled: false` / `visible: false` / `configured: false` 时返回 `null`（零 DOM）；
 * - 收起态仅视觉隐藏，永不卸载 `<AgentsChat />` 保证流式不断流。
 */
export function FloatingAdvisorWindow({
  title,
  appKey,
  emptyTitle,
  emptyDescription,
  inputPlaceholder,
  showAttachments = true,
  showWorkspace = true,
  showModelSelector = true,
  showThinkingToggle = true,
  showHistory = true,
  headerExtra,
}: FloatingAdvisorWindowProps) {
  const controller = useContext(FloatingAdvisorControllerContext);
  const bootstrap = useAdvisorBootstrap();
  const {
    ready: runtimeReady,
    isStreaming,
    configReady,
    currentConversationId,
    unreadCount,
    setWindowVisible,
  } = useAdvisorActivity();
  const bridge = useAdvisorBridgeOptional();
  const t = useAgentMessages("ai-advisor");

  const [historyOpen, setHistoryOpen] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<
    string | undefined
  >(undefined);
  const [chatSessionKey, setChatSessionKey] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [fabDragging, setFabDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [snapPreview, setSnapPreview] = useState(false);

  const chatRef = useRef<AgentsChatInstance | null>(null);
  const suppressFabClickRef = useRef(false);

  const ready = runtimeReady || isAdvisorBootstrapReady(bootstrap);
  const isOpen = controller?.isOpen ?? false;
  const effectiveMode = controller?.effectiveMode ?? "minimized";
  const isMobileViewport = controller?.isMobileViewport ?? false;
  const canDock = controller?.canDock ?? false;
  const effectiveDockWidth =
    controller?.effectiveDockWidth ?? DEFAULT_DOCK_WIDTH;
  const queuedPrompt = controller?.queuedPrompt ?? null;
  const clearQueuedPrompt = controller?.clearQueuedPrompt;

  useEffect(() => {
    setWindowVisible(isOpen);
  }, [isOpen, setWindowVisible]);

  // 配置就绪后精准冲刷待发指令队列
  useEffect(() => {
    if (queuedPrompt === null || !ready || !configReady) return;
    if (chatRef.current === null || clearQueuedPrompt === undefined) return;
    const text = queuedPrompt;
    clearQueuedPrompt();
    setHistoryOpen(false);
    void chatRef.current.submitMessage(text);
  }, [clearQueuedPrompt, configReady, queuedPrompt, ready]);

  const handleSelectConversation = useCallback(
    (conversationId: string) => {
      const effectiveCurrent = currentConversationId ?? activeConversationId;
      if (conversationId !== effectiveCurrent) {
        setActiveConversationId(conversationId);
        setChatSessionKey((prev) => prev + 1);
      }
      setHistoryOpen(false);
    },
    [activeConversationId, currentConversationId],
  );

  const handleNewConversation = useCallback(() => {
    setHistoryOpen(false);
    if (
      activeConversationId !== undefined ||
      currentConversationId !== undefined
    ) {
      setActiveConversationId(undefined);
      setChatSessionKey((prev) => prev + 1);
      return;
    }
    if (chatRef.current !== null) {
      void chatRef.current.onRestart();
    }
  }, [activeConversationId, currentConversationId]);

  const handleResetFloatingRect = useCallback(() => {
    if (controller === null) return;
    const def = getDefaultFloatingRect(controller.viewportRef.current);
    controller.persistPrefs({
      ...controller.prefsRef.current,
      ...def,
      mode: "floating",
    });
  }, [controller]);

  // 收起态悬浮球自由拖拽（超过阈值视为拖拽并抑制松手后的 click 误展开）
  const handleFabPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (controller === null) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;

      const targetEl = event.currentTarget;
      const pointerId = event.pointerId;
      const startClientX = event.clientX;
      const startClientY = event.clientY;
      const startPos: FabPosition = {
        x: controller.prefsRef.current.fabX,
        y: controller.prefsRef.current.fabY,
      };
      let latestPos = startPos;
      let moved = false;
      let rafId = 0;

      const handleMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startClientX;
        const dy = moveEvent.clientY - startClientY;
        if (!moved) {
          if (Math.hypot(dx, dy) < FAB_DRAG_THRESHOLD_PX) return;
          moved = true;
          setFabDragging(true);
          try {
            targetEl.setPointerCapture?.(pointerId);
          } catch {
            // 忽略不支持指针捕获的环境
          }
        }
        latestPos = clampFabPosition(
          { x: startPos.x + dx, y: startPos.y + dy },
          controller.viewportRef.current,
        );
        if (rafId !== 0) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          controller.setPrefs((prev) => {
            const next = { ...prev, fabX: latestPos.x, fabY: latestPos.y };
            controller.prefsRef.current = next;
            return next;
          });
        });
      };

      const handleUp = () => {
        if (rafId !== 0) window.cancelAnimationFrame(rafId);
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        try {
          if (targetEl.hasPointerCapture?.(pointerId)) {
            targetEl.releasePointerCapture(pointerId);
          }
        } catch {
          // 忽略不支持指针捕获的环境
        }
        if (moved) {
          setFabDragging(false);
          suppressFabClickRef.current = true;
          controller.persistPrefs({
            ...controller.prefsRef.current,
            fabX: latestPos.x,
            fabY: latestPos.y,
          });
          window.setTimeout(() => {
            suppressFabClickRef.current = false;
          }, 0);
        }
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    },
    [controller],
  );

  const handleFabClick = useCallback(() => {
    if (suppressFabClickRef.current) {
      suppressFabClickRef.current = false;
      return;
    }
    controller?.open();
  }, [controller]);

  // 顶栏 Pointer 拖拽 + 右边缘 24px 磁吸停靠预览
  const handleHeaderPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (
        controller === null ||
        effectiveMode !== "floating" ||
        isMobileViewport
      ) {
        return;
      }
      if (event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, a, input, textarea, select") !== null) return;

      event.preventDefault();
      const startX = event.clientX;
      const startY = event.clientY;
      const startRect: FloatingWindowRect = {
        x: controller.prefsRef.current.x,
        y: controller.prefsRef.current.y,
        width: controller.prefsRef.current.width,
        height: controller.prefsRef.current.height,
      };
      let rafId = 0;
      let latestRect = startRect;
      let willSnap = false;
      setDragging(true);

      const handleMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        const candidate = clampFloatingRect(
          {
            x: startRect.x + dx,
            y: startRect.y + dy,
            width: startRect.width,
            height: startRect.height,
          },
          controller.viewportRef.current,
        );
        latestRect = candidate;
        willSnap = shouldSnapToDock(
          candidate,
          controller.viewportRef.current.width,
        );
        if (rafId !== 0) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          setSnapPreview(willSnap);
          controller.setPrefs((prev) => {
            const next = { ...prev, ...latestRect };
            controller.prefsRef.current = next;
            return next;
          });
        });
      };

      const handleUp = () => {
        if (rafId !== 0) window.cancelAnimationFrame(rafId);
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        setDragging(false);
        setSnapPreview(false);
        controller.persistPrefs({
          ...controller.prefsRef.current,
          ...latestRect,
          mode: willSnap ? "docked" : "floating",
        });
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    },
    [controller, effectiveMode, isMobileViewport],
  );

  // 六向缩放（floating）与左边缘调宽（docked）
  const startResize = useCallback(
    (direction: ResizeDirection) =>
      (event: ReactPointerEvent<HTMLDivElement>) => {
        if (controller === null || isMobileViewport || event.button !== 0)
          return;
        event.preventDefault();
        event.stopPropagation();

        const startX = event.clientX;
        const startY = event.clientY;
        const isDockResize = effectiveMode === "docked";
        const startDockWidth = controller.prefsRef.current.dockWidth;
        const startRect: FloatingWindowRect = {
          x: controller.prefsRef.current.x,
          y: controller.prefsRef.current.y,
          width: controller.prefsRef.current.width,
          height: controller.prefsRef.current.height,
        };
        let rafId = 0;
        let latestRect = startRect;
        let latestDockWidth = startDockWidth;
        setResizing(true);

        const handleMove = (moveEvent: PointerEvent) => {
          const dx = moveEvent.clientX - startX;
          const dy = moveEvent.clientY - startY;
          if (isDockResize) {
            latestDockWidth = clampDockWidth(
              startDockWidth - dx,
              controller.viewportRef.current.width,
            );
          } else {
            latestRect = computeResizedRect(
              startRect,
              direction,
              dx,
              dy,
              controller.viewportRef.current,
            );
          }
          if (rafId !== 0) return;
          rafId = window.requestAnimationFrame(() => {
            rafId = 0;
            controller.setPrefs((prev) => {
              const next = isDockResize
                ? { ...prev, dockWidth: latestDockWidth }
                : { ...prev, ...latestRect };
              controller.prefsRef.current = next;
              return next;
            });
          });
        };

        const handleUp = () => {
          if (rafId !== 0) window.cancelAnimationFrame(rafId);
          window.removeEventListener("pointermove", handleMove);
          window.removeEventListener("pointerup", handleUp);
          window.removeEventListener("pointercancel", handleUp);
          setResizing(false);
          controller.persistPrefs(
            isDockResize
              ? { ...controller.prefsRef.current, dockWidth: latestDockWidth }
              : { ...controller.prefsRef.current, ...latestRect },
          );
        };

        window.addEventListener("pointermove", handleMove);
        window.addEventListener("pointerup", handleUp);
        window.addEventListener("pointercancel", handleUp);
      },
    [controller, effectiveMode, isMobileViewport],
  );

  // 未启用、不可见或未配齐时彻底零渲染
  if (controller === null || !ready) return null;

  const pendingNavigation = bridge?.pendingNavigation ?? null;
  const hasAttentionBadge = unreadCount > 0 || pendingNavigation !== null;
  const advisorScopeKey = `advisor:${appKey}`;

  const windowStyle: CSSProperties | undefined = !isOpen
    ? undefined
    : isMobileViewport
      ? undefined
      : effectiveMode === "docked"
        ? { width: `${effectiveDockWidth}px` }
        : {
            left: `${controller.prefs.x}px`,
            top: `${controller.prefs.y}px`,
            width: `${controller.prefs.width}px`,
            height: `${controller.prefs.height}px`,
          };

  return (
    <>
      {/* 右边缘 24px 磁吸停靠预览指示框 */}
      {snapPreview && canDock ? (
        <div
          aria-hidden="true"
          style={{ width: `${effectiveDockWidth}px` }}
          className="pointer-events-none fixed top-0 right-0 bottom-0 z-30 border-l-2 border-dashed border-primary bg-muted/80"
        />
      ) : null}

      {/* 移动端展开遮罩（支持 --overlay 语义令牌并内建安全兜底） */}
      {isOpen && isMobileViewport ? (
        <div
          aria-hidden="true"
          onClick={controller.close}
          style={{ backgroundColor: "var(--overlay, rgba(0, 0, 0, 0.45))" }}
          className="fixed inset-0 z-30"
        />
      ) : null}

      {/* 收起态纯图标可拖拽悬浮球 */}
      {!isOpen ? (
        <div
          style={
            controller.mounted
              ? {
                  left: `${controller.prefs.fabX}px`,
                  top: `${controller.prefs.fabY}px`,
                }
              : undefined
          }
          className={cn(
            "fixed z-[200]",
            !controller.mounted && "right-5 bottom-5",
          )}
        >
          <button
            type="button"
            data-testid="ai-floating-fab"
            onPointerDown={handleFabPointerDown}
            onClick={handleFabClick}
            aria-label={t.openAdvisorAria({ title }).value}
            title={
              isStreaming
                ? `${title} · ${t.processingBadge.value}`
                : t.openAdvisorAria({ title }).value
            }
            className={cn(
              "group relative flex size-11 touch-none select-none items-center justify-center rounded-full border border-border bg-primary text-primary-foreground shadow-lg transition-shadow hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              fabDragging ? "cursor-grabbing shadow-xl" : "cursor-pointer",
            )}
          >
            <Sparkles aria-hidden="true" className="size-5" />
            {isStreaming ? (
              <span className="absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-card bg-success motion-safe:animate-pulse" />
            ) : null}
            {hasAttentionBadge ? (
              <span
                data-testid="ai-fab-badge"
                className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground"
              >
                {unreadCount > 0 ? (unreadCount > 9 ? "9+" : unreadCount) : "!"}
              </span>
            ) : null}
          </button>
        </div>
      ) : null}

      {/* 单一常驻悬浮/停靠/移动抽屉容器（收起态仅视觉隐藏，永不卸载 AgentsChat） */}
      <div
        ref={controller.windowContainerRef}
        role="region"
        aria-label={t.windowRegionAria({ title }).value}
        aria-hidden={!isOpen}
        data-testid="ai-floating-window"
        data-window-mode={effectiveMode}
        style={windowStyle}
        className={cn(
          "fixed flex min-h-0 flex-col bg-card text-card-foreground",
          (dragging || resizing) && "select-none",
          !isOpen &&
            "pointer-events-none invisible right-5 bottom-5 -z-10 h-[440px] w-[360px] opacity-0",
          isOpen &&
            isMobileViewport &&
            "inset-x-0 bottom-0 z-40 h-[84vh] rounded-t-2xl border-t border-border shadow-xl",
          isOpen &&
            !isMobileViewport &&
            effectiveMode === "floating" &&
            "z-40 rounded-xl border border-border shadow-xl",
          isOpen &&
            !isMobileViewport &&
            effectiveMode === "docked" &&
            "top-0 right-0 bottom-0 z-40 border-l border-border shadow-lg",
        )}
      >
        {/* 自由悬浮态 6 向缩放热区 */}
        {isOpen && !isMobileViewport && effectiveMode === "floating" ? (
          <>
            <div
              onPointerDown={startResize("w")}
              className="absolute top-3 bottom-3 -left-1 z-10 w-2 cursor-ew-resize"
            />
            <div
              onPointerDown={startResize("e")}
              className="absolute top-3 -right-1 bottom-3 z-10 w-2 cursor-ew-resize"
            />
            <div
              onPointerDown={startResize("n")}
              className="absolute -top-1 right-3 left-3 z-10 h-2 cursor-ns-resize"
            />
            <div
              onPointerDown={startResize("s")}
              className="absolute right-3 -bottom-1 left-3 z-10 h-2 cursor-ns-resize"
            />
            <div
              onPointerDown={startResize("nw")}
              className="absolute -top-1 -left-1 z-20 size-3.5 cursor-nwse-resize"
            />
            <div
              onPointerDown={startResize("sw")}
              className="absolute -bottom-1 -left-1 z-20 size-3.5 cursor-nesw-resize"
            />
          </>
        ) : null}

        {/* 右侧停靠态左边缘调宽热区 */}
        {isOpen && !isMobileViewport && effectiveMode === "docked" ? (
          <div
            onPointerDown={startResize("w")}
            title={t.resizeDockWidth.value}
            className="absolute top-0 bottom-0 -left-1 z-20 w-2 cursor-col-resize hover:bg-border"
          />
        ) : null}

        {/* 顶栏（悬浮态支持拖拽与双击复位） */}
        <header
          data-testid="ai-floating-header"
          onPointerDown={handleHeaderPointerDown}
          onDoubleClick={
            effectiveMode === "floating" && !isMobileViewport
              ? handleResetFloatingRect
              : undefined
          }
          className={cn(
            "flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3",
            effectiveMode === "floating" &&
              !isMobileViewport &&
              "cursor-grab rounded-t-xl active:cursor-grabbing",
            isMobileViewport && "rounded-t-2xl",
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-primary">
              <Sparkles aria-hidden="true" className="size-3.5" />
            </span>
            <span className="truncate text-sm font-semibold text-foreground">
              {title}
            </span>
            {isStreaming ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                <span className="size-1.5 rounded-full bg-success motion-safe:animate-pulse" />
                {t.processingShort}
              </span>
            ) : null}
            {effectiveMode === "floating" && !isMobileViewport ? (
              <GripHorizontal
                aria-hidden="true"
                className="size-3.5 shrink-0 text-muted-foreground"
              />
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            {headerExtra}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleNewConversation}
              aria-label={t.newConversation.value}
              title={t.newConversation.value}
              className="size-7 cursor-pointer"
            >
              <MessageSquarePlus aria-hidden="true" className="size-3.5" />
            </Button>
            {showHistory ? (
              <Button
                type="button"
                variant={historyOpen ? "secondary" : "ghost"}
                size="icon"
                onClick={() => setHistoryOpen((prev) => !prev)}
                aria-label={t.recentConversations.value}
                title={t.recentConversations.value}
                className="size-7 cursor-pointer"
              >
                <History aria-hidden="true" className="size-3.5" />
              </Button>
            ) : null}
            {canDock ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-testid="ai-toggle-dock"
                onClick={() =>
                  controller.setMode(
                    effectiveMode === "docked" ? "floating" : "docked",
                  )
                }
                aria-label={
                  effectiveMode === "docked"
                    ? t.switchToFloating.value
                    : t.dockToRight.value
                }
                title={
                  effectiveMode === "docked"
                    ? t.switchToFloating.value
                    : t.dockToRight.value
                }
                className="size-7 cursor-pointer"
              >
                {effectiveMode === "docked" ? (
                  <PictureInPicture2 aria-hidden="true" className="size-3.5" />
                ) : (
                  <PanelRight aria-hidden="true" className="size-3.5" />
                )}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-testid="ai-minimize-button"
              onClick={controller.close}
              aria-label={t.minimizeWindow.value}
              title={t.minimizeWindowTooltip.value}
              className="size-7 cursor-pointer"
            >
              <Minus aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        </header>

        {/* 顶栏实时页面感知 Context Chip + 脏表单保护徽标 */}
        <WindowContextChipBar />

        {/* 主体：历史列表覆盖层 + 单实例常驻 AgentsChat（零卸载不断流） */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {showHistory && historyOpen ? (
            <div
              className="absolute inset-0 z-10 min-h-0 overflow-hidden bg-card text-foreground"
              style={CONVERSATION_LIST_SURFACE_VARS}
            >
              <ConversationList
                activeConversationId={
                  currentConversationId ?? activeConversationId
                }
                onConversationSelect={handleSelectConversation}
                onNewConversation={handleNewConversation}
                showNewConversationButton={false}
                className="h-full"
              />
            </div>
          ) : null}
          <div
            className={cn(
              "flex min-h-0 flex-1 flex-col overflow-hidden",
              historyOpen && "invisible",
            )}
          >
            <AgentsChat
              key={chatSessionKey}
              ref={chatRef}
              conversationId={activeConversationId}
              goal={{ enabled: false }}
              workspaceStateKey={advisorScopeKey}
              workspaceStateMode="auto"
              className="h-full min-h-0 flex-1"
              input={{
                placeholder: inputPlaceholder ?? t.inputPlaceholder.value,
                draftScopeKey: advisorScopeKey,
                showNewConversation: false,
                onNewConversation: handleNewConversation,
                showAttachments,
                showModelSelector,
                showThinkingToggle,
                showWorkspace,
              }}
              emptyState={{
                title: emptyTitle ?? title,
                description: emptyDescription ?? t.emptyDescription.value,
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
}

export interface AdvisorTriggerButtonProps {
  className?: string;
}

/** 页头触发按钮：展开或收起 AI 顾问悬浮窗；不可见或未激活时不渲染。 */
export function AdvisorTriggerButton({ className }: AdvisorTriggerButtonProps) {
  const ctx = useContext(AdvisorDrawerContext);
  const t = useAgentMessages("ai-advisor");

  if (ctx === null || !ctx.visible) return null;

  return (
    <Button
      type="button"
      variant={ctx.isOpen ? "secondary" : "outline"}
      size="sm"
      className={cn("cursor-pointer gap-1.5", className)}
      onClick={ctx.toggle}
    >
      <Sparkles aria-hidden="true" className="size-4 text-primary" />
      <span>{ctx.isOpen ? t.triggerCollapse : t.triggerExpand}</span>
    </Button>
  );
}
