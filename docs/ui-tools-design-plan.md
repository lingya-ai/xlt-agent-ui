# `ui_*` 客户端工具（AG-UI）第一性原理重构设计计划（v2.2）

> **状态**：已完成实施与全量验收（v0.5.0）  
> **交付边界**：本计划编码范围严格限定于本仓库 `xlt-agent-ui` 的共享 Registry（`packages/registry/src/openapi/client-tools/`）、演示示例、测试与文档；第四节对业务宿主（`zhixian`）的落地映射仅作架构对齐参考，不属于本仓库编码交付范围。  
> **目标版本**：`0.5.0`（已发布的 `/r/0.4.0/` Registry 快照保持冻结不可变；含 1 项受控破坏性变更：`useAgentFormBridge` 默认 `toolPrefix` 由 `"form"` 切换为 `"ui_form"`，旧宿主可显式传 `toolPrefix: "form"` 兼容）  
> **依据来源**：真实生产会话 `conv01a289c3-e99b-7664-b0e0-3526e85ea44a` 复盘结论 × `packages/registry/src/openapi/client-tools/` 源码核验 × `@lingya-ai/agents-sdk@1.2.0` 契约限制。

---

## 一、第一性原理出发点

剥离框架习惯与局部补丁思维，AG-UI / `ui_*` 的本质归结为三条公理：

1. **双操作者并发状态机**：页面内存状态 $S$ 由**人类用户**（高频、直观、直接操作 DOM）与 **LLM Agent**（低频、异步、只能读取序列化文本）共享编辑。所有生产故障本质只源于三件事：
   - **观测不同步**：Agent 看不到前端最新内存态，或混淆“会话前未保存”与“推理期并发手改”；
   - **变更粒度错配**：Agent 只能整组覆写数组，或被迫手拼易漂移的机械坐标（数组下标 / JSON Pointer）；
   - **撤销不可逆**：回滚 AI 改动时破坏了用户的合法手改，导致用户不敢信任 AI 操控界面。
2. **LLM 的认知与成本边界**：LLM 擅长表达**声明式业务意图**（`fields: { salaryMin: 200 }` + `collectionOps` 按名称/主键定位），不擅长在两套重叠写语法间切换或计算数组下标偏移。参数越正交、越扁平，调用成功率越高、Token 越省。
3. **Registry 的薄原语定位**：`xlt-agent-ui` 是源码分发型基础库，应当沉淀**最少、正交、框架无关的底层原语**，而不是为每种 UI（表单、筛选器、配置面板）各造一套厚重平行的黑盒 Hook。

### 对照现有 `0.4.0` 与真实事故的根因映射

| 根因维度 | `conv01a289c3` 事故与 `0.4.0` 源码短板 | 本计划（v2）的本质解法 |
| --- | --- | --- |
| **写语法与集合粒度** | 业务端数组只能整组覆盖；`0.4.0` 表单工具仅暴露 RFC 6902 `ops`（按数字下标），与业务 Merge Patch 两张皮 | 主写契约统一收敛为 **Merge Patch（`fields` + `unsetFields`）+ 语义化 `collectionOps`**（RFC 6902 退居兼容层） |
| **观测与 32 KiB 门禁** | SDK 1.2.0 规定 `ClientToolResultInput.output` 序列化 **≤ 32 KiB**；`0.4.0` 全量返回 `values`，大列表易超限，且 `get_state` 不支持内存态检索 | 引入大集合摘要投影（默认超 20 条裁剪）+ `get_state` 分页/关键字内存态查询（`limit <= 50`） |
| **脏状态与并发冲突** | 混淆“会话前未保存”与“推理期并发竞态”；RHF v7 `dirtyFields` 渲染期未显式订阅且仅展平顶层键；数组冲突按整体名误杀无关行 | 明确区分**会话前未保存**（仅提示勿碰未提及字段，不阻断本轮显式指令）与**推理期竞态**（精确到 `keyField + property` 写-写交集） |
| **撤销可逆性** | `0.4.0` `undoLastAiPatch` 调用整表 `form.reset(previousSnapshot)`，冲掉用户后续手改；启发式猜数组下标易静默错位 | 采用 **`deepEqual(current, applied)` 值比对 + 主键确定性回滚 + 无法确定时诚实降级 `unrevertableFields`** |
| **跨形态抽象冗余** | 表单（RHF）、筛选面板（`useState`/URL）、属性面板（Zustand）本质都是同一受控状态模型，却易演化出多套平行 Bridge | 收敛为 **L1 纯函数原语 → L2 `useAgentStateBridge`（框架无关）→ L3 `useAgentFormBridge`（RHF 薄适配）** |

---

