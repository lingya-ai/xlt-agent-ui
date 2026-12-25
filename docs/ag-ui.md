# AG-UI 协同交互完整能力说明

除标准的灵通 AI 对话与工作台 UI（`AgentChat`、`AgentChatWorkbench`、会话目录、目标模式、审批、定时日程、语音、文件预览与 SQL 图表）外，XLT Agent UI 原生支持 **AG-UI（Agent-User Interaction）** 协同交互模式。它让 Agent 不再局限于独立聊天窗，而是可以实时读取外部业务页面的内存态，并在受控边界内反向调用前端工具，安全地操控受控表单、大列表集合、筛选工作台、抽屉或业务路由。

本文档对应核心实现位于 [`packages/registry/src/ai/client-tools/`](../packages/registry/src/ai/client-tools/state-bridge.tsx) 与 [`packages/registry/src/ai/lib/json-patch.ts`](../packages/registry/src/ai/lib/json-patch.ts)（通过 [`packages/registry/src/openapi/client-tools/index.ts`](../packages/registry/src/openapi/client-tools/index.ts) 保持统一公开导出），在线文档入口为 `/docs/ag-ui`，组件参数与交互演示入口为 `/components/client-tools`。

---

## 1. 双模式定位与 OpenAPI 1.2.0 协议链路

| 维度 | 标准灵通 AI UI | AG-UI 协同交互 |
| --- | --- | --- |
| 适用场景 | 独立智能体对话窗、多会话工作台、制品预览、目标控制与定时日程 | 将 Agent 嵌入已有业务页面，对话式填表、微调大集合、联动筛选与触发前端交互 |
| 交互方向 | 用户向服务端发起对话，前端消费流式输出、审批与工作区产物 | 双向协同：前端上报实时 `clientContext`，模型通过 `clientTools` 反向调用前端执行并回传结果 |
| 核心协议 | OpenAPI 对话流、会话管理、目标/日程/工作区接口 | OpenAPI 1.2.0 `clientTools` / `clientContext`、`tool-execution-awaiting-client-action`、`GET /client-tool/{callId}/status` 与 `POST /client-tool/result` |
| 代表条目 | `agent-chat`、`agent-chat-workbench`、`agent-goal`、`agent-files`、`agent-sql` | `agent-client-tools`、`agent-form-demo` |

该能力基于小灵通 OpenAPI 1.2.0+ 与 `@lingya-ai/agents-sdk@1.3.0` 原生实现，直接复用同一套渠道地址、服务端 HMAC 签名与一次性 `X-OpenAPI-Token` 认证体系，**无需额外部署第三方 AG-UI 网关**，完整覆盖四类 AG-UI 核心范式：

1. **共享状态（Shared State）**：通过 `clientContext` 随消息与工具回执上报脱敏后的页面内存态、脏字段路径、校验错误与单调修订号（`revision`），支持多上下文自动聚合为 `composite` 快照。
2. **前端工具调用（Frontend Tools）**：通过 `clientTools` 动态声明页面可用工具及其 JSON Schema；模型调用时由服务端下发 `tool-execution-awaiting-client-action` 事件，前端本地执行并回传结果。
3. **增量更新（Merge Patch + 语义化 `collectionOps`）**：标量与嵌套对象默认部分合并（`fields` + `unsetFields`），大列表支持单点语义增量操作（`add` / `update` / `upsert` / `remove`），同时兼容 RFC 6902 JSON Patch（`ops`）。
4. **人机协同（Human-in-the-Loop）**：支持写入前人工确认回调（`confirmBeforeApply`）、字段/行属性级并发冲突隔离、AI 修改字段高亮与值比对驱动的单步无损撤销（`undoLastAiPatch`）。

### 端到端协议时序

```mermaid
sequenceDiagram
  participant Page as 宿主页面 / Hooks
  participant Reg as ClientToolRegistry
  participant Disp as ClientToolDispatcher
  participant Server as 小灵通 OpenAPI 1.2.0

  Page->>Reg: 注册 clientContext 与 clientTools
  Page->>Server: POST /chat（携带过滤后的 clientTools 与 clientContext）
  Server-->>Disp: SSE / WS: tool-execution-awaiting-client-action (callId, toolName, arguments)
  opt 断线重连或页面刷新回放 (isReplayOrReconnect = true)
    Disp->>Server: GET /client-tool/{callId}/status（新一次性令牌）
    Server-->>Disp: { pending: boolean }
    Note over Disp: pending !== true 时标记 SKIPPED_STALE 直接跳过
  end
  Disp->>Page: 执行 handler(args, meta)（权限 / 冲突 / 确认 / 预演 / Zod）
  Page-->>Disp: { status, output, errorMessage, updatedContext }
  Disp->>Server: POST /client-tool/result（新一次性令牌）
  Server-->>Page: 唤醒服务端，继续流式生成后续回复
```

