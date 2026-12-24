// @vitest-environment jsdom
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AdvisorBridgeProvider,
  evaluateRegisteredAdvisorNavigation,
  mergeRegisteredAdvisorNavigationRoutes,
  resolveRegisteredAdvisorRouteSummary,
  useAdvisorBridge,
  useRegisterAdvisorNavigation,
  type AdvisorNavigationRoute,
} from "../packages/registry/src/openapi/advisor";

vi.stubGlobal("React", React);

afterEach(() => {
  cleanup();
});

describe("advisor-navigation 动态注册与护栏原语", () => {
  it("合并多导航源时自动过滤 /admin 与外部地址，并按最长前缀精确匹配子路由", () => {
    const merged = mergeRegisteredAdvisorNavigationRoutes([
      [
        { path: "/tenant/workspace", label: "租户应用中心", exactOnly: true },
        { path: "/admin/advisors", label: "非法后台路由" },
        { path: "https://evil.example.com", label: "外部地址" },
      ],
      [
        {
          path: "/tenant/workspace/manage/ocr-configs/",
          label: "OCR 配置",
          group: "租户配置",
        },
        {
          path: "/tenant/workspace/manage/model-provider-keys",
          label: "租户共享模型",
          group: "租户配置",
        },
      ],
    ]);

    expect(merged.map((r) => r.path)).toEqual([
      "/tenant/workspace",
      "/tenant/workspace/manage/ocr-configs",
      "/tenant/workspace/manage/model-provider-keys",
    ]);

    const unwhitelisted = evaluateRegisteredAdvisorNavigation({
      targetPath: "/tenant/workspace/manage/unknown",
      routes: merged,
    });
    expect(unwhitelisted).toMatchObject({
      allowed: false,
      reasonCode: "route_not_allowed",
    });

    const allowedOcr = evaluateRegisteredAdvisorNavigation({
      targetPath: "/tenant/workspace/manage/ocr-configs?locale=zh",
      routes: merged,
    });
    expect(allowedOcr).toEqual({
      allowed: true,
      normalizedPath: "/tenant/workspace/manage/ocr-configs",
      label: "OCR 配置",
      group: "租户配置",
    });

    const adminBlocked = evaluateRegisteredAdvisorNavigation({
      targetPath: "/admin/advisors",
      routes: merged,
    });
    expect(adminBlocked).toMatchObject({
      allowed: false,
      reasonCode: "forbidden_admin_route",
    });

    expect(
      resolveRegisteredAdvisorRouteSummary({
        pathname: "/tenant/workspace/manage/ocr-configs",
        routes: merged,
        fallbackShortLabel: "租户工作台",
        summaryPrefix: "租户工作台",
      }),
    ).toEqual({
      route: "/tenant/workspace/manage/ocr-configs",
      shortLabel: "OCR 配置",
      summary: "租户工作台 · OCR 配置",
    });
  });

  it("支持扩展自定义 forbiddenPrefixes 与产品级边界守卫", () => {
    const merged = mergeRegisteredAdvisorNavigationRoutes(
      [
        [
          { path: "/internal/audit", label: "内部审计" },
          { path: "/orders", label: "订单中心" },
        ],
      ],
      { forbiddenPrefixes: ["/admin", "/internal"] },
    );
    expect(merged.map((r) => r.path)).toEqual(["/orders"]);

    const blockedInternal = evaluateRegisteredAdvisorNavigation({
      targetPath: "/internal/audit",
      routes: [{ path: "/internal/audit", label: "内部审计" }],
      forbiddenPrefixes: ["/admin", "/internal"],
    });
    expect(blockedInternal).toMatchObject({
      allowed: false,
      reasonCode: "forbidden_admin_route",
    });

    const crossSpace = evaluateRegisteredAdvisorNavigation({
      targetPath: "/spaces/2/dashboard/mcp",
      routes: [{ path: "/spaces/1/dashboard/mcp", label: "MCP 工具集" }],
      boundaryGuard: (path) =>
        path.startsWith("/spaces/2/")
          ? {
              allowed: false,
              reasonCode: "cross_space_forbidden",
              message: "禁止越权切换至其他协作空间",
            }
          : { allowed: true },
    });
    expect(crossSpace).toEqual({
      allowed: false,
      reasonCode: "cross_space_forbidden",
      message: "禁止越权切换至其他协作空间",
    });
  });

  it("useRegisterAdvisorNavigation 挂载自动上报、多源合并、卸载自动清理", () => {
    let observedRoutes: readonly AdvisorNavigationRoute[] = [];

    function Observer() {
      const bridge = useAdvisorBridge();
      observedRoutes = bridge.navigationRoutes;
      return null;
    }

    function Sidebar() {
      useRegisterAdvisorNavigation("sidebar", [
        { path: "/", label: "首页", exactOnly: true },
        { path: "/downloads", label: "客户端下载" },
      ]);
      return null;
    }

    function DetailTabs({ show }: { show: boolean }) {
      useRegisterAdvisorNavigation(
        "detail-tabs",
        [
          { path: "/datasources/1/schema", label: "Schema" },
          { path: "/datasources/1/mcp", label: "MCP" },
        ],
        show,
      );
      return null;
    }

    const { rerender } = render(
      <AdvisorBridgeProvider advisorActive>
        <Sidebar />
        <DetailTabs show />
        <Observer />
      </AdvisorBridgeProvider>,
    );

    expect(observedRoutes.map((r) => r.path)).toEqual([
      "/",
      "/downloads",
      "/datasources/1/schema",
      "/datasources/1/mcp",
    ]);

    rerender(
      <AdvisorBridgeProvider advisorActive>
        <Sidebar />
        <DetailTabs show={false} />
        <Observer />
      </AdvisorBridgeProvider>,
    );

    expect(observedRoutes.map((r) => r.path)).toEqual(["/", "/downloads"]);
  });
});