## 二、三层最小正交架构（L1 → L2 → L3）

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ L3：薄框架适配层                                                          │
│   useAgentFormBridge (react-hook-form 薄适配器，约 ~100 行)              │
├─────────────────────────────────────────────────────────────────────────┤
│ L2：通用状态桥接层（零表单库依赖）                                         │
│   useAgentStateBridge                                                   │
│   通吃：RHF 表单 / 筛选工作台(mergeMode) / useState / Zustand / URL状态   │
│   恒定注册 2 个工具：${prefix}_get_state + ${prefix}_patch_fields        │
├─────────────────────────────────────────────────────────────────────────┤
│ L1：纯函数原语层（零 React / RHF / 路由依赖，复杂业务宿主可直接复用）       │
│   - state-patch.ts      Merge Patch + 权限守卫 + 脱敏 + 32 KiB 投影      │
│   - collection-ops.ts   语义化集合增量 Ops + 分级安全匹配 + Schema 生成   │
│   - undo-stack.ts       值比对驱动的确定性单步撤销引擎                    │
│   - ui-contract.ts      标准错误码 + description 模板 + 导航守卫纯函数    │
│   - json-patch.ts       既有 RFC 6902/6901 实现（保持 100% 向后兼容）     │
└─────────────────────────────────────────────────────────────────────────┘
```

**为什么砍掉独立的 `useAgentFilterBridge` 和 `patch_collection` 工具？**
- **筛选面板本质就是一份状态对象**（标量条件 + 数组条件），直接使用 L2 `useAgentStateBridge({ defaultMergeMode: "merge", ... })` 即可完成替换/增量合并、单点删除与单步撤销，无需维护两套平行 Hook。
- **表单写工具恒定保持 1 个写工具（`${prefix}_patch_fields`）**：单次调用同时接受 `fields`、`unsetFields`、`collectionOps`，一句“薪资改 200，同时把合肥银泰改急招”在**一次往返、一次 Zod 校验、一次确认弹窗、一步撤销**内原子完成。

---

## 三、各层详细技术设计（`packages/registry/src/openapi/client-tools/`）

### 3.1 L1-A：状态合并与脱敏守卫（`state-patch.ts`）

负责标量/嵌套字段的部分合并、删除、权限校验、敏感字段脱敏与 32 KiB 体积守卫：

1. **Merge Patch 语义**：
   - `applyMergePatch(state, { fields, unsetFields, mergeMode, initialState, protectedFields })`：
     - `mergeMode = "merge"`（默认）：递归部分合并 `fields` 中的对象键，未传字段原样保留；数组字段若直接出现在 `fields` 中视为整组替换（并与 `collectionOps` 做互斥校验）；`unsetFields` 删除指定点路径字段。
     - `mergeMode = "replace"`（适用于筛选面板“清空重设”场景）：以 **`initialState`（缺省为 `{}`）** 作为强类型重置基线，覆盖可写 `fields`，并**自动保留 `readOnlyFields` 与 `excludeFields` 的当前值**，避免强类型默认值（如 `amount: 0`、`items: []`）被清成 `undefined` 导致 Zod 校验崩溃。
   - 继承 `json-patch.ts` 的原型链污染防护（拒绝 `__proto__` / `constructor` / `prototype`）与原子执行特性。
2. **统一字段权限守卫**：
   - `validateFieldPermissions(targetPaths, { excludeFields, readOnlyFields, allowedFields })` 同时覆盖：
     - `fields` 展开后的全部叶子路径；
     - `unsetFields`；
     - `collectionOps` 中每个 `op.patch` / `op.item` 的内部键路径（同时匹配 `${field}.${key}` 与 `${field}.*.${key}`）；
     - 兼容路径 RFC 6902 `ops`。
3. **递归脱敏、大集合投影与字节级 32 KiB 兜底**：
   - `omitExcludedFields` 递归遍历嵌套对象与数组元素，确保 `excludeFields` 绝不泄漏到 `clientContext`、`updatedContext`、`get_state` 或 `ambiguousCandidates`。
   - `projectStateForContext(state, collectionFields)`：当某已声明集合长度超过 `maxInlineItems`（默认 `20`）时，自动投影为摘要结构：
     ```ts
     {
       __projected: true,
       totalCount: 46,
       shownCount: 20,
       truncated: true,
       items: [/* 仅含 index + keyField + labelFields + summaryFields（已脱敏） */]
     }
     ```
   - `guardPayloadBudget(payload, maxOutputBytes = 28 * 1024)`：在条数裁剪之外补充**UTF-8 字节级预算兜底**（在 SDK 32 KiB 上限下预留 4 KiB 协议包装余量）；若单条含超长富文本导致仍超限，自动缩减返回条数或截断超长字符串，并显式标记 `truncated: true`、`budgetExceeded: true`，防止 `POST /client-tool/result` 因 400 阻塞服务端。
4. **结构化快照 Diff（支撑 L2/L3 细粒度用户编辑追踪）**：
   - `diffStateChanges(prevState, nextState, collectionFields)`：对比前后两次状态快照，精确产出变更的标量/嵌套点路径，以及集合项级别的细粒度变更键（已配置 `keyField` 时按主键对齐产出 `${collectionField}::${itemKey}::${prop}`；无 `keyField` 时按元素级比对产出 `${collectionField}::index:${i}::${prop}` 或结构变更标记 `${collectionField}::structure`）。该纯函数同时解决非 RHF 外部状态（`useState`/Zustand）与 RHF `useFieldArray` 仅触发整数组 `watch` 通知时的细粒度追踪缺口。

### 3.2 L1-B：语义化集合增量操作（`collection-ops.ts`）

零第三方 npm 依赖，专治大列表（46 家门店、匹配条件、竞品列表、报销明细）的单点增删改：

```ts
export type CollectionOp<TItem extends Record<string, unknown> = Record<string, unknown>> =
  | { op: "add"; item: TItem; index?: number }
  | { op: "update"; index?: number; matchKey?: string | number; matchLabel?: string; patch: Partial<TItem> }
  | { op: "upsert"; matchKey: string | number; item: Partial<TItem> }
  | { op: "remove"; index?: number; matchKey?: string | number; matchLabel?: string };

