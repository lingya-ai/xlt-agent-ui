# 0.4.0 升级说明（OpenAPI 1.2.0 AG-UI 协同交互、客户端工具与对话式填表）

版本 `0.4.0` 基于 `@lingya-ai/agents-sdk@1.2.0`（OpenAPI 契约 `1.2.0`，81 个 HTTP 操作 + WebSocket），在保留原有**标准灵通 AI UI**（聊天、工作台、目标、审批、预览等）的基础上，新增 **AG-UI（Agent-User Interaction）协同交互**支持——面向外部业务系统的 **Client-Side Tools（客户端工具）** 与 **Host Context（宿主上下文快照）** 完整前端适配，同时保持 `0.3.0` 已发布 Registry 快照不可变。

> 说明：本项目的 AG-UI 能力基于小灵通 OpenAPI 1.2.0 原生渠道协议（`clientTools`、`clientContext`、`tool-execution-awaiting-client-action`、`/client-tool/{callId}/status`、`/client-tool/result`）实现共享状态、前端工具调用、RFC 6902 JSON Patch 增量同步与人机确认交互，复用同一套 HMAC 签名与一次性令牌体系，无需额外接入第三方 AG-UI 网关。

## 新增能力

1. **协议层（Layer A）**：
   - 接入 `AiChatInput.clientTools` / `AiChatInput.clientContext`、`tool-execution-awaiting-client-action` 事件与 `clientToolExecution` 工具扩展。
   - 新增 `useFetchClientToolStatus`（`GET /client-tool/{callId}/status`）与 `useSubmitClientToolResult`（`POST /client-tool/result`，固定 `200 OK`）。
   - `useChat` 在发送普通用户消息时自动通过 `AgentProvider` 注入当前页面的 `clientTools` / `clientContext`；`STEER` / `goalMode` 自动省略；`planMode` 下仅上报只读工具（`readOnly: true`）。
   - `useChatMessages` 收到 `tool-execution-awaiting-client-action` 时准确透传 `isReplayOrReconnect`（覆盖 Redis Stream `0-0` 断线重连与页面刷新恢复）。
2. **宿主业务适配层（Layer B，`agent-client-tools` 条目）**：
   - `ClientToolRegistry`：多组件 StrictMode 安全注册/注销与模式过滤。
   - `ClientToolDispatcher`：`callId` 幂等去重、重连前置 `/status` 核验、未注册/异常/拒绝必回传唤醒服务端。
   - `json-patch.ts`：零第三方 npm 依赖的 RFC 6902（`add`/`replace`/`remove`）+ RFC 6901 实现，内置原型链污染防护与原子回滚。
   - `useAgentClientContext` / `useAgentClientTool` / `useAgentFormBridge`（开箱即用 `react-hook-form` + `zod` 对话填表，支持乐观并发 `revision` + `userTouchedAtRev` 冲突保护、敏感/只读字段隔离、AI 修改高亮与一键撤销）。
3. **新增 Registry 条目与交互演示**：
   - `agent-client-tools`（轻量条目，受重型预览/图表依赖门禁守护）
   - `agent-form-demo`（对话式差旅报销单本地模拟演示）
   - `scripts/build-registry.ts` 改为从 `provenance/sdk.json` 动态写入 `contractVersion` 与 `sdkVersion`。

## 升级注意事项

- 若你的宿主页面开启了 `planMode`，写类客户端工具（`readOnly: false`）会被前端自动过滤且服务端拒绝，防止计划模式下修改外部表单。
- 浏览器仍严格遵循一次性 `X-OpenAPI-Token` 原则：`/client-tool/{callId}/status` 与 `/client-tool/result` 每次调用均通过 SDK 自动向 `tokenProvider` 获取新令牌，不得缓存复用。
- 本地未发布 npm 前，可在相邻 `openapi-sdk/lingya-agents-sdk-typescript` 执行 `npm pack` 放入 `.cache/sdk/lingya-ai-agents-sdk-1.2.0.tgz` 进行复现与验证。
