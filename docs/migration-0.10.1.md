# 0.10.1 升级说明（同步上游 3.3.1～3.3.4 体验精修、灵渠 SQL 核验卡与文件预览文档完善）

版本 `0.10.1` 将上游 `xiaolingtong-fe` 同步基点从 `ba7abf73` 推进至 `master@5c398e36`（3.3.1～3.3.4），并补充文档站多格式文件预览的三层懒加载说明与三种启用方式。底层 UI 原语保持 `@base-ui/react@1.10.0`，SDK 保持 `@lingya-ai/agents-sdk@1.4.0`（OpenAPI 契约 1.4.0），历史 `/r/0.10.0/`、`/r/0.9.1/` 等快照保持冻结不可变。

## 核心变更

1. **灵渠只读 SQL 核验图卡（SDK 1.4.0 向前兼容）**：
   - 新增 `ai/agents/lingqu-query-verification-card.tsx`，在工具结果卡片中支持灵渠只读 SQL 预览表格、自动图表与 SQL 查看；
   - `ai/hooks/use-chat/schema.ts` 新增 `TOOL_EXTENSION_CATEGORY.LINGQU_QUERY_CARD` 与 `lingquQueryCardContentSchema`，`tool-event-state.ts` 同时兼容原生 `content` 与 SDK 1.4.0 的 `UnknownToolExtension.rawJson` 解码。
2. **工具状态色阶、过程呼吸脉冲与列表锚点精修**：
   - 新增 `ai/components/tool-status-tone.ts` 作为工具状态与输出色阶单一事实源，同步升级 `tool.tsx`、`tool-activity-row.tsx`、`tool-events-block.tsx`、`sub-agent-block.tsx`、`process-group.tsx`、`shimmer.tsx` 与 `virtualized-message-list.tsx`；
   - `styles/agent.css` 补齐 `--color-surface-elevated`、`--color-pulse-live`、`--color-pulse-ai`、`--color-sidebar-active*`、`--color-sidebar-hover` 令牌以及 `.xlt-pulse-dot` 呼吸脉冲样式（含 `prefers-reduced-motion` 降级）。
3. **会话列表、顾问与基础组件细节优化**：
   - `conversation-list.tsx` 新增复制会话 ID、执行中 / 等待确认 / 未读无障碍标签与状态指示，新增 `ui/components/overflow-tooltip.tsx`，同步 7 条新 i18n 文案并移除 4 条废弃 `working*` 文案；
   - `advisor-floating-window.tsx` 补齐侧栏高亮与悬浮 CSS 变量映射；
   - `ui/components/radio-group.tsx` 修复 Base UI 选中圆点居中对齐。
4. **文档站补充文件预览启用指南**：
   - `/docs/installation` 新增「启用多格式文件预览」章节，完整说明三层懒加载原理、`AgentChatWorkbench` 开箱启用、`agent-files` + `AgentFilePreviewsProvider` 按需包裹与独立 `<FilePreview />` 组件三种用法。

## 升级注意

- 本版本无破坏性变更，已使用 `0.10.0` 的 Base UI 宿主可直接升级至 `/r/0.10.1/`。
- 升级后建议同步更新宿主引入的 `styles/agent.css`，确保过程区 `.xlt-pulse-dot` 与侧栏高亮语义变量生效。
