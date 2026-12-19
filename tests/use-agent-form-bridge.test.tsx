import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { ReactNode } from "react";
import {
  CLIENT_TOOL_NAME_REGEX,
  ClientToolProvider,
  ClientToolRegistry,
  measureUtf8Bytes,
  useAgentFormBridge,
} from "../packages/registry/src/openapi/client-tools";

/** 与后端 ClientToolNaming.computeDepth 完全对齐：计算 JSON 容器（Object/Array）嵌套深度，基本类型叶子不计层。 */
function computeJsonContainerDepth(node: unknown, currentDepth = 1): number {
  if (node === null || typeof node !== "object") return currentDepth;
  let maxDepth = currentDepth;
  const children = Array.isArray(node) ? node : Object.values(node as Record<string, unknown>);
  for (const child of children) {
    if (child !== null && typeof child === "object") {
      const childDepth = computeJsonContainerDepth(child, currentDepth + 1);
      if (childDepth > maxDepth) maxDepth = childDepth;
    }
  }
  return maxDepth;
}

const expenseItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  amount: z.number().nonnegative(),
  urgent: z.boolean().optional(),
});

const expenseSchema = z.object({
  title: z.string().min(1, "标题不能为空"),
  amount: z.number().positive("金额必须大于 0"),
  city: z.string().optional(),
  approver: z.string(),
  password: z.string().optional(),
  items: z.array(expenseItemSchema).optional(),
});

type ExpenseForm = z.infer<typeof expenseSchema>;

