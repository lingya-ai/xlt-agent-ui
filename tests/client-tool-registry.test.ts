import { describe, expect, it } from "vitest";
import { ClientToolRegistry } from "../packages/registry/src/openapi/client-tools/client-tool-registry";

describe("ClientToolRegistry", () => {
  it("校验工具名正则并支持 StrictMode 双挂载安全注销", () => {
    const registry = new ClientToolRegistry();
    expect(() =>
      registry.registerTool({
        name: "123invalid",
        description: "非法名称",
        inputSchema: { type: "object" },
        handler: () => ({ status: "SUCCESS" }),
      }),
    ).toThrow(/非法的客户端工具名/);

    const unregisterFirst = registry.registerTool({
      name: "form_patch",
      description: "第一次挂载",
      inputSchema: { type: "object" },
      handler: () => ({ status: "SUCCESS" }),
    });
    const unregisterSecond = registry.registerTool({
      name: "form_patch",
      description: "第二次挂载",
      inputSchema: { type: "object" },
      handler: () => ({ status: "SUCCESS" }),
    });

    // 旧挂载卸载不能误删新挂载
    unregisterFirst();
    expect(registry.getTool("form_patch")?.description).toBe("第二次挂载");

    unregisterSecond();
    expect(registry.getTool("form_patch")).toBeUndefined();
  });

  it("计划模式下自动过滤写类工具仅保留只读工具，目标模式下完全不携带工具", () => {
    const registry = new ClientToolRegistry();
    registry.registerTool({
      name: "form_patch",
      description: "修改表单",
      inputSchema: { type: "object" },
      readOnly: false,
      handler: () => ({ status: "SUCCESS" }),
    });
    registry.registerTool({
      name: "form_get_state",
      description: "读取表单",
      inputSchema: { type: "object" },
      readOnly: true,
      handler: () => ({ status: "SUCCESS" }),
    });
    registry.registerContext({
      id: "form:expense",
      getContext: () => ({
        type: "form",
        revision: "rev-1",
        summary: "报销单",
        state: { amount: 100 },
      }),
    });

    const normal = registry.resolveInteraction({ planMode: false, goalMode: false });
    expect(normal.clientTools?.map((t) => t.name).sort()).toEqual(["form_get_state", "form_patch"]);
    expect(normal.clientContext?.revision).toBe("rev-1");

    const plan = registry.resolveInteraction({ planMode: true, goalMode: false });
    expect(plan.clientTools?.map((t) => t.name)).toEqual(["form_get_state"]);

    const goal = registry.resolveInteraction({ planMode: false, goalMode: true });
    expect(goal.clientTools).toBeUndefined();
    expect(goal.clientContext).toBeUndefined();
  });

  it("上下文快照规范化强制满足 SDK 1.2.0 长度、正则与非空 state 约束", () => {
    const registry = new ClientToolRegistry();
    registry.registerContext({
      id: "very-long-context-identifier-segment-alpha",
      getContext: () => ({
        type: "123 invalid type",
        revision: "r".repeat(80),
        summary: "摘".repeat(1200),
        state: undefined as unknown as Record<string, unknown>,
      }),
    });
    const single = registry.resolveContext();
    expect(single?.type).toBe("host");
    expect(single?.revision?.length).toBe(64);
    expect(single?.summary?.length).toBe(1000);
    expect(single?.state).toEqual({});

    registry.registerContext({
      id: "very-long-context-identifier-segment-beta",
      getContext: () => ({
        type: "form",
        revision: "rev-beta-2",
        summary: "二号表单",
        state: { ok: true },
      }),
    });
    const composite = registry.resolveContext();
    expect(composite?.type).toBe("composite");
    expect((composite?.revision ?? "").length).toBeLessThanOrEqual(64);
    expect((composite?.summary ?? "").length).toBeLessThanOrEqual(1000);
    expect(composite?.state).toBeTruthy();
  });

  it("支持 authorize 最小暴露过滤（含异常 fail-closed）与上下文 28 KiB 预算守卫", () => {
    const registry = new ClientToolRegistry();
    let canWrite = true;
    registry.registerTool({
      name: "ui_safe_read",
      description: "只读工具",
      inputSchema: { type: "object" },
      readOnly: true,
      authorize: () => ({ allowed: true }),
      handler: () => ({ status: "SUCCESS" }),
    });
    registry.registerTool({
      name: "ui_guarded_write",
      description: "受权写工具",
      inputSchema: { type: "object" },
      readOnly: false,
      authorize: () => canWrite,
      handler: () => ({ status: "SUCCESS" }),
    });
    registry.registerTool({
      name: "ui_broken_auth",
      description: "鉴权抛错工具",
      inputSchema: { type: "object" },
      authorize: () => {
        throw new Error("auth failed");
      },
      handler: () => ({ status: "SUCCESS" }),
    });

    expect(registry.listToolDefinitions().map((t) => t.name).sort()).toEqual([
      "ui_guarded_write",
      "ui_safe_read",
    ]);

    canWrite = false;
    expect(registry.listToolDefinitions().map((t) => t.name)).toEqual(["ui_safe_read"]);

    registry.registerContext({
      id: "oversized",
      getContext: () => ({
        type: "page",
        revision: "rev-1",
        state: { hugeText: "x".repeat(40 * 1024) },
      }),
    });
    const ctx = registry.resolveContext();
    expect(ctx?.state).toHaveProperty("truncated", true);
    expect(ctx?.state).toHaveProperty("budgetExceeded", true);
  });
});
