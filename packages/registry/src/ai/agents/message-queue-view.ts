import { ConversationMessageStatus } from "../hooks/use-chat/conversation-message";
import type { ChatItem } from "../hooks/use-chat/types";
import { AgentMessagePlacement } from "../hooks/use-chat/agent-message-placement";
import { describeExecution } from "../hooks/use-chat/conversation-execution-type";
import { AiChatEventTypeEnum, type AiChatUserSteerEvent } from "../hooks/use-chat/schema";

export interface MessageQueueView {
  queuedMessages: ChatItem[];
  visibleMessages: ChatItem[];
}

/**
 * 收集已由父消息事件承载展示的插队消息 id。
 *
 * 事件是插入点的唯一事实来源；只有命中这里的消息才隐藏独立气泡，
 * 旧数据或事件缺失时继续按原样显示，避免内容丢失。
 */
function collectSteeredMessageIds(chatList: readonly ChatItem[]): Set<string> {
  const steeredMessageIds = new Set<string>();

  for (const message of chatList) {
    for (const event of message.assistant) {
      if (event.type === AiChatEventTypeEnum.UserSteer) {
        steeredMessageIds.add((event as AiChatUserSteerEvent).steerMessageId);
      }
    }
  }

  return steeredMessageIds;
}

/**
 * 将完整聊天状态拆分为输入区队列与正文消息。
 *
 * 完整列表仍由 useChat 持有；这里只生成展示视图，避免排队消息同时出现在输入区和正文。
 *
 * 已请求插入当前回合的消息（`STEERING`）即使在排队阶段也不进入输入区队列：它直接以
 * 普通用户消息固定在正文末尾，上方回合继续流式输出；插入生效后由 `UserSteer` 事件在
 * 原位置接续渲染。这样「等待插入」与「已插入」之间不需要气泡换位。
 */
export function createMessageQueueView(
  chatList: readonly ChatItem[],
): MessageQueueView {
  const queuedMessages: ChatItem[] = [];
  const visibleMessages: ChatItem[] = [];
  const steeredMessageIds = collectSteeredMessageIds(chatList);

  for (const message of chatList) {
    // 事件是插入点的唯一事实来源：父回合已经渲染这条插话时，独立气泡立即让位。
    // 不能等公开消息进入终态——事件先到而状态还没刷新时，两份气泡会同时出现。
    if (steeredMessageIds.has(message.id)) continue;

    if (message.status === ConversationMessageStatus.QUEUED &&
      describeExecution(message.user, message.executionType).queueable) {
      if (message.placement === AgentMessagePlacement.STEERING) {
        // 等待插入的间隙：正文末尾直接显示这条用户消息，不再占用输入区队列。
        visibleMessages.push(message);
      } else {
        queuedMessages.push(message);
      }
      continue;
    }

    if (message.status !== ConversationMessageStatus.CANCELLED) {
      visibleMessages.push(message);
    }
  }

  return { queuedMessages, visibleMessages };
}

/**
 * 只读预览没有输入区队列，但仍要剔除已由事件承载的插队消息，避免正文出现两份气泡。
 */
export function excludeInlineSteeredMessages(
  chatList: readonly ChatItem[],
): ChatItem[] {
  const steeredMessageIds = collectSteeredMessageIds(chatList);
  return chatList.filter((message) => !steeredMessageIds.has(message.id));
}