describe("useAgentFormBridge (L3 RHF 薄适配器)", () => {
  it("默认注册 ui_form_* 工具，支持 Merge Patch + collectionOps 单次原子修改、脱敏、Zod 纠偏与单步无损撤销", async () => {
    const registry = new ClientToolRegistry();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ClientToolProvider registry={registry}>{children}</ClientToolProvider>
    );

    const { result } = renderHook(
      () => {
        const form = useForm<ExpenseForm>({
          defaultValues: {
            title: "初始草稿",
            amount: 100,
            city: "杭州",
            approver: "王经理",
            password: "super-secret-password",
            items: [
              { id: "i-1", label: "上海住宿", amount: 600, urgent: false },
              { id: "i-2", label: "高铁票", amount: 300, urgent: false },
            ],
          },
        });
        const bridge = useAgentFormBridge({
          form,
          formName: "expense",
          zodSchema: expenseSchema,
          excludeFields: ["password"],
          readOnlyFields: ["approver"],
          collectionFields: {
            items: { keyField: "id", labelFields: ["label"], summaryFields: ["amount", "urgent"] },
          },
        });
        return { form, bridge };
      },
      { wrapper },
    );

    // 1. 默认注册 ui_form_get_state 与 ui_form_patch_fields，且上下文脱敏
    const ctx = registry.resolveContext();
    expect(ctx?.type).toBe("form");
    expect(ctx?.revision).toBe("rev-1");
    expect((ctx?.state as { values: Record<string, unknown> }).values.password).toBeUndefined();
    expect((ctx?.state as { values: Record<string, unknown> }).values.title).toBe("初始草稿");

    const patchTool = registry.getTool("ui_form_patch_fields")!;
    const getTool = registry.getTool("ui_form_get_state")!;
    expect(patchTool).toBeDefined();
    expect(getTool).toBeDefined();

    // 2. 禁止修改只读字段和黑名单字段
    const forbidden = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          fields: { approver: "自己" },
        },
        { callId: "c-ro", toolCallId: "tc-ro", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(forbidden.status).toBe("ERROR");
    expect(forbidden.errorMessage).toContain("approver");

    // 3. Zod 校验失败：返回 validationErrors 且不污染原表单值
    const invalid = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          fields: { amount: -50 },
        },
        { callId: "c-invalid", toolCallId: "tc-invalid", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(invalid.status).toBe("ERROR");
    expect(invalid.output?.validationErrors).toEqual([{ path: "amount", message: "金额必须大于 0" }]);
    expect(result.current.form.getValues("amount")).toBe(100);

    // 4. 单次原子调用同时改标量（fields）+ 单条集合项（collectionOps）
    const success = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          reason: "更新报销总额并将上海住宿标为加急",
          fields: { title: "上海差旅报销", amount: 1680 },
          collectionOps: {
            items: [{ op: "update", matchLabel: "上海住宿", patch: { urgent: true, amount: 900 } }],
          },
        },
        { callId: "c-ok", toolCallId: "tc-ok", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(success.status).toBe("SUCCESS");
    expect(result.current.form.getValues("title")).toBe("上海差旅报销");
    expect(result.current.form.getValues("amount")).toBe(1680);
    expect(result.current.form.getValues("items")?.[0]?.urgent).toBe(true);
    expect(result.current.form.getValues("items")?.[0]?.amount).toBe(900);
    expect(result.current.bridge.revision).toBe("rev-2");
    expect(result.current.bridge.canUndo).toBe(true);

    // 5. 用户在 AI 写入后手动改了 city="北京" 和 amount=1800 -> 单步无损撤销保留用户手改！
    act(() => {
      result.current.form.setValue("city", "北京", { shouldDirty: true });
      result.current.form.setValue("amount", 1800, { shouldDirty: true });
    });

    let undoResult!: ReturnType<typeof result.current.bridge.undoLastAiPatch>;
    act(() => {
      undoResult = result.current.bridge.undoLastAiPatch();
    });
    expect(undoResult.undone).toBe(true);
    expect(undoResult.skippedUserEditedFields).toEqual(["amount"]);
    expect(result.current.form.getValues("title")).toBe("初始草稿");
    expect(result.current.form.getValues("items")?.[0]?.urgent).toBe(false);
    expect(result.current.form.getValues("items")?.[0]?.amount).toBe(600);
    // 用户手改字段完整保留（不整表 form.reset）
    expect(result.current.form.getValues("city")).toBe("北京");
    expect(result.current.form.getValues("amount")).toBe(1800);
    expect(result.current.bridge.canUndo).toBe(false);
  });

  it("显式传 toolPrefix='form' 向后兼容 0.4.0 工具名与 RFC 6902 ops 入参，并支持乐观并发冲突保护", async () => {
    const registry = new ClientToolRegistry();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ClientToolProvider registry={registry}>{children}</ClientToolProvider>
    );

    const { result } = renderHook(
      () => {
        const form = useForm<ExpenseForm>({
          defaultValues: { title: "草稿", amount: 100, approver: "王经理" },
        });
        const bridge = useAgentFormBridge({ form, formName: "expense", toolPrefix: "form" });
        return { form, bridge };
      },
      { wrapper },
    );

    const patchTool = registry.getTool("form_patch_fields")!;
    expect(patchTool).toBeDefined();

    // 兼容 RFC 6902 ops 写入
    const legacyOk = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          ops: [{ op: "replace", path: "/title", value: "兼容标题" }],
        },
        { callId: "c-legacy", toolCallId: "tc-legacy", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(legacyOk.status).toBe("SUCCESS");
    expect(result.current.form.getValues("title")).toBe("兼容标题");

    // 模拟用户在 rev-2 之后手动修改了 amount -> 触发 watch 递增为 rev-3
    act(() => {
      result.current.form.setValue("amount", 999, { shouldDirty: true });
    });
    expect(result.current.bridge.revision).toBe("rev-3");

    // AI 仍携带旧 baseRevision=rev-2 试图改写 amount，应被拒绝并附带最新上下文
    const conflict = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-2",
          ops: [{ op: "replace", path: "/amount", value: 300 }],
        },
        { callId: "c-conflict", toolCallId: "tc-conflict", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(conflict.status).toBe("ERROR");
    expect(conflict.output?.conflictFields).toEqual(["amount"]);
    expect(conflict.updatedContext?.revision).toBe("rev-3");
    expect(result.current.form.getValues("amount")).toBe(999);
  });

  it("confirmBeforeApply 保持向后兼容签名，返回 false 时提交 REJECTED 且不修改表单", async () => {
    const registry = new ClientToolRegistry();
    const confirmBeforeApply = vi.fn().mockResolvedValue(false);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ClientToolProvider registry={registry}>{children}</ClientToolProvider>
    );

    const { result } = renderHook(
      () => {
        const form = useForm<ExpenseForm>({
          defaultValues: { title: "草稿", amount: 100, approver: "王经理" },
        });
        const bridge = useAgentFormBridge({ form, formName: "expense", confirmBeforeApply });
        return { form, bridge };
      },
      { wrapper },
    );

    const patchTool = registry.getTool("ui_form_patch_fields")!;
    const rejected = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          fields: { amount: 2000 },
        },
        { callId: "c-rej", toolCallId: "tc-rej", conversationId: "conv-1", messageId: "m-1" },
      ),
    );

    expect(confirmBeforeApply).toHaveBeenCalledTimes(1);
    expect(confirmBeforeApply.mock.calls[0]?.[0]).toMatchObject({
      ops: [],
      fields: { amount: 2000 },
    });
    expect(rejected.status).toBe("REJECTED");
    expect(result.current.form.getValues("amount")).toBe(100);
  });

  it("生成的完整 inputSchema（含 collectionOps、嵌套 itemSchema/enum 与多层 fields）严格满足后端容器深度 <= 24 且体积 <= 16 KiB 契约", () => {
    const registry = new ClientToolRegistry();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ClientToolProvider registry={registry}>{children}</ClientToolProvider>
    );

    renderHook(
      () => {
        const form = useForm<ExpenseForm>({
          defaultValues: {
            title: "上海差旅报销",
            amount: 1680,
            approver: "王经理",
            items: [{ id: "hotel", label: "上海住宿", amount: 680, urgent: false }],
          },
        });
        return useAgentFormBridge({
          form,
          formName: "expense_claim",
          summary: "差旅报销与多门店地址协同表单",
          fieldSchema: {
            properties: {
              title: { type: "string", description: "报销标题" },
              amount: { type: "number", minimum: 0, description: "总金额" },
              travelMeta: {
                type: "object",
                properties: {
                  city: { type: "string", enum: ["上海", "北京", "深圳", "杭州"] },
                  policy: {
                    type: "object",
                    properties: {
                      tier: { type: "string", enum: ["standard", "vip"] },
                    },
                  },
                },
              },
            },
          },
          collectionFields: {
            items: {
              keyField: "id",
              labelFields: ["label"],
              summaryFields: ["amount", "urgent"],
              itemSchema: {
                type: "object",
                required: ["id", "label", "amount"],
                properties: {
                  id: { type: "string" },
                  label: { type: "string" },
                  amount: { type: "number", minimum: 0 },
                  category: { type: "string", enum: ["hotel", "flight", "train", "meal"] },
                  metadata: {
                    type: "object",
                    properties: {
                      tags: { type: "array", items: { type: "string" } },
                    },
                  },
                },
              },
              patchSchema: {
                type: "object",
                properties: {
                  label: { type: "string" },
                  amount: { type: "number", minimum: 0 },
                  urgent: { type: "boolean" },
                  category: { type: "string", enum: ["hotel", "flight", "train", "meal"] },
                },
              },
            },
          },
        });
      },
      { wrapper },
    );

    const interaction = registry.resolveInteraction({ planMode: false, goalMode: false });
    const tools = interaction.clientTools ?? [];
    expect(tools.length).toBe(2);
    expect(tools.length).toBeLessThanOrEqual(20);
    expect(measureUtf8Bytes(tools)).toBeLessThanOrEqual(128 * 1024);

    for (const tool of tools) {
      expect(CLIENT_TOOL_NAME_REGEX.test(tool.name)).toBe(true);
      expect(tool.description.trim().length).toBeGreaterThan(0);
      expect(tool.description.trim().length).toBeLessThanOrEqual(1024);
      expect(tool.inputSchema.type).toBe("object");
      expect(measureUtf8Bytes(tool.inputSchema)).toBeLessThanOrEqual(16 * 1024);
      // 容器深度包含最深层的 itemSchema.properties.metadata.properties.tags.items 等，远低于后端 24 层上限
      const depth = computeJsonContainerDepth(tool.inputSchema, 1);
      expect(depth).toBeLessThanOrEqual(24);
    }

    const patchTool = tools.find((tool) => tool.name === "ui_form_patch_fields")!;
    // 确认该用例确实覆盖了此前 8 层上限会误拒的深层 collectionOps Schema（深度 > 8 且 <= 24）
    expect(computeJsonContainerDepth(patchTool.inputSchema, 1)).toBeGreaterThan(8);
    expect(computeJsonContainerDepth(patchTool.inputSchema, 1)).toBeLessThanOrEqual(24);
    expect(measureUtf8Bytes(interaction.clientContext)).toBeLessThanOrEqual(64 * 1024);
  });

  it("支持 readOnly 与 authorizeWrite 强制读写分离：无写权时不注册 ui_form_patch_fields", () => {
    const registry = new ClientToolRegistry();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ClientToolProvider registry={registry}>{children}</ClientToolProvider>
    );

    renderHook(
      () => {
        const form = useForm<ExpenseForm>({
          defaultValues: { title: "审批单", amount: 100, approver: "王经理" },
        });
        return useAgentFormBridge({
          form,
          formName: "expense_readonly",
          authorizeWrite: () => ({ allowed: false, reason: "仅查看角色" }),
        });
      },
      { wrapper },
    );

    expect(registry.getTool("ui_form_get_state")).toBeDefined();
    expect(registry.getTool("ui_form_patch_fields")).toBeUndefined();
  });
});
