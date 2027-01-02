import {AiChatCompressorContextStartBriefEventFromJSON, AiChatErrorBriefEventFromJSON, AiChatMessageBriefEventFromJSON, AiChatStartBriefEventFromJSON, AiChatThinkBriefEventFromJSON, AiChatAwaitingInputBriefEventFromJSON, AiChatToolExecutionBriefEventFromJSON, AiChatUserSteerBriefEventFromJSON} from "@lingya-ai/agents-sdk/browser";
import { describe, expect, it } from "vitest";
import {AiChatEventTypeEnum, TOOL_EXTENSION_CATEGORY, ToolAction, ToolCallStatusEnum} from "../hooks/use-chat/schema";
import type { AssistantChatMessage } from "../hooks/use-chat/types";
import { buildAssistantTurnProjection } from "./message-disclosure-policy";
import {
  AssistantTurnSegmentKind,
  buildAssistantTurnSegments,
  ProcessGroupMemberKind,
} from "./assistant-turn-segments";
import { ProcessMemberKind, TurnItemKind } from "./unified-assistant-turn";
import {
  ProcessActivityKind,
  ProcessActivityStatus,
} from "./process-activity-summary";

function reply(sequence: number, message: string) {
  return AiChatMessageBriefEventFromJSON({
    type: AiChatEventTypeEnum.Message,
    sequence,
    message,
  });
}
function tool(
  sequence: number,
  toolId: string,
  overrides: Record<string, unknown> = {},
) {
  return AiChatToolExecutionBriefEventFromJSON({
    type: AiChatEventTypeEnum.ToolExecution,
    sequence,
    toolId,
    toolName: "read",
    action: ToolAction.READ,
    status: ToolCallStatusEnum.Success,
    summary: null,
    ...overrides,
  });
}
function steer(sequence: number, overrides: Record<string, unknown> = {}) {
  return AiChatUserSteerBriefEventFromJSON({
    type: AiChatEventTypeEnum.UserSteer,
    sequence,
    steerMessageId: "msg_steer",
    query: "需要react",
    ...overrides,
  });
}
const defaultOptions = {
  executing: false,
};
function segment(
  events: AssistantChatMessage[],
  options: Parameters<typeof buildAssistantTurnSegments>[1] = defaultOptions,
) {
  return buildAssistantTurnSegments(
    buildAssistantTurnProjection(events, false),
    options,
  );
}
function groups(segments: ReturnType<typeof segment>) {
  return segments.filter(
    (item) => item.kind === AssistantTurnSegmentKind.ProcessGroup,
  );
}
function toolIds(segments: ReturnType<typeof segment>) {
  return segments.flatMap((item) =>
    item.kind === AssistantTurnSegmentKind.ProtectedTool ||
    item.kind === AssistantTurnSegmentKind.SpecialRenderTool
      ? [item.member.tool.toolId]
      : item.kind === AssistantTurnSegmentKind.ProcessGroup
        ? item.members.flatMap((member) =>
            member.kind === ProcessMemberKind.Tool
              ? [member.tool.toolId]
              : [],
          )
        : [],
  );
}

