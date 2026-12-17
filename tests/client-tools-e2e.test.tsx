import { describe, expect, it } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { AgentsClient } from "@lingya-ai/agents-sdk/browser";
import { AgentProvider } from "../packages/registry/src/openapi/provider";
import { useAgentFormBridge } from "../packages/registry/src/openapi/client-tools";
import { useChat } from "../packages/registry/src/ai/hooks/use-chat/use-chat";

describe("OpenAPI 客户端工具端到端对话填表闭环", () => {
  it("发消息携带 clientTools+clientContext -> 收 awaiting-client-action -> 本地填表 -> 回传 result(200) -> 收到 end", async () => {
    const captured: {
      createBody?: Record<string, unknown>;
      resultBody?: Record<string, unknown>;
    } = {};
    let resolveResultSubmitted!: () => void;
    const resultSubmitted = new Promise<void>((resolve) => {
      resolveResultSubmitted = resolve;
    });

    let tokenIssued = 0;
    const mockFetch: typeof fetch = async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const url = new URL(req.url);
      const route = url.pathname.replace(/^.*\/chat/, "");
      const bodyText = ["GET", "HEAD"].includes(req.method) ? "" : await req.text();
      const body = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};

      if (route === "" && req.method === "POST") {
        captured.createBody = body;
        return new Response(
          JSON.stringify({
            conversationId: "conv-e2e",
            messageId: "msg-e2e",
            disposition: "STARTED",
            status: "PENDING",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }

      if (route === "/conversations/conv-e2e/stream" && req.method === "POST") {
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const send = (payload: unknown) => {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
            };
            send({ type: "start" });
            send({
              type: "tool-execution",
              toolId: "tc-e2e-1",
              toolName: "form_patch_fields",
              status: "Running",
              action: "WRITE",
              summary: "正在填写报销单",
            });
            send({
              type: "tool-execution-awaiting-client-action",
              callId: "call-e2e-1",
              toolCallId: "tc-e2e-1",
              toolName: "form_patch_fields",
              arguments: {
                baseRevision: "rev-1",
                ops: [
                  { op: "replace", path: "/title", value: "北京出差报销" },
                  { op: "replace", path: "/amount", value: 2350 },
                ],
              },
              timeoutSeconds: 60,
            });
            await resultSubmitted;
            send({
              type: "tool-execution",
              toolId: "tc-e2e-1",
              toolName: "form_patch_fields",
              status: "Success",
              action: "WRITE",
              summary: "已填写完成",
              extension: {
                category: "clientToolExecution",
                specialRender: false,
                content: {
                  callId: "call-e2e-1",
                  toolName: "form_patch_fields",
                  outcome: "SUCCESS",
                  summary: "已更新标题和金额",
                },
              },
            });
            send({ type: "message", message: "已帮您填好北京出差报销 2350 元。" });
            send({
              type: "end",
              executionTimeMillis: 320,
              totalUsage: { inputTokens: 20, outputTokens: 15, totalTokens: 35 },
              artifacts: [],
              nonFileArtifacts: [],
            });
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        });
      }

      if (route === "/client-tool/result" && req.method === "POST") {
        captured.resultBody = body;
        resolveResultSubmitted();
        return new Response(
          JSON.stringify({ accepted: true, code: "ACCEPTED", message: null }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (route === "/conversations/conv-e2e/async-tasks/sync" && req.method === "GET") {
        return new Response(
          JSON.stringify({ activeTasks: [], notificationMessages: [], nextMessageId: null, hasMore: false, pollingRequired: false }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (route === "/conversations/conv-e2e/messages/msg-e2e" && req.method === "GET") {
        return new Response(
          JSON.stringify({
            messageId: "msg-e2e",
            userMessage: { text: "帮我填报销单", type: "USER", executionType: "USER_MESSAGE", metadata: {} },
            inputTokens: 20,
            outputTokens: 15,
            totalTokens: 35,
            usage: { inputTokens: 20, outputTokens: 15, totalTokens: 35 },
            executionTimeMillis: 320,
            processingSteps: 1,
            totalToolCalls: 1,
            status: "COMPLETED",
            createdTime: "2026-12-17T08:00:00Z",
            lastUpdateTime: "2026-12-17T08:00:01Z",
            executionType: "USER_MESSAGE",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response(JSON.stringify({ code: "NOT_FOUND", message: route }), { status: 404 });
    };

    const client = new AgentsClient({
      baseUrl: "https://e2e.invalid",
      channelId: "ch-e2e",
      fetch: mockFetch,
      auth: {
        type: "token",
        tokenProvider: async () => `tok-${++tokenIssued}`,
      },
    });

    const refs: {
      send?: ReturnType<typeof useChat>["handleSend"];
      formValues: () => { title: string; amount: number };
      bridge?: ReturnType<typeof useAgentFormBridge>;
    } = {
      formValues: () => ({ title: "", amount: 0 }),
    };

    function Harness() {
      const form = useForm({ defaultValues: { title: "未填写", amount: 0 } });
      const bridge = useAgentFormBridge({ form, formName: "expense" });
      const chat = useChat({ httpClient: client });
      refs.send = chat.handleSend;
      refs.formValues = () => form.getValues();
      refs.bridge = bridge;
      return <div data-testid="amount">{form.watch("amount")}</div>;
    }

    render(
      <AgentProvider client={client} identityKey="user-e2e">
        <Harness />
      </AgentProvider>,
    );

    await act(async () => {
      await refs.send!({ query: "帮我填北京出差报销 2350 元" });
    });

    await waitFor(
      () => {
        expect(captured.resultBody).toBeDefined();
        expect(refs.formValues().amount).toBe(2350);
      },
      { timeout: 5000 },
    );

    expect(refs.formValues().title).toBe("北京出差报销");
    expect(refs.bridge?.revision).toBe("rev-2");
    expect(refs.bridge?.aiModifiedFields).toEqual(["title", "amount"]);

    // 验证 createChat 请求自动携带了 clientTools 与 clientContext
    expect(Array.isArray(captured.createBody?.clientTools)).toBe(true);
    expect((captured.createBody?.clientTools as Array<{ name: string }>).map((t) => t.name).sort()).toEqual([
      "form_get_state",
      "form_patch_fields",
    ]);
    expect((captured.createBody?.clientContext as { revision: string })?.revision).toBe("rev-1");

    // 验证 submitClientToolResult 携带了最新 updatedContext
    expect(captured.resultBody).toMatchObject({
      callId: "call-e2e-1",
      conversationId: "conv-e2e",
      messageId: "msg-e2e",
      status: "SUCCESS",
      output: {
        applied: ["/title", "/amount"],
        currentRevision: "rev-2",
      },
    });
    expect((captured.resultBody?.updatedContext as { revision: string })?.revision).toBe("rev-2");
    // 每次请求独立消费一次性令牌（createChat + stream + submitClientToolResult >= 3）
    expect(tokenIssued).toBeGreaterThanOrEqual(3);
  });
});
