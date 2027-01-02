# 0.12.0 升级说明（升级 `@lingya-ai/agents-sdk@1.7.0` 与同步上游 3.3.6～3.3.8+ 全量能力）

版本 `0.12.0` 将底层 SDK 与 OpenAPI 契约升级至 **`@lingya-ai/agents-sdk@1.7.0`**（契约 `1.7.0`），并同步上游 `xiaolingtong-fe` `master@92fcef7e`（含 `3.3.6`、`3.3.7`、`3.3.8` 及计划可视化、末条消息置顶渐进渲染、Mermaid 手绘升级等全量 AI 与预览能力）。历史已发布的 `/r/0.11.0/`、`/r/0.10.1/`、`/r/0.10.0/` 等快照保持冻结不可变。

## 核心变更

1. **升级 `@lingya-ai/agents-sdk@1.7.0`（OpenAPI 契约 `1.7.0`）**：
   - 更新 `provenance/sdk.json` 与 `docs/contracts.md`（81 个 HTTP 操作及 WebSocket 全部校验通过）；
   - `ai/hooks/use-chat/schema.ts`、`types.ts`、`use-hitl.ts` 原生接入 SDK `1.7.0` 契约模型：`AskUserQuestionItem` / `AskUserQuestionItemAnswer`、`SelectedSkillInput` / `SelectedSkillView`、`UserMessageTurnMode`、`PlanApprovalResumeInput`（含 `PlanApprovalResult.requiresContinuation`）与 `ElementAnnotation*`。
2. **计划模式可视化与断线/超时续接**：
   - 新增工作区右侧专有计划快照审阅面板 `workspace-plan-preview.tsx` 与声明式计划文档渲染器 `plan-visual/*`（概览卡、路线图、影响分析、Diff、线框草图、定量图表卡）；
   - `PlanChartCard` 通过 `AgentMediaProvider`（`loadPlanChart`）与 `AgentSqlChartsProvider` 解耦按需懒加载 ECharts，确保基础 `agent-chat` 仍保持零重型图表依赖；
   - 支持计划审批断线/超时后通过 `planApprovalResume` 精确续接并自动刷新原消息决策状态。
3. **单卡多题提问交互升级**：
   - 升级 `components/ask.tsx`、`tool-awaiting-input.tsx`、`user-input-dock.tsx`、`use-user-input-state.ts` 与 `ask-user-question.ts`，支持 1～4 题单卡分步作答、草稿会话记忆、整卡全局补充与终态逐题摘要。
4. **统一用户消息气泡、单轮技能与页面元素批注**：
   - 新增 `user-message-bubble.tsx`、`user-message-context-rail.tsx`、`user-message-element-annotations.tsx`、`user-message-summary.ts` 与 `selected-skill.ts`，实现标准与插队消息统一四分区渲染、乐观气泡构建、单轮技能派生态（`requiresPlanMode` / `derivedPlanMode`）与元素批注展示。
5. **末条消息置顶渐进渲染与 Mermaid 视觉升级**：
   - 新增 `use-final-reply-reveal.ts` 与 `final-reply-curtain.ts`，在实时回合完成时提供一次静态渲染 + 柔性幕布渐进揭示且历史行零重渲染；
   - 新增 `file-preview/components/markdown/mermaid-diagram-block.tsx`、`mermaid-config.ts`、`mermaid-excalidraw.ts`、`mermaid-runtime.ts` 与 `ai/components/mermaid-diagram-renderer.tsx`，新增 `mermaid@11.12.2` 与 `roughjs@4.6.6` 依赖支持 Excalidraw 风格手绘渲染与缩放控制；
   - 同步 `use-chat.ts` 对话中止所有权交接与恢复提示（`abortStream` + `RECOVERING` 提示）。

## 升级注意

- 升级到 `/r/0.12.0/` 时请同步将宿主项目的 `@lingya-ai/agents-sdk` 升级至 `1.7.0`；使用含 Mermaid 渲染的消息或预览条目时将按依赖闭包引入 `mermaid@11.12.2` 与 `roughjs@4.6.6`。
- 若只安装基础 `agent-chat`，计划文档中的定量图表块会自动静默回退为代码预览，不引入 ECharts；安装 `agent-sql` 或 `agent-chat-workbench`（挂载 `AgentSqlChartsProvider`）即可启用完整交互式计划图表。
