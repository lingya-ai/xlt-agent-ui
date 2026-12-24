// @vitest-environment jsdom
import React, { createElement } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ADVISOR_DOCK_WIDTH_CSS_VAR,
  AdvisorBridgeProvider,
  AdvisorDiagnoseButton,
  AdvisorTriggerButton,
  CanvasUndoBanner,
  PendingNavigationBanner,
  RootAdvisorHost,
  WorkspaceAdvisorSync,
  getAdvisorPrefsStorageKey,
  useAdvisorBridge,
  useRegisterDirtyForm,
} from "../packages/registry/src/openapi/advisor";
import {
  UI_TOOL_ERROR_CODES,
  type NavigationGuardResult,
} from "../packages/registry/src/openapi/client-tools";
import { AgentLocale, AgentMessagesProvider } from "../packages/registry/src/i18n/runtime";
import { createDemoClient } from "../packages/registry/src/examples/mock-client";

vi.stubGlobal("React", React);

let latestAgentsChatInput: Record<string, unknown> | undefined;
let latestWorkspaceStateKey: string | undefined;

vi.mock("../packages/registry/src/ai/agents/agents-chat", () => ({
  AgentsChat: (props: {
    input?: Record<string, unknown>;
    workspaceStateKey?: string;
  }) => {
    latestAgentsChatInput = props.input;
    latestWorkspaceStateKey = props.workspaceStateKey;
    return createElement("div", { "data-testid": "mock-agents-chat" });
  },
}));

vi.mock("../packages/registry/src/ai/agents/conversation-list", () => ({
  ConversationList: () =>
    createElement("div", { "data-testid": "mock-conversation-list" }),
}));

const READY_BOOTSTRAP = {
  enabled: true,
  visible: true,
  configured: true,
  baseUrl: "https://api.example.com",
  channelId: "ch-1",
};

beforeEach(() => {
  latestAgentsChatInput = undefined;
  latestWorkspaceStateKey = undefined;
  window.localStorage.clear();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 1440,
  });
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    value: 900,
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
  document.documentElement.style.removeProperty(ADVISOR_DOCK_WIDTH_CSS_VAR);
});

describe("advisor-bridge 导航守卫与画布撤销横幅", () => {
  it("同页放行微调，跨页存在脏表单时返回 dirty_form_active 并展示 PendingNavigationBanner", async () => {
    const onNavigate = vi.fn();
    let bridgeApi: ReturnType<typeof useAdvisorBridge> | null = null;

    function TestPage() {
      useRegisterDirtyForm({
        id: "agent-draft",
        label: "智能体配置",
        route: "/spaces/1/agents/10",
        isDirty: true,
        dirtyFieldNames: ["name"],
        warnBeforeUnload: false,
      });
      bridgeApi = useAdvisorBridge();
      return (
        <div>
          <PendingNavigationBanner />
        </div>
      );
    }

    render(
      <AgentMessagesProvider locale={AgentLocale.Zh}>
        <AdvisorBridgeProvider advisorActive>
          <TestPage />
        </AdvisorBridgeProvider>
      </AgentMessagesProvider>,
    );

    let sameRouteDecision: string | undefined;
    act(() => {
      sameRouteDecision = bridgeApi!.requestGuardedNavigation({
        currentRoute: "/spaces/1/agents/10",
        targetRoute: "/spaces/1/agents/10/",
        label: "智能体配置",
        onNavigate,
      }).decision;
    });
    expect(sameRouteDecision).toBe("noop_same_route");
    expect(screen.queryByTestId("ai-pending-navigation-banner")).toBeNull();

    let blockedResult: NavigationGuardResult | undefined;
    act(() => {
      blockedResult = bridgeApi!.requestGuardedNavigation({
        currentRoute: "/spaces/1/agents/10",
        targetRoute: "/spaces/1/mcp",
        label: "MCP 工具管理",
        reason: "检查 MCP 认证配置",
        onNavigate,
      });
    });
    expect(blockedResult?.decision).toBe("blocked_dirty_form");
    if (blockedResult?.decision === "blocked_dirty_form") {
      expect(blockedResult.code).toBe(UI_TOOL_ERROR_CODES.DIRTY_FORM_ACTIVE);
    }
    expect(onNavigate).not.toHaveBeenCalled();
    expect(screen.getByTestId("ai-pending-navigation-banner")).not.toBeNull();

    fireEvent.click(screen.getByTestId("ai-pending-nav-proceed"));
    await Promise.resolve();
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("ai-pending-navigation-banner")).toBeNull();
  });

  it("CanvasUndoBanner 消费 UndoStepResult 展示跳过/无法还原提示，并在 30s 后自动淡出", () => {
    vi.useFakeTimers();
    let bridgeApi: ReturnType<typeof useAdvisorBridge> | null = null;

    function UndoHost() {
      bridgeApi = useAdvisorBridge();
      return <CanvasUndoBanner />;
    }

    render(
      <AgentMessagesProvider locale={AgentLocale.Zh}>
        <AdvisorBridgeProvider advisorActive>
          <UndoHost />
        </AdvisorBridgeProvider>
      </AgentMessagesProvider>,
    );

    act(() => {
      bridgeApi!.showUndoNotice({
        summary: "MCP 表单 2 项字段",
        onUndo: () => ({
          undone: true,
          nextState: {},
          revertedPaths: ["description"],
          skippedUserEditedFields: ["name"],
          unrevertableFields: ["headers"],
        }),
      });
    });

    expect(screen.getByTestId("ai-canvas-undo-banner")).not.toBeNull();

    fireEvent.click(screen.getByTestId("ai-canvas-undo-button"));
    expect(screen.getByTestId("ai-undo-skipped-fields")).not.toBeNull();
    expect(screen.getByTestId("ai-undo-unrevertable-fields")).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.queryByTestId("ai-canvas-undo-banner")).toBeNull();
  });
});