---

## 2. 三层正交架构与安装

自 `0.5.0` 起，`agent-client-tools` 按第一性原理划分为三层正交架构（加底层原子 Hook 与运行时基础设施），宿主可按需选用任意层级：

| 层级 | 核心导出 | 框架依赖 | 适用场景 |
| --- | --- | --- | --- |
| **L1 纯函数原语** | `applyMergePatch`、`applyCollectionOps`、`queryCollectionItems`、`applyUndoStep`、`StateUndoStack`、`evaluateNavigationGuard`、`buildUiToolDescription`、`guardPayloadBudget`、`applyJsonPatch` | 零 React / RHF / 路由依赖 | 自研复杂表单引擎、自定义 `ui_*` 工具、多端复用逻辑或纯单测 |
| **L2 通用状态桥接** | `useAgentStateBridge` | 仅依赖 React | 筛选工作台（`mergeMode`）、`useState`、Zustand、URL 查询态与任意受控状态 |
| **L3 表单薄适配** | `useAgentFormBridge` | React + `react-hook-form` | 业务审批单、报销单、配置表单，自动订阅 RHF v7 脏字段与错误 |
| **底层原子 Hook** | `useAgentClientTool`、`useAgentClientContext` | 仅依赖 React | 注册任意非表单前端动作（切换 Tab、打开抽屉、跳转路由）与轻量上下文 |
| **运行时基础设施** | `AgentProvider`、`RootAdvisorHost`、`AdvisorRuntimeProvider`、`ClientToolProvider`、`ClientToolRegistry`、`ClientToolDispatcher` | Provider 内置 | 动态挂载/卸载、三态悬浮宿主、模式过滤、`callId` 幂等去重与回放状态校验 |

### 安装命令

`agent-client-tools` 与 `agent-advisor` 均受重型依赖门禁守护，不会隐式引入 PDF、Office 或 ECharts：

```sh
pnpm dlx shadcn@4.22.1 add http://localhost:4602/r/0.10.0/agent-client-tools.json
# 可选：安装嵌入式三态悬浮 AI 顾问根宿主与画布协同横幅
pnpm dlx shadcn@4.22.1 add http://localhost:4602/r/0.10.0/agent-advisor.json
# 可选：安装本地模拟的 AG-UI 对话式填表或嵌入式 AI 顾问演示
pnpm dlx shadcn@4.22.1 add http://localhost:4602/r/0.10.0/agent-form-demo.json
pnpm dlx shadcn@4.22.1 add http://localhost:4602/r/0.10.0/agent-advisor-demo.json
```

`AgentProvider` 已内置挂载 `ClientToolProvider`、`ClientToolRegistry` 与 `ClientToolDispatcher`，并暴露两个可选属性用于跨子树共享或审计监控：

- `clientToolRegistry?: ClientToolRegistry`：传入外部注册表实例（省略时自动按 `identityKey` 创建独立作用域）。
- `onClientToolExecution?: (record: ClientToolExecutionRecord) => void`：监听每次工具调度的生命周期记录（`status`: `"PENDING" | "SUCCESS" | "ERROR" | "REJECTED" | "SKIPPED_STALE"`）。

---

## 3. 底层原语：自定义工具与共享上下文

### `useAgentClientContext`

- **签名**：`useAgentClientContext({ id?, enabled = true, getContext })`
- **稳定引用与优雅降级**：`getContext` 通过 ref 保持最新，不会因为状态刷新导致频繁反注册/重注册，StrictMode 下采用内部令牌防误删；底层使用 `useOptionalClientToolRegistry()`，在未包裹 `AgentProvider` / `ClientToolProvider` 时静默跳过不抛错。
- **元数据规范化与 28 KiB 预算**：`type` 匹配 `/^[a-zA-Z0-9._-]{1,32}$/`（≤ 32 字符，非法时回落 `"host"`），`revision` ≤ 64 字符，`summary` ≤ 1000 字符，并对 `state` 统一执行 `guardPayloadBudget`（28 KiB UTF-8）兜底。
- **多上下文 `composite` 聚合**：同一页面同时挂载多个上下文时，自动聚合为 `type: "composite"`，`revision` 拼接为 `ctxId1:rev-2|ctxId2:rev-5`，并在 `state` 中保留全部子状态。

