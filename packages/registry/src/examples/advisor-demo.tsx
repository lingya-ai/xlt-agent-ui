"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AdvisorDiagnoseButton,
  AdvisorTriggerButton,
  CanvasUndoBanner,
  PendingNavigationBanner,
  RootAdvisorHost,
  WorkspaceAdvisorSync,
  evaluateRegisteredAdvisorNavigation,
  resolveRegisteredAdvisorRouteSummary,
  useAdvisorBridge,
  useRegisterAdvisorNavigation,
  useRegisterDirtyForm,
  type AdvisorNavigationRoute,
} from "../openapi/advisor";
import { AgentLocale } from "../i18n/runtime";
import { Badge } from "../ui/components/badge";
import { Button } from "../ui/components/button";
import { Input } from "../ui/components/input";
import { Label } from "../ui/components/label";
import { createDemoClient } from "./mock-client";

const DEMO_ROUTES_ZH: readonly AdvisorNavigationRoute[] = [
  { path: "/workspace/overview", label: "工作台总览", group: "业务工作区", exactOnly: true },
  { path: "/workspace/orders", label: "订单审批", group: "业务工作区" },
  { path: "/workspace/settings", label: "渠道配置", group: "系统设置" },
];

const DEMO_ROUTES_EN: readonly AdvisorNavigationRoute[] = [
  { path: "/workspace/overview", label: "Overview", group: "Workspace", exactOnly: true },
  { path: "/workspace/orders", label: "Order Approvals", group: "Workspace" },
  { path: "/workspace/settings", label: "Channel Settings", group: "Settings" },
];

