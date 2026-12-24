import {AiChatToolExecutionBriefEventFromJSON} from "@lingya-ai/agents-sdk/browser";
// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import {AgentsClient} from "@lingya-ai/agents-sdk/browser";
import {
  findPendingPlanApprovalMessage,
  findPendingPlanApprovalTarget,
  usePendingPlanApproval,
} from "./use-pending-plan-approval";
import { ConversationMessageStatus } from "../hooks/use-chat/conversation-message";
import {AiChatEventTypeEnum, TOOL_EXTENSION_CATEGORY, ToolCallStatusEnum} from "../hooks/use-chat/schema";
import type { ChatItem } from "../hooks/use-chat/types";

const awaiting = AiChatToolExecutionBriefEventFromJSON({
  type: AiChatEventTypeEnum.ToolExecution,
  toolId: "approval",
  toolName: "submit_plan",
  status: ToolCallStatusEnum.AwaitingApproval,
  extension: {
    category: TOOL_EXTENSION_CATEGORY.PLAN_APPROVAL,
    content: {
      previewFileId: 42,
      serverNow: "2026-10-08T00:00:00Z",
      approvalTimeoutAt: "2026-10-08T00:30:00Z",
    },
  },
});
const message: ChatItem = {
  id: "m1",
  loaded: true,
  loading: true,
  assistant: [awaiting],
};

it("重连向服务端复核旧审批，已过期不进入待审批态", async () => {
  const get = vi.fn().mockResolvedValue({ pending: false });
  const httpClient = new AgentsClient({baseUrl:'https://sdk.test',channelId:'public',auth:{type:'token',tokenProvider:()=> 'one-use'}});
  vi.spyOn(httpClient.interactions,'getMessagePlanStatus').mockImplementation(get);
  const { result, unmount } = renderHook(() =>
    usePendingPlanApproval({
      httpClient,
      conversationId: "c1",
      chatList: [message],
      enabled: true,
    }),
  );
  await waitFor(() => expect(get).toHaveBeenCalled());
  expect(get.mock.calls[0]?.slice(0,2)).toEqual(["c1","m1"]);
  expect(result.current).toEqual({
    pending: false,
    refresh: expect.any(Function),
  });
  unmount();
});

it("服务端确认待审批后返回完整目标上下文，切换会话立即重置", async () => {
  const get = vi.fn().mockResolvedValue({ pending: true });
  const httpClient = new AgentsClient({baseUrl:'https://sdk.test',channelId:'public',auth:{type:'token',tokenProvider:()=> 'one-use'}});
  vi.spyOn(httpClient.interactions,'getMessagePlanStatus').mockImplementation(get);
  const { result, rerender, unmount } = renderHook(
    ({ conversationId }) =>
      usePendingPlanApproval({
        httpClient,
        conversationId,
        chatList: [message],
        enabled: true,
      }),
    { initialProps: { conversationId: "c1" } },
  );
  await waitFor(() => expect(result.current.pending).toBe(true));
  expect(result.current).toEqual({
    pending: true,
    messageId: "m1",
    toolId: "approval",
    serverNow: new Date("2026-10-08T00:00:00Z"),
    approvalTimeoutAt: new Date("2026-10-08T00:30:00Z"),
    refresh: expect.any(Function),
  });

  // 手动调用 refresh 立即触发一次额外状态复核
  const callsBeforeRefresh = get.mock.calls.length;
  act(() => {
    result.current.refresh?.();
  });
  await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(callsBeforeRefresh));

  get.mockImplementation(() => new Promise(() => {}));
  rerender({ conversationId: "c2" });
  expect(result.current).toEqual({
    pending: false,
    refresh: expect.any(Function),
  });
  unmount();
});

it("从活跃轮工具投影提取待审批消息与目标上下文", () => {
  expect(findPendingPlanApprovalMessage([message])).toBe("m1");
  expect(findPendingPlanApprovalTarget([message])).toEqual({
    messageId: "m1",
    toolId: "approval",
    serverNow: new Date("2026-10-08T00:00:00Z"),
    approvalTimeoutAt: new Date("2026-10-08T00:30:00Z"),
  });
  expect(
    findPendingPlanApprovalMessage([
      { ...message, loading: false, status: ConversationMessageStatus.PENDING },
    ]),
  ).toBe("m1");
});

it.each([
  ConversationMessageStatus.COMPLETED,
  ConversationMessageStatus.INTERRUPTED,
  ConversationMessageStatus.ERROR,
])("%s历史消息的旧等待事件不触发待审批态", (status) => {
  expect(
    findPendingPlanApprovalMessage([{ ...message, loading: false, status }]),
  ).toBeUndefined();
});

it.each([
  ToolCallStatusEnum.ApprovalResponded,
  ToolCallStatusEnum.ApprovalDenied,
  ToolCallStatusEnum.Timeout,
  ToolCallStatusEnum.Interrupted,
])("%s结束审批后退出待审批态", (status) => {
  expect(
    findPendingPlanApprovalMessage([
      {
        ...message,
        assistant: [awaiting, { ...awaiting, status }],
      },
    ]),
  ).toBeUndefined();
});