### `useAgentClientTool`

- **签名**：`useAgentClientTool({ name, description, inputSchema, readOnly = false, timeoutSeconds = 60, enabled = true, authorize?, handler })`
- **实时权限判定（`authorize`）**：支持返回 `boolean` 或 `{ allowed: boolean; reason?: string }`。`ClientToolRegistry` 在组装 `clientTools` 时自动剔除无权工具（最小暴露），`ClientToolDispatcher` 在调度执行前二次复核（防 TOCTOU，撤权时直接上报 `REJECTED` + `code: "permission_denied"`）。
- **命名与 Schema 约束**：`name` 必须满足 `CLIENT_TOOL_NAME_REGEX`（`/^[a-zA-Z][a-zA-Z0-9_-]{0,55}$/`，字母开头，长度 1~56），与后端 `ClientToolNaming` 严格一致；推荐使用 `ui_` 前缀。`description` 长度为 `1–1024` 字符；`inputSchema` 根节点必须为 `type: "object"`、单工具序列化 `<= 16 KiB` 且 JSON 容器（Object/Array）嵌套深度 `<= 24` 层（基本类型叶子不计为嵌套层）；`timeoutSeconds` 范围为 `5–300` 秒（默认 `60` 秒）。
- **回调参数**：`handler(args, meta)` 中 `meta` 提供 `callId`、`toolCallId`、`conversationId`、`messageId` 与 `signal`。
- **返回值**：`{ status?: "SUCCESS" | "ERROR" | "REJECTED", output?: Record<string, unknown> | null, errorMessage?: string | null, updatedContext?: ClientContextInput | null }`；未传 `updatedContext` 时调度器自动重新采集当前注册表快照。

---

## 4. L2 通用状态桥接（`useAgentStateBridge`）

`useAgentStateBridge` 不绑定任何表单库，统一承接 `useState`、Zustand、筛选面板与自定义草稿源。

### 自动注册的两类工具

| 工具名（默认前缀 `ui_state`） | `readOnly` | 核心入参 | 说明 |
| --- | --- | --- | --- |
| `${toolPrefix}_get_state` | `true`（计划模式可用） | `fields?`、`collectionField?`、`search?`、`offset?`、`limit?` | 返回最新内存态、脏字段与 `revision`；支持按点路径摘取字段，或对大集合执行关键字分页检索（`limit` 默认 20，最大 50）。 |
| `${toolPrefix}_patch_fields` | `false`（计划模式屏蔽） | `baseRevision`（必填）、`reason?`、`mergeMode?`、`fields?`、`unsetFields?`、`collectionOps?`、`ops?` | 依次执行互斥校验 → 字段权限守卫 → 并发冲突检测 → 可选人工确认 → 副本原子预演 → Zod 校验 → 写回宿主并递增修订号。 |

### 核心参数与返回值

- **状态源对接**：`stateName`、`contextType = "state"`、`toolPrefix = "ui_state"`、`state?`（受控值）、`getState`、`applyState(nextState, meta)`、`subscribe?`（如 Zustand `store.subscribe`）。
- **读写分离与实时鉴权**：支持 `readOnly = false`、`authorize?`、`authorizeRead?` 与 `authorizeWrite?`；只读模式或无写权时不注册写工具 `${toolPrefix}_patch_fields`，已注册时绑定实时 `authorize` 防 TOCTOU。
- **合并基线**：`initialState?` / `getInitialState?`、`defaultMergeMode = "merge"`。`mergeMode: "replace"` 基于初始状态重设可写字段，自动保留 `readOnlyFields` 与 `excludeFields` 的当前值。
- **返回值**：`{ revision, aiModifiedFields, clearAiHighlights, canUndo, undoLastAiPatch, forceUndoLastAiPatch, history }`。
- **关键不变量**：`patchHandler` 直接基于本次预演通过的 `working` 对象构造 `updatedContext`，彻底规避 React `useState` 异步重渲染导致的陈旧回读死循环。

