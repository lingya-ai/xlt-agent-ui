import { describe, expect, it } from "vitest";
import {
  applyJsonPatch,
  decodeJsonPointer,
  encodeJsonPointer,
  getByJsonPointer,
  pointerToFieldPath,
} from "../packages/registry/src/openapi/client-tools/json-patch";

describe("json-patch (零依赖 RFC 6902 / 6901)", () => {
  it("支持 add / replace / remove 与嵌套数组路径", () => {
    const initial = {
      title: "差旅报销",
      amount: 100,
      items: [{ name: "机票", cost: 800 }],
      extra: "to-remove",
    };

    const res = applyJsonPatch(initial, [
      { op: "replace", path: "/amount", value: 1200 },
      { op: "add", path: "/items/-", value: { name: "酒店", cost: 400 } },
      { op: "replace", path: "/items/0/cost", value: 850 },
      { op: "remove", path: "/extra" },
    ]);

    expect(res.ok).toBe(true);
    expect(res.appliedPaths).toEqual(["/amount", "/items/-", "/items/0/cost", "/extra"]);
    expect(res.nextState).toEqual({
      title: "差旅报销",
      amount: 1200,
      items: [
        { name: "机票", cost: 850 },
        { name: "酒店", cost: 400 },
      ],
    });
    // 不可变更新：原对象未被修改
    expect(initial.amount).toBe(100);
    expect(initial.items).toHaveLength(1);
    expect(initial.extra).toBe("to-remove");
  });

  it("按 RFC 6901 正确转义与反转义 ~1 与 ~0", () => {
    const encoded = encodeJsonPointer(["a/b", "c~d", 0]);
    expect(encoded).toBe("/a~1b/c~0d/0");
    expect(decodeJsonPointer(encoded)).toEqual(["a/b", "c~d", "0"]);
    expect(pointerToFieldPath("/items/0/price")).toBe("items.0.price");

    const state = { "a/b": { "c~d": 42 } };
    expect(getByJsonPointer(state, "/a~1b/c~0d")).toBe(42);
  });

  it("严格拒绝原型链污染路径段（__proto__ / constructor / prototype）", () => {
    const initial = { safe: 1 };
    for (const badPath of ["/__proto__/polluted", "/constructor/prototype/x", "/a/prototype/y"]) {
      const res = applyJsonPatch(initial, [{ op: "add", path: badPath, value: true }]);
      expect(res.ok).toBe(false);
      expect(res.errors[0]?.message).toContain("受保护属性段");
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("任一操作失败时整体原子回滚", () => {
    const initial = { amount: 100 };
    const res = applyJsonPatch(initial, [
      { op: "replace", path: "/amount", value: 500 },
      { op: "remove", path: "/nonexistent" },
    ]);

    expect(res.ok).toBe(false);
    expect(res.nextState).toBe(initial);
    expect(res.appliedPaths).toEqual([]);
    expect(res.errors).toHaveLength(1);
  });
});