describe("单视图跨阶段展示分段", () => {
  it("末尾工具完成仍保留活动资格，独立正文、中断和结束立即收尾", () => {
    const events = [
      tool(1, "a", { status: ToolCallStatusEnum.Running, summary: "读取数据" }),
      tool(2, "a", { summary: "完成结果" }),
    ];
    const project = (
      input: AssistantChatMessage[],
      executing = true,
      messageInterrupted = false,
    ) =>
      buildAssistantTurnSegments(
        buildAssistantTurnProjection(input, executing),
        { executing, messageInterrupted },
      );
    const waiting = groups(project(events))[0];
    expect(waiting?.isActive).toBe(true);
    expect(waiting?.summary.activity?.kind).toBe(ProcessActivityKind.Idle);
    expect(waiting?.summary.latestActivity?.detail).toBe("读取数据");
    // 方案 3B：执行期带加粗标题的阶段说明同样收纳在活动过程组内，不提前结束过程组
    expect(
      groups(project([...events, reply(3, "**重要提示** 下一阶段")]))[0]
        ?.isActive,
    ).toBe(true);
    expect(groups(project(events, true, true))[0]?.isActive).toBe(false);
    expect(groups(project(events, false))[0]?.isActive).toBe(false);
    expect(
      groups(
        project([
          ...events,
          AiChatErrorBriefEventFromJSON({
            type: AiChatEventTypeEnum.Error,
            sequence: 3,
            message: "执行失败",
          }),
        ]),
      )[0]?.isActive,
    ).toBe(false);
  });

  it("specialRender工具切开过程折叠组并独立展示，中断消息仍保留该边界", () => {
    const events = [
      tool(1, "before", {
        extension: {
          category: TOOL_EXTENSION_CATEGORY.SQL_QUERY,
          specialRender: false,
          content: { sql: "select 0" },
        },
      }),
      tool(2, "highlighted", {
        extension: {
          category: TOOL_EXTENSION_CATEGORY.SQL_QUERY,
          specialRender: true,
          content: { sql: "select 1" },
        },
      }),
      tool(3, "after"),
      reply(4, "最终回复"),
    ];

    const result = segment(events);
    expect(result.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.SpecialRenderTool,
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.Reply,
    ]);
    expect(toolIds(result)).toEqual(["before", "highlighted", "after"]);

    const interrupted = segment(events, {
      ...defaultOptions,
      messageInterrupted: true,
    });
    expect(interrupted[1]?.kind).toBe(
      AssistantTurnSegmentKind.SpecialRenderTool,
    );
  });

  it("历史与新版连续多次 lingquQueryCard 全部收敛进同一 ProcessGroup，而 sqlChartResult 穿透独立展示", () => {
    const queryEvents = Array.from({ length: 5 }, (_, idx) =>
      tool(idx + 1, `lq_${idx + 1}`, {
        toolName: "mcp__lingqu_ds_24f54g6egpse__run_readonly_query__3aa371dfa1",
        extension: {
          category: TOOL_EXTENSION_CATEGORY.LINGQU_QUERY_CARD,
          // 模拟线上已落库历史事件 specialRender=true
          specialRender: true,
          content: {
            toolName: "run_readonly_query",
            sql: `SELECT ${idx + 1}`,
            table: null,
            auditId: `aud-${idx + 1}`,
            columns: ["c1"],
            columnTypes: ["int"],
            rows: [[String(idx + 1)]],
            rowCount: 1,
            totalReturnedRows: 1,
            durationMs: 12,
            truncated: false,
            empty: false,
          },
        },
      }),
    );

    const chartEvent = tool(10, "lq_chart_1", {
      toolName: "mcp__lingqu_ds_24f54g6egpse__run_readonly_charts__9f8e7d6c5b",
      summary: "生成月度销售额趋势图",
      extension: {
        category: TOOL_EXTENSION_CATEGORY.SQL_CHART_RESULT,
        specialRender: true,
        content: {
          resultId: "res-chart-1",
          rowCount: 3,
          columnCount: 2,
          columns: ["ym", "revenue"],
          schema: [
            { name: "ym", type: "STRING", nullable: false },
            { name: "revenue", type: "DECIMAL", nullable: false },
          ],
          chart: {
            version: 1,
            type: "LINE",
            title: "月度销售额趋势",
            categoryColumn: "ym",
            categoryType: "TIME",
            orientation: "VERTICAL",
            series: [
              {
                name: "销售额",
                valueColumn: "revenue",
                renderType: "LINE",
                axis: "PRIMARY",
                numberFormat: {
                  type: "CURRENCY",
                  currency: "CNY",
                  decimalPlaces: 2,
                },
              },
            ],
            legend: true,
            dataZoom: "AUTO",
            nullPolicy: "GAP",
          },
          qualitySummary: {
            nullValueCount: 0,
            nullValueColumns: [],
            zeroFilledValueCount: 0,
          },
          timeContext: {
            asOfInstant: "2026-12-29T10:00:00Z",
            tenantZoneId: "Asia/Shanghai",
          },
        },
      },
    });

    const result = segment([
      ...queryEvents,
      chartEvent,
      reply(11, "分析结论如上图所示。"),
    ]);

    expect(result.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.SpecialRenderTool,
      AssistantTurnSegmentKind.Reply,
    ]);
    expect(groups(result)).toHaveLength(1);
    expect(groups(result)[0]?.members).toHaveLength(5);
  });

  it("相邻specialRender工具各自显示，不产生空折叠组", () => {
    const result = segment([
      tool(1, "first", {
        extension: {
          category: TOOL_EXTENSION_CATEGORY.SQL_QUERY,
          specialRender: true,
          content: { sql: "select 1" },
        },
      }),
      tool(2, "second", {
        extension: {
          category: TOOL_EXTENSION_CATEGORY.SQL_QUERY,
          specialRender: true,
          content: { sql: "select 2" },
        },
      }),
      tool(3, "ordinary"),
    ]);

    expect(result.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.SpecialRenderTool,
      AssistantTurnSegmentKind.SpecialRenderTool,
      AssistantTurnSegmentKind.ProcessGroup,
    ]);
    expect(groups(result)).toHaveLength(1);
  });

  it("逐事件推进时普通阶段文字只更新预览，组数量和身份保持稳定，结束后保护末条回复", () => {
    const events = [
      tool(1, "a", { status: ToolCallStatusEnum.Running }),
      tool(2, "a"),
      reply(3, "第一阶段\n开始下一步"),
      tool(4, "b", { status: ToolCallStatusEnum.Running }),
      tool(5, "b"),
      reply(6, "第二阶段"),
      tool(7, "c"),
      reply(8, "最终回复"),
    ];
    let key: string | undefined;
    for (let length = 1; length <= events.length; length += 1) {
      const result = buildAssistantTurnSegments(
        buildAssistantTurnProjection(events.slice(0, length), true),
        { executing: true },
      );
      expect(result.map((item) => item.kind)).toEqual([
        AssistantTurnSegmentKind.ProcessGroup,
      ]);
      key ??= result[0]?.key;
      expect(result[0]?.key).toBe(key);
      expect(groups(result)[0]?.isActive).toBe(true);
      expect(new Set(toolIds(result)).size).toBe(toolIds(result).length);
      if (length === 3)
        expect(groups(result)[0]?.summary.preview).toBe("开始下一步");
    }
    const completed = segment(events);
    expect(completed.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.Reply,
    ]);
    expect(completed[0]?.key).toBe(key);
    expect(groups(completed)[0]?.isActive).toBe(false);
    expect(toolIds(completed)).toEqual(["a", "b", "c"]);
  });

  it("方案 3B：执行中带加粗/标题的阶段说明与普通文本统一收纳进同一活动过程组，失败工具不拆组", () => {
    const events = [
      tool(1, "a"),
      reply(2, "**重要提示**"),
      tool(3, "b"),
      reply(4, "普通阶段"),
      tool(5, "failed", { status: ToolCallStatusEnum.Error }),
      tool(6, "c"),
      reply(7, "当前阶段"),
    ];
    const projection = buildAssistantTurnProjection(events, true);
    const result = buildAssistantTurnSegments(projection, {
      executing: true,
    });
    expect(result.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
    ]);
    expect(groups(result).map((item) => item.isActive)).toEqual([true]);
    expect(
      groups(result)[0]?.members.map((member) => member.kind),
    ).toEqual([
      ProcessMemberKind.Tool,
      ProcessGroupMemberKind.Message,
      ProcessMemberKind.Tool,
      ProcessGroupMemberKind.Message,
      ProcessMemberKind.Tool,
      ProcessMemberKind.Tool,
      ProcessGroupMemberKind.Message,
    ]);
  });

  it("初始普通助手文字和纯思考均建立可展开过程组，流式文字维持Running状态，结束后末条回复独立展示", () => {
    const initial = reply(1, "先查看\n工作区文件");
    const textOnly = buildAssistantTurnSegments(
      buildAssistantTurnProjection([initial], true),
      { executing: true },
    );
    expect(textOnly.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
    ]);
    const textGroup = groups(textOnly)[0];
    expect(textGroup?.members.map((member) => member.kind)).toEqual([
      ProcessGroupMemberKind.Message,
    ]);
    expect(textGroup?.expandable).toBe(true);
    expect(textGroup?.summary.preview).toBe("工作区文件");
    expect(textGroup?.summary.status).toBe(ProcessActivityStatus.Running);
    expect(textGroup?.summary.observedToolCalls).toBe(0);

    const thinkOnly = buildAssistantTurnSegments(
      buildAssistantTurnProjection(
        [
          AiChatThinkBriefEventFromJSON({
            type: AiChatEventTypeEnum.Think,
            sequence: 1,
            message: "纯思考过程",
          }),
          reply(2, "最终答复"),
        ],
        false,
      ),
      defaultOptions,
    );
    expect(thinkOnly.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.Reply,
    ]);
    expect(groups(thinkOnly)[0]?.expandable).toBe(true);
    expect(groups(thinkOnly)[0]?.members.map((member) => member.kind)).toEqual([
      ProcessMemberKind.Reasoning,
    ]);

    const withTool = buildAssistantTurnSegments(
      buildAssistantTurnProjection([initial, tool(2, "a")], true),
      { executing: true },
    );
    expect(groups(withTool)[0]?.key).toBe(textGroup?.key);
    expect(toolIds(withTool)).toEqual(["a"]);
    expect(segment([initial]).map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.Reply,
    ]);
  });

  it("跨过程阶段文字合并推理、中间消息与工具，保持原始顺序", () => {
    const projection = buildAssistantTurnProjection(
      [
        tool(1, "a"),
        reply(2, "普通阶段"),
        AiChatThinkBriefEventFromJSON({
          type: AiChatEventTypeEnum.Think,
          sequence: 3,
          message: "继续思考",
        }),
        tool(4, "b", { action: ToolAction.EXECUTE }),
        reply(5, "最终回复"),
      ],
      false,
    );
    const original = structuredClone(projection.items);
    const merged = buildAssistantTurnSegments(projection, defaultOptions);
    expect(groups(merged)).toHaveLength(1);
    expect(toolIds(merged)).toEqual(["a", "b"]);
    expect(groups(merged)[0]?.members.map((member) => member.kind)).toEqual([
      ProcessMemberKind.Tool,
      ProcessGroupMemberKind.Message,
      ProcessMemberKind.Reasoning,
      ProcessMemberKind.Tool,
    ]);
    expect(groups(merged)[0]?.expandable).toBe(true);
    expect(groups(merged)[0]?.summary.categories).toEqual([
      { action: ToolAction.READ, count: 1 },
      { action: ToolAction.EXECUTE, count: 1 },
    ]);
    expect(projection.items).toEqual(original);
    expect(groups(merged)[0]?.members[0]).toBe(
      projection.items[0]?.kind === TurnItemKind.ProcessGroup
        ? projection.items[0].members[0]
        : undefined,
    );
  });

  it("过程文字之后出现工具时清空textActivity，保证工具摘要正常展示", () => {
    const projection = buildAssistantTurnProjection(
      [
        reply(1, "过渡说明"),
        tool(2, "b", { status: ToolCallStatusEnum.Running, summary: "检索中" }),
      ],
      true,
    );
    const result = buildAssistantTurnSegments(projection, { executing: true });
    const summary = groups(result)[0]?.summary;
    expect(summary?.activity?.kind).toBe(ProcessActivityKind.Tool);
    expect(summary?.detail).toBe("检索中");
  });

  it("方案 3B：中间带加粗标题的阶段说明统一收纳，仅末条非空回复独立展示（含末条之后仍有工具）", () => {
    const result = segment([
      tool(1, "a"),
      reply(2, "**重要提示** 内容"),
      tool(3, "b"),
      reply(4, "末条回复"),
      tool(5, "c"),
      reply(6, "  "),
    ]);
    expect(groups(result)).toHaveLength(2);
    expect(
      result
        .filter((item) => item.kind === AssistantTurnSegmentKind.Reply)
        .map((item) =>
          item.reply.events.map((event) => event.message).join(""),
        ),
    ).toEqual(["末条回复"]);
  });

  it.each([
    { status: ToolCallStatusEnum.Error },
    {
      extension: {
        category: TOOL_EXTENSION_CATEGORY.MATH_RESULT,
        specialRender: false,
        content: { result: "42" },
      },
    },
    {
      status: ToolCallStatusEnum.AwaitingApproval,
      extension: {
        category: TOOL_EXTENSION_CATEGORY.PLAN_APPROVAL,
        specialRender: false,
        content: {
          previewFileId: 42,
          serverNow: "2026-08-03T00:00:00.000Z",
          approvalTimeoutAt: "2026-08-03T00:10:00.000Z",
        },
      },
    },
    {
      extension: {
        category: "future-preview",
        specialRender: true,
        content: { private: "不公开" },
      },
    },
  ])(
    "待审批或specialRender工具打断左右普通段，其他结果统一收纳：%j",
    (overrides) => {
      const result = segment([
        tool(1, "a"),
        reply(2, "阶段一"),
        tool(3, "protected", overrides),
        reply(4, "阶段二"),
        tool(5, "b"),
        reply(6, "最终"),
      ]);
      const isSpecialRender =
        "extension" in overrides && overrides.extension?.specialRender === true;
      const isAwaitingApproval =
        "status" in overrides &&
        overrides.status === ToolCallStatusEnum.AwaitingApproval;
      expect(result.map((item) => item.kind)).toEqual([
        AssistantTurnSegmentKind.ProcessGroup,
        ...(isSpecialRender
          ? [
              AssistantTurnSegmentKind.SpecialRenderTool,
              AssistantTurnSegmentKind.ProcessGroup,
            ]
          : isAwaitingApproval
            ? [
                AssistantTurnSegmentKind.ProtectedTool,
                AssistantTurnSegmentKind.ProcessGroup,
              ]
            : []),
        AssistantTurnSegmentKind.Reply,
      ]);
      expect(toolIds(result)).toEqual(["a", "protected", "b"]);
    },
  );

  it("等待用户问答打断合并且只占据一次原始位置", () => {
    const awaiting = AiChatAwaitingInputBriefEventFromJSON({
      type: AiChatEventTypeEnum.ToolExecutionAwaitingUserInput,
      sequence: 3,
      toolCallId: "ask",
      toolName: "ask_user",
      questionId: "question",
      question: "继续？",
      options: [],
      multiple: false,
      serverNow: "2026-08-03T00:00:00.000Z",
      timeoutSeconds: 60,
    });
    const result = segment([
      tool(1, "a"),
      reply(2, "第一阶段"),
      awaiting,
      reply(4, "第二阶段"),
      tool(5, "b"),
      reply(6, "最终"),
    ]);
    expect(result.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.ProtectedTool,
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.Reply,
    ]);
    expect(toolIds(result)).toEqual(["a", "ask", "b"]);
  });

  it("消息中断后未决的提问与计划审批仍独立展示，已回答的提问回归折叠组", () => {
    const awaiting = AiChatAwaitingInputBriefEventFromJSON({
      type: AiChatEventTypeEnum.ToolExecutionAwaitingUserInput,
      sequence: 3,
      toolCallId: "ask",
      toolName: "askUserQuestion",
      questionId: "question",
      question: "继续？",
      options: [],
      multiple: false,
      serverNow: "2026-08-03T00:00:00.000Z",
      timeoutSeconds: 60,
    });
    const interruptedAsk = segment(
      [
        tool(1, "before"),
        awaiting,
        tool(4, "ask", { status: ToolCallStatusEnum.AwaitingApproval }),
      ],
      { executing: false, messageInterrupted: true },
    );
    expect(interruptedAsk.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.ProtectedTool,
    ]);

    const interruptedToolStatusAsk = segment(
      [
        tool(1, "before"),
        awaiting,
        tool(4, "ask", { status: ToolCallStatusEnum.Interrupted }),
      ],
      { executing: false, messageInterrupted: true },
    );
    expect(interruptedToolStatusAsk.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.ProtectedTool,
    ]);

    const interruptedPlan = segment(
      [
        tool(1, "before"),
        tool(2, "plan", {
          status: ToolCallStatusEnum.AwaitingApproval,
          extension: {
            category: TOOL_EXTENSION_CATEGORY.PLAN_APPROVAL,
            specialRender: false,
            content: {
              previewFileId: 42,
              serverNow: "2026-08-03T00:00:00.000Z",
              approvalTimeoutAt: "2026-08-03T00:10:00.000Z",
            },
          },
        }),
      ],
      { executing: false, messageInterrupted: true },
    );
    expect(interruptedPlan.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.ProtectedTool,
    ]);

    const answeredAfterInterrupt = segment(
      [
        tool(1, "before"),
        awaiting,
        tool(4, "ask", {
          status: ToolCallStatusEnum.Success,
          extension: {
            category: TOOL_EXTENSION_CATEGORY.ASK_USER_QUESTION,
            specialRender: false,
            content: { selectedOptions: ["继续"] },
          },
        }),
      ],
      { executing: false, messageInterrupted: true },
    );
    expect(answeredAfterInterrupt.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
    ]);
  });

  it("压缩和错误独立事件形成边界，空白文本不形成边界", () => {
    const result = segment([
      tool(1, "a"),
      reply(2, "  "),
      tool(3, "b"),
      AiChatCompressorContextStartBriefEventFromJSON({
        type: AiChatEventTypeEnum.CompressorContextStart,
        sequence: 4,
      }),
      tool(5, "c"),
      AiChatErrorBriefEventFromJSON({
        type: AiChatEventTypeEnum.Error,
        sequence: 6,
        message: "错误",
      }),
      tool(7, "d"),
      reply(8, "最后"),
    ]);
    expect(groups(result)).toHaveLength(3);
    expect(groups(result)[0]?.summary.observedToolCalls).toBe(2);
    expect(
      result.filter(
        (item) => item.kind === AssistantTurnSegmentKind.Standalone,
      ),
    ).toHaveLength(2);
  });

  it("流式追加与生命周期更新保持组key及唯一调用，失败后仍在原组收纳", () => {
    const initial = [
      tool(1, "a", { status: ToolCallStatusEnum.Running }),
      reply(2, "阶段"),
      tool(3, "b"),
    ];
    const before = segment(initial);
    const after = segment([
      ...initial,
      reply(4, "后续阶段"),
      tool(5, "c"),
      tool(6, "a", { status: ToolCallStatusEnum.Success }),
      reply(7, "最终"),
    ]);
    expect(groups(after)[0]?.key).toBe(groups(before)[0]?.key);
    expect(toolIds(after)).toEqual(["a", "b", "c"]);
    expect(groups(after)[0]?.summary.observedToolCalls).toBe(3);
    const failed = segment([
      ...initial,
      tool(4, "a", { status: ToolCallStatusEnum.Error }),
      reply(5, "最终"),
    ]);
    expect(failed[0]?.kind).toBe(AssistantTurnSegmentKind.ProcessGroup);
    expect(groups(failed)[0]?.key).toBe(groups(before)[0]?.key);
    expect(toolIds(failed)).toEqual(["a", "b"]);
  });

  it("流式补充专用结果仍保留原组，组身份及调用数不变", () => {
    const initial = [
      tool(1, "a"),
      tool(2, "result", { status: ToolCallStatusEnum.Running }),
      reply(3, "阶段"),
      tool(4, "b"),
      reply(5, "最终"),
    ];
    const before = segment(initial);
    expect(groups(before)).toHaveLength(1);
    const projection = buildAssistantTurnProjection(
      [
        ...initial,
        tool(6, "result", {
          extension: {
            category: TOOL_EXTENSION_CATEGORY.MATH_RESULT,
            specialRender: false,
            content: { result: "42" },
          },
        }),
      ],
      false,
    );
    const after = buildAssistantTurnSegments(projection, defaultOptions);
    expect(groups(after)).toHaveLength(1);
    expect(groups(after)[0]?.key).toBe(groups(before)[0]?.key);
    expect(toolIds(after)).toEqual(["a", "result", "b"]);
    expect(
      after.filter(
        (item) => item.kind === AssistantTurnSegmentKind.ProtectedTool,
      ),
    ).toHaveLength(0);
    expect(projection.observedToolCalls).toBe(3);
  });

  it("重点模式将失败工具与成功工具合并收纳，阶段回复隐藏", () => {
    const result = segment([
      tool(1, "a"),
      reply(2, "普通阶段"),
      tool(3, "failed", { status: ToolCallStatusEnum.Error }),
      tool(4, "b"),
      reply(5, "最后"),
    ]);
    expect(result.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.Reply,
    ]);
  });

  it("折叠标题保留最新助手行，运行业务摘要压成一行且完成后不残留", () => {
    const initial = [
      tool(1, "running", {
        status: ToolCallStatusEnum.Running,
        summary: "读取数据\n当前正在校验",
      }),
      reply(2, "助手旧行\n助手最新行\n "),
    ];
    const running = groups(segment(initial))[0]?.summary;
    expect(running?.detail).toBe("读取数据 当前正在校验");
    expect(running?.preview).toBe("助手最新行");
    const completed = groups(
      segment([
        ...initial,
        tool(3, "running", { status: ToolCallStatusEnum.Success }),
      ]),
    )[0]?.summary;
    expect(completed?.detail).toBeUndefined();
    expect(completed?.preview).toBe("助手最新行");
  });

  it("工具无运行摘要时不借用旧思考，也不跨越保护项借用文本", () => {
    const result = segment([
      AiChatThinkBriefEventFromJSON({
        type: AiChatEventTypeEnum.Think,
        sequence: 1,
        message: "旧思考\n最新思考",
      }),
      tool(2, "running", { status: ToolCallStatusEnum.Running }),
      tool(3, "protected", {
        status: ToolCallStatusEnum.AwaitingApproval,
        extension: {
          category: TOOL_EXTENSION_CATEGORY.PLAN_APPROVAL,
          content: {
            previewFileId: 42,
            serverNow: "2026-08-03T00:00:00.000Z",
            approvalTimeoutAt: "2026-08-03T00:10:00.000Z",
          },
        },
      }),
      reply(4, "保护项之后的回复"),
    ]);
    expect(groups(result)[0]?.summary.detail).toBeUndefined();
    expect(groups(result)[0]?.summary.preview).toBeUndefined();
    expect(groups(result)[0]?.isActive).toBe(false);
  });

  it("只有最新运行段展示动态标题，结束事件后不会让旧运行态继续激活标题", () => {
    const initial = [
      tool(1, "running", { status: ToolCallStatusEnum.Running }),
    ];
    const running = buildAssistantTurnSegments(
      buildAssistantTurnProjection(initial, true),
      { executing: true },
    );
    expect(groups(running)[0]?.isActive).toBe(true);
    const ended = segment([
      ...initial,
      AiChatErrorBriefEventFromJSON({
        type: AiChatEventTypeEnum.Error,
        sequence: 2,
        message: "轮级错误",
      }),
    ]);
    expect(groups(ended)[0]?.isActive).toBe(false);
  });
});