---

## 5. L3 表单适配（`useAgentFormBridge`）与 `collectionOps`

`useAgentFormBridge` 是构建在 `useAgentStateBridge` 之上的 `react-hook-form` v7 薄适配层：

- **默认前缀**：`0.5.0` 起默认 `toolPrefix = "ui_form"`（注册 `ui_form_get_state` 与 `ui_form_patch_fields`）；需兼容 `0.4.0` 提示词可显式传 `toolPrefix: "form"`。
- **脏字段与错误订阅**：渲染期显式读取 RHF v7 `form.formState.dirtyFields`、`errors` 与 `defaultValues`，递归展平 `dirtyFieldNames` 与 `hasUnsavedChanges`。
- **精准落盘**：按变更路径逐字段或按集合调用 `form.setValue(..., { shouldDirty: true, shouldTouch: false, shouldValidate: true })`，单步撤销绝不调用整表 `form.reset`。

### `collectionFields` 配置选项

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `keyField` | `string` | 业务主键字段名（如 `"id"`），优先用于定位、行属性级并发冲突隔离与确定性撤销。 |
| `labelFields` | `string[]` | 语义标签字段列表（默认 `["label", "name", "title"]`），用于 `matchLabel` 匹配与候选项摘要。 |
| `allowFuzzyRemove` | `boolean` | 默认 `false`，强制 `remove` 仅允许精确匹配，防止子串模糊删除误伤。 |
| `maxInlineItems` | `number` | 默认 `20`；超出阈值时 `clientContext` 自动投影为摘要，引导模型调用 `*_get_state` 分页检索。 |
| `summaryFields` | `string[]` | 超限摘要投影与 `ambiguousCandidates` 候选对象中额外保留的业务字段（自动剔除 `excludeFields`）。 |
| `itemSchema` / `patchSchema` | `Record<string, unknown>` | 可选 JSON Schema，自动注入 `collectionOps` 参数约束。 |

### `collectionOps` 四种原子操作

| 操作 | 定位方式 | 规则与边界 |
| --- | --- | --- |
| `add` | 可选 `index`（缺省追加末尾） | 插入新条目 `item`，自动过滤原型污染键。 |
| `update` | `index` / `matchKey` / `matchLabel` | 局部合并 `patch`，未传属性保留当前内存值；`matchLabel` 采用精确匹配优先 → 唯一子串匹配，多命中返回 `ambiguous_match`。 |
| `upsert` | 必填 `matchKey`（需配置 `keyField`） | 存在时局部合并 `item`，不存在时新增并补齐主键。 |
| `remove` | `index` / `matchKey` / `matchLabel` | 默认禁止子串模糊删除；未命中返回 `not_found`，多命中返回脱敏且上限截断（≤ 10 条）的 `ambiguousCandidates`。 |

单次 `*_patch_fields` 调用可同时提交标量 `fields`、`unsetFields` 与多个集合的 `collectionOps`，并在副本上**原子执行**（任一操作失败则整体回滚）；同一集合字段不能同时出现在 `fields` / `ops` 与 `collectionOps` 中（触发 `exclusive_params`）。

---

## 6. 并发冲突隔离、人机确认与无损撤销

1. **字段与行属性级并发冲突隔离**：
   - `diffStateChanges` 自动将用户编辑记录至 `touchedAtRev`（标量路径与集合 `collection::key::prop` 粒度）。
   - 解析 `baseRevision`（同时支持单上下文 `rev-N` 与多上下文 `composite` 串 `ctxId:rev-N|...`）。
   - 仅当目标写入集合与 `baseRevision` 后的用户手改存在交集时才返回 `conflict_user_edited`、`conflictFields` 与最新 `updatedContext`；编辑无关字段或其他集合行绝不误杀。
2. **写入前人机确认（`confirmBeforeApply`）**：
   - 回调接收 `preview: { ops, fields?, unsetFields?, collectionOps?, mergeMode?, reason?, meta }`。
   - 返回 `false` 时立即向服务端上报 `status: "REJECTED"`，不会空等超时。
