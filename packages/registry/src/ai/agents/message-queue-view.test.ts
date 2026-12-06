import { describe, expect, it } from "vitest";

import { ConversationMessageStatus } from "../hooks/use-chat/conversation-message";
import { AgentMessagePlacement } from "../hooks/use-chat/agent-message-placement";
import { AiChatEventTypeEnum, type AiChatUserSteerEvent } from "../hooks/use-chat/schema";
import type { ChatItem } from "../hooks/use-chat/types";
import { createMessageQueueView, excludeInlineSteeredMessages } from "./message-queue-view";

function createChatItem(
  id: string,
  status: ConversationMessageStatus,
): ChatItem {
  return {
    id,
    loading: status === ConversationMessageStatus.PENDING,
    loaded: true,
    user: { text: id },
    assistant: [],
    status,
  };
}

function createSteeredChatItem(id: string): ChatItem {
  return {
    ...createChatItem(id, ConversationMessageStatus.COMPLETED),
    placement: AgentMessagePlacement.STEERING,
  };
}

function steerEvent(steerMessageId: string): AiChatUserSteerEvent {
  return {
    type: AiChatEventTypeEnum.UserSteer,
    sequence: 12,
    steerMessageId,
    query: "需要react",
  } as unknown as AiChatUserSteerEvent;
}

describe("createMessageQueueView", () => {
  it.each([true, false])("异步排队回调留在正文并兼容旧字段：嵌套=%s", nested => {
    const notification = {
      ...createChatItem("notification", ConversationMessageStatus.QUEUED),
      ...(nested ? {user: {text: "", executionType: "ASYNC_TASK_NOTIFICATION"}} :
        {executionType: "ASYNC_TASK_NOTIFICATION"}),
    };
    const view = createMessageQueueView([
      createChatItem("queued-1", ConversationMessageStatus.QUEUED),
      notification,
      createChatItem("queued-2", ConversationMessageStatus.QUEUED),
    ]);
    expect(view.queuedMessages.map(item => item.id)).toEqual(["queued-1", "queued-2"]);
    expect(view.visibleMessages).toEqual([notification]);
  });
  it("协作通知即使排队也留在正文，不进入输入区队列", () => {
    const notification = {
      ...createChatItem("collaboration", ConversationMessageStatus.QUEUED),
      executionType: "COLLABORATION_NOTIFICATION",
    };
    const view = createMessageQueueView([
      createChatItem("queued-1", ConversationMessageStatus.QUEUED),
      notification,
    ]);
    expect(view.queuedMessages.map(item => item.id)).toEqual(["queued-1"]);
    expect(view.visibleMessages).toEqual([notification]);
  });
  it("定时调度唤醒即使排队也留在正文，不进入输入区队列", () => {
    const wakeup = {
      ...createChatItem("schedule", ConversationMessageStatus.QUEUED),
      executionType: "SCHEDULE_WAKEUP",
    };
    const view = createMessageQueueView([wakeup]);
    expect(view.queuedMessages).toEqual([]);
    expect(view.visibleMessages).toEqual([wakeup]);
  });
  it("保持 FIFO 顺序并只把 QUEUED 消息放入输入区队列", () => {
    const chatList = [
      createChatItem("completed", ConversationMessageStatus.COMPLETED),
      createChatItem("queued-1", ConversationMessageStatus.QUEUED),
      createChatItem("pending", ConversationMessageStatus.PENDING),
      createChatItem("queued-2", ConversationMessageStatus.QUEUED),
      createChatItem("cancelled", ConversationMessageStatus.CANCELLED),
    ];

    const view = createMessageQueueView(chatList);

    expect(view.queuedMessages.map((message) => message.id)).toEqual([
      "queued-1",
      "queued-2",
    ]);
    expect(view.visibleMessages.map((message) => message.id)).toEqual([
      "completed",
      "pending",
    ]);
  });

  it("消息提升为 PENDING 后从队列进入正文", () => {
    const queued = createChatItem("message", ConversationMessageStatus.QUEUED);
    expect(createMessageQueueView([queued]).queuedMessages).toHaveLength(1);

    const pending = { ...queued, status: ConversationMessageStatus.PENDING };
    const view = createMessageQueueView([pending]);

    expect(view.queuedMessages).toHaveLength(0);
    expect(view.visibleMessages.map((message) => message.id)).toEqual([
      "message",
    ]);
  });

  it("已请求插入的排队消息固定在正文末尾，不再占用输入区队列", () => {
    const running = createChatItem("running", ConversationMessageStatus.PENDING);
    const waiting: ChatItem = {
      ...createChatItem("steer-wait", ConversationMessageStatus.QUEUED),
      placement: AgentMessagePlacement.STEERING,
    };
    const laterQueued = createChatItem(
      "queued-later",
      ConversationMessageStatus.QUEUED,
    );

    const view = createMessageQueueView([running, waiting, laterQueued]);

    // 等待插入的间隙直接在正文尾部渲染用户气泡，其余排队消息仍留在输入区队列。
    expect(view.visibleMessages.map((message) => message.id)).toEqual([
      "running",
      "steer-wait",
    ]);
    expect(view.queuedMessages.map((message) => message.id)).toEqual([
      "queued-later",
    ]);
  });

  it("父消息事件已声明的插队消息不再显示独立气泡", () => {
    const parent: ChatItem = {
      ...createChatItem("parent", ConversationMessageStatus.COMPLETED),
      assistant: [steerEvent("steer-1")],
    };
    const view = createMessageQueueView([
      parent,
      createSteeredChatItem("steer-1"),
      createSteeredChatItem("steer-2"),
    ]);

    // 只隐藏事件已承接的那条；未命中事件的消息保持原样，避免事件缺失时丢内容。
    expect(view.visibleMessages.map((message) => message.id)).toEqual([
      "parent",
      "steer-2",
    ]);
  });

  it("事件先到时仍在排队的插队消息也不再显示独立气泡", () => {
    const parent: ChatItem = {
      ...createChatItem("parent", ConversationMessageStatus.PENDING),
      assistant: [steerEvent("steer-1")],
    };
    const waiting: ChatItem = {
      ...createChatItem("steer-1", ConversationMessageStatus.QUEUED),
      placement: AgentMessagePlacement.STEERING,
    };

    const view = createMessageQueueView([parent, waiting]);

    // 插入瞬间事件已到达、公开状态还没刷新：只保留父回合里的插话，避免两份气泡。
    expect(view.visibleMessages.map((message) => message.id)).toEqual([
      "parent",
    ]);
    expect(view.queuedMessages).toEqual([]);
  });

  it("只读预览在事件到达后立即剔除插队消息", () => {
    const parent: ChatItem = {
      ...createChatItem("parent", ConversationMessageStatus.PENDING),
      assistant: [steerEvent("steer-1")],
    };
    const waiting: ChatItem = {
      ...createChatItem("steer-1", ConversationMessageStatus.QUEUED),
      placement: AgentMessagePlacement.STEERING,
    };

    expect(
      excludeInlineSteeredMessages([parent, waiting]).map(
        (message) => message.id,
      ),
    ).toEqual(["parent"]);
  });

  it("事件缺失时插队消息继续显示独立气泡", () => {
    const view = createMessageQueueView([
      createChatItem("parent", ConversationMessageStatus.COMPLETED),
      createSteeredChatItem("steer-1"),
    ]);

    expect(view.visibleMessages.map((message) => message.id)).toEqual([
      "parent",
      "steer-1",
    ]);
  });
});
