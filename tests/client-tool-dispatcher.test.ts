import { describe, expect, it, vi } from "vitest";
import type { AgentsClient, AiChatAwaitingClientActionBriefEvent } from "@lingya-ai/agents-sdk/browser";
import { ClientToolDispatcher } from "../packages/registry/src/openapi/client-tools/client-tool-dispatcher";
import { ClientToolRegistry } from "../packages/registry/src/openapi/client-tools/client-tool-registry";

function createMockAgentsClient(overrides?: {
  getClientToolStatus?: ReturnType<typeof vi.fn>;
  submitClientToolResult?: ReturnType<typeof vi.fn>;
}) {
  const getClientToolStatus =
    overrides?.getClientToolStatus ?? vi.fn().mockResolvedValue({ pending: true });
  const submitClientToolResult =
    overrides?.submitClientToolResult ??
    vi.fn().mockResolvedValue({ accepted: true, code: "ACCEPTED", message: null });

  const client = {
    interactions: {
      getClientToolStatus,
      submitClientToolResult,
    },
  } as unknown as AgentsClient;

  return { client, getClientToolStatus, submitClientToolResult };
}

function awaitingEvent(overrides?: Partial<AiChatAwaitingClientActionBriefEvent>): AiChatAwaitingClientActionBriefEvent {
  return {
    type: "tool-execution-awaiting-client-action",
    callId: "call-1",
    toolCallId: "tc-1",
    toolName: "form_patch",
    arguments: { amount: 500 },
    timeoutSeconds: 60,
    ...overrides,
  };
}

describe("ClientToolDispatcher", () => {
  it("实时事件直接执行并幂等去重，不重复触发同一 callId", async () => {
    const registry = new ClientToolRegistry();
    const handler = vi.fn().mockResolvedValue({
      status: "SUCCESS",
      output: { applied: ["/amount"] },
    });
    registry.registerTool({
      name: "form_patch",
      description: "写表单",
      inputSchema: { type: "object" },
      handler,
    });

    const { client, getClientToolStatus, submitClientToolResult } = createMockAgentsClient();
    const dispatcher = new ClientToolDispatcher({ client, registry });

    await Promise.all([
      dispatcher.dispatch(awaitingEvent(), {
        conversationId: "conv-1",
        messageId: "msg-1",
        isReplayOrReconnect: false,
      }),
      dispatcher.dispatch(awaitingEvent(), {
        conversationId: "conv-1",
        messageId: "msg-1",
        isReplayOrReconnect: false,
      }),
    ]);

    expect(getClientToolStatus).not.toHaveBeenCalled();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(submitClientToolResult).toHaveBeenCalledTimes(1);
    expect(submitClientToolResult.mock.calls[0]?.[0]).toMatchObject({
      callId: "call-1",
      conversationId: "conv-1",
      messageId: "msg-1",
      status: "SUCCESS",
      output: { applied: ["/amount"] },
    });
  });

  it("重连或页面刷新重放时先校验 /status，pending=false 绝不执行", async () => {
    const registry = new ClientToolRegistry();
    const handler = vi.fn();
    registry.registerTool({
      name: "form_patch",
      description: "写表单",
      inputSchema: { type: "object" },
      handler,
    });

    const { client, getClientToolStatus, submitClientToolResult } = createMockAgentsClient({
      getClientToolStatus: vi.fn().mockResolvedValue({ pending: false }),
    });
    const dispatcher = new ClientToolDispatcher({ client, registry });

    await dispatcher.dispatch(awaitingEvent({ callId: "call-stale" }), {
      conversationId: "conv-1",
      messageId: "msg-1",
      isReplayOrReconnect: true,
    });

    expect(getClientToolStatus).toHaveBeenCalledWith("call-stale", {
      conversationId: "conv-1",
      messageId: "msg-1",
      signal: undefined,
    });
    expect(handler).not.toHaveBeenCalled();
    expect(submitClientToolResult).not.toHaveBeenCalled();
    expect(dispatcher.isSettled("call-stale")).toBe(true);
  });

  it("工具未注册或执行抛错时必须立即回传 ERROR 唤醒服务端", async () => {
    const registry = new ClientToolRegistry();
    registry.registerTool({
      name: "boom_tool",
      description: "会抛错的工具",
      inputSchema: { type: "object" },
      handler: () => {
        throw new Error("表单字段异常");
      },
    });

    const { client, submitClientToolResult } = createMockAgentsClient();
    const dispatcher = new ClientToolDispatcher({ client, registry });

    await dispatcher.dispatch(awaitingEvent({ callId: "call-missing", toolName: "unmounted_tool" }), {
      conversationId: "conv-1",
      messageId: "msg-1",
      isReplayOrReconnect: false,
    });
    await dispatcher.dispatch(awaitingEvent({ callId: "call-boom", toolName: "boom_tool" }), {
      conversationId: "conv-1",
      messageId: "msg-1",
      isReplayOrReconnect: false,
    });

    expect(submitClientToolResult).toHaveBeenCalledTimes(2);
    expect(submitClientToolResult.mock.calls[0]?.[0]).toMatchObject({
      callId: "call-missing",
      status: "ERROR",
    });
    expect(submitClientToolResult.mock.calls[1]?.[0]).toMatchObject({
      callId: "call-boom",
      status: "ERROR",
      errorMessage: "表单字段异常",
    });
  });

  it("调度前二次复核 authorize 防 TOCTOU 越权，并支持纯 fetchStatus/submitResult 回调注入", async () => {
    const registry = new ClientToolRegistry();
    let allowed = true;
    const handler = vi.fn().mockResolvedValue({ status: "SUCCESS" });
    registry.registerTool({
      name: "form_patch",
      description: "受权写表单",
      inputSchema: { type: "object" },
      authorize: () =>
        allowed ? true : { allowed: false, reason: "管理员已撤销你的编辑权限" },
      handler,
    });

    const fetchStatus = vi.fn().mockResolvedValue({ pending: true });
    const submitResult = vi
      .fn()
      .mockResolvedValue({ accepted: true, code: "ACCEPTED", message: null });

    // 仅注入回调而不传 client
    const dispatcher = new ClientToolDispatcher({
      registry,
      fetchStatus,
      submitResult,
    });

    // 模拟回合开始时有权限，但在等待模型返回期间被撤权（TOCTOU）
    allowed = false;
    await dispatcher.dispatch(awaitingEvent({ callId: "call-toctou" }), {
      conversationId: "conv-1",
      messageId: "msg-1",
      isReplayOrReconnect: true,
    });

    expect(fetchStatus).toHaveBeenCalledTimes(1);
    expect(handler).not.toHaveBeenCalled();
    expect(submitResult).toHaveBeenCalledTimes(1);
    expect(submitResult.mock.calls[0]?.[0]).toMatchObject({
      callId: "call-toctou",
      status: "REJECTED",
      errorMessage: "管理员已撤销你的编辑权限",
      output: {
        rejected: true,
        code: "permission_denied",
        toolName: "form_patch",
      },
    });
  });
});
