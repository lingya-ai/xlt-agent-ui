/**
 * 上游内容与基线一致、但依赖本地适配文件的条目。
 *
 * 这些目标即使当前与基线逐字一致也不能机械覆盖：它们引用的类型或 Hook 已被
 * Registry 改造（例如目标条依赖 SDK 化的 `use-agent-goal`），必须随适配文件一起合并。
 */
export const FORCE_MERGE = [
  "packages/registry/src/ai/agents/agent-goal-bar.tsx",
];
