import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { ReactNode } from "react";
import {
  ClientToolProvider,
  ClientToolRegistry,
  useAgentFormBridge,
} from "../packages/registry/src/openapi/client-tools";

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
});