3. **值比对驱动的单步无损撤销**：
   - `undoLastAiPatch()` 保持零参签名，直接兼容 `<Button onClick={bridge.undoLastAiPatch} />`。
   - 标量/嵌套字段通过 `deepEqual(currentValue, appliedValue)`（兼容 `Date` 时间戳与 `Object.is` 判定 `NaN`）识别用户二次编辑并跳过覆盖（记录至 `skippedUserEditedFields`）。
   - 单步多条 `collectionOps` 严格按 LIFO 逆序回滚；无 `keyField` 且数组发生结构漂移时拒绝猜测下标，诚实写入 `unrevertableFields`。
   - 需要强制覆盖回滚时可显式调用 `forceUndoLastAiPatch()`。

---

## 7. L1 纯函数原语、导航守卫与标准错误码

复杂业务宿主可直接复用以下零依赖模块（统一从 `openapi/client-tools` 导出）：

- **`state-patch.ts`**：`applyMergePatch`、`validateFieldPermissions`、`matchesFieldRule`、`omitExcludedFields`、`projectStateForContext`、`guardPayloadBudget`（默认 **28 KiB UTF-8** 预算上限，低于 SDK 32 KiB 限制）、`diffStateChanges`、`flattenDirtyFields`、`deepClone`、`deepEqual`。
- **`collection-ops.ts`**：`applyCollectionOps`、`assertExclusiveCollectionInput`、`createCollectionOpsSchema`、`queryCollectionItems`。
- **`undo-stack.ts`**：`applyUndoStep`、`StateUndoStack`。
- **`ui-contract.ts`**：
  - `evaluateNavigationGuard(input)`：框架无关脏表单导航守卫，区分 `noop_same_route`（同页同模式直接放行）、`allow_navigate`（无未保存改动允许跳转）与 `blocked_dirty_form`（返回 `dirty_form_active` 与 `dirtyForms` / `dirtyFieldNames`）。
  - `buildUiToolDescription(options)`：生成包含「职责 / 合并语义 / 脏表单边界 / 纠偏闭环」四要素的标准工具描述。
  - `UI_TOOL_ERROR_CODES`：统一错误码常量。
- **`json-patch.ts`**：`applyJsonPatch`、`encodeJsonPointer`、`decodeJsonPointer`、`getByJsonPointer`、`pointerToFieldPath`。

### `UI_TOOL_ERROR_CODES` 标准错误码表

| 错误码 | 触发场景 | 结构化输出字段 | 推荐纠偏行为 |
| --- | --- | --- | --- |
| `dirty_form_active` | 跨页或跨模式跳转时存在未保存草稿 | `dirtyForms`、`dirtyFieldNames` | 提示用户保存或确认后再跳转；同页微调直接修改草稿。 |
| `not_found` | `collectionOps` 或查询未找到目标条目/集合 | `fieldName`、`currentRevision` | 先调 `*_get_state` 分页搜索确认真实主键或标签。 |
| `ambiguous_match` | `matchLabel` 命中多条集合记录 | `ambiguousCandidates`（≤ 10 条脱敏摘要）、`totalCount` | 基于候选 `key` / `index` 发起二次精确调用或向用户澄清。 |
| `conflict_user_edited` | 写入目标与 `baseRevision` 后的用户手改相交 | `conflictFields`、`currentRevision`、最新 `updatedContext` | 阅读最新快照，保留用户手改并基于新修订号重提。 |
| `exclusive_params` | 同一集合字段同时在 `fields` / `ops` 与 `collectionOps` 中传入 | `currentRevision` | 改用单一方式（推荐仅使用 `collectionOps`）重试。 |
| `forbidden_field` | 写入 `excludeFields`、`readOnlyFields`、白名单外字段或原型污染键 | `forbiddenFields`、`currentRevision` | 移除受保护字段，仅提交允许修改的字段。 |
| `payload_too_large` | 状态或工具输出超过 28 KiB 字节预算 | 截断元数据与提示 | 改用 `*_get_state` 指定 `fields` 或集合分页检索。 |
| `permission_denied` | `ClientToolDispatcher` 调度前复核 `authorize()` 失败（防 TOCTOU 越权） | `rejected: true`、`toolName`、`reason`（`status: "REJECTED"`） | 向用户说明权限不足或已被撤销，终止重复写调用。 |

---

## 8. 协议安全约束、模式互斥与断线恢复

### `ClientToolDispatcher` 五条不变量