describe("执行中插入的用户消息", () => {
  it("投影为独立分段，不进入过程组也不改变工具观察", () => {
    const events = [
      tool(1, "a"),
      steer(2),
      tool(3, "b"),
      reply(4, "最终回复"),
    ];
    const projection = buildAssistantTurnProjection(events, false);
    const result = buildAssistantTurnSegments(projection, {
      executing: false,
    });

    expect(projection.items.map((item) => item.kind)).toEqual([
      TurnItemKind.ProcessGroup,
      TurnItemKind.Steer,
      TurnItemKind.ProcessGroup,
      TurnItemKind.Reply,
    ]);
    expect(result.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.Steer,
      AssistantTurnSegmentKind.ProcessGroup,
      AssistantTurnSegmentKind.Reply,
    ]);
    const steerSegment = result[1];
    if (steerSegment?.kind !== AssistantTurnSegmentKind.Steer)
      throw new Error("缺少插队分段");
    expect(steerSegment.event.steerMessageId).toBe("msg_steer");
    expect(steerSegment.event.query).toBe("需要react");
    // 分段 key 唯一，顺序与事件顺序一致。
    expect(new Set(result.map((item) => item.key)).size).toBe(result.length);
    expect(toolIds(result)).toEqual(["a", "b"]);
    expect(projection.observedToolCalls).toBe(2);
    // 过程组只收纳工具成员，插队消息不参与折叠。
    expect(
      groups(result).flatMap((group) =>
        group.members.map((member) => member.kind),
      ),
    ).toEqual([ProcessMemberKind.Tool, ProcessMemberKind.Tool]);
  });

  it("插队消息作为末条事件时仍保护此前的非空回复", () => {
    const result = segment([reply(1, "最终答案"), steer(2)]);

    expect(result.map((item) => item.kind)).toEqual([
      AssistantTurnSegmentKind.Reply,
      AssistantTurnSegmentKind.Steer,
    ]);
  });
});

