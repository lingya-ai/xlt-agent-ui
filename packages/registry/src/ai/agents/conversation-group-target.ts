/**
 * 计算本次消息提交要携带的目标分组。
 *
 * 宿主准备结果（`onBeforeSubmit` 返回值）优先，其次是会话列表为新草稿设置的
 * 待归组值；两者都没有时返回 `undefined`，请求体不携带分组字段。
 *
 * 分组随首条消息由服务端在创建会话时应用，因此这里只负责传递意图，
 * 不再于提交成功后发起额外的移动请求。
 */
export function resolveConversationGroupTarget(
  preparedGroupId: number | undefined,
  pendingGroupId: number | null,
): number | undefined {
  return preparedGroupId ?? pendingGroupId ?? undefined;
}
