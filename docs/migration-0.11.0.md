# 0.11.0 升级说明（升级 `@lingya-ai/agents-sdk@1.6.0` 与同步上游 3.3.5 扩展图表体系）

版本 `0.11.0` 将底层 SDK 与 OpenAPI 契约升级至 **`@lingya-ai/agents-sdk@1.6.0`**（契约 `1.6.0`），并同步上游 `xiaolingtong-fe` `master@0e965057`（`3.3.4` 补齐 + `3.3.5` 全部 AI 与图表能力）。历史已发布的 `/r/0.10.1/`、`/r/0.10.0/`、`/r/0.9.1/` 等快照保持冻结不可变。

## 核心变更

1. **升级 `@lingya-ai/agents-sdk@1.6.0`（OpenAPI 契约 `1.6.0`）**：
   - 更新 `provenance/sdk.json` 与 `docs/contracts.md`（81 个 HTTP 操作及 WebSocket 全部校验通过）；
   - `ai/hooks/use-chat/schema.ts` 原生复用 SDK `1.6.0` 的 `ChartSpec`（兼容 V1 与 V2 扩展字段）与 `ChartBoxplotColumns`，并保留 `ChartSpecV1` 别名向后兼容。
2. **新增 7 类扩展图表组件与 ECharts 构建引擎（全量懒加载）**：
   - 新增 `charts/components/` 下 `area-chart`、`boxplot-chart`、`funnel-chart`、`heatmap-chart`、`radar-chart`、`sankey-chart`、`scatter-chart` 及 `charts/engine/` 对应构建器与箱线统计模块（共 14 个新文件，均通过 `sql-query-chart-view.tsx` `React.lazy` 按需加载）；
   - 升级 `sql-chart-adapter.ts`、`sql-chart-result.tsx` 与 `sql-query-chart-view.tsx`，支持 V1/V2 校验、时间轴 `Date`/`INSTANT` 解析、桑基图环路检测、预聚合/原始箱线图与 10 条图表 i18n 文案。
3. **灵渠核验卡、消息等待占位与交互细节收口**：
   - `lingqu-query-verification-card.tsx`、`tool-event-state.ts`、`tool-events-block.tsx` 与 `tool-presentation-projection.ts`：增强灵渠 SQL 核验卡展示、收敛穿透渲染并补充本地化可读标题兜底（新增 3 条 i18n 文案）；
   - `agents-chat-message.tsx`、`assistant-turn-segments.ts`、`agents-chat.tsx`、`agents-chat-input.tsx`、`token-usage-details.tsx`、`workspace-controller.tsx`、`image-mask-canvas.tsx`、`chat-submit-error.ts`、`thinking.ts`：补齐等待首事件「正在思考」占位、提交错误处理与图片蒙版优化；
   - `ui/components/tooltip.tsx` 与 `api/hooks/use-request/Fetch.ts`（`RequestCanceledError`）：同步上游 Base UI Tooltip 细节与取消错误类型收口。

## 升级注意

- 升级到 `/r/0.11.0/` 时请同步将宿主项目的 `@lingya-ai/agents-sdk` 升级至 `1.6.0`（通过 `shadcn add` 安装 `agent-client` / `agent-chat` / `agent-chat-workbench` 会自动更新依赖声明）。
- 若项目只安装基础 `agent-chat`，不会引入新增的 7 类图表代码；使用 `agent-sql` 或 `agent-chat-workbench` 时，全部 12 类图表组件均按图型通过 `React.lazy` 懒加载。
