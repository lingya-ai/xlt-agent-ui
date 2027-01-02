/**
 * 上游内容与基线一致、但依赖本地适配文件的条目。
 *
 * 这些目标即使当前与基线逐字一致也不能机械覆盖：它们引用的类型或 Hook 已被
 * Registry 改造（例如目标条依赖 SDK 化的 `use-agent-goal`），必须随适配文件一起合并。
 */
export const FORCE_MERGE = [
  "packages/registry/src/ai/advisor/advisor-bridge-context.tsx",
  "packages/registry/src/ai/advisor/advisor-bridge.tsx",
  "packages/registry/src/ai/advisor/advisor-diagnose-button.tsx",
  "packages/registry/src/ai/advisor/advisor-floating-window.tsx",
  "packages/registry/src/ai/advisor/advisor-navigation.ts",
  "packages/registry/src/ai/advisor/advisor-provider.tsx",
  "packages/registry/src/ai/advisor/advisor-token-client.ts",
  "packages/registry/src/ai/advisor/root-advisor-host.tsx",
  "packages/registry/src/ai/agents/agent-goal-bar.tsx",
  "packages/registry/src/ai/agents/chat-queue-edit.ts",
  "packages/registry/src/ai/agents/context.tsx",
  "packages/registry/src/ai/agents/message-disclosure-policy.ts",
  "packages/registry/src/ai/agents/plan-visual/plan-chart-card.tsx",
  "packages/registry/src/ai/agents/tool-event-state.ts",
  "packages/registry/src/ai/agents/tool-presentation-projection.ts",
  "packages/registry/src/ai/agents/unified-assistant-turn.ts",
  "packages/registry/src/ai/client-tools/types.ts",
  "packages/registry/src/ai/client-tools/client-tool-dispatcher.ts",
  "packages/registry/src/ai/hooks/use-chat/chat-control-policy.ts",
  "packages/registry/src/ai/hooks/use-chat/history-replay.ts",
  "packages/registry/src/ai/hooks/use-chat/schema.ts",
  "packages/registry/src/ai/hooks/use-chat/use-chat.ts",
  "packages/registry/src/ai/hooks/use-chat/use-chat-messages.ts",
  "packages/registry/src/ai/agents/image-editor/user-message-image-intents.tsx",
  "packages/registry/src/ai/agents/user-input-dock.tsx",
  "packages/registry/src/ai/components/ask.tsx",
  "packages/registry/src/ai/components/knowledge-citation-sheet.tsx",
  "packages/registry/src/ai/hooks/use-chat/use-hitl.ts",
  "packages/registry/src/ai/lib/server-countdown.ts",
  "packages/registry/src/ui/components/sonner.tsx",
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

/**
 * 上游存在、但有意不纳入对外 OpenAPI Registry 的目录前缀（目前 `advisor/` 已正式纳管为标准能力）。
 */
export const INTENTIONAL_DROP_PREFIXES: readonly string[] = [];

export function isIntentionalDrop(source: string): boolean {
  return INTENTIONAL_DROP.includes(source)
    || INTENTIONAL_DROP_PREFIXES.some(prefix => source.startsWith(prefix));
}