describe("等待首事件占位分段", () => {
  it("执行中尚无可见事件时生成不可展开的正在思考分段，非执行或中断时不生成", () => {
    const cases: AssistantChatMessage[][] = [
      [],
      [
        AiChatStartBriefEventFromJSON({
          type: AiChatEventTypeEnum.Start,
          sequence: 1,
        }),
      ],
      [reply(1, "  \n\t ")],
    ];

    for (const events of cases) {
      const waiting = buildAssistantTurnSegments(
        buildAssistantTurnProjection(events, true),
        { executing: true },
      );
      expect(waiting).toHaveLength(1);
      const group = groups(waiting)[0];
      expect(group).toMatchObject({
        kind: AssistantTurnSegmentKind.ProcessGroup,
        expandable: false,
        isActive: true,
        members: [],
        summary: {
          activity: { kind: ProcessActivityKind.Reasoning },
          latestActivity: { kind: ProcessActivityKind.Reasoning },
          categories: [],
          observedToolCalls: 0,
          status: ProcessActivityStatus.Running,
        },
      });

      expect(
        buildAssistantTurnSegments(
          buildAssistantTurnProjection(events, false),
          { executing: false },
        ),
      ).toEqual([]);
      expect(
        buildAssistantTurnSegments(
          buildAssistantTurnProjection(events, true),
          { executing: true, messageInterrupted: true },
        ),
      ).toEqual([]);
    }
  });
});
