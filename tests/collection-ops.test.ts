import { describe, expect, it } from "vitest";
import {
  applyCollectionOps,
  assertExclusiveCollectionInput,
  createCollectionOpsSchema,
  queryCollectionItems,
} from "../packages/registry/src/openapi/client-tools/collection-ops";
import { UI_TOOL_ERROR_CODES } from "../packages/registry/src/openapi/client-tools/ui-contract";

describe("collection-ops (L1 语义化集合增量原语)", () => {
  const baseStores = [
    { id: "s-1", label: "上海静安寺店", urgency: "NORMAL", secret: "x" },
    { id: "s-2", label: "上海陆家嘴店", urgency: "NORMAL", secret: "y" },
    { id: "s-3", label: "合肥银泰中心店", urgency: "NORMAL", secret: "z" },
  ];

  it("支持按 matchLabel 精确优先 / 唯一子串定位 update，并保留其他条目与字段", () => {
    const res = applyCollectionOps(
      baseStores,
      [{ op: "update", matchLabel: "合肥银泰", patch: { urgency: "URGENT" } }],
      { fieldName: "workAddresses", keyField: "id", labelFields: ["label"] },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.nextList[2]).toEqual({
      id: "s-3",
      label: "合肥银泰中心店",
      urgency: "URGENT",
      secret: "z",
    });
    expect(res.nextList[0]?.urgency).toBe("NORMAL");
    // 原数组不可变
    expect(baseStores[2]?.urgency).toBe("NORMAL");
  });

  it("update 多命中时返回 AMBIGUOUS_MATCH、截断候选 <= 10 且脱敏敏感字段", () => {
    const manyShanghai = Array.from({ length: 15 }, (_, i) => ({
      id: `sh-${i + 1}`,
      label: `上海门店-${i + 1}`,
      urgency: "NORMAL",
      secret: "top-secret",
    }));
    const res = applyCollectionOps(
      manyShanghai,
      [{ op: "update", matchLabel: "上海", patch: { urgency: "URGENT" } }],
      {
        fieldName: "workAddresses",
        keyField: "id",
        labelFields: ["label"],
        summaryFields: ["urgency"],
        excludeFields: ["workAddresses.*.secret"],
      },
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.code).toBe(UI_TOOL_ERROR_CODES.AMBIGUOUS_MATCH);
    expect(res.error.ambiguousCandidates).toHaveLength(10);
    expect(res.error.ambiguousCandidates?.[0]?.summary.secret).toBeUndefined();
    expect(res.error.ambiguousCandidates?.[0]?.key).toBe("sh-1");
  });

  it("remove 默认禁止子串模糊删除，必须精确匹配或传 key/index（除非 allowFuzzyRemove=true）", () => {
    const blocked = applyCollectionOps(
      baseStores,
      [{ op: "remove", matchLabel: "合肥银泰" }],
      { fieldName: "workAddresses", keyField: "id", labelFields: ["label"] },
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe(UI_TOOL_ERROR_CODES.NOT_FOUND);
      expect(blocked.error.ambiguousCandidates?.[0]?.label).toBe("合肥银泰中心店");
    }

    const exactOk = applyCollectionOps(
      baseStores,
      [{ op: "remove", matchLabel: "合肥银泰中心店" }],
      { fieldName: "workAddresses", keyField: "id", labelFields: ["label"] },
    );
    expect(exactOk.ok).toBe(true);
    if (exactOk.ok) {
      expect(exactOk.nextList).toHaveLength(2);
    }

    const fuzzyAllowed = applyCollectionOps(
      baseStores,
      [{ op: "remove", matchLabel: "合肥银泰" }],
      { fieldName: "workAddresses", keyField: "id", labelFields: ["label"], allowFuzzyRemove: true },
    );
    expect(fuzzyAllowed.ok).toBe(true);
    if (fuzzyAllowed.ok) {
      expect(fuzzyAllowed.nextList).toHaveLength(2);
    }
  });

  it("支持 add / upsert / 原子回滚、互斥校验、Schema 生成与大集合内存检索", () => {
    const res = applyCollectionOps(
      baseStores,
      [
        { op: "add", item: { id: "s-4", label: "北京国贸店", urgency: "NORMAL", secret: "w" } },
        { op: "upsert", matchKey: "s-4", item: { urgency: "URGENT" } },
        { op: "upsert", matchKey: "s-5", item: { label: "深圳万象城店", urgency: "HIGH", secret: "q" } },
      ],
      { fieldName: "workAddresses", keyField: "id", labelFields: ["label"] },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.nextList).toHaveLength(5);
    expect(res.nextList[3]?.urgency).toBe("URGENT");
    expect(res.nextList[4]?.id).toBe("s-5");

    // 任一步失败原子回滚
    const rollback = applyCollectionOps(
      baseStores,
      [
        { op: "update", matchKey: "s-1", patch: { urgency: "URGENT" } },
        { op: "update", matchKey: "not-exist", patch: { urgency: "URGENT" } },
      ],
      { fieldName: "workAddresses", keyField: "id" },
    );
    expect(rollback.ok).toBe(false);
    expect(rollback.nextList[0]?.urgency).toBe("NORMAL");

    // 互斥校验
    const excl = assertExclusiveCollectionInput(baseStores, [{ op: "remove", index: 0 }], "workAddresses");
    expect(excl.ok).toBe(false);
    if (!excl.ok) expect(excl.code).toBe(UI_TOOL_ERROR_CODES.EXCLUSIVE_PARAMS);

    // Schema 生成
    const schema = createCollectionOpsSchema({ fieldName: "workAddresses", keyField: "id", labelFields: ["label"] });
    expect(schema.type).toBe("array");

    // 内存态分页搜索（limit 硬上限 50，自动脱敏）
    const queried = queryCollectionItems(
      baseStores,
      { fieldName: "workAddresses", keyField: "id", labelFields: ["label"] },
      { search: "上海", limit: 999, excludeFields: ["workAddresses.*.secret"] },
    );
    expect(queried.limit).toBe(50);
    expect(queried.matchedCount).toBe(2);
    expect(queried.items[0]?.item.secret).toBeUndefined();
  });
});
