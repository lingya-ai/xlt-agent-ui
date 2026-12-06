/**
 * 上游内容与基线一致、但依赖本地适配文件的条目。
 *
 * 这些目标即使当前与基线逐字一致也不能机械覆盖：它们引用的类型或 Hook 已被
 * Registry 改造（例如目标条依赖 SDK 化的 `use-agent-goal`），必须随适配文件一起合并。
 */
export const FORCE_MERGE = [
  "packages/registry/src/ai/agents/agent-goal-bar.tsx",
];

/**
 * 上游存在、但 Registry 有意不收录的文件。
 *
 * 这些模块要么由 SDK 直接承担（API 客户端），要么已由新的对话框/协议类型取代，
 * 保留会导致重复实现或与 SDK 类型冲突。
 */
export const INTENTIONAL_DROP = [
  "packages/ai/src/hooks/use-chat/agent-goal-api.ts",
  "packages/ai/src/hooks/use-chat/chat-websocket-stream.ts",
  "packages/ai/src/hooks/use-chat/collaboration-child-conversation-schema.ts",
  "packages/ai/src/agents/conversation-name-dialog.tsx",
  "packages/ai/src/agents/conversation-name-dialog.test.ts",
];
