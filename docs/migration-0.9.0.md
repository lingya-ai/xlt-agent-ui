# 0.9.0 升级说明（正式纳入嵌入式 AI 顾问标准体系 `agent-advisor`）

版本 `0.9.0` 继续基于 **`@lingya-ai/agents-sdk@1.3.0`**（OpenAPI 契约 `1.3.0`），正式将上游 `xiaolingtong-fe/packages/ai/src/advisor/` 纳入 `xlt-agent-ui` 标准规范体系并完成 OpenAPI SDK 化适配，新增 `agent-advisor` 与 `agent-advisor-demo` 两个 Registry 条目。历史已发布的 `/r/0.8.0/`、`/r/0.7.0/`、`/r/0.6.0/`、`/r/0.5.1/`、`/r/0.5.0/`、`/r/0.4.0/` 与 `/r/0.3.0/` 快照保持冻结不可变。

## 核心变更

1. **新增标准条目 `agent-advisor`（统一出口 `openapi/advisor`）**：
   - **根布局常驻宿主与身份隔离**：`RootAdvisorHost` 与 `WorkspaceAdvisorSync` 永久保持业务 `{children}` 树层级不变，按 `productKey:tenantId:userId` 隔离跨产品/跨租户/跨用户运行时；未登录或后端返回 `enabled/visible/configured=false` 时零 DOM、零签票请求且 `--xlt-ai-dock-width` 强制归零。
   - **SDK 双接入模式**：`AdvisorRuntimeProvider` 与 `createAdvisorAgentsClient` 完全基于 `@lingya-ai/agents-sdk/browser` 的 `AgentsClient` 驱动，既支持同源签票引导模式（兼容标准 `baseUrl + channelId` 与上游 `apiBasePath`，每次请求强制 `cache: "no-store"` 实时申领一次性 `X-OpenAPI-Token`），也支持直接注入外部 `AgentsClient` 或 `createClient` 工厂；强制锁定 `streamTransport="sse"` 与 `enableStreamProbe=false`。
   - **三态悬浮窗与 Chromium 102 兼容**：`FloatingAdvisorWindow`、`FloatingAdvisorStateProvider` 与 `advisor-geometry` 提供收起态可拖拽悬浮球、自由拖拽 + 6 向缩放悬浮态、右侧 24px 磁吸停靠态（窄桌面屏保障主画布 ≥ 520px）与移动端 `84vh` 抽屉，单实例常驻 `<AgentsChat />` 收起不断流。
   - **画布协同桥接与动态导航守卫**：`AdvisorBridgeProvider`、`PendingNavigationBanner`、`CanvasUndoBanner`、`useRegisterDirtyForm`、`useRegisterAdvisorNavigation`、`evaluateRegisteredAdvisorNavigation`（默认禁止 `/admin` 并支持可选 `forbiddenPrefixes` 扩展）以及 `AdvisorTriggerButton` / `AdvisorDiagnoseButton`。
2. **服务端签票辅助函数（`agent-server`）**：
   - `openapi/presign.server.ts` 新增 `createAdvisorTokenHandler`，支持鉴权、动态可用性检查 `resolveAvailability` 与 HMAC 单次签票，直接输出符合 `advisorTokenResponseSchema` 的标准响应。
3. **本地模拟演示与配套增强**：
   - 新增 `agent-advisor-demo`（`examples/advisor-demo.tsx`）并在文档站新增 `/components/advisor` 与 `/examples` 嵌入式 AI 顾问演示；
   - `AgentsChat` 补齐 `workspaceStateIdentity`、`workspaceStateKey`、`workspaceStateMode` 与 `input.draftScopeKey` 作用域隔离透传；
   - `styles/agent.css` 补充移动端遮罩默认值 `--overlay: rgba(0, 0, 0, 0.45)`；
   - `i18n/messages.ts` 新增 `ai-advisor` 双语字典，`provenance/upstream.json` 全量纳管 10 个 `ai/advisor/*` 规范文件并保持 0 漂移。

## 兼容性与升级注意

- 本版本完全兼容 `@lingya-ai/agents-sdk@1.3.0`，无破坏性 API 变更。
- `agent-advisor` 已纳入重型依赖门禁，不会隐式引入 PDF、Office 或 ECharts。
- 如需回退至上一版本源码，可将 shadcn CLI 安装地址固定指向冻结快照 `/r/0.8.0/`。
