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

const expenseSchema = z.object({
  title: z.string().min(1, "标题不能为空"),
  amount: z.number().positive("金额必须大于 0"),
  approver: z.string(),
  password: z.string().optional(),
});

type ExpenseForm = z.infer<typeof expenseSchema>;

describe("useAgentFormBridge", () => {
  it("支持脱敏上下文、Zod 校验错误纠偏、增量填表、高亮与一键撤销", async () => {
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
            approver: "王经理",
            password: "super-secret-password",
          },
        });
        const bridge = useAgentFormBridge({
          form,
          formName: "expense",
          zodSchema: expenseSchema,
          excludeFields: ["password"],
          readOnlyFields: ["approver"],
        });
        return { form, bridge };
      },
      { wrapper },
    );

    // 1. 上下文脱敏：不包含 password
    const ctx = registry.resolveContext();
    expect(ctx?.type).toBe("form");
    expect(ctx?.revision).toBe("rev-1");
    expect((ctx?.state as { values: Record<string, unknown> }).values.password).toBeUndefined();
    expect((ctx?.state as { values: Record<string, unknown> }).values.title).toBe("初始草稿");

    const patchTool = registry.getTool("form_patch_fields")!;
    expect(patchTool).toBeDefined();

    // 2. 禁止修改只读字段和黑名单字段
    const forbidden = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          ops: [{ op: "replace", path: "/approver", value: "自己" }],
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
          ops: [{ op: "replace", path: "/amount", value: -50 }],
        },
        { callId: "c-invalid", toolCallId: "tc-invalid", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(invalid.status).toBe("ERROR");
    expect(invalid.output?.validationErrors).toEqual([{ path: "amount", message: "金额必须大于 0" }]);
    expect(result.current.form.getValues("amount")).toBe(100);

    // 4. 正常填表：写入表单、递增 revision、高亮字段、支持撤销
    const success = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          reason: "根据用户要求更新报销金额",
          ops: [
            { op: "replace", path: "/title", value: "上海差旅报销" },
            { op: "replace", path: "/amount", value: 1680 },
          ],
        },
        { callId: "c-ok", toolCallId: "tc-ok", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(success.status).toBe("SUCCESS");
    expect(result.current.form.getValues("title")).toBe("上海差旅报销");
    expect(result.current.form.getValues("amount")).toBe(1680);
    expect(result.current.bridge.revision).toBe("rev-2");
    expect(result.current.bridge.aiModifiedFields).toEqual(["title", "amount"]);
    expect(result.current.bridge.canUndo).toBe(true);

    // 5. 一键撤销恢复上一快照
    act(() => {
      result.current.bridge.undoLastAiPatch();
    });
    expect(result.current.form.getValues("title")).toBe("初始草稿");
    expect(result.current.form.getValues("amount")).toBe(100);
    expect(result.current.bridge.canUndo).toBe(false);
  });

  it("用户手动编辑字段后触发乐观并发冲突保护，拒绝陈旧 baseRevision 覆盖", async () => {
    const registry = new ClientToolRegistry();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ClientToolProvider registry={registry}>{children}</ClientToolProvider>
    );

    const { result } = renderHook(
      () => {
        const form = useForm<ExpenseForm>({
          defaultValues: { title: "草稿", amount: 100, approver: "王经理" },
        });
        const bridge = useAgentFormBridge({ form, formName: "expense" });
        return { form, bridge };
      },
      { wrapper },
    );

    // 模拟用户在 rev-1 之后手动修改了 amount -> 触发 watch 递增为 rev-2 并记录 userTouchedAtRev
    act(() => {
      result.current.form.setValue("amount", 999, { shouldDirty: true });
    });
    expect(result.current.bridge.revision).toBe("rev-2");

    // AI 仍携带旧 baseRevision=rev-1 试图改写 amount，应被拒绝并附带最新上下文
    const patchTool = registry.getTool("form_patch_fields")!;
    const conflict = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          ops: [{ op: "replace", path: "/amount", value: 300 }],
        },
        { callId: "c-conflict", toolCallId: "tc-conflict", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(conflict.status).toBe("ERROR");
    expect(conflict.output?.conflictFields).toEqual(["amount"]);
    expect(conflict.updatedContext?.revision).toBe("rev-2");
    expect(result.current.form.getValues("amount")).toBe(999);
  });

  it("confirmBeforeApply 返回 false 时提交 REJECTED 且不修改表单", async () => {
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

    const patchTool = registry.getTool("form_patch_fields")!;
    const rejected = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          ops: [{ op: "replace", path: "/amount", value: 2000 }],
        },
        { callId: "c-rej", toolCallId: "tc-rej", conversationId: "conv-1", messageId: "m-1" },
      ),
    );

    expect(confirmBeforeApply).toHaveBeenCalledTimes(1);
    expect(rejected.status).toBe("REJECTED");
    expect(result.current.form.getValues("amount")).toBe(100);
  });
});