describe("RootAdvisorHost、FloatingAdvisorWindow 与双接入模式", () => {
  it("未挂载 WorkspaceAdvisorSync 或后端 visible=false 时零 DOM、零请求且停靠宽度归零", () => {
    const fetchMock = vi.fn();

    const { rerender } = render(
      <RootAdvisorHost
        appKey="studio"
        title="智能体 AI 顾问"
        systemBootstrap={READY_BOOTSTRAP}
        fetchImpl={fetchMock}
      >
        <div data-testid="login-page">登录页</div>
        <AdvisorDiagnoseButton prompt="诊断" />
      </RootAdvisorHost>,
    );

    expect(screen.getByTestId("login-page")).not.toBeNull();
    expect(screen.queryByTestId("ai-floating-fab")).toBeNull();
    expect(screen.queryByTestId("ai-floating-window")).toBeNull();
    expect(screen.queryByRole("button", { name: "AI 顾问" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      document.documentElement.style.getPropertyValue(
        ADVISOR_DOCK_WIDTH_CSS_VAR,
      ),
    ).toBe("0px");

    rerender(
      <RootAdvisorHost
        appKey="studio"
        title="智能体 AI 顾问"
        fetchImpl={fetchMock}
      >
        <WorkspaceAdvisorSync
          productKey="studio"
          tenantId="tenant-1"
          userId="user-1"
          bootstrap={{
            enabled: true,
            visible: false,
            configured: false,
          }}
        />
        <div data-testid="workspace-page">工作台</div>
      </RootAdvisorHost>,
    );

    expect(screen.getByTestId("workspace-page")).not.toBeNull();
    expect(screen.queryByTestId("ai-floating-fab")).toBeNull();
    expect(screen.queryByTestId("ai-floating-window")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      document.documentElement.style.getPropertyValue(
        ADVISOR_DOCK_WIDTH_CSS_VAR,
      ),
    ).toBe("0px");
  });

  it("支持外部注入 AgentsClient、三态停靠 CSS 变量同步、英文兜底按钮与作用域隔离", () => {
    const client = createDemoClient();
    const renderWorkspaceTools = vi.fn(() => null);

    const { rerender } = render(
      <RootAdvisorHost
        appKey="demo-app"
        title="AI Advisor"
        locale={AgentLocale.En}
        client={client}
        systemBootstrap={{ enabled: true, visible: true, configured: true }}
        renderWorkspaceTools={renderWorkspaceTools}
      >
        <WorkspaceAdvisorSync
          productKey="demo"
          tenantId="t-1"
          userId="u-1"
        />
        <AdvisorTriggerButton />
        <AdvisorDiagnoseButton prompt="Check config" />
      </RootAdvisorHost>,
    );

    const fab = screen.getByTestId("ai-floating-fab");
    expect(fab.textContent?.trim()).toBe("");
    expect(fab.getAttribute("aria-label")).toContain("AI Advisor");
    expect(latestWorkspaceStateKey).toBe("advisor:demo-app");
    expect(latestAgentsChatInput).toMatchObject({
      draftScopeKey: "advisor:demo-app",
      showAttachments: true,
      showWorkspace: true,
      showModelSelector: true,
      showThinkingToggle: true,
    });

    // 英文模式下 AdvisorTriggerButton 与缺省 label 的 AdvisorDiagnoseButton 均渲染英文文案
    expect(screen.getAllByRole("button", { name: "AI Advisor" })).toHaveLength(2);

    // 点击展开 → 切换停靠态 → 验证 --xlt-ai-dock-width 同步
    fireEvent.click(fab);
    const panel = screen.getByTestId("ai-floating-window");
    expect(panel.getAttribute("data-window-mode")).toBe("floating");

    fireEvent.click(screen.getByTestId("ai-toggle-dock"));
    expect(panel.getAttribute("data-window-mode")).toBe("docked");
    expect(
      document.documentElement.style.getPropertyValue(
        ADVISOR_DOCK_WIDTH_CSS_VAR,
      ),
    ).toBe("420px");

    // 切换租户/用户重新激活 renderWorkspaceTools（验证作用域隔离）
    rerender(
      <RootAdvisorHost
        appKey="demo-app"
        title="AI Advisor"
        locale={AgentLocale.En}
        client={client}
        systemBootstrap={{ enabled: true, visible: true, configured: true }}
        renderWorkspaceTools={renderWorkspaceTools}
      >
        <WorkspaceAdvisorSync
          productKey="demo"
          tenantId="t-2"
          userId="u-2"
        />
        <AdvisorTriggerButton />
      </RootAdvisorHost>,
    );
    expect(renderWorkspaceTools).toHaveBeenLastCalledWith(
      expect.objectContaining({ tenantId: "t-2", userId: "u-2" }),
    );
  });

  it("拖拽悬浮球更新并持久化位置，且松手后不误触展开对话窗", () => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      cb(0);
      return 1;
    });

    render(
      <RootAdvisorHost appKey="studio" title="智能体 AI 顾问">
        <WorkspaceAdvisorSync
          productKey="studio"
          tenantId={1}
          userId={10}
          bootstrap={READY_BOOTSTRAP}
        />
      </RootAdvisorHost>,
    );

    const fab = screen.getByTestId("ai-floating-fab");
    const wrapper = fab.parentElement as HTMLDivElement;
    const initialLeft = wrapper.style.left;
    const initialTop = wrapper.style.top;

    act(() => {
      fireEvent(
        fab,
        new MouseEvent("pointerdown", {
          bubbles: true,
          button: 0,
          clientX: 1380,
          clientY: 840,
        }),
      );
      fireEvent(
        window,
        new MouseEvent("pointermove", {
          bubbles: true,
          clientX: 1180,
          clientY: 640,
        }),
      );
      fireEvent(
        window,
        new MouseEvent("pointerup", {
          bubbles: true,
          clientX: 1180,
          clientY: 640,
        }),
      );
      fireEvent.click(fab);
    });

    expect(wrapper.style.left).not.toBe(initialLeft);
    expect(wrapper.style.top).not.toBe(initialTop);
    expect(
      screen.getByTestId("ai-floating-window").getAttribute("data-window-mode"),
    ).toBe("minimized");

    const storedRaw = window.localStorage.getItem(
      getAdvisorPrefsStorageKey("studio"),
    );
    expect(storedRaw).not.toBeNull();
    const stored = JSON.parse(storedRaw!) as { fabX: number; fabY: number };
    expect(stored.fabX).toBe(1176);
    expect(stored.fabY).toBe(636);
  });
});
