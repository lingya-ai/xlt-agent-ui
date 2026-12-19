# 0.6.0 升级说明（AG-UI 与上游 `xiaolingtong-fe` 单一真源收敛及实时鉴权加固）

版本 `0.6.0` 继续基于 `@lingya-ai/agents-sdk@1.2.0`（OpenAPI 契约 `1.2.0`），将 `agent-client-tools` 的核心实现按上游 `xiaolingtong-fe/packages/ai` 的目录结构收敛至 `packages/registry/src/ai/client-tools/` 与 `packages/registry/src/ai/lib/json-patch.ts`，并保留 `packages/registry/src/openapi/client-tools/` 作为 **100% 向后兼容导出壳**。历史已发布的 `/r/0.5.1/`、`/r/0.5.0/`、`/r/0.4.0/` 与 `/r/0.3.0/` 快照保持冻结不可变。

## 核心架构变更：单一真源（SSOT）与自动同步收敛

1. **目录结构对齐上游 `xiaolingtong-fe/packages/ai`**：
   - **8 个纯拷贝核心模块**（零宿主/API 耦合，未来随 `pnpm sync:upstream` 机械同步）：
     - `ai/lib/json-patch.ts`
     - `ai/client-tools/{ui-contract,state-patch,collection-ops,undo-stack,client-tool-registry,state-bridge,hooks}.ts(x)`
   - **2 个极薄 SDK 适配模块**（纳入 `FORCE_MERGE`）：
     - `ai/client-tools/types.ts`：映射至 `@lingya-ai/agents-sdk/browser` 类型；
     - `ai/client-tools/client-tool-dispatcher.ts`：支持 `fetchStatus` / `submitResult` 回调注入与 `client.interactions.*` 默认兜底。
   - **向后兼容导出壳**：`openapi/client-tools/index.ts` 及所有既有子路径文件改为薄 re-export，外部已安装的 `@/components/xlt-agent/openapi/client-tools` 零破坏升级。
2. **上游同步规则加固**（`scripts/upstream/overrides.ts`）：
   - 新增 `INTENTIONAL_DROP_PREFIXES = ["packages/ai/src/advisor/"]`，将灵涯 SaaS 内部产品的悬浮顾问壳与第一方签票逻辑明确排除在对外 OpenAPI Registry 之外。

## 新增核心能力（全部向下兼容）

1. **最小暴露 + 防 TOCTOU 实时鉴权（`authorize` / `authorizeRead` / `authorizeWrite` / `readOnly`）**：
   - `useAgentClientTool` 新增 `authorize?: () => ToolAuthorizationResult`（支持 `boolean` 或 `{ allowed: boolean; reason?: string }`）；
   - `ClientToolRegistry.listToolDefinitions()` 自动剔除无权工具（最小暴露，且鉴权异常时 fail-closed）；
   - `ClientToolDispatcher` 在调度执行 `handler` 前二次复核 `authorize()`，会话期间撤权时拒绝执行本地副作用并立即回传 `status: "REJECTED"` 与 `output.code = "permission_denied"`；
   - `useAgentStateBridge` / `useAgentFormBridge` 新增 `readOnly`、`authorize`、`authorizeRead`、`authorizeWrite` 选项，只读或无写权时不注册 `${toolPrefix}_patch_fields`。
2. **无 Provider 优雅降级**：
   - `useAgentClientContext` 与 `useAgentClientTool` 改用 `useOptionalClientToolRegistry()`，使业务表单与面板组件复用到未挂载 `AgentProvider` / `ClientToolProvider` 的页面时静默跳过而不崩溃。
3. **消除内联数组重复注册抖动与全上下文 28 KiB 守卫**：
   - `useAgentStateBridge` 通过 `EMPTY_STRING_LIST` 与 ref 稳定化 `excludeFields` / `readOnlyFields` / `allowedFields` / `inputSchema`；
   - `ClientToolRegistry.normalizeClientContext()` 统一对 `state` 施加 `guardPayloadBudget`（28 KiB UTF-8），并将 `type` 正则严格对齐后端 `/^[a-zA-Z0-9._-]{1,32}$/`。
4. **`ClientToolDispatcher` 传输回调解耦**：
   - 支持显式传入 `fetchStatus` 与 `submitResult` 回调（`AgentProvider` 已默认注入），同时完全兼容仅传 `client` 的既有调用方式。
5. **聊天运行时 AG-UI 边界修复与探针开关**：
   - 修复 `useChat` 在 `placement: "STEER"` 与 `goalMode: true` 下剥离 `clientTools` / `clientContext`，并在 `planMode: true` 下过滤显式传入的写类工具；
   - 修复 `useChatMessages` 在重放边界事件（`attemptEventCount === replayBoundary`）提前重置 `replaying = false` 导致边界处 `ToolExecutionAwaitingClientAction` 漏判 `isReplayOrReconnect = true` 的隐患；
   - 补齐 `message-disclosure-policy.ts` 中 `AssistantToolEvent` 对 `AiChatAwaitingClientActionBriefEvent` 的类型归类；
   - 新增 `AiChatContextOptions.enableStreamProbe`（默认 `true`），一次性令牌场景可设为 `false` 减少 `/chat/stream-probe` 令牌消耗。

## 兼容性说明

- **零破坏性变更**：所有 `0.5.x` 公开 API、导入路径、默认工具前缀（`ui_form_*` / `ui_state_*`）与单测均保持向后兼容。
- 如需回退至上一版本源码，可将 shadcn CLI 安装地址固定指向冻结快照 `/r/0.5.1/`。
