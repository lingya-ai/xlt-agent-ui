# 0.7.0 升级说明（接入 `@lingya-ai/agents-sdk@1.3.0` 与同步上游 3.2.3 统一模型思考选择器）

版本 `0.7.0` 将底层 OpenAPI SDK 升级至 **`@lingya-ai/agents-sdk@1.3.0`**（OpenAPI 契约 `1.3.0`），并同步上游 `xiaolingtong-fe@28a820d2`（3.2.3）与 `xiaolingtong-be@5fe2879f0`（3.2.3）的最新能力与修复。历史已发布的 `/r/0.6.0/`、`/r/0.5.1/`、`/r/0.5.0/`、`/r/0.4.0/` 与 `/r/0.3.0/` 快照保持冻结不可变。

## 核心变更

1. **升级 `@lingya-ai/agents-sdk@1.3.0`（OpenAPI 契约 `1.3.0`）**：
   - 原生支持 `ThinkingLevel`、`ThinkingCapabilityConfig`、`DefaultModel.{thinking, thinkingLevel}`、`ChatModelConfig.thinkingConfig` 与 `ChatModelSpec.thinkingLevel`；
   - 对齐后端 3.2.3 契约修正：`AiChatEndBriefEvent.totalUsage` 切至 `EventUsage`、`UserInputStatus.options` 修正为 `AskUserQuestionOption[]`、`CitationMetadata.sourceDeleted` 必填、`AiChatSubmission.{placement, parentMessageId}` 与 `ConversationUserMessage.imageEditIntents` 字段补齐、`SpeechTranscriptionInput.language` 与 `SpeechTranscription.provider` 小写枚举对齐。
2. **统一模型与思考选择器（`AgentModelSelector` 一体双段胶囊）**：
   - 将原独立组件 `ThinkingLevelControl` 收敛进 `AgentModelSelector` 右段思考控制胶囊，左段升级为单层平铺跨密钥组搜索模型列表，点击模型即刻生效并关闭弹窗；
   - 按模型记忆当前会话内手动调整的 `(thinking, thinkingLevel)` 偏好；
   - `ai/lib/thinking.ts` 移除废弃的线协议配置字段（`ThinkingWireProtocol` 等），改为与后端 3.2.3 同源的 3 字段 `ThinkingCapabilityConfig`（`alwaysOn` / `supportedLevels` / `defaultLevel`），新增 `getMakerSupportedThinkingLevels`、`canMakerEnableThinking` 与 `getFallbackEnabledThinkingLevel`（优先 `MEDIUM` → `HIGH` → 首档），并补齐新会话默认态三态语义。
   - 删除已废弃的独立文件 `ai/agents/thinking-level-control.tsx` 及对应 package export。
3. **AG-UI 客户端工具增强（同步上游 3.2.3）**：
   - `useAgentStateBridge` / `useAgentFormBridge` 新增 `validatePatchedFieldsOnly`（仅校验本次补丁涉及的字段，避免无关未填草稿阻断写入）、`maxContextStringLength`（默认 320 字符长文本上下文折叠）与 `contextOmitContentPaths`（按通配路径折叠正文，保留按路径 `get_state` 精准读取原文）；
   - `ClientToolRegistry.resolveContext(overrides?)` 支持按 provider id 传入即时上下文覆写。
4. **基础模块修复与增强**：
   - `api/client.ts` 修复 `HeadersInit`（含 `Headers` 实例与二维数组）合并逻辑，避免 SSE/普通请求头丢失；
   - `search/lib/tokenize.ts` 新增面向技术文档的 `tokenizeTechnicalSearchText` 分词器。

## 兼容性与升级注意

- `use-agents-config.ts` 保留 `DefaultModelWithThinking` 与 `ChatModelConfigWithThinking` 类型别名（现直接指向 SDK `1.3.0` 原生 `DefaultModel` 与 `ChatModelConfig`），`AgentsChatInput` 保留可选 `initialThinking` / `initialThinkingLevel` 属性兜底。
- 若宿主项目此前直接从内部路径导入过 `ai/agents/thinking-level-control` 或 `ThinkingWireProtocol`，升级时请改用统一的 `AgentModelSelector` 及新版 3 字段 `ThinkingCapabilityConfig`。
- 如需回退至上一版本源码，可将 shadcn CLI 安装地址固定指向冻结快照 `/r/0.6.0/`。