export interface CollectionFieldConfig {
  /** 业务唯一键（优先用于定位、并发冲突细粒度与确定性撤销） */
  keyField?: string;
  /** 语义标签字段（按顺序匹配，如 ["label", "detail"]） */
  labelFields?: string[];
  /** 是否允许 remove 走子串模糊匹配，默认 false（强制精确匹配防误删） */
  allowFuzzyRemove?: boolean;
  /** 上下文内联展示上限，默认 20 */
  maxInlineItems?: number;
  /** 投影与歧义候选的摘要字段列表 */
  summaryFields?: string[];
}
```

核心不变量：
1. **定位优先级**：`index` → `matchKey`（严格匹配 `keyField`）→ `matchLabel`（遍历 `labelFields`）。
2. **`update` vs `remove` 分级安全匹配**：
   - `update`：`matchLabel` 先做规范化精确匹配（trim + 小写），唯一命中即执行；否则做子串匹配，唯一命中即执行。
   - `remove`：**默认禁止子串模糊匹配**（防止 `"上海"` 误删 `"上海静安寺店"`），仅允许 `index` / `matchKey` / 规范化精确 `matchLabel`；除非显式传 `allowFuzzyRemove: true`。
3. **歧义绝不猜测，候选硬截断**：
   - 0 命中：原子回滚，返回 `code: "not_found"` 与集合总数；
   - 多命中：原子回滚，返回 `code: "ambiguous_match"` 与 `ambiguousCandidates`（**硬上限 10 条**，且经 `excludeFields` 脱敏）。
4. **互斥校验与 Schema 生成**：
   - `assertExclusiveCollectionInput(fullValue, ops, fieldName)`：同时传入全量数组与 `*Ops` 时返回 `code: "exclusive_params"`。
   - `createCollectionOpsSchema(config)`：生成规范 OpenAPI 1.2.0 兼容 `inputSchema`，供业务自定义工具直接复用。

### 3.3 L1-C：值比对驱动的确定性单步撤销（`undo-stack.ts`）

用**值比对 + 主键确定性还原 + 诚实降级**取代整表 `form.reset` 与不可靠的下标猜测：

```ts
export interface FieldChangeRecord {
  kind: "field";
  path: string;
  previousValue: unknown;
  appliedValue: unknown;
  existedBefore: boolean;
}

export interface CollectionChangeRecord {
  kind: "collection";
  fieldName: string;
  keyField?: string;
  /** 仅记录本次受影响的条目变更 */
  entries: Array<
    | { action: "added"; key?: string | number; index: number; appliedItem: Record<string, unknown> }
    | { action: "updated"; key?: string | number; index: number; previousPatch: Record<string, unknown>; appliedPatch: Record<string, unknown> }
    | { action: "removed"; key?: string | number; index: number; previousItem: Record<string, unknown> }
  >;
  /** 写入完成后该集合的长度快照（无 keyField 时用于检测是否发生后续结构变化） */
  lengthAfterApply: number;
}

