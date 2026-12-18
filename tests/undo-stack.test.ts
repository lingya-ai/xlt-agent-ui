import { describe, expect, it } from "vitest";
import { applyCollectionOps } from "../packages/registry/src/openapi/client-tools/collection-ops";
import { applyMergePatch } from "../packages/registry/src/openapi/client-tools/state-patch";
import { applyUndoStep, StateUndoStack } from "../packages/registry/src/openapi/client-tools/undo-stack";

describe("undo-stack (L1 值比对驱动的确定性单步无损撤销)", () => {
  it("标量撤销仅回滚未被用户二次手改的字段（含 Date / NaN 比较）", () => {
    const startDate = new Date("2026-12-01T00:00:00Z");
    const nextDate = new Date("2026-12-10T00:00:00Z");
    const initial = { title: "初稿", amount: 100, city: "上海", travelDate: startDate };
    const patched = applyMergePatch(initial, {
      fields: { title: "AI 标题", amount: 1680, travelDate: nextDate },
    });
    expect(patched.ok).toBe(true);
    if (!patched.ok) return;

    // 模拟用户在 AI 填表后手动改了 amount 和 city
    const userEdited = {
      ...patched.nextState,
      amount: 2000,
      city: "北京",
    };

    const undo = applyUndoStep(userEdited, {
      id: "step-1",
      revisionBefore: "rev-1",
      revisionAfter: "rev-2",
      appliedPaths: patched.appliedPaths,
      previousSnapshot: initial,
      changes: patched.fieldChanges,
      timestamp: Date.now(),
    });

    expect(undo.undone).toBe(true);
    expect(undo.nextState.title).toBe("初稿");
    expect(undo.nextState.travelDate).toEqual(startDate);
    // 用户手改的 amount 与无关字段 city 完整保留
    expect(undo.nextState.amount).toBe(2000);
    expect(undo.nextState.city).toBe("北京");
    expect(undo.skippedUserEditedFields).toEqual(["amount"]);
  });

  it("单步多条 collectionOps 按 LIFO 逆序回滚，且在有 keyField 时抗用户插删行漂移", () => {
    const initial = {
      items: [
        { id: "i-1", label: "机票", amount: 800, urgent: false },
        { id: "i-2", label: "酒店", amount: 600, urgent: false },
      ],
    };

    const col = applyCollectionOps(
      initial.items,
      [
        { op: "add", item: { id: "i-3", label: "打车", amount: 120, urgent: false } },
        { op: "update", matchKey: "i-3", patch: { urgent: true } },
        { op: "update", matchKey: "i-2", patch: { urgent: true, amount: 750 } },
      ],
      { fieldName: "items", keyField: "id", labelFields: ["label"] },
    );
    expect(col.ok).toBe(true);
    if (!col.ok) return;

    // 用户在 AI 写入后：删掉 i-1（导致后续下标全部左移），并把 i-2 的 amount 手改为 900
    const afterUser = {
      items: [
        { id: "i-2", label: "酒店", amount: 900, urgent: true },
        { id: "i-3", label: "打车", amount: 120, urgent: true },
      ],
    };

    const stack = new StateUndoStack<typeof afterUser>();
    stack.push({
      id: "step-col",
      revisionBefore: "rev-1",
      revisionAfter: "rev-2",
      appliedPaths: ["items"],
      previousSnapshot: initial,
      changes: [col.changeRecord],
      timestamp: Date.now(),
    });

    const undone = stack.undo(afterUser);
    expect(undone.undone).toBe(true);
    // i-3 经过 LIFO（先撤销 urgent: true，再撤销 add）被干净删除
    expect(undone.nextState.items).toHaveLength(1);
    expect(undone.nextState.items[0]?.id).toBe("i-2");
    // i-2 的 urgent 回滚为 false，但用户手改的 amount=900 被保护
    expect(undone.nextState.items[0]?.urgent).toBe(false);
    expect(undone.nextState.items[0]?.amount).toBe(900);
    expect(undone.skippedUserEditedFields).toContain("items.i-2.amount");
  });

  it("无 keyField 且数组发生用户结构漂移时，诚实返回 unrevertableFields 不猜下标乱改", () => {
    const initial = {
      tags: [{ label: "北京" }, { label: "上海" }],
    };
    const col = applyCollectionOps(
      initial.tags,
      [{ op: "update", index: 1, patch: { label: "上海急招" } }],
      { fieldName: "tags", labelFields: ["label"] },
    );
    expect(col.ok).toBe(true);
    if (!col.ok) return;

    // 用户手工新增了一行导致长度漂移
    const drifted = {
      tags: [{ label: "深圳" }, { label: "北京" }, { label: "上海急招" }],
    };
    const undone = applyUndoStep(drifted, {
      id: "step-drift",
      revisionBefore: "rev-1",
      revisionAfter: "rev-2",
      appliedPaths: ["tags"],
      previousSnapshot: initial,
      changes: [col.changeRecord],
      timestamp: Date.now(),
    });

    expect(undone.undone).toBe(false);
    expect(undone.unrevertableFields).toEqual(["tags"]);
    expect(undone.nextState).toEqual(drifted);
  });
});
