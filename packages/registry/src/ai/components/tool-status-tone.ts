import { ToolCallStatusEnum } from "../hooks/use-chat/schema";

/** 工具调用状态的视觉语义色阶（单一事实源）。 */
export type ToolCallStatusTone =
  | "error"
  | "warning"
  | "active"
  | "info"
  | "success"
  | "neutral";

/** 工具详情输出框的语义色阶。 */
export type ToolOutputTone = "error" | "warning" | "neutral";

/**
 * 将工具调用状态映射为统一的视觉语义色阶：
 * - 仅运行期异常与超时归为 error（红色）；
 * - 策略阻止、审批拒绝、人工中断与等待审批归为 warning（黄色）；
 * - 运行中为 active，审批已响应为 info，成功为 success，其余弱态为 neutral。
 */
export function resolveToolCallStatusTone(
  state: ToolCallStatusEnum,
): ToolCallStatusTone {
  switch (state) {
    case ToolCallStatusEnum.Error:
    case ToolCallStatusEnum.Timeout:
      return "error";
    case ToolCallStatusEnum.Blocked:
    case ToolCallStatusEnum.ApprovalDenied:
    case ToolCallStatusEnum.Interrupted:
    case ToolCallStatusEnum.AwaitingApproval:
      return "warning";
    case ToolCallStatusEnum.Running:
      return "active";
    case ToolCallStatusEnum.ApprovalResponded:
      return "info";
    case ToolCallStatusEnum.Success:
      return "success";
    case ToolCallStatusEnum.Pending:
    case ToolCallStatusEnum.NoResult:
    case ToolCallStatusEnum.Skipped:
      return "neutral";
  }
}

/**
 * 推导工具详情输出框的语义色阶；未提供 state 时兼容按 errorText 存在性回退为 error。
 */
export function resolveToolOutputTone(
  state?: ToolCallStatusEnum,
  hasErrorText = false,
): ToolOutputTone {
  if (state !== undefined) {
    const tone = resolveToolCallStatusTone(state);
    if (tone === "error") return "error";
    if (tone === "warning") return "warning";
    return "neutral";
  }
  return hasErrorText ? "error" : "neutral";
}
