/**
 * 输入框槽位判定
 *
 * 聊天区的消息视口是 `flex-1`，输入框是它的兄弟节点。若输入框在「会话状态未知」时
 * 整块不渲染、状态就绪后才出现，消息视口会被压缩，视觉上表现为内容整体上移。
 *
 * 因此把「是否占位」与「槽位内容」拆开：状态未知时先渲染与终态同高的占位骨架，
 * 已确定的只读状态（归档/删除/摘要失败）才隐藏。
 */

/** 输入框槽位形态。 */
export type ComposerSlot = "input" | "placeholder" | "hidden";

/** 槽位判定入参。 */
export interface ComposerSlotInput {
  /** 宿主显式要求只读（分享页、回放等），与生命周期无关。 */
  requestedReadOnly: boolean;
  /** 会话状态未知或非 `ACTIVE` 时由 `useConversationLifecycle` 给出。 */
  blocked: boolean;
  /** 是否已拿到权威会话状态。 */
  resolved: boolean;
  /** 会话摘要请求失败。 */
  unavailable: boolean;
  /** 本实例是否已渲染过输入框；用于防止已经出现的输入框回退成骨架。 */
  hasRenderedReady: boolean;
}

/**
 * 解析输入框槽位。
 *
 * - 显式只读：始终隐藏；
 * - 已渲染过输入框：不再回退（避免新会话首条消息、权限资料就绪前后闪骨架）；
 * - 未阻塞：正常渲染；
 * - 已确定的只读状态（归档/删除）或摘要失败：隐藏，保持现状；
 * - 其余（状态未知）：占位骨架。
 */
export function resolveComposerSlot(input: ComposerSlotInput): ComposerSlot {
  if (input.requestedReadOnly) return "hidden";
  if (input.hasRenderedReady) return "input";
  if (!input.blocked) return "input";
  if (input.unavailable) return "hidden";
  return input.resolved ? "hidden" : "placeholder";
}