export interface UndoStepResult<TState> {
  undone: boolean;
  nextState: TState;
  revertedPaths: string[];
  /** 值已被用户二次修改，已跳过覆盖以保护手改 */
  skippedUserEditedFields: string[];
  /** 无 keyField 且数组已发生结构漂移，无法确定性还原的集合字段 */
  unrevertableFields: string[];
}
```

判定逻辑（极简且诚实）：
1. **标量/嵌套字段**：执行 `deepEqual(currentValue, record.appliedValue)`（显式兼容 `Date` 按 `getTime()`、`NaN` 按 `Object.is`、普通对象与数组）：
   - 相等（或 `force: true`）→ 还原为 `previousValue`（若 `!existedBefore` 则删除该键）；
   - 不相等 → 说明 AI 写入后被用户/外部修改过，**跳过覆盖**并记入 `skippedUserEditedFields`。
2. **集合字段（单步多 Op 按 LIFO 逆序回滚）**：
   - 当单次调用对同一集合包含多条连续 `collectionOps`（如先 `add` 再 `update`），撤销必须按执行顺序的 **LIFO 逆序**依次校验并还原。
   - 若配置了 `keyField`：按主键在当前最新数组中定位条目；对 `updated` 仅逐属性比对 `deepEqual(curr[k], appliedPatch[k])` 还原未二次编辑的属性；对 `added` 若条目未被用户二次编辑则删除；对 `removed` 按原位或末尾安全插回。
   - 若无 `keyField`：仅当当前数组长度仍等于 `lengthAfterApply` 且目标下标处内容仍匹配 `appliedItem` / `appliedPatch` 时确定性回滚；**一旦检测到数组结构已漂移且 `force !== true`，绝不猜测，直接将该字段写入 `unrevertableFields` 交由 UI 提示用户**。

### 3.4 L1-D：契约规范与导航守卫纯函数（`ui-contract.ts`）

框架无关（不依赖 `next/navigation` / `react-router`），确保 Next.js 与 Vite 双宿主零耦合：

- **`UI_TOOL_ERROR_CODES`**：`dirty_form_active`、`not_found`、`ambiguous_match`、`conflict_user_edited`、`exclusive_params`、`forbidden_field`、`payload_too_large`。
- **`evaluateNavigationGuard({ currentRoute, targetRoute, currentMode, targetMode, dirtyForms, dirtyFieldNames })`**：
  - 同页同模式 → `{ decision: "noop_same_route" }`（放行局部微调，绝不因脏表单拦截）；
  - 跨页/跨模式且无未保存改动 → `{ decision: "allow_navigate" }`；
  - 跨页/跨模式且有未保存改动 → `{ decision: "blocked_dirty_form", code: "dirty_form_active", ... }`。
- **`buildUiToolDescription(options)`**：生成统一四要素 Prompt 描述（`[职责]` / `[合并语义]` / `[脏表单边界]` / `[纠偏闭环]`），彻底消除模型在脏表单同页场景下的过度保守。

---

### 3.5 L2：通用状态桥接 `useAgentStateBridge`（`state-bridge.tsx`）

所有受控 React 状态（RHF 表单、筛选面板、属性编辑器、Zustand、URL 查询态）的唯一核心桥接引擎：

1. **恒定注册 2 个工具**（默认 `toolPrefix = "ui_state"`；RHF 适配器默认 `"ui_form"`）：
   - **`${toolPrefix}_get_state`**（`readOnly: true`，计划模式可用）：
     - 无参调用返回经 32 KiB 守卫投影后的当前内存态 + `revision` + `dirtyFieldNames`；
     - 支持按需内存态查询：`{ fields?, collectionField?, search?, offset?, limit? }`（`limit` 默认 `20`，硬上限 `50`，返回 `items`、`totalCount`、`truncated`、`hasMore`）。
   - **`${toolPrefix}_patch_fields`**（`readOnly: false`）：
     - 主入参：`baseRevision`、`reason?`、`mergeMode?: "merge" | "replace"`（默认由 `defaultMergeMode` 决定，配合可选 `initialState` / `getInitialState` 作为 `replace` 重置基线）、`fields?`、`unsetFields?`、`collectionOps?`；
     - **动态 `inputSchema` 降噪**：未配置 `collectionFields` 时，不在 `inputSchema` 中暴露 `collectionOps` 字段；配置了 `collectionFields` 时，将已声明的集合键名显式枚举进 `collectionOps.properties`，并将 `fieldSchema` 的属性以**全部可选**方式挂入 `fields.properties`，最大程度降低模型幻觉；
     - 兼容入参：可选接受 RFC 6902 `ops?: JsonPatchOp[]`（若同时传 `ops` 与 `fields`/`collectionOps` 涉及同一路径则明确报错），保证旧提示词平滑过渡。
2. **异步状态一致的 `updatedContext` 构造（杜绝陈旧回读死循环）**：
   - 当宿主使用 React `useState` 等异步状态管理时，`applyState(nextState)` 不会在当前 tick 同步刷新闭包里的 `getState()`。
   - 因此 `patchHandler` 必须**直接基于本次算出的 `nextState`**（经脱敏 + 32 KiB 投影守卫处理后）构造 `updatedContext` 随 `POST /client-tool/result` 回传，绝不在 `applyState` 之后同步回读可能陈旧的 `getState()`。
3. **精确的并发冲突模型与用户编辑检测闭环（解决假冲突）**：
   - **用户编辑检测机制**：`useAgentStateBridge` 内部持有 `lastCommittedSnapshotRef`（AI 写入完成时同步更新为 `nextState`）。当外部状态渲染更新（`useEffect` 监听受控 `state`）、外部 `subscribe` 回调或 RHF `form.watch` 触发，且处于 `!isApplyingAiRef.current` 时，自动调用 L1 `diffStateChanges(lastCommittedSnapshotRef.current, currentState, collectionFields)`：若存在非空变更，则递增 `revision`、更新 `lastCommittedSnapshotRef`、并将变更的精确路径与 `${collectionField}::${itemKey}::${prop}` 键写入 `touchedAtRev` 映射表。
   - **严格区分两类脏状态**：
     - **会话前未保存（Pre-turn Dirty）**：上报 `dirtyFieldNames` 与 `hasUnsavedChanges`，仅用于告知 AI 保留未提及字段，**绝不阻塞本轮用户显式要求的字段修改**；
     - **推理期并发手改（In-flight Race）**：仅当 `touchedAtRev > parseRevisionNumber(baseRevision)` **且与本次写入目标存在精确键交集**时，才判定为竞态冲突返回 `code: "conflict_user_edited"` + `conflictFields` + 最新快照。用户修改第 1 家门店绝不误杀 AI 修改第 12 家门店！
4. **筛选工作台开箱即用**：
   - 宿主对筛选状态（`useState` / URL / Zustand）直接调用 `useAgentStateBridge`（配置 `toolPrefix: "ui_match_filters"`、`defaultMergeMode: "merge"`、`initialState` 及可选 `collectionFields`），即自动获得替换/增量合并、单点移除、计划模式只读查询与单步撤销，无需额外封装 `useAgentFilterBridge`。

---

### 3.6 L3：`useAgentFormBridge` 薄适配层（`hooks.tsx`）

基于 L2 `useAgentStateBridge` 包装 `react-hook-form`，职责极度清晰：

1. **默认 `toolPrefix` 升级为 `"ui_form"`**（注册 `ui_form_get_state` 与 `ui_form_patch_fields`）；显式传 `toolPrefix: "form"` 即可保持 `0.4.0` 工具名。
2. **显式订阅 RHF 状态**：在渲染期解构 `const { dirtyFields, errors } = form.formState;`，确保 RHF v7 Proxy 持续触发更新；递归展平 `dirtyFieldNames`（如 `"workAddresses.12.urgency"`），同时保留顶层 `dirtyFields` 向后兼容。
3. **精准写入与撤销回放**：
   - 通过 `isApplyingAiRef` 屏蔽 AI 写入期间的 `form.watch` 人工编辑标记；
   - 标量/嵌套字段逐路径调用 `form.setValue(path, val, { shouldDirty: true, shouldValidate: true })`，集合字段整体写回经 `applyCollectionOps` 算出的新数组以保证数组长度与 RHF 渲染完全同步；
   - `undoLastAiPatch()` 保持**零参签名**并升级返回 `UndoStepResult`（直接兼容既有 `<Button onClick={bridge.undoLastAiPatch}>` 的 `MouseEventHandler` 赋值）；另提供 `forceUndoLastAiPatch()` 用于强制覆盖回滚。
4. **公开 API 向后兼容矩阵（0.4.0 → 0.5.0）**：

| API / 类型 | 0.5.0 变更形态 | 兼容性结论 | 迁移方式 |
| --- | --- | --- | --- |
| `useAgentFormBridge` 默认 `toolPrefix` | `"form"` → `"ui_form"` | **受控破坏性变更** | 同步检查渠道 System Prompt，或显式传 `toolPrefix: "form"` 保持旧工具名 |
| `confirmBeforeApply(preview)` | 保留 `ops: JsonPatchOp[]`（走 Merge Patch / `collectionOps` 时为空数组 `[]`），增量补充可选 `fields`、`unsetFields`、`collectionOps`、`mergeMode` | **向后兼容** | 现有回调无需修改即可通过类型检查；新回调可按需读取增量字段 |
| `FormPatchHistoryEntry` | 保留全部已有字段（`id`、`revisionBefore`、`revisionAfter`、`appliedPaths`、`previousSnapshot`、`reason`、`timestamp`），增量补充 `changes` | **向后兼容** | 现有消费方无需改动 |
| `undoLastAiPatch` | 保持零参 `() => UndoStepResult`（原 `() => void`），新增 `forceUndoLastAiPatch: () => UndoStepResult` | **向后兼容** | 既有 `onClick={bridge.undoLastAiPatch}` 与直接调用均零编译报错 |
| `json-patch.ts` 与 RFC 6902 `ops` 入参 | 原样保留导出，`${toolPrefix}_patch_fields` 继续兼容接收 `ops` | **向后兼容** | 既有调用方与旧提示词可平滑过渡 |

---

## 四、对业务宿主（`zhixian`）的落地映射

无需新增工具（维持业务侧 8 个 AG-UI 工具不变），直接按层级复用：

| 业务工具 | 复用层级 | 改造要点 |
| --- | --- | --- |
| **`ui_fill_requirement_form`** | 直接复用 **L1 原语** | 引入 `applyCollectionOps` + `assertExclusiveCollectionInput` + `createCollectionOpsSchema` 实现 `workAddressOps`（`labelFields: ["label", "detail"]`、`allowFuzzyRemove: false`）、`itemOps`（`keyField: "fieldCode"`）、`targetCompanyOps`；用 `buildUiToolDescription` 明确同页部分合并语义；编辑页撤销改用 `undo-stack.ts` 单步无损回滚 |
| **`ui_fill_match_filters`** | 直接复用 **L2 `useAgentStateBridge`**（或 L1 `state-patch.ts`） | 开启 `mergeMode: "replace" \| "merge"` 与 `unsetFields` / `collectionOps`，支持“在当前条件上再加本科学历”与单点撤销 |
| **`ui_navigate`** | 直接复用 **L1 `evaluateNavigationGuard`** | 统一 `noop_same_route` / `allow_navigate` / `blocked_dirty_form` 判定与 `UI_TOOL_ERROR_CODES` |
| **`ui_propose_candidate_update`** | 沿用现有增量提案范式 | 沉淀为高风险人工确认类（`ui_propose_*`）标准示例写入文档 |

---

## 五、分阶段实施与发布计划（v0.5.0）

### Phase 1（PR1）：L1 纯函数原语层（零框架依赖、零现有代码侵入）

- **输入**：`packages/registry/src/openapi/client-tools/json-patch.ts`（保持不动）及本计划第三节 L1 契约。
- **新增文件**：
  - `packages/registry/src/openapi/client-tools/state-patch.ts`
  - `packages/registry/src/openapi/client-tools/collection-ops.ts`
  - `packages/registry/src/openapi/client-tools/undo-stack.ts`
  - `packages/registry/src/openapi/client-tools/ui-contract.ts`
- **单元测试**：
  - `tests/state-patch.test.ts`（Merge Patch、`replace` 基于 `initialState` 保留只读/敏感字段、权限守卫、递归脱敏、条数投影 + UTF-8 字节级 28 KiB 预算兜底、`diffStateChanges` 标量与集合细粒度变更提取）
  - `tests/collection-ops.test.ts`（`add`/`update`/`upsert`/`remove`、精确与子串 `matchLabel`、`remove` 默认禁模糊删除、歧义候选截断 ≤ 10、互斥校验、原子回滚）
  - `tests/undo-stack.test.ts`（`deepEqual` 含 `Date`/`NaN` 值比对跳过用户二次手改、单步多 Op 的 LIFO 逆序回滚、有 `keyField` 确定性集合回滚、无主键漂移诚实返回 `unrevertableFields`）
  - `tests/ui-contract.test.ts`（`evaluateNavigationGuard` 三种分支、`buildUiToolDescription`）
- **输出与完成标准（DoD）**：
  - 4 个 L1 纯函数模块零 React/RHF/路由导入、零新增 npm 依赖；
  - `pnpm test`、`pnpm check`、`pnpm lint` 全绿，且不影响现有任何 0.4.0 行为。

### Phase 2（PR2）：L2 `useAgentStateBridge`、L3 `useAgentFormBridge` 重构与全量测试同步

- **输入**：Phase 1 已合入并验证通过的 L1 原语层。
- **新增文件**：
  - `packages/registry/src/openapi/client-tools/state-bridge.tsx`（`useAgentStateBridge`）
- **修改文件**：
  - `packages/registry/src/openapi/client-tools/hooks.tsx`（将 `useAgentFormBridge` 重构为基于 `useAgentStateBridge` 的 RHF 薄适配器，默认 `toolPrefix = "ui_form"`，显式订阅 RHF `formState`，保持公开类型兼容矩阵）
  - `packages/registry/src/openapi/client-tools/index.ts`（统一导出 L1 / L2 / L3 API 与类型）
  - `packages/registry/src/examples/mock-client.ts`（**前移最小适配**：兼容识别 `ui_form_patch_fields` 与旧 `form_patch_fields`，保证本阶段结束时交互演示不中断）
  - `packages/registry/src/examples/form-fill-demo.tsx`（更新注释及适配 `undoLastAiPatch` 返回值，保留 `onClick={bridge.undoLastAiPatch}` 零破坏兼容）
  - `tests/client-tools-e2e.test.tsx`（**前移同步**：更新默认工具名断言为 `ui_form_get_state` / `ui_form_patch_fields`，并新增 Merge Patch + `collectionOps` 端到端闭环用例）
  - `tests/use-agent-form-bridge.test.tsx`（覆盖默认 `ui_form_*` 命名、`toolPrefix: "form"` 兼容、单次调用原子改标量 + 46 条列表单点微调、混合手改后单步无损撤销、RFC 6902 `ops` 兼容路径、`confirmBeforeApply` 兼容签名）
- **新增集成测试**：
  - `tests/use-agent-state-bridge.test.tsx`（涵盖 React `useState` 异步更新下 `updatedContext` 立即反映 `nextState`、`diffStateChanges` 驱动外部状态竞态冲突、动态 `inputSchema` 降噪、筛选面板 `mergeMode` + `initialState`、大集合 32 KiB 投影与 `get_state` 内存态分页搜索、Item-Key+Property 并发冲突隔离）
- **输出与完成标准（DoD）**：
  - 仓库全量 `pnpm test`（含 `tests/client-tools-e2e.test.tsx`）、`pnpm check`、`pnpm lint`、`pnpm contracts:check` 全绿；
  - 现有对话填表演示（`AgentFormFillDemo`）在新默认前缀 `ui_form_*` 下可正常端到端运行。

### Phase 3（PR3）：演示增强、文档同步与 `0.5.0` 不可变快照发布

- **输入**：Phase 2 已合入且全量测试通过。
- **修改与新增文件**：
  - `packages/registry/src/examples/form-fill-demo.tsx` 与 `packages/registry/src/examples/mock-client.ts`：
    - 差旅报销单演示增加费用明细数组，支持单次指令同时改标量与单条明细（演示 `fields` + `collectionOps` + 单步无损撤销），并新增轻量筛选条件栏演示 `useAgentStateBridge` 的 `mergeMode: "merge"`。
  - `apps/docs/lib/content.ts`：将硬编码 `version` 常量升级为 `"0.5.0"`，同步更新 `/components/client-tools` 与 `/docs` 介绍说明。
  - `apps/docs/content.ts`：同步更新所有硬编码 `0.4.0` 安装路径与旧工具名 `form_get_state` / `form_patch_fields` 引用，在 `/docs/ag-ui` 补充三层架构、`ui_form_*`、`useAgentStateBridge` 与 `collectionOps` 说明。
  - `README.md`：同步更新当前版本号（`0.5.0`）、本地 Registry 地址（`/r/0.5.0/`）、迁移说明索引（新增 `docs/migration-0.5.0.md`）与 AG-UI 能力简介。
  - `docs/migration-0.5.0.md`：编写 `0.5.0` 升级说明，**重点标注**：
    1. `useAgentFormBridge` 默认 `toolPrefix` 由 `"form"` 变更为 `"ui_form"`（注册 `ui_form_get_state` / `ui_form_patch_fields`）；
    2. 若渠道 System Prompt 写死了 `form_patch_fields` / `form_get_state`，需同步更新提示词，或在代码中显式传 `toolPrefix: "form"` 保持原名；
    3. 列出 3.6 节完整公开类型兼容矩阵（`confirmBeforeApply`、`FormPatchHistoryEntry`、`undoLastAiPatch`、`forceUndoLastAiPatch`）；
    4. 新增 `useAgentStateBridge` 与 L1 纯函数原语。
  - `package.json`、`apps/docs/package.json`、`apps/vite-example/package.json`、`packages/registry/package.json`：版本递增至 `0.5.0`。
  - **Registry 构建生成产物**：`registry.json` 与 `apps/docs/public/r/0.5.0/`（确认 `apps/docs/public/r/0.4.0/` 零改动、保持冻结）。
  - `tests/docs-content.test.ts`：回归验证文档搜索、章节完整与新版本号 `0.5.0` 安装命令。
- **输出与完成标准（DoD）**：
  - 全部自动化验收门禁与人工/浏览器验收通过（见下文总验收清单）。

### 总体完成定义（Definition of Done）与验收清单

1. **自动化验证门禁（全部必过）**：
   - `pnpm test`（全量单元测试 + E2E 测试 + 文档内容测试）
   - `pnpm check`、`pnpm lint`、`pnpm contracts:check`
   - `pnpm registry:build`（不带 `REGISTRY_DEV` 最终校验：确认 `agent-client-tools` 继续通过重型依赖门禁、零 PDF/Office/ECharts 依赖，且 `git diff apps/docs/public/r/0.4.0` 为空）
   - 先启动本地 Registry 服务 `pnpm registry:serve`（4602 端口），再执行 `pnpm verify:install`（验证 Next.js + Vite 双宿主通过真实 shadcn CLI 安装 `agent-client-tools` 与 `agent-form-demo` 并完成类型检查与构建）
   - `pnpm build:docs` & `pnpm build:vite`
2. **浏览器与人工验收（必跑 + 条件项）**：
   - **必跑**：启动文档站 `pnpm dev`（4600 端口）后执行 `pnpm check:docs-browser`，验证搜索（含 `"AG-UI"` / `"短期 token"`）、明暗主题、移动导航与 0 条 console/pageerror；
   - **人工功能验收**（访问 `/examples` 切换「对话填表」及访问 `/docs/ag-ui`）：
     - 预期 1：发送自然语言指令同时修改标量与单条费用明细 → 左侧表单实时更新、仅被 AI 修改的字段与明细行高亮、`revision` 递增；
     - 预期 2：用户手动编辑另一字段后点击「撤销 AI 填写」→ 仅撤销 AI 改动，用户刚手改的字段完整保留；
     - 预期 3：在筛选条件栏演示中发送增量筛选指令 → 保留已有筛选条件并增量合并（`mergeMode: "merge"`）。
   - **发布前条件项**：若执行环境具备真实 Chromium 102 可执行文件（`CHROMIUM102_PATH`），补跑 `pnpm check:browser` 验证旧内核兼容性。

---

## 六、风险控制、分阶段合入与回滚方案

1. **渐进式 3-PR 合入策略（最小化变更与回滚半径）**：
   - **PR1（Phase 1）**：纯新增 L1 纯函数文件与单测，零侵入现有运行路径；若发现问题可直接单 commit 回滚。
   - **PR2（Phase 2）**：切换 L2/L3 实现并同步全部 E2E 与 mock-client 回归测试，确保合入后主干持续全绿；若发现集成问题可独立回滚 PR2 而不丢失 L1 成果。
   - **PR3（Phase 3）**：集中处理演示升级、文档版本同步与 `0.5.0` Registry 快照生成。
2. **宿主升级异常时的两级降级/回退路径**：
   - **一级就地降级（不回退版本）**：若升级 `0.5.0` 后渠道 System Prompt 尚未更新导致模型仍寻找旧工具名 `form_patch_fields`，宿主只需传入 `toolPrefix: "form"` 即可立即恢复旧工具名；同时写工具继续兼容旧版 RFC 6902 `ops` 入参，无需等待模型提示词切换完成。
   - **二级快照回退**：已发布的 `/r/0.4.0/` Registry 目录保持永久不可变，任何接入方遇到不可预期问题均可将 shadcn 安装地址固定回退至 `/r/0.4.0/`。
3. **Registry 不可变快照操作边界**：
   - 在 `0.5.0` 公开发布前的本地迭代阶段，如需反复重建候选产物，显式使用 `REGISTRY_DEV=1 pnpm registry:build`；
   - PR3 最终合入前必须清理临时脏变更并以不带 `REGISTRY_DEV` 的方式验证构建幂等性，且严格核验 `/r/0.4.0/` 与 `/r/0.3.0/` 无任何文件改动。

---

## 七、已确认核心决策汇总

| 编号 | 决策项 | 定稿结论 |
| --- | --- | --- |
| D1 | 写工具契约与数量 | 恒定 2 个工具（`get_state` + `patch_fields`）；主写语法收敛为正交的 **Merge Patch（`fields` + `unsetFields`）+ `collectionOps`**（RFC 6902 `ops` 保留为兼容入参），单次调用原子完成标量 + 集合更新 |
| D2 | 桥接分层 | 砍掉平行的 `useAgentFilterBridge`，收敛为 **L1 纯函数原语 → L2 `useAgentStateBridge`（通吃筛选/面板/任意状态）→ L3 `useAgentFormBridge`（RHF 薄适配）** |
| D3 | `useAgentFormBridge` 默认前缀 | `0.5.0` 切换为 `"ui_form"`；作为受控破坏性变更写入 `docs/migration-0.5.0.md`（提醒检查渠道 System Prompt，或显式传 `toolPrefix: "form"` 兼容） |
| D4 | 并发冲突与撤销真理 | 区分会话前未保存 vs 推理期竞态（精确到 `keyField + property` 交集）；撤销改用 **`deepEqual(current, applied)`（兼容 `Date`/`NaN`）+ 多 Op 的 LIFO 逆序回滚 + 主键确定性回滚 + 无法确定时诚实降级 `unrevertableFields`** |
| D5 | 安全、导航与 32 KiB 边界 | `navigation-guard` 仅导出框架无关纯函数与错误码；`remove` 默认禁子串模糊删除；配置 `collectionFields` 默认 `maxInlineItems = 20`、`get_state` 上限 `limit <= 50`、`ambiguousCandidates <= 10`，叠加 **28 KiB UTF-8 字节级预算兜底** |
| D6 | 异步状态与 Schema 降噪 | `patchHandler` 直接基于计算出的 `nextState` 构造 `updatedContext`（规避 React `useState` 异步重渲染陈旧快照死循环）；`replace` 模式基于 `initialState` 保留受保护字段；未配置 `collectionFields` 时从 `inputSchema` 省略 `collectionOps` |
