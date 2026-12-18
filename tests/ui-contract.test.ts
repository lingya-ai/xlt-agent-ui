import { describe, expect, it } from "vitest";
import {
  buildUiToolDescription,
  evaluateNavigationGuard,
  UI_TOOL_ERROR_CODES,
} from "../packages/registry/src/openapi/client-tools/ui-contract";

describe("ui-contract (L1 契约规范与导航守卫纯函数)", () => {
  it("同页同模式返回 noop_same_route，即使存在未保存修改也不拦截", () => {
    const res = evaluateNavigationGuard({
      currentRoute: "/t/default/requirements/84/edit/",
      targetRoute: "/t/default/requirements/84/edit",
      currentMode: "detailed",
      targetMode: "detailed",
      dirtyForms: ["requirement_edit"],
      dirtyFieldNames: ["workAddresses.12.urgency"],
    });
    expect(res.decision).toBe("noop_same_route");
  });

  it("跨页或跨模式且无未保存改动返回 allow_navigate", () => {
    const res = evaluateNavigationGuard({
      currentRoute: "/t/default/requirements/84/edit",
      targetRoute: "/t/default/matching",
      dirtyForms: [],
      dirtyFieldNames: [],
    });
    expect(res.decision).toBe("allow_navigate");
  });

  it("跨页或跨模式且存在未保存改动返回 blocked_dirty_form 与标准错误码", () => {
    const crossRoute = evaluateNavigationGuard({
      currentRoute: "/t/default/requirements/84/edit",
      targetRoute: "/t/default/matching",
      dirtyForms: ["requirement_edit"],
      dirtyFieldNames: ["salaryMin"],
    });
    expect(crossRoute.decision).toBe("blocked_dirty_form");
    if (crossRoute.decision === "blocked_dirty_form") {
      expect(crossRoute.code).toBe(UI_TOOL_ERROR_CODES.DIRTY_FORM_ACTIVE);
      expect(crossRoute.dirtyFieldNames).toEqual(["salaryMin"]);
    }

    const crossMode = evaluateNavigationGuard({
      currentRoute: "/t/default/requirements/new",
      targetRoute: "/t/default/requirements/new",
      currentMode: "detailed",
      targetMode: "quick",
      hasUnsavedChanges: true,
    });
    expect(crossMode.decision).toBe("blocked_dirty_form");
  });

  it("buildUiToolDescription 包含四要素契约（职责 / 合并语义 / 脏表单边界 / 纠偏闭环）", () => {
    const desc = buildUiToolDescription({
      targetName: "差旅报销单",
      supportsCollectionOps: true,
      collectionFieldNames: ["items"],
      supportsMergeMode: true,
    });
    expect(desc).toContain("[职责]");
    expect(desc).toContain("[合并语义]");
    expect(desc).toContain("collectionOps");
    expect(desc).toContain("mergeMode");
    expect(desc).toContain("[脏表单边界]");
    expect(desc).toContain("hasUnsavedChanges");
    expect(desc).toContain("[纠偏闭环]");
  });
});
