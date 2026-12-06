# 0.3.0 上游同步与 SDK 1.1.0

本版本把 Registry 与上游 `packages/ai` 对齐到 fe `cc40e4eb`（3.0.27 之后的提交），公开契约升级到 1.1.0，SDK 固定为 npm `@lingya-ai/agents-sdk@1.1.0`。

## 契约与 SDK

- SDK 从 1.0.0 升到 1.1.0，契约 1.1.0 共 79 个 HTTP 操作与 1 个 WebSocket 入口。
- 新增 15 个操作：`transcribeSpeech`、日程 7 个（列表、详情、更新、触发记录、暂停、恢复、取消）、`listConversationReferenceCandidates`、`getConversationExecution`、协作子会话 3 个、`listWorkspaceFileVersions`、`updateQueuedMessage`。
- `docs/contracts.md` 由 `pnpm contracts:check` 重新生成，逐项列出后端来源与 SDK 方法。

## 新增条目

| 条目 | 说明 |
| --- | --- |
| `agent-schedules` | 会话定时日程与 Cron 编辑器 |
| `agent-voice` | 语音输入、录音与转写 |
| `agent-workspace-history` | 工作区文件版本历史与回滚预览 |

安装方式与既有条目一致：

```bash
pnpm dlx shadcn@latest add http://localhost:4602/r/0.3.0/agent-schedules.json
```

## 破坏性变更

1. **输入框「新对话」入口改名**：`showRestart` / `onRestart` 改为 `showNewConversation` / `onNewConversation`。`AgentChat` 的 `input` 配置项同步改为 `showNewConversation` / `onNewConversation`。
2. **目标创建改走聊天 `goalMode`**：`agent-goal-bar` 不再提供「保存并启动」；创建目标由 `AgentsChatInput` 的 `goalMode` 经 `createChat` 提交，编辑仍用 `editGoal`。
3. **`file-preview/props` 导出移除**：类型并入 `file-preview/types`。
4. **Token 紧凑单位改为大写**：`formatCompactToken` 输出 `1.2K` / `1.5M` / `2B`，不再输出小写 `k`。
5. **枚举成员统一为 SDK 形态**：`AgentGoalPhase.Complete`、`AgentGoalRecordState.Current`、`AgentGoalActivationState.Armed`、`AgentGoalBlockCode.ModelReported`。
6. **时间字段类型统一**：SDK 模型使用 `Date`，Registry 的持久化结构使用 ISO 字符串；跨层传递时按边界转换，不再混用。

## 依赖变化

- 新增 `minisearch@^7.2.0`（搜索内核）。
- 新增 `@radix-ui/react-switch`、`@radix-ui/react-context-menu`、`@radix-ui/react-toggle`、`@radix-ui/react-toggle-group`。
- `lucide-react` 升到 `^0.552.0`。
- 新增 vendored 子树：`search/`、`api/types`、`api/hooks/use-paged-api-request`、`ui/lib/schedule-cron`、`integration/telemetry`。

## 验证

```bash
pnpm install
pnpm check          # tsc
pnpm lint
pnpm test
pnpm contracts:check
pnpm registry:build
pnpm registry:serve && pnpm verify:install
```

Registry 版本递增为 0.3.0，安装路径为 `/r/0.3.0/`，不覆盖旧版本快照。
