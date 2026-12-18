# 0.5.0 升级说明（AG-UI 三层最小正交架构与 `ui_*` 能力升级）

版本 `0.5.0` 继续基于 `@lingya-ai/agents-sdk@1.2.0`（OpenAPI 契约 `1.2.0`，81 个 HTTP 操作 + WebSocket），对 `agent-client-tools` 进行了第一性原理重构：沉淀框架无关的 L1 纯函数原语、新增 L2 通用状态桥接 `useAgentStateBridge`，并将 L3 `useAgentFormBridge` 收敛为薄适配器。历史已发布的 `/r/0.4.0/` 与 `/r/0.3.0/` Registry 快照保持冻结不可变。

## 破坏性变更与迁移指引

### 1. `useAgentFormBridge` 默认 `toolPrefix` 由 `"form"` 变更为 `"ui_form"`

- **变更前（`0.4.0`）**：未显式传 `toolPrefix` 时默认注册 `form_get_state` 与 `form_patch_fields`。
- **变更后（`0.5.0`）**：默认注册 `ui_form_get_state` 与 `ui_form_patch_fields`，与全栈 `ui_*` 前端协同工具命名口径统一。
- **迁移方式（二选一）**：
  1. **推荐**：同步检查智能体渠道的系统提示词（System Prompt），若其中硬编码引用了 `form_patch_fields` / `form_get_state`，更新为 `ui_form_patch_fields` / `ui_form_get_state`；
  2. **零改动就地兼容**：在调用 `useAgentFormBridge` 时显式传入 `toolPrefix: "form"`，立即恢复原有工具名。

### 2. 公开 API 向后兼容矩阵

| API / 类型 | `0.5.0` 变更形态 | 兼容性 |
| --- | --- | --- |
| `useAgentFormBridge` 默认 `toolPrefix` | `"form"` → `"ui_form"` | **受控破坏性变更**（可传 `toolPrefix: "form"` 兼容） |
| `confirmBeforeApply(preview)` | 保留 `ops: JsonPatchOp[]`（Merge Patch / `collectionOps` 调用时为空数组 `[]`），增量补充 `fields`、`unsetFields`、`collectionOps`、`mergeMode` | **向后兼容** |
| `FormPatchHistoryEntry` | 保留全部已有字段，增量补充 `changes`（精确变更记录） | **向后兼容** |
| `undoLastAiPatch` | 保持零参签名 `() => UndoStepResult`（直接兼容 `<Button onClick={bridge.undoLastAiPatch}>`），另新增 `forceUndoLastAiPatch()` | **向后兼容** |
| `json-patch.ts` 与 RFC 6902 `ops` 入参 | 原样保留导出，`${toolPrefix}_patch_fields` 继续兼容接收旧 `ops` | **向后兼容** |

## 新增核心能力

1. **L1 纯函数原语层（零 React / RHF / 路由依赖，复杂业务宿主可直接复用）**：
   - `state-patch.ts`：`applyMergePatch`（`fields` 部分合并 + `unsetFields` + `mergeMode: "merge" | "replace"` 基于 `initialState` 保留只读/敏感字段）、`validateFieldPermissions`、`omitExcludedFields` 递归脱敏、`projectStateForContext`（大集合默认超 20 条摘要投影）、`guardPayloadBudget`（28 KiB UTF-8 字节级兜底，低于 SDK 32 KiB 硬上限）、`flattenDirtyFields` 与引用短路优化的 `diffStateChanges`。
   - `collection-ops.ts`：`applyCollectionOps`（`add` / `update` / `upsert` / `remove`，支持 `index` / `matchKey` / `matchLabel`；`update` 精确优先 + 唯一子串，`remove` 默认禁模糊删除；多命中返回截断 ≤ 10 条脱敏候选 `ambiguousCandidates`）、`assertExclusiveCollectionInput`、`createCollectionOpsSchema`、`queryCollectionItems`（`limit <= 50` 内存态分页搜索）。
   - `undo-stack.ts`：`applyUndoStep` 与 `StateUndoStack`（基于 `deepEqual` 兼容 `Date`/`NaN` 的值比对跳过用户二次手改，多条 `collectionOps` 按 LIFO 逆序回滚，无 `keyField` 且发生结构漂移时诚实返回 `unrevertableFields`）。
   - `ui-contract.ts`：`UI_TOOL_ERROR_CODES`、`evaluateNavigationGuard`（框架无关区分 `noop_same_route` / `allow_navigate` / `blocked_dirty_form`）、`buildUiToolDescription` 四要素描述构造器。
2. **L2 通用状态桥接 `useAgentStateBridge`**：
   - 框架无关，统一承接筛选工作台（`mergeMode: "merge" | "replace"`）、`useState`、Zustand、URL 查询态与自定义草稿；
   - `patchHandler` 直接基于算出的 `nextState` 构造 `updatedContext`，彻底规避 React `useState` 异步重渲染导致的陈旧回读死循环；
   - 通过 `diffStateChanges` 实现 `keyField + property` 级并发冲突隔离（编辑第 1 条记录绝不误杀 AI 修改第 12 条），并支持复合多上下文 `composite` 修订号解析。
3. **L3 `useAgentFormBridge` 薄适配升级**：
   - 渲染期显式订阅 RHF v7 `formState.dirtyFields` / `errors`，递归展平 `dirtyFieldNames` 与 `hasUnsavedChanges`；
   - 单次调用原子支持标量 `fields` + 集合 `collectionOps`；单步无损撤销不再调用整表 `form.reset`。

## 回退策略

- 若升级后遇到提示词兼容问题：优先在 `useAgentFormBridge` 传入 `toolPrefix: "form"` 就地兼容；
- 若需回退至上一版本源码：将 shadcn CLI 安装地址固定指向永久冻结的 `/r/0.4.0/` 快照。
