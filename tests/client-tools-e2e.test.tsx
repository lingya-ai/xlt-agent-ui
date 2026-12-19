import { describe, expect, it } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { AgentsClient } from "@lingya-ai/agents-sdk/browser";
import { AgentProvider } from "../packages/registry/src/openapi/provider";
import { useAgentFormBridge, useClientToolRegistry } from "../packages/registry/src/openapi/client-tools";
import { useChat } from "../packages/registry/src/ai/hooks/use-chat/use-chat";

describe("OpenAPI 客户端工具端到端对话填表闭环", () => {
  it("发消息携带 ui_form_* clientTools+clientContext -> 收 awaiting-client-action(fields+collectionOps) -> 本地填表 -> 回传 result(200) -> 收到 end", async () => {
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
              toolName: "ui_form_patch_fields",
              status: "Running",
              action: "WRITE",
              summary: "正在填写报销单",
            });
            send({
              type: "tool-execution-awaiting-client-action",
              callId: "call-e2e-1",
              toolCallId: "tc-e2e-1",
              toolName: "ui_form_patch_fields",
              arguments: {
                baseRevision: "rev-1",
                fields: {
                  title: "北京出差报销",
                  amount: 2350,
                },
                collectionOps: {
                  items: [{ op: "update", matchLabel: "住宿", patch: { urgent: true } }],
                },
              },
              timeoutSeconds: 60,
            });
            await resultSubmitted;
            send({
              type: "tool-execution",
              toolId: "tc-e2e-1",
              toolName: "ui_form_patch_fields",
              status: "Success",
              action: "WRITE",
              summary: "已填写完成",
              extension: {
                category: "clientToolExecution",
                specialRender: false,
                content: {
                  callId: "call-e2e-1",
                  toolName: "ui_form_patch_fields",
                  outcome: "SUCCESS",
                  summary: "已更新标题、金额与住宿明细",
                },
              },
            });
            send({ type: "message", message: "已帮您填好北京出差报销 2350 元并将住宿标为加急。" });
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

    interface E2eForm {
      title: string;
      amount: number;
      items: Array<{ id: string; label: string; urgent: boolean }>;
    }

    const refs: {
      send?: ReturnType<typeof useChat>["handleSend"];
      formValues: () => E2eForm;
      bridge?: ReturnType<typeof useAgentFormBridge<E2eForm>>;
    } = {
      formValues: () => ({ title: "", amount: 0, items: [] }),
    };

    function Harness() {
      const form = useForm<E2eForm>({
        defaultValues: {
          title: "未填写",
          amount: 0,
          items: [{ id: "hotel-1", label: "北京住宿", urgent: false }],
        },
      });
      const bridge = useAgentFormBridge({
        form,
        formName: "expense",
        collectionFields: {
          items: { keyField: "id", labelFields: ["label"] },
        },
      });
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
      await refs.send!({ query: "帮我填北京出差报销 2350 元并把住宿改为加急" });
    });

    await waitFor(
      () => {
        expect(captured.resultBody).toBeDefined();
        expect(refs.formValues().amount).toBe(2350);
      },
      { timeout: 5000 },
    );

    expect(refs.formValues().title).toBe("北京出差报销");
    expect(refs.formValues().items[0]?.urgent).toBe(true);
    expect(refs.bridge?.revision).toBe("rev-2");
    expect(refs.bridge?.aiModifiedFields).toEqual(["title", "amount", "items"]);

    // 验证 createChat 请求自动携带了 ui_form_* clientTools 与 clientContext
    expect(Array.isArray(captured.createBody?.clientTools)).toBe(true);
    expect((captured.createBody?.clientTools as Array<{ name: string }>).map((t) => t.name).sort()).toEqual([
      "ui_form_get_state",
      "ui_form_patch_fields",
    ]);
    expect((captured.createBody?.clientContext as { revision: string })?.revision).toBe("rev-1");

    // 验证 submitClientToolResult 携带了最新 updatedContext
    expect(captured.resultBody).toMatchObject({
      callId: "call-e2e-1",
      conversationId: "conv-e2e",
      messageId: "msg-e2e",
      status: "SUCCESS",
      output: {
        applied: ["title", "amount", "items"],
        currentRevision: "rev-2",
      },
    });
    expect((captured.resultBody?.updatedContext as { revision: string })?.revision).toBe("rev-2");
    // 每次请求独立消费一次性令牌（createChat + stream + submitClientToolResult >= 3）
    expect(tokenIssued).toBeGreaterThanOrEqual(3);
  });

  it("STEER 与 goalMode 自动剥离 clientTools/clientContext，planMode 仅保留只读工具，且 useClientToolRegistry 提示正确 Provider", async () => {
    const submittedBodies: Array<Record<string, unknown>> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const url = new URL(req.url);
      const route = url.pathname.replace(/^.*\/chat/, "");
      const bodyText = ["GET", "HEAD"].includes(req.method) ? "" : await req.text();
      const body = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};
      if ((route === "" || route === "/conversations/conv-mode") && req.method === "POST") {
        submittedBodies.push(body);
        return new Response(
          JSON.stringify({
            conversationId: "conv-mode",
            messageId: `msg-${submittedBodies.length}`,
            disposition: "QUEUED",
            status: "QUEUED",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    };

    const client = new AgentsClient({
      baseUrl: "https://mode.invalid",
      channelId: "ch-mode",
      fetch: mockFetch,
      auth: { type: "token", tokenProvider: async () => "tok-mode" },
    });

    const refs: { send?: ReturnType<typeof useChat>["handleSend"] } = {};
    function ModeHarness() {
      const form = useForm({ defaultValues: { title: "测试" } });
      useAgentFormBridge({ form, formName: "mode_form" });
      const chat = useChat({ httpClient: client, enableStreamProbe: false });
      refs.send = chat.handleSend;
      return null;
    }

    render(
      <AgentProvider client={client} identityKey="user-mode">
        <ModeHarness />
      </AgentProvider>,
    );

    await act(async () => {
      await refs.send!({ query: "插话纠偏", placement: "STEER" } as Parameters<NonNullable<typeof refs.send>>[0]);
      await refs.send!({ query: "目标模式", goalMode: true });
      await refs.send!({ query: "计划模式", planMode: true });
    });

    expect(submittedBodies[0]?.clientTools).toBeUndefined();
    expect(submittedBodies[0]?.clientContext).toBeUndefined();
    expect(submittedBodies[1]?.clientTools).toBeUndefined();
    expect(submittedBodies[1]?.clientContext).toBeUndefined();
    expect((submittedBodies[2]?.clientTools as Array<{ name: string }>).map((t) => t.name)).toEqual([
      "ui_form_get_state",
    ]);

    function BrokenChild() {
      useClientToolRegistry();
      return null;
    }
    expect(() => render(<BrokenChild />)).toThrow(/AgentProvider 或 ClientToolProvider/);
  });
});
