import { useState, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  ClientToolProvider,
  ClientToolRegistry,
  UI_TOOL_ERROR_CODES,
  useAgentStateBridge,
} from "../packages/registry/src/openapi/client-tools";

interface FilterState extends Record<string, unknown> {
  keyword: string;
  city: string;
  education: string;
  readOnlyTenant: string;
  tags: Array<{ code: string; label: string; required?: boolean }>;
}

describe("useAgentStateBridge (L2 通用状态桥接)", () => {
  it("React useState 异步更新下，updatedContext 立即反映 nextState（不回读陈旧闭包）且支持 mergeMode merge/replace", async () => {
    const registry = new ClientToolRegistry();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ClientToolProvider registry={registry}>{children}</ClientToolProvider>
    );

    const initialFilters: FilterState = {
      keyword: "",
      city: "上海",
      education: "不限",
      readOnlyTenant: "tenant-default",
      tags: [{ code: "retail", label: "零售行业", required: true }],
    };

    const { result } = renderHook(
      () => {
        const [filters, setFilters] = useState<FilterState>(initialFilters);
        const bridge = useAgentStateBridge<FilterState>({
          stateName: "match_filters",
          toolPrefix: "ui_match_filters",
          state: filters,
          getState: () => filters,
          applyState: (next) => setFilters(next),
          initialState: { keyword: "", city: "", education: "不限", tags: [] },
          defaultMergeMode: "merge",
          readOnlyFields: ["readOnlyTenant"],
          collectionFields: {
            tags: { keyField: "code", labelFields: ["label"] },
          },
        });
        return { filters, setFilters, bridge };
      },
      { wrapper },
    );

    // 动态 Schema 确认：配置了 collectionFields 时显式枚举 tags
    const patchTool = registry.getTool("ui_match_filters_patch_fields")!;
    expect(patchTool).toBeDefined();
    expect((patchTool.inputSchema.properties as Record<string, unknown>).collectionOps).toBeDefined();

    // 1. merge 模式增量合并：在原有 city="上海" 上追加 education="本科" 与新标签
    const mergeRes = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          fields: { education: "本科" },
          collectionOps: {
            tags: [{ op: "add", item: { code: "luxury", label: "奢侈品", required: true } }],
          },
        },
        { callId: "c-1", toolCallId: "tc-1", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(mergeRes.status).toBe("SUCCESS");
    // 关键验证：即使 React useState 是异步提交，updatedContext 已经包含最新 nextState
    const updatedValues = (mergeRes.updatedContext?.state as { values: FilterState }).values;
    expect(updatedValues.city).toBe("上海");
    expect(updatedValues.education).toBe("本科");
    expect(updatedValues.tags).toHaveLength(2);
    expect(result.current.filters.education).toBe("本科");
    expect(result.current.filters.tags).toHaveLength(2);

    // 2. replace 模式基于 initialState 重设可写字段，同时保留只读 readOnlyTenant
    const replaceRes = await act(async () =>
      patchTool.handler(
        {
          baseRevision: result.current.bridge.revision,
          mergeMode: "replace",
          fields: { city: "北京" },
        },
        { callId: "c-2", toolCallId: "tc-2", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(replaceRes.status).toBe("SUCCESS");
    expect(result.current.filters).toEqual({
      keyword: "",
      city: "北京",
      education: "不限",
      readOnlyTenant: "tenant-default",
      tags: [],
    });
  });

  it("未配置 collectionFields 时从 inputSchema 省略 collectionOps（动态 Schema 降噪）", () => {
    const registry = new ClientToolRegistry();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ClientToolProvider registry={registry}>{children}</ClientToolProvider>
    );

    renderHook(
      () => {
        const [val, setVal] = useState({ title: "" });
        return useAgentStateBridge({
          stateName: "simple",
          state: val,
          getState: () => val,
          applyState: (next) => setVal(next),
          fieldSchema: { properties: { title: { type: "string" } } },
        });
      },
      { wrapper },
    );

    const patchTool = registry.getTool("ui_state_patch_fields")!;
    const props = patchTool.inputSchema.properties as Record<string, unknown>;
    expect(props.collectionOps).toBeUndefined();
    expect((props.fields as { properties?: Record<string, unknown> }).properties?.title).toBeDefined();
  });

  it("支持 46 家门店 32 KiB 摘要投影、get_state 内存态搜索与 Item-Key+Property 并发冲突精准隔离", async () => {
    const registry = new ClientToolRegistry();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ClientToolProvider registry={registry}>{children}</ClientToolProvider>
    );

    const initialStores = Array.from({ length: 46 }, (_, i) => ({
      id: `store-${i + 1}`,
      label: i === 11 ? "合肥银泰中心店" : `门店-${i + 1}`,
      urgency: "NORMAL",
      detail: `地址 ${i + 1}`,
    }));

    const { result } = renderHook(
      () => {
        const [doc, setDoc] = useState({
          title: "香奈儿12月需求",
          workAddresses: initialStores,
        });
        const bridge = useAgentStateBridge({
          stateName: "requirement",
          toolPrefix: "ui_req",
          state: doc,
          getState: () => doc,
          applyState: (next) => setDoc(next),
          collectionFields: {
            workAddresses: {
              keyField: "id",
              labelFields: ["label", "detail"],
              summaryFields: ["urgency"],
              maxInlineItems: 20,
            },
          },
        });
        return { doc, setDoc, bridge };
      },
      { wrapper },
    );

    // 1. 上下文对 46 家门店执行摘要投影（shownCount=20, totalCount=46）
    const ctx = registry.resolveContext();
    const proj = (ctx?.state as { values: { workAddresses: { __projected: boolean; totalCount: number; shownCount: number } } }).values.workAddresses;
    expect(proj.__projected).toBe(true);
    expect(proj.totalCount).toBe(46);
    expect(proj.shownCount).toBe(20);

    // 2. get_state 内存态搜索 "合肥银泰"
    const getTool = registry.getTool("ui_req_get_state")!;
    const queryRes = await act(async () =>
      getTool.handler(
        { collectionField: "workAddresses", search: "合肥银泰", limit: 10 },
        { callId: "q-1", toolCallId: "tq-1", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(queryRes.status).toBe("SUCCESS");
    expect((queryRes.output?.items as Array<{ key: string }>)[0]?.key).toBe("store-12");

    // 3. 模拟用户在 rev-1 后手动改了第 1 家门店（store-1）的 urgency
    act(() => {
      result.current.setDoc((prev) => ({
        ...prev,
        workAddresses: prev.workAddresses.map((s) =>
          s.id === "store-1" ? { ...s, urgency: "HIGH" } : s,
        ),
      }));
    });
    expect(result.current.bridge.revision).toBe("rev-2");

    const patchTool = registry.getTool("ui_req_patch_fields")!;

    // 4. AI 仍持 rev-1 修改第 12 家门店（合肥银泰）-> 与 store-1 无交集，不应误报冲突！
    const okNonConflict = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          collectionOps: {
            workAddresses: [
              { op: "update", matchLabel: "合肥银泰", patch: { urgency: "URGENT" } },
            ],
          },
        },
        { callId: "p-ok", toolCallId: "tp-ok", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(okNonConflict.status).toBe("SUCCESS");
    expect(result.current.doc.workAddresses[11]?.urgency).toBe("URGENT");
    expect(result.current.doc.workAddresses[0]?.urgency).toBe("HIGH");

    // 5. AI 仍持 rev-1 试图改用户刚手改的 store-1.urgency -> 精准拦截冲突！
    const realConflict = await act(async () =>
      patchTool.handler(
        {
          baseRevision: "rev-1",
          collectionOps: {
            workAddresses: [
              { op: "update", matchKey: "store-1", patch: { urgency: "LOW" } },
            ],
          },
        },
        { callId: "p-conf", toolCallId: "tp-conf", conversationId: "conv-1", messageId: "m-1" },
      ),
    );
    expect(realConflict.status).toBe("ERROR");
    expect(realConflict.output?.code).toBe(UI_TOOL_ERROR_CODES.CONFLICT_USER_EDITED);
    expect(realConflict.output?.conflictFields).toContain("workAddresses.store-1.urgency");
    expect(result.current.doc.workAddresses[0]?.urgency).toBe("HIGH");
  });

  it("支持 readOnly / authorizeWrite 读写分离与无 Provider 时优雅降级", () => {
    const registry = new ClientToolRegistry();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ClientToolProvider registry={registry}>{children}</ClientToolProvider>
    );

    renderHook(
      () => {
        const [val, setVal] = useState({ title: "只读视图" });
        return useAgentStateBridge({
          stateName: "readonly_panel",
          toolPrefix: "ui_ro",
          state: val,
          getState: () => val,
          applyState: (next) => setVal(next),
          readOnly: true,
        });
      },
      { wrapper },
    );

    expect(registry.getTool("ui_ro_get_state")).toBeDefined();
    expect(registry.getTool("ui_ro_patch_fields")).toBeUndefined();

    // 未包裹 ClientToolProvider 时静默降级不崩溃
    const { result: detached } = renderHook(() => {
      const [val, setVal] = useState({ title: "独立页面" });
      return useAgentStateBridge({
        stateName: "detached",
        state: val,
        getState: () => val,
        applyState: (next) => setVal(next),
      });
    });
    expect(detached.current.revision).toBe("rev-1");
  });
});
