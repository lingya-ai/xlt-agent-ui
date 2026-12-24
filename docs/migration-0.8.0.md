# 0.8.0 升级说明（同步上游 3.2.5～3.2.14 等待交互 409 门禁与 UserInputDock、知识库引用白名单及 Gemini 思考配置）

版本 `0.8.0` 继续基于 **`@lingya-ai/agents-sdk@1.3.0`**（OpenAPI 契约 `1.3.0`），同步上游 `xiaolingtong-fe@7b3c8273`（3.2.5～3.2.14）的最新能力、交互优化与修复。历史已发布的 `/r/0.7.0/`、`/r/0.6.0/`、`/r/0.5.1/`、`/r/0.5.0/`、`/r/0.4.0/` 与 `/r/0.3.0/` 快照保持冻结不可变。

## 核心变更

1. **等待交互 409 门禁自愈与 `UserInputDock`（3.2.14）**：
   - 新增 `UserInputDock`、`usePendingUserInput`（已适配 `AgentsClient`）与 `useUserInputState`，在 `askUserQuestion` 等待回答期间于输入框上方常驻展示问题摘要、剩余倒计时、一键定位卡片与停止入口；
   - 输入框进入待回答态时启用独立回答草稿缓冲区，不污染原有常规草稿，支持候选项精确匹配与自定义回答直达 `onUserInputAnswer`，并在中途结束等待时保留未提交文本并提示；
   - `useChat` 新增 `reconcileAwaitingUserAction`，遇到 `409 conversation.execution.awaiting_user_action` 时通过 SDK `conversations.getConversationExecution` 与 `messages.getConversationMessage` 自愈拉齐活跃消息与事件流，并配合 `usePendingPlanApproval.refresh` / `usePendingUserInput.refresh` 立即刷新底部贴片；
   - `chat-submit-error.ts` 新增 `AWAITING_USER_ACTION_ERROR_CODE` 与 `isAwaitingUserActionError` / `onAwaitingUserAction` 专用分流，避免将 409 门禁误报为通用发送失败。
2. **知识库引用方案 A 终态权威白名单与墓碑卡片（3.2.6）**：
   - `schema.ts` 新增 `KnowledgeCitationValidationStatusEnum`、`KnowledgeEndCitationItem`、`SearchSourceTypeEnum.MULTI_HOP` 及兼容终态白名单与多跳溯源扩展字段的类型定义；
   - `citation-context.tsx`、`KnowledgeCitationBadge` 与 `KnowledgeCitationSheet` 升级为方案 A 权威白名单渲染：流式阶段仅展示工具步已确认引用，终态以白名单为准静默过滤幻觉引用，并支持文档名/章节路径/多跳跳数与历史归档墓碑占位卡片。
3. **Gemini 思考配置与交互体验增强（3.2.5 / 3.2.6 / 3.2.14）**：
   - `ai/lib/thinking.ts` 为 `GOOGLE` 与 `GEMINI_COMPATIBLE` 厂商补充 `MINIMAL`～`XHIGH` 五档标准思考等级配置；
   - `AgentsChat` / `AgentsChatInput` 新增 `interactionLock`（外部协作只读锁，保留实时观察流与同步但锁定全部写操作入口）以及 `showMessageModes` / `showConversationReferences` 能力开关；
   - 同步文生图预览尺寸优化（`TextToImagePreview`）、计划审批卡片与会话列表交互优化，以及 `api/client.ts`（HTTP 204 默认允许空响应）与 `ui/components/alert-dialog.tsx`（`AlertDialogCancel` 支持 `variant`）。

## 兼容性与升级注意

- 本版本完全兼容 `@lingya-ai/agents-sdk@1.3.0`，无破坏性 API 变更。
- 升级时请同步更新 `agent-session`、`agent-messages`、`agent-composer`、`agent-interactions` 与 `agent-citations` 相关条目（或直接重装 `agent-chat` / `agent-chat-workbench`），确保事件、上下文与双语字典保持一致。
- 如需回退至上一版本源码，可将 shadcn CLI 安装地址固定指向冻结快照 `/r/0.7.0/`。