function AdvisorDemoWorkspace({ locale }: { locale: AgentLocale }) {
  const en = locale === AgentLocale.En;
  const routes = en ? DEMO_ROUTES_EN : DEMO_ROUTES_ZH;
  const bridge = useAdvisorBridge();

  const [currentRoute, setCurrentRoute] = useState("/workspace/settings");
  const [titleDraft, setTitleDraft] = useState(
    en ? "Q4 Enterprise Channel" : "Q4 企微开放渠道",
  );
  const [savedTitle, setSavedTitle] = useState(
    en ? "Q4 Enterprise Channel" : "Q4 企微开放渠道",
  );
  const [navLog, setNavLog] = useState<string | null>(null);

  const isDirty = titleDraft !== savedTitle;

  useRegisterAdvisorNavigation("advisor-demo-nav", routes);

  useRegisterDirtyForm({
    id: "channel-settings-form",
    label: en ? "Channel Settings" : "渠道配置表单",
    route: currentRoute,
    isDirty,
    dirtyFieldNames: isDirty ? ["channelTitle"] : undefined,
    warnBeforeUnload: false,
  });

  useEffect(() => {
    bridge.setRouteContext(
      resolveRegisteredAdvisorRouteSummary({
        pathname: currentRoute,
        routes: bridge.navigationRoutes,
        fallbackShortLabel: en ? "Workspace" : "业务工作区",
        summaryPrefix: en ? "Advisor Demo" : "顾问演示",
      }),
    );
  }, [bridge, currentRoute, en]);

  const handleAiNavigate = (targetPath: string) => {
    const decision = evaluateRegisteredAdvisorNavigation({
      targetPath,
      routes: bridge.navigationRoutes,
      productName: en ? "Advisor Demo" : "顾问演示",
    });
    if (!decision.allowed) {
      setNavLog(`${decision.reasonCode}: ${decision.message}`);
      return;
    }
    const guard = bridge.requestGuardedNavigation({
      currentRoute,
      targetRoute: decision.normalizedPath,
      label: decision.label,
      reason: en ? "Review pending approvals" : "查看待审批单据",
      onNavigate: () => {
        setCurrentRoute(decision.normalizedPath);
        setNavLog(
          en
            ? `Navigated to ${decision.label}`
            : `已跳转至「${decision.label}」`,
        );
      },
    });
    if (guard.decision === "blocked_dirty_form") {
      setNavLog(
        en
          ? "Blocked by dirty-form guard; confirm in banner above."
          : "已被脏表单守卫拦截，请在上方横幅确认是否跳转。",
      );
    }
  };

  const handleSimulateAiEdit = () => {
    const previous = titleDraft;
    const next = en
      ? "Q4 Enterprise Channel (AI Tuned)"
      : "Q4 企微开放渠道（AI 优化版）";
    setTitleDraft(next);
    bridge.showUndoNotice({
      summary: en ? "channel title" : "渠道标题",
      onUndo: () => {
        setTitleDraft(previous);
        return {
          undone: true,
          nextState: { channelTitle: previous },
          revertedPaths: ["channelTitle"],
          skippedUserEditedFields: [],
          unrevertableFields: [],
        };
      },
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">
            {en ? "Embedded AI Advisor Host" : "嵌入式 AI 顾问宿主工作台"}
          </span>
          <Badge variant="outline" className="font-mono text-xs">
            {currentRoute}
          </Badge>
          {isDirty ? (
            <Badge variant="secondary" className="text-xs">
              {en ? "Unsaved draft" : "未保存草稿"}
            </Badge>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <AdvisorTriggerButton />
        </div>
      </div>

      <PendingNavigationBanner />
      <CanvasUndoBanner />

      <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
          <div className="text-sm font-medium">
            {en ? "Protected Business Form" : "受保护业务表单"}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="advisor-demo-title">
              {en ? "Channel Title" : "渠道标题"}
            </Label>
            <Input
              id="advisor-demo-title"
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleSimulateAiEdit}
            >
              {en ? "Simulate AI Edit + Undo" : "模拟 AI 修改并触发撤销横幅"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!isDirty}
              onClick={() => setSavedTitle(titleDraft)}
            >
              {en ? "Save Draft" : "保存草稿"}
            </Button>
          </div>
          <div className="pt-1">
            <AdvisorDiagnoseButton
              prompt={
                en
                  ? "Diagnose the current channel settings configuration"
                  : "帮我诊断当前渠道配置并给出优化建议"
              }
              label={en ? "Diagnose with AI Advisor" : "一键呼唤 AI 诊断"}
            />
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
          <div className="text-sm font-medium">
            {en ? "Dynamic RBAC Navigation Guard" : "动态导航守卫演练"}
          </div>
          <p className="text-xs text-muted-foreground">
            {en
              ? "Click to simulate an AI navigation request. Unsaved edits block cross-page jumps; /admin is always rejected."
              : "点击模拟 AI 发起页面跳转：表单未保存时自动触发脏表单横幅拦截，/admin 路径永久拒绝。"}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => handleAiNavigate("/workspace/orders")}
            >
              {en ? "AI → /workspace/orders" : "AI 跳转 → 订单审批"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => handleAiNavigate("/workspace/overview")}
            >
              {en ? "AI → /workspace/overview" : "AI 跳转 → 工作台总览"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => handleAiNavigate("/admin/tenants")}
            >
              {en ? "AI → /admin (Blocked)" : "AI 跳转 → /admin（越权拦截）"}
            </Button>
          </div>
          {navLog ? (
            <div className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
              {navLog}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/**
 * 嵌入式三态悬浮 AI 顾问（`RootAdvisorHost` + `WorkspaceAdvisorSync`）本地模拟演示。
 * 使用内存模拟 `AgentsClient`，无需真实凭据即可体验三态悬浮/停靠、脏表单跳转守卫与单步撤销横幅。
 */
export function AgentAdvisorDemo({
  locale = AgentLocale.Zh,
}: {
  locale?: AgentLocale;
}) {
  const client = useMemo(() => createDemoClient(), []);
  const en = locale === AgentLocale.En;

  return (
    <RootAdvisorHost
      appKey="docs-advisor-demo"
      title={en ? "AI Advisor" : "智能体 AI 顾问"}
      client={client}
      locale={locale}
      systemBootstrap={{
        enabled: true,
        visible: true,
        configured: true,
      }}
    >
      <WorkspaceAdvisorSync
        productKey="demo"
        tenantId="demo-tenant"
        userId="demo-user"
      />
      <AdvisorDemoWorkspace locale={locale} />
    </RootAdvisorHost>
  );
}