1. **`callId` 幂等去重**：维护执行中集合与最多 500 条已结算记录，同页签内同一 `callId` 绝不重复执行；网络中断或取消时不标记 settled，支持重连后恢复。
2. **重连/回放前置确认**：`isReplayOrReconnect === true` 时必先请求 `GET /client-tool/{callId}/status` 确认 `pending === true`；过期事件直接标记 `SKIPPED_STALE` 并跳过本地执行，绝不覆盖用户最新输入。
3. **调度前二次权限复核（防 TOCTOU）**：执行 `handler` 前再次复核 `registered.authorize()`；若会话期间权限被撤销或鉴权抛错，拒绝本地执行并立即回传 `REJECTED` + `code: "permission_denied"`。
4. **异常必回传**：工具未注册、组件已卸载、鉴权拒绝、`handler` 抛错或用户拒绝一律回传 `ERROR` / `REJECTED`，立即唤醒服务端避免空等 60s 超时。
5. **一次性令牌安全与传输解耦**：支持显式注入 `fetchStatus` / `submitResult` 回调或默认走 `client.interactions.*`，每次请求均签发新的单次 `X-OpenAPI-Token`，不缓存或复用令牌；对一次性令牌签发频次敏感的宿主可在 `AgentProvider` 传入 `options={{ enableStreamProbe: false }}` 关闭 `/chat/stream-probe` 探针。

### 对话模式自动过滤

| 发送模式 | `clientTools` | `clientContext` | 说明 |
| --- | --- | --- | --- |
| 普通对话 | 上报全部工具（读 + 写） | 正常上报 | 启用完整 AG-UI 双向协同 |
| `planMode` | **仅上报 `readOnly: true` 工具** | 正常上报 | 允许计划阶段只读勘查页面状态，屏蔽写操作防 400 |
| `goalMode` | 自动省略 | 自动省略 | 与后端目标模式互斥，避免触发 400 |
| `STEER` | 自动省略 | 自动省略 | 保持纠偏指令轻量 |

### 字段安全边界

- **`excludeFields`**：支持精确路径、前缀路径与数组通配（如 `"items.*.secret"`），从上下文快照、检索结果与歧义候选中递归剔除，并在写入时以 `forbidden_field` 拒绝。
- **`readOnlyFields`**：对 AI 可见但禁止写入，在 `mergeMode: "replace"` 下自动保留当前值。
- **`allowedFields`**：写入白名单，未命中字段一律拒绝。
- **原型链污染防护**：入口强制拦截 `__proto__`、`constructor` 与 `prototype`。

### 服务端协议体量、Schema 嵌套深度与熔断限额

| 约束维度 | 服务端硬上限（`ClientToolNaming`） | 前端应对策略 |
| --- | --- | --- |
| `clientTools` 数量与总大小 | 单回合最多 `20` 个工具，序列化合计 `<= 128 KiB` | 按当前挂载组件动态声明/注销工具 |
| 单工具 `description` / `timeoutSeconds` | `description` `1–1024` 字符；`timeoutSeconds` `5–300` 秒（默认 `60` 秒） | 使用 `buildUiToolDescription` 生成精炼四要素描述 |
| 单工具 `inputSchema` 体积与深度 | 根节点 `type: "object"`，单工具 `<= 16 KiB`；**JSON 容器（Object/Array）最大嵌套深度 `<= 24` 层（基本类型叶子值不计为嵌套层）** | 完整覆盖 `collectionOps` + 嵌套 `itemSchema` + `enum` 及多层嵌套 `fields` 的标准 Schema，无需业务方临时深度压缩 |
| `clientContext` 快照体积 | 整包序列化 `<= 64 KiB`（`type` `1–32`、`revision` `<= 64`、`summary` `<= 1000`） | 大集合默认超 `20` 条自动摘要投影，并由 `guardPayloadBudget` 按 `28 KiB` 兜底 |
| 回执 `output` / `arguments` / `errorMessage` | `output` `<= 32 KiB`、`arguments` `<= 32 KiB`、`errorMessage` `<= 2000` 字符 | `guardPayloadBudget` 预留 `4 KiB` 安全余量，超限时裁剪并引导分页检索 |
| 连续超时熔断 | 同一回合连续 `2` 次超时触发 `[CLIENT_TOOL_CIRCUIT_OPEN]` 短路 | 异常、未注册或用户取消立即回传 `ERROR` / `REJECTED`，防止空等触发熔断 |
