import { describe, expect, it } from "vitest";
import {
  applyMergePatch,
  deepEqual,
  diffStateChanges,
  flattenDirtyFields,
  guardPayloadBudget,
  measureUtf8Bytes,
  omitExcludedFields,
  projectStateForContext,
  validateFieldPermissions,
} from "../packages/registry/src/openapi/client-tools/state-patch";
import { UI_TOOL_ERROR_CODES } from "../packages/registry/src/openapi/client-tools/ui-contract";

describe("state-patch (L1 纯函数原语)", () => {
  it("支持 merge 模式部分合并与 unsetFields，保留未提及字段", () => {
    const state = {
      title: "初始草稿",
      amount: 100,
      city: "上海",
      meta: { note: "原备注", tag: "差旅" },
    };
    const res = applyMergePatch(state, {
      fields: { amount: 1680, meta: { note: "新备注" } },
      unsetFields: ["city"],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.nextState).toEqual({
      title: "初始草稿",
      amount: 1680,
      meta: { note: "新备注", tag: "差旅" },
    });
    expect("city" in res.nextState).toBe(false);
    expect(res.appliedPaths.sort()).toEqual(["amount", "city", "meta.note"]);
    // 不可变性校验
    expect(state.amount).toBe(100);
    expect(state.city).toBe("上海");
  });

  it("支持 replace 模式以 initialState 打底，同时保留 readOnlyFields 与 excludeFields", () => {
    const state = {
      title: "旧标题",
      amount: 500,
      city: "上海",
      approver: "王经理",
      secretToken: "tok-123",
    };
    const res = applyMergePatch(state, {
      mergeMode: "replace",
      initialState: { title: "", amount: 0, city: "" },
      fields: { city: "北京" },
      readOnlyFields: ["approver"],
      excludeFields: ["secretToken"],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.nextState).toEqual({
      title: "",
      amount: 0,
      city: "北京",
      approver: "王经理",
      secretToken: "tok-123",
    });
  });

  it("拦截 readOnlyFields、excludeFields、allowedFields 与原型链污染", () => {
    const p1 = validateFieldPermissions(["items.0.approver"], {
      readOnlyFields: ["items.*.approver"],
    });
    expect(p1.ok).toBe(false);
    if (!p1.ok) {
      expect(p1.code).toBe(UI_TOOL_ERROR_CODES.FORBIDDEN_FIELD);
    }

    const p2 = validateFieldPermissions(["__proto__.polluted"], {});
    expect(p2.ok).toBe(false);

    const p3 = validateFieldPermissions(["city"], { allowedFields: ["title", "amount"] });
    expect(p3.ok).toBe(false);
  });

  it("递归脱敏嵌套对象与数组元素中的敏感字段", () => {
    const sanitized = omitExcludedFields(
      {
        title: "报销单",
        bankAccount: "6222-0000",
        items: [
          { id: "1", label: "酒店", secretNote: "internal" },
          { id: "2", label: "机票", secretNote: "hidden" },
        ],
      },
      ["bankAccount", "items.*.secretNote"],
    );
    expect(sanitized).toEqual({
      title: "报销单",
      items: [
        { id: "1", label: "酒店" },
        { id: "2", label: "机票" },
      ],
    });
  });

  it("大集合超过 maxInlineItems 自动执行摘要投影，并叠加 28 KiB UTF-8 字节预算兜底", () => {
    const stores = Array.from({ length: 46 }, (_, i) => ({
      id: `s-${i + 1}`,
      label: `门店-${i + 1}`,
      urgency: "NORMAL",
      detail: `详细地址 ${i + 1}`,
      secret: "do-not-leak",
    }));
    const projected = projectStateForContext(
      { title: "香奈儿需求", workAddresses: stores },
      {
        workAddresses: {
          keyField: "id",
          labelFields: ["label"],
          summaryFields: ["urgency"],
          maxInlineItems: 20,
        },
      },
      ["workAddresses.*.secret"],
    );
    const projStores = projected.workAddresses as {
      __projected: boolean;
      totalCount: number;
      shownCount: number;
      truncated: boolean;
      items: Array<Record<string, unknown>>;
    };
    expect(projStores.__projected).toBe(true);
    expect(projStores.totalCount).toBe(46);
    expect(projStores.shownCount).toBe(20);
    expect(projStores.truncated).toBe(true);
    expect(projStores.items).toHaveLength(20);
    expect(projStores.items[0]).toEqual({ index: 0, id: "s-1", label: "门店-1", urgency: "NORMAL" });

    // 单条超长富文本（40 KiB）应被字节守卫压到 <= 28 KiB
    const hugePayload = {
      items: Array.from({ length: 15 }, (_, i) => ({
        id: `n-${i}`,
        notes: "超长中文备注".repeat(400),
      })),
    };
    expect(measureUtf8Bytes(hugePayload)).toBeGreaterThan(28 * 1024);
    const guarded = guardPayloadBudget(hugePayload, 28 * 1024);
    expect(guarded.truncated).toBe(true);
    expect(guarded.budgetExceeded).toBe(true);
    expect(measureUtf8Bytes(guarded)).toBeLessThanOrEqual(28 * 1024);
  });

  it("deepEqual 兼容 Date 与 NaN；flattenDirtyFields 递归展平嵌套路径；diffStateChanges 精确到 keyField+prop 且支持引用短路", () => {
    expect(deepEqual(new Date("2026-12-01T00:00:00Z"), new Date("2026-12-01T00:00:00Z"))).toBe(true);
    expect(deepEqual(new Date("2026-12-01T00:00:00Z"), new Date("2026-12-02T00:00:00Z"))).toBe(false);
    expect(deepEqual(NaN, NaN)).toBe(true);

    expect(
      flattenDirtyFields({
        title: true,
        company: { name: true },
        workAddresses: [undefined, { urgency: true }],
      }),
    ).toEqual(["title", "company.name", "workAddresses.1.urgency"]);

    const unchangedStore = { id: "s-1", label: "上海静安", urgency: "NORMAL" };
    const prev = {
      title: "旧标题",
      workAddresses: [unchangedStore, { id: "s-2", label: "合肥银泰", urgency: "NORMAL" }],
    };
    const next = {
      title: "旧标题",
      workAddresses: [unchangedStore, { id: "s-2", label: "合肥银泰", urgency: "URGENT" }],
    };
    const changes = diffStateChanges(prev, next, {
      workAddresses: { keyField: "id", labelFields: ["label"] },
    });
    expect(changes).toEqual(["workAddresses::s-2::urgency"]);
  });
});
