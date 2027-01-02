// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { toast } from "../../ui/components/sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConversationMessageStatus } from "../hooks/use-chat/conversation-message";
import { AgentMessagePlacement } from "../hooks/use-chat/agent-message-placement";
import type { ChatItem } from "../hooks/use-chat/types";
import { consumeChatEvent } from "../hooks/use-chat/consume-chat-event";
import { formatCompactToken } from "../lib/token";
import {
  ToolAction,
  AiChatEventTypeEnum,
  TOOL_EXTENSION_CATEGORY,
  ToolCallStatusEnum,
} from "../hooks/use-chat/schema";
import { AgentsChatMessage } from "./agents-chat-message";

// SDK 类型不需要 zod 校验；测试夹具直通即可。
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const passthrough = (value: unknown): any => value;

vi.mock("../../integration/access", () => ({
  PermissionExplanation: () => null,
}));
vi.mock("../../ui/components/sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("./use-ai-chat-access", () => ({
  useAiChatAccess: () => ({ canExecute: true, decisionFor: () => undefined }),
}));
vi.mock("../../i18n/runtime", async () => {
  const {createElement, Fragment} = await import("react");
  // 与运行时一致：返回既可渲染、又带 .value 的本地化对象。
  const text = (value: string) => ({...createElement(Fragment, null, value), value});
  const rawMessages = (key: string) => {
    switch (key) {
      case "agents-chat-message":
        return {
          parentTurn: "父级任务",
          parentSteer: "父级插话",
          queued: "排队中",
          cancelQueued: { value: "取消排队" },
          steerQueued: { value: "插入当前执行" },
          copied: "已复制",
          copyFailed: "复制失败",
          expandUserMessage: "展开",
          collapseUserMessage: "收起",
          interrupted: "已中断",
          interruptedDescription: "本轮已停止",
          copyReply: { value: "复制回复" },
          copyUserMessage: { value: "复制消息" },
          thinking: "思考中",
          running: "运行中",
          interruptedByUser: "用户中断",
        };
      case "user-message-references":
        return { referencesLabel: { value: "引用会话" } };
      case "execution-origin-notice":
        return {
          asyncFollowup: "异步任务后续回复",
          goalContinuation: "目标续跑",
          subagentTask: "子智能体任务",
          subagentAsync: "子智能体异步执行结果",
          collaboration: "协作子智能体执行轮已结束",
          subagentReply: "子智能体回复",
          subagentSteer: "子智能体插话",
          contextCompression: "上下文压缩",
          scheduleWakeup: "定时调度",
        };
      case "turn-execution-stats":
        return {
          roundSteps: ({ rounds, steps }: { rounds: number | string; steps: number | string }) => `${rounds}次${steps}步`,
        };
      case "process-group":
        return {
          ...Object.fromEntries(
            Object.entries({
              search: "搜索",
              read: "读取",
              write: "写入",
              update: "修改",
              delete: "删除",
              execute: "执行",
              interact: "交互",
              delegate: "委派",
              default: "调用工具",
              thinking: "思考过程",
              thinkingRunning: "正在思考",
              generatingReply: "正在生成回复",
              runningSearch: "正在搜索",
              runningRead: "正在读取",
              runningWrite: "正在写入",
              runningUpdate: "正在修改",
              runningDelete: "正在删除",
              runningExecute: "正在执行",
              runningInteract: "等待你的操作",
              runningDelegate: "正在协调子智能体",
              runningDefault: "正在调用工具",
              preparingSearch: "准备搜索",
              preparingRead: "准备读取",
              preparingWrite: "准备写入",
              preparingUpdate: "准备修改",
              preparingDelete: "准备删除",
              preparingExecute: "准备执行",
              preparingInteract: "准备与你交互",
              preparingDelegate: "准备协调子智能体",
              preparingDefault: "准备调用工具",
              doneRead: "已读取",
              doneSearch: "已搜索",
              doneWrite: "已写入",
              doneUpdate: "已修改",
              doneDelete: "已删除",
              doneExecute: "已执行",
              doneInteract: "已与用户交互",
              doneDelegate: "已协调子智能体",
              doneDefault: "已调用工具",
              doneThinking: "已完成分析",
              doneSharedPrefix: "已",
              doneSeparator: "，",
              separator: "、",
              more: "等",
              expand: "展开过程组",
              collapse: "收起过程组",
              processMessageFallback: "过程说明",
            }).map(([name, value]) => [name, { value }]),
          ),
          doneJoinTwo: ({
            first,
            second,
          }: {
            first: string;
            second: string;
          }) => ({ value: `${first}并${second}` }),
          doneMore: ({ title }: { title: string }) => ({ value: `${title}等` }),
          attention: ({ activity }: { activity: string }) => ({
            value: `需要关注 · ${activity}`,
          }),
        };
      case "user-message-skills":
        return { skillsLabel: { value: "本轮技能" } };
      case "user-message-context-rail":
        return {
          railLabel: { value: "本条消息上下文" },
          planModeLabel: { value: "计划模式" },
          goalModeLabel: { value: "目标模式" },
          planFirstHint: { value: "先规划后执行" },
          morePrefix: { value: "还有" },
          listSeparator: { value: "、" },
          moreModeCount: ({ count }: { count: number }) => ({
            value: `${count} 项模式`,
          }),
          moreSkillCount: ({ count }: { count: number }) => ({
            value: `${count} 个技能`,
          }),
          moreReferenceCount: ({ count }: { count: number }) => ({
            value: `${count} 个引用`,
          }),
          modeGroupLabel: "模式",
          skillsGroupLabel: "本轮技能",
          referencesGroupLabel: "引用会话",
        };
      default:
        throw new Error(`测试缺少独立字典mock: ${key}`);
    }
  };
  return {
    useAgentMessages: (key: string) => {
      const raw = rawMessages(key) as Record<string, unknown>;
      return Object.fromEntries(
        Object.entries(raw).map(([name, value]) => {
          if (typeof value === "string") return [name, text(value)];
          if (
            value &&
            typeof value === "object" &&
            typeof (value as {value?: unknown}).value === "string"
          ) {
            return [name, text((value as {value: string}).value)];
          }
          return [name, value];
        }),
      );
    },
  };
});

const virtualRows = vi.hoisted(() => ({
  hidden: new Set<string>(),
  lastTailReplyAnchor: null as unknown,
  listRenderCount: 0,
}));
vi.mock("./events.ts", () => ({
  useOptionalAiChatContextEvent: () => ({}),
  useAiChatContextEvent: () => ({ messageLoadRequestEvent: { emit: vi.fn() } }),
}));
vi.mock("./virtualized-message-list", () => ({
  VirtualizedMessageList: ({
    items,
    renderItem,
    tailReplyAnchor,
  }: {
    items: ChatItem[];
    renderItem: (item: ChatItem) => ReactNode;
    tailReplyAnchor?: unknown;
  }) => {
    virtualRows.lastTailReplyAnchor = tailReplyAnchor ?? null;
    virtualRows.listRenderCount += 1;
    return createElement(
      "div",
      null,
      items
        .filter((item) => !virtualRows.hidden.has(item.id))
        .map((item) =>
          createElement(
            "div",
            { key: item.id, "data-testid": `row-${item.id}` },
            renderItem(item),
          ),
        ),
    );
  },
}));
vi.mock("../components/message", () => ({
  Message: ({ children, from }: { children: ReactNode; from: string }) =>
    createElement("div", { "data-role": from }, children),
  MessageContent: ({
    children,
    ...props
  }: {
    children: ReactNode;
    [key: string]: unknown;
  }) => createElement("div", props, children),
  MessageResponse: ({
    children,
    className,
  }: {
    children: ReactNode;
    className?: string;
  }) => createElement("div", { "data-class": className ?? "" }, children),
}));
vi.mock("../components/citation-message-response", () => ({
  CitationMessageResponse: ({ children }: { children: ReactNode }) =>
    createElement("div", { "data-testid": "citation-markdown" }, children),
}));
vi.mock("./context", () => ({
  useAiChatContext: () => ({ httpClient: {} }),
  useOptionalAiChatContext: () => null,
}));
vi.mock("../hooks/use-chat/use-citation-metadata", () => ({
  useCitationMetadata: () => vi.fn(),
}));
vi.mock("../components/knowledge-citation-sheet", () => ({
  KnowledgeCitationSheet: () => null,
}));
vi.mock("./image-editor/user-message-image-intents", () => ({
  UserMessageImageIntents: () => null,
}));
vi.mock("../components/tool", () => ({
  getToolActionIcon: (action: ToolAction) =>
    createElement("span", { "data-action-icon": action }),
}));
vi.mock("./tool-events-block", () => ({
  ToolEventsBlock: ({
    tools,
    messageInterrupted,
    recoverablePlanToolId,
    getToolOpen,
    onToolOpenChange,
    onUserInputAnswer,
  }: {
    tools: import("./tool-presentation-projection").ToolPresentation[];
    messageInterrupted?: boolean;
    recoverablePlanToolId?: string;
    getToolOpen?: (toolId: string) => boolean | undefined;
    onToolOpenChange?: (toolId: string, open: boolean) => void;
    onUserInputAnswer?: unknown;
  }) =>
    createElement(
      "div",
      {
        "data-testid": "tool-events",
        "data-message-interrupted": String(Boolean(messageInterrupted)),
        "data-recoverable-plan-tool-id": recoverablePlanToolId ?? "",
      },
      tools.map((tool) =>
        createElement(
          "div",
          {
            key: tool.toolId,
            "data-testid": `tool-${tool.toolId}`,
            "data-open": String(getToolOpen?.(tool.toolId) ?? true),
            "data-interactive": String(Boolean(onUserInputAnswer)),
          },
          createElement(
            "span",
            null,
            tool.derived.errorMessage ??
              tool.derived.responseData ??
              tool.derived.summary ??
              tool.toolName,
          ),
          tool.derived.awaitingInput
            ? createElement("span", null, tool.derived.awaitingInput.question)
            : null,
          createElement(
            "button",
            {
              "aria-label": `详情-${tool.toolId}`,
              onClick: () =>
                onToolOpenChange?.(
                  tool.toolId,
                  !(getToolOpen?.(tool.toolId) ?? true),
                ),
            },
            "工具详情",
          ),
        ),
      ),
    ),
}));

vi.mock("../components/reasoning", async () => {
  const React = await import("react");
  const Context = React.createContext<{
    open: boolean;
    change: (open: boolean) => void;
  }>({
    open: false,
    change: () => {},
  });
  return {
    Reasoning: ({
      children,
      open,
      onOpenChange,
    }: {
      children: ReactNode;
      open: boolean;
      onOpenChange: (open: boolean) => void;
    }) =>
      createElement(
        Context.Provider,
        { value: { open, change: onOpenChange } },
        children,
      ),
    ReasoningTrigger: () => {
      const state = React.useContext(Context);
      return createElement(
        "button",
        {
          "aria-expanded": state.open,
          onClick: () => state.change(!state.open),
          "aria-label": "思考详情",
        },
        "思考详情",
      );
    },
    ReasoningContent: ({ children }: { children: ReactNode }) =>
      React.useContext(Context).open
        ? createElement("div", { "data-testid": "reasoning-content" }, children)
        : null,
  };
});
vi.mock("./assistant-message-artifacts", () => ({
  AssistantMessageArtifacts: ({
    artifacts,
  }: {
    artifacts: { fileName: string }[];
  }) =>
    createElement(
      "div",
      { "data-testid": "artifacts" },
      artifacts.map((file) => file.fileName).join(","),
    ),
}));
vi.mock("./token-usage-details", () => ({
  TokenUsageDetails: ({ usage }: { usage: { totalTokens: number } }) =>
    createElement(
      "span",
      { "data-testid": "token-usage" },
      formatCompactToken(usage.totalTokens),
    ),
}));
vi.mock("./user-message-attachments", () => ({
  UserMessageAttachments: ({
    attachments,
  }: {
    attachments: { fileName: string }[];
  }) =>
    createElement(
      "div",
      null,
      attachments.map((file) =>
        createElement("span", { key: file.fileName }, file.fileName),
      ),
    ),
}));
vi.mock("@workspace/ui/components/button", () => ({
  Button: ({
    children,
    ...props
  }: {
    children: ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) =>
    createElement(
      "button",
      props,
      typeof children === "object" && children !== null && "value" in children
        ? String(children.value)
        : children,
    ),
}));

beforeEach(() => {
  vi.useFakeTimers();
  virtualRows.hidden.clear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function message(
  executionType: string,
  status = ConversationMessageStatus.COMPLETED,
): ChatItem {
  return {
    id: "message",
    loading: false,
    loaded: true,
    status,
    assistant: [],
    user: {
      text: "消息正文",
      executionType,
      attachments: [
        {
          fileId: 199,
          fileName: "audio.m4a",
          fileSize: 100,
          path: "attachments/audio.m4a",
          mimeType: "audio/mp4",
        },
      ],
    },
  };
}

function textEvent(text: string, key: string) {
  return passthrough({
    type: AiChatEventTypeEnum.Message,
    key,
    message: text,
  });
}
function toolEvent(
  id: string,
  status = ToolCallStatusEnum.Success,
  summary: string | null = null,
) {
  return passthrough({
    type: AiChatEventTypeEnum.ToolExecution,
    key: `${id}-${status}`,
    toolId: id,
    toolName: id,
    action: ToolAction.READ,
    status,
    summary,
  });
}
function questionEvent() {
  return passthrough({
    type: AiChatEventTypeEnum.ToolExecutionAwaitingUserInput,
    key: "question-event",
    toolCallId: "ask",
    toolName: "askUserQuestion",
    questionId: "question-id",
    question: "只读也能看到问题？",
    questionDetails: "选择一个选项",
    options: [{ text: "继续", recommended: true }],
    multiple: false,
    serverNow: "2026-09-12T10:52:53.781Z",
    timeoutSeconds: 1800,
  });
}

describe("会话消息类型展示", () => {
  it.each(["", "历史内部执行指令"])("历史目标续跑显示来源标识并隐藏用户正文 %s", text => {
    const item: ChatItem = {
      ...message("GOAL_CONTINUATION"),
      user: {text, executionType: "GOAL_CONTINUATION"},
      assistant: [textEvent("目标执行结果", "goal-result")],
    };
    const {container} = render(createElement(AgentsChatMessage, {chatList: [item]}));
    expect(screen.getByText("目标续跑")).toBeTruthy();
    expect(screen.getByText("目标执行结果")).toBeTruthy();
    expect(container.querySelector('[data-role="user"]')).toBeNull();
    expect(screen.queryByText("历史内部执行指令")).toBeNull();
  });

  it("实时事件在消息元数据到达前即可展示目标续跑，完成后保持一致", () => {
    const event = passthrough({
      type: AiChatEventTypeEnum.UserQuery,
      executionType: "GOAL_CONTINUATION",
      query: "实时内部执行指令",
    });
    const item = consumeChatEvent({id: "goal", loading: true, loaded: true, assistant: []}, event);
    const view = render(createElement(AgentsChatMessage, {chatList: [item]}));
    expect(screen.getByText("目标续跑")).toBeTruthy();
    expect(view.container.querySelector('[data-role="user"]')).toBeNull();
    expect(screen.queryByText(event.query)).toBeNull();
    view.rerender(createElement(AgentsChatMessage, {chatList: [{
      ...item, loading: false, status: ConversationMessageStatus.COMPLETED,
      assistant: [textEvent("续跑完成", "goal-done")],
    }]}));
    expect(screen.getByText("目标续跑")).toBeTruthy();
    expect(screen.getByText("续跑完成")).toBeTruthy();
    expect(view.container.querySelector('[data-role="user"]')).toBeNull();
  });

  it("在助手消息末尾渲染业务扩展内容", () => {
    const item = {
      ...message("USER_MESSAGE"),
      assistant: [
        passthrough({
          type: AiChatEventTypeEnum.Message,
          message: "助手回复",
        }),
      ],
    };
    const renderFooter = vi.fn(
      ({
        chatItem,
        conversationId,
      }: {
        chatItem: ChatItem;
        conversationId?: string;
      }) =>
        createElement(
          "div",
          { "data-testid": "assistant-footer" },
          `${conversationId}:${chatItem.id}`,
        ),
    );
    const { container } = render(
      createElement(AgentsChatMessage, {
        chatList: [item],
        conversationId: "conversation-1",
        renderAssistantMessageFooter: renderFooter,
      }),
    );

    expect(renderFooter).toHaveBeenCalledWith({
      chatItem: item,
      conversationId: "conversation-1",
    });
    expect(
      container.querySelector('[data-role="assistant"]')?.lastElementChild,
    ).toBe(screen.getByTestId("assistant-footer"));
    expect(screen.getByTestId("assistant-footer").textContent).toBe(
      "conversation-1:message",
    );
  });

  it("异步回调排队阶段整行隐藏，完成后显示提示与助手回复", () => {
    const item = message(
      "ASYNC_TASK_NOTIFICATION",
      ConversationMessageStatus.QUEUED,
    );
    const { rerender, container } = render(
      createElement(AgentsChatMessage, { chatList: [item] }),
    );
    expect(screen.queryByText("异步任务后续回复")).toBeNull();
    expect(screen.queryByText("排队中")).toBeNull();
    rerender(
      createElement(AgentsChatMessage, {
        chatList: [
          {
            ...item,
            status: ConversationMessageStatus.COMPLETED,
            assistant: [
              passthrough({
                type: AiChatEventTypeEnum.Message,
                message: "转写结果",
              }),
            ],
          },
        ],
      }),
    );
    expect(screen.queryByText("排队中")).toBeNull();
    expect(screen.getByText("异步任务后续回复")).toBeTruthy();
    expect(screen.getByText("转写结果")).toBeTruthy();
    expect(container.querySelector('[data-role="user"]')).toBeNull();
  });
  it("内部来源排队阶段不渲染任何内容", () => {
    const { container } = render(
      createElement(AgentsChatMessage, {
        chatList: [
          message("ASYNC_TASK_NOTIFICATION", ConversationMessageStatus.QUEUED),
        ],
        onCancelQueuedMessage: vi.fn(),
      }),
    );
    expect(screen.queryByText("异步任务后续回复")).toBeNull();
    expect(screen.queryByText("排队中")).toBeNull();
    expect(container.querySelector('[data-role="user"]')).toBeNull();
    expect(screen.queryByText("audio.m4a")).toBeNull();
    expect(screen.queryByRole("button", { name: "取消排队" })).toBeNull();
  });

  it.each(["USER_MESSAGE", "FUTURE_TYPE"])(
    "%s 保留正文与附件",
    (executionType) => {
      const { container } = render(
        createElement(AgentsChatMessage, {
          chatList: [message(executionType)],
        }),
      );
      expect(container.querySelector('[data-role="user"]')).toBeTruthy();
      expect(screen.getByText("消息正文")).toBeTruthy();
      expect(screen.getByText("audio.m4a")).toBeTruthy();
      // 附件位于正文上方：正文节点排在附件节点之后。
      expect(
        screen
          .getByText("audio.m4a")
          .compareDocumentPosition(screen.getByText("消息正文")) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.queryByText("异步任务后续回复")).toBeNull();
    },
  );

  it("用户消息复制按钮写入完整正文", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(
      createElement(AgentsChatMessage, {
        chatList: [message("USER_MESSAGE")],
      }),
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "复制消息" }));
    });

    expect(writeText).toHaveBeenCalledWith("消息正文");
    expect(toast.success).toHaveBeenCalledWith(
      expect.objectContaining({value: "已复制"}),
    );
  });

  it("用户消息正文保留输入换行", () => {
    const base = message("USER_MESSAGE");
    const item: ChatItem = {
      ...base,
      user: { ...base.user!, text: "第一行\n第二行" },
    };
    render(createElement(AgentsChatMessage, { chatList: [item] }));

    const text = screen.getByText((content) => content.includes("第一行"));
    expect(text.textContent).toBe("第一行\n第二行");
    // Streamdown 根节点默认 whitespace-normal 会折叠软换行，用户气泡需覆盖为保留换行。
    expect(text.getAttribute("data-class")).toContain("whitespace-pre-wrap");
  });

  it("仅附件消息不渲染空气泡与复制按钮", () => {
    const base = message("USER_MESSAGE");
    const item: ChatItem = {
      ...base,
      user: { ...base.user!, text: null },
    };
    render(createElement(AgentsChatMessage, { chatList: [item] }));

    expect(screen.getByText("audio.m4a")).toBeTruthy();
    expect(screen.queryByText("消息正文")).toBeNull();
    expect(screen.queryByRole("button", { name: "复制消息" })).toBeNull();
  });

  it("用户消息在正文上方渲染引用会话，标题缺失时回退会话 ID", () => {
    const base = message("USER_MESSAGE");
    const item: ChatItem = {
      ...base,
      user: {
        ...base.user!,
        referenceConversations: [
          { id: "conv-a", title: "周报汇总" },
          { id: "conv-b", title: null },
        ],
      },
    };
    render(createElement(AgentsChatMessage, { chatList: [item] }));

    expect(screen.getByText("周报汇总")).toBeTruthy();
    expect(screen.getByText("conv-b")).toBeTruthy();
    // 引用排在正文之前，与附件同层。
    expect(
      screen
        .getByText("周报汇总")
        .compareDocumentPosition(screen.getByText("消息正文")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it.each([
    ["ASYNC_TASK_NOTIFICATION", "异步任务后续回复", false],
    ["GOAL_CONTINUATION", "目标续跑", false],
    ["SUBAGENT", "子智能体任务", false],
    ["SUBAGENT_ASYNC_EXECUTION", "子智能体异步执行结果", false],
    ["CONTEXT_COMPRESSION", "上下文压缩", true],
    ["CONTEXT_INSPECTION", "上下文压缩", true],
    ["COLLABORATION_NOTIFICATION", "协作子智能体执行轮已结束", false],
    ["SCHEDULE_WAKEUP", "定时调度", false],
  ])("%s 统一渲染为图标 + 说明，不可点击不可展开", (executionType, label, withDivider) => {
    const { container } = render(
      createElement(AgentsChatMessage, {
        chatList: [message(executionType)],
      }),
    );
    expect(container.querySelector('[data-role="user"]')).toBeNull();
    expect(container.querySelector('[data-role="assistant"]')).toBeNull();
    const labelNode = screen.getByText(label);
    // 回归：标签位于 flex 行内，必须禁止换行且不被压缩，否则中文会竖向排版。
    expect(labelNode.className).toContain("whitespace-nowrap");
    expect(labelNode.className).toContain("shrink-0");
    // 统一形态：不渲染正文、附件、按钮；分隔线仅上下文压缩保留。
    expect(screen.queryByText("消息正文")).toBeNull();
    expect(screen.queryByText("audio.m4a")).toBeNull();
    expect(screen.queryByRole("button", { name: label })).toBeNull();
    const separators = container.querySelectorAll('[data-slot="separator"]');
    if (withDivider) expect(separators).toHaveLength(1);
    else expect(separators).toHaveLength(0);
  });

  it.each([
    ["COLLABORATION_TURN", "父级任务"],
    ["COLLABORATION_STEER", "父级插话"],
  ])("%s 在子会话气泡上显示来源徽标", (executionType, badge) => {
    const { container } = render(
      createElement(AgentsChatMessage, {
        chatList: [message(executionType)],
        conversationRole: "child",
      }),
    );
    expect(container.querySelector('[data-role="user"]')).toBeTruthy();
    expect(screen.getByText(badge)).toBeTruthy();
    expect(screen.getByText("消息正文")).toBeTruthy();
    expect(screen.getByRole("button", { name: "复制消息" })).toBeTruthy();
  });

  it.each([
    ["COLLABORATION_TURN", "子智能体回复"],
    ["COLLABORATION_STEER", "子智能体插话"],
  ])("根会话把 %s 渲染为来源说明，不展示回复正文", (executionType, badge) => {
    const { container } = render(
      createElement(AgentsChatMessage, {
        chatList: [message(executionType)],
      }),
    );
    expect(container.querySelector('[data-role="user"]')).toBeNull();
    expect(container.querySelector('[data-role="assistant"]')).toBeNull();
    expect(screen.getByText(badge)).toBeTruthy();
    expect(screen.queryByText("消息正文")).toBeNull();
    expect(screen.queryByText("父级任务")).toBeNull();
    expect(screen.queryByText("父级插话")).toBeNull();
  });

  it("普通排队消息仍提供取消按钮", () => {
    render(
      createElement(AgentsChatMessage, {
        chatList: [message("USER_MESSAGE", ConversationMessageStatus.QUEUED)],
        onCancelQueuedMessage: vi.fn(),
      }),
    );
    expect(screen.getByRole("button", { name: "取消排队" })).toBeTruthy();
  });

  it("等待插入当前回合的消息只渲染用户气泡，不显示排队标签与操作", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.QUEUED),
      placement: AgentMessagePlacement.STEERING,
    };
    const { container } = render(
      createElement(AgentsChatMessage, {
        chatList: [item],
        onCancelQueuedMessage: vi.fn(),
        onSteerQueuedMessage: vi.fn(),
      }),
    );

    // 等待插入的间隙就是一条普通用户消息：上方回合继续渲染，位置固定在末尾。
    expect(container.querySelector('[data-role="user"]')).toBeTruthy();
    expect(screen.getByText("消息正文")).toBeTruthy();
    expect(screen.queryByText("排队中")).toBeNull();
    expect(screen.queryByRole("button", { name: "取消排队" })).toBeNull();
    expect(screen.queryByRole("button", { name: "插入当前执行" })).toBeNull();
  });

  it.each([
    ["消息元数据已中断", ConversationMessageStatus.INTERRUPTED, []],
    [
      "历史事件包含手动中断",
      ConversationMessageStatus.PENDING,
      [
        passthrough({
          type: AiChatEventTypeEnum.ManualInterrupt,
        }),
      ],
    ],
  ])("%s 时向独立展示的重点工具传递中断状态而不被折叠", (_, status, terminalEvents) => {
    const awaitingInputEvent =
      passthrough({
        type: AiChatEventTypeEnum.ToolExecutionAwaitingUserInput,
        toolCallId: "tool-1",
        toolName: "askUserQuestion",
        questionId: "question-1",
        question: "是否继续？",
        questionDetails: "请选择一项",
        options: [{ text: "继续", recommended: true }],
        multiple: false,
        serverNow: "2026-09-12T10:52:53.781Z",
        timeoutSeconds: 1_800,
      });
    const item = message("USER_MESSAGE", status);

    render(
      createElement(AgentsChatMessage, {
        chatList: [
          { ...item, assistant: [awaitingInputEvent, ...terminalEvents] },
        ],
      }),
    );

    expect(screen.queryByRole("button", { name: "展开过程组" })).toBeNull();
    expect(
      screen
        .getByTestId("tool-events")
        .getAttribute("data-message-interrupted"),
    ).toBe("true");
    expect(screen.getByTestId("tool-tool-1").getAttribute("data-open")).toBe(
      "true",
    );
  });

  it("重点工具旁的普通工具区段使用统一的可折叠摘要", () => {
    const ordinaryTool = passthrough({
      type: AiChatEventTypeEnum.ToolExecution,
      toolId: "tool-ordinary",
      toolName: "read_file",
      status: ToolCallStatusEnum.Success,
      summary: "已读取配置文件",
    });
    const planApprovalTool = passthrough({
      type: AiChatEventTypeEnum.ToolExecution,
      toolId: "tool-plan",
      toolName: "submit_plan",
      status: ToolCallStatusEnum.AwaitingApproval,
      summary: "等待计划审批",
      extension: {
        category: TOOL_EXTENSION_CATEGORY.PLAN_APPROVAL,
        content: {
          previewFileId: 42,
          serverNow: "2026-09-12T10:52:53.781Z",
          approvalTimeoutAt: "2026-09-12T11:22:53.781Z",
        },
      },
    });
    const item = message("USER_MESSAGE");

    render(
      createElement(AgentsChatMessage, {
        chatList: [{ ...item, assistant: [ordinaryTool, planApprovalTool] }],
      }),
    );

    const trigger = screen.getByRole("button", { name: "展开过程组" });
    expect(screen.queryByTestId("tool-tool-ordinary")).toBeNull();
    expect(screen.getByTestId("tool-tool-plan")).toBeTruthy();

    fireEvent.click(trigger);

    expect(screen.getByTestId("tool-tool-ordinary").textContent).toContain(
      "已读取配置文件",
    );
    expect(screen.getAllByTestId("tool-tool-plan")).toHaveLength(1);
  });
});

describe("助手整轮与普通组集成", () => {
  it.each([
    { actions: [], title: "已完成分析", icon: undefined },
    { actions: [ToolAction.READ], title: "已读取", icon: ToolAction.READ },
    {
      actions: [ToolAction.READ, ToolAction.SEARCH],
      title: "已读取并搜索",
      icon: ToolAction.READ,
    },
    {
      actions: [ToolAction.READ, ToolAction.UPDATE, ToolAction.EXECUTE],
      title: "已读取，已修改，已执行",
      icon: ToolAction.READ,
    },
    {
      actions: [
        ToolAction.READ,
        ToolAction.UPDATE,
        ToolAction.EXECUTE,
        ToolAction.SEARCH,
      ],
      title: "已读取，已修改，已执行等",
      icon: ToolAction.READ,
    },
    {
      actions: [
        ToolAction.READ,
        ToolAction.SEARCH,
        ToolAction.SEARCH,
        ToolAction.READ,
      ],
      title: "已读取并搜索",
      icon: ToolAction.READ,
    },
    {
      actions: [
        ToolAction.READ,
        ToolAction.SEARCH,
        ToolAction.WRITE,
        ToolAction.WRITE,
        ToolAction.SEARCH,
        ToolAction.WRITE,
      ],
      title: "已写入，已搜索，已读取",
      icon: ToolAction.WRITE,
    },
  ])(
    "完成摘要按调用排名组合标题且不显示次数：$title",
    ({ actions, title, icon }) => {
      const item: ChatItem = {
        ...message("USER_MESSAGE"),
        assistant: [
          passthrough({
            type: AiChatEventTypeEnum.Think,
            message: "旧思考预览",
          }),
          ...actions.map((action, index) =>
            passthrough({
              ...toolEvent(
                `call-${index}`,
                ToolCallStatusEnum.Success,
                "旧执行摘要",
              ),
              action,
            }),
          ),
          textEvent("最终正文", "final"),
        ],
      };
      render(createElement(AgentsChatMessage, { chatList: [item] }));
      // 组内有工具时是折叠触发器，没有工具时只是摘要行；标题都由 span 承载。
      const titleSpan = screen.getByText(title, { selector: "span" });
      const header = titleSpan.parentElement!;
      expect(header.textContent).toBe(title);
      expect(titleSpan.getAttribute("title")).toBe(title);
      expect(
        header
          .querySelector("[data-action-icon]")
          ?.getAttribute("data-action-icon"),
      ).toBe(icon);
    },
  );

  it("工具完成后的空档保持标题，重挂载恢复，结束立即清理预览", () => {
    const initial: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
      loading: true,
      assistant: [toolEvent("lazy", ToolCallStatusEnum.Running, "读取配置")],
    };
    const props = { conversationId: "lazy-header" };
    const view = render(createElement(AgentsChatMessage, { ...props, chatList: [initial] }));
    const header = () => screen.getByRole("button", { name: /过程组/ });
    expect(header().textContent).toBe("正在读取 · 读取配置");
    const completed = { ...initial, assistant: [...initial.assistant, toolEvent("lazy", ToolCallStatusEnum.Success, "完成结果")] };
    view.rerender(createElement(AgentsChatMessage, { ...props, chatList: [completed] }));
    act(() => vi.advanceTimersByTime(1000));
    expect(header().textContent).toBe("正在读取 · 读取配置");
    virtualRows.hidden.add(initial.id);
    view.rerender(createElement(AgentsChatMessage, { ...props, chatList: [completed] }));
    virtualRows.hidden.clear();
    view.rerender(createElement(AgentsChatMessage, { ...props, chatList: [completed] }));
    expect(header().textContent).toBe("正在读取 · 读取配置");
    const next = { ...completed, assistant: [...completed.assistant, toolEvent("next", ToolCallStatusEnum.Running)] };
    view.rerender(createElement(AgentsChatMessage, { ...props, chatList: [next] }));
    act(() => vi.advanceTimersByTime(150));
    expect(header().textContent).toBe("正在读取");
    view.rerender(createElement(AgentsChatMessage, { ...props, chatList: [{ ...next, loading: false, status: ConversationMessageStatus.COMPLETED }] }));
    expect(header().textContent).toBe("已读取");
    act(() => vi.advanceTimersByTime(1000));
    expect(header().textContent).toBe("已读取");
  });

  it("思考文字使用稳定正在思考标题且不拼接流式思考碎片，历史工具动作不覆盖当前思考标题", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
      loading: true,
      assistant: [
        toolEvent("done"),
        passthrough({
          type: AiChatEventTypeEnum.Think,
          message: "旧思考\n下一步分析",
        }),
      ],
    };
    render(
      createElement(AgentsChatMessage, {
        chatList: [item],
      }),
    );
    const trigger = screen.getByRole("button", { name: "展开过程组" });
    expect(trigger.textContent).toBe("正在思考");
    expect(trigger.querySelector(".lucide-brain")).toBeTruthy();
    expect(screen.queryByTestId("reasoning-content")).toBeNull();
  });

  it("最新工具无摘要时只展示当前动作，历史类别、助手及已结束思考不作为详情", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
      loading: true,
      assistant: [
        toolEvent("read-1"),
        toolEvent("read-2"),
        textEvent("旧助手消息", "old-stage"),
        passthrough({
          type: AiChatEventTypeEnum.Think,
          message: "已结束思考",
        }),
        passthrough({
          ...toolEvent("latest", ToolCallStatusEnum.Running),
          action: ToolAction.SEARCH,
        }),
      ],
    };
    render(
      createElement(AgentsChatMessage, {
        chatList: [item],
      }),
    );
    const trigger = screen.getByRole("button", { name: "展开过程组" });
    expect(trigger.textContent).toBe("正在搜索");
    expect(
      trigger
        .querySelector("[data-action-icon]")
        ?.getAttribute("data-action-icon"),
    ).toBe(ToolAction.SEARCH);
    expect(trigger.querySelector("[title]")?.getAttribute("title")).toBe(
      "正在搜索",
    );
  });

  it("准备和执行标题整体更新，完成摘要立即出现，手动展开不受标题刷新影响", () => {
    const initial: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
      loading: true,
      assistant: [toolEvent("live", ToolCallStatusEnum.Pending, "校验配置")],
    };
    const props = {};
    const view = render(
      createElement(AgentsChatMessage, { ...props, chatList: [initial] }),
    );
    const trigger = screen.getByRole("button", { name: "展开过程组" });
    expect(trigger.textContent).toBe("准备读取 · 校验配置");
    fireEvent.click(trigger);
    const running = {
      ...initial,
      assistant: [
        ...initial.assistant,
        toolEvent("live", ToolCallStatusEnum.Running, "正在读取配置"),
      ],
    };
    view.rerender(
      createElement(AgentsChatMessage, { ...props, chatList: [running] }),
    );
    act(() => vi.advanceTimersByTime(149));
    expect(trigger.textContent).toBe("准备读取 · 校验配置");
    act(() => vi.advanceTimersByTime(1));
    expect(trigger.textContent).toBe("正在读取 · 正在读取配置");
    view.rerender(
      createElement(AgentsChatMessage, {
        ...props,
        chatList: [
          {
            ...running,
            loading: false,
            status: ConversationMessageStatus.COMPLETED,
          },
        ],
      }),
    );
    expect(trigger.textContent).toBe("已读取");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByTestId("tool-live")).toHaveLength(1);
  });

  it("回放每个阶段到来时保留同一过程组及手动展开，End后只显露末条正文", () => {
    const initial: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
      loading: true,
      assistant: [textEvent("初始助手说明", "intro")],
    };
    const props = {
      conversationId: "stable-replay",
    };
    const view = render(
      createElement(AgentsChatMessage, { ...props, chatList: [initial] }),
    );
    const trigger = screen.getByRole("button", { name: "展开过程组" });
    // 初始只有过程文本时也提供展开入口，标题清晰提示“正在生成回复”，未点开前不渲染 Markdown 正文。
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.textContent).toBe("正在生成回复");
    expect(screen.queryByTestId("citation-markdown")).toBeNull();
    const events = [
      toolEvent("a", ToolCallStatusEnum.Running, "读取中"),
      toolEvent("a", ToolCallStatusEnum.Success),
      textEvent("第一阶段", "stage-a"),
      toolEvent("b", ToolCallStatusEnum.Running),
      toolEvent("b", ToolCallStatusEnum.Success),
      textEvent("第二阶段", "stage-b"),
      toolEvent("c", ToolCallStatusEnum.Success),
      textEvent("最终正文", "final"),
    ];
    let current = initial;
    let header: HTMLElement | undefined;
    for (const event of events) {
      current = { ...current, assistant: [...current.assistant, event] };
      view.rerender(
        createElement(AgentsChatMessage, { ...props, chatList: [current] }),
      );
      act(() => vi.advanceTimersByTime(150));
      header ??= screen.getByRole("button", { name: "展开过程组" });
      if (header.getAttribute("aria-expanded") === "false")
        fireEvent.click(header);
      expect(
        screen.getAllByRole("button", { name: "收起过程组" }),
      ).toHaveLength(1);
      expect(screen.getByRole("button", { name: "收起过程组" })).toBe(header);
      expect(header.textContent).toContain(
        event.type === AiChatEventTypeEnum.ToolExecution
          ? "正在读取"
          : "正在生成回复",
      );
      expect(screen.getAllByTestId("tool-a")).toHaveLength(1);
      // 展开过程组后过程文本仅作为收起态触发行，不渲染 Markdown。
      expect(screen.queryByTestId("citation-markdown")).toBeNull();
    }
    view.rerender(
      createElement(AgentsChatMessage, {
        ...props,
        chatList: [
          {
            ...current,
            loading: false,
            status: ConversationMessageStatus.COMPLETED,
            assistant: [
              ...current.assistant,
              passthrough({
                type: AiChatEventTypeEnum.End,
                executionTimeMillis: 10000,
                totalUsage: {
                  promptTokens: 100,
                  completionTokens: 10,
                  totalTokens: 110,
                },
              }),
            ],
          },
        ],
      }),
    );
    expect(screen.getByRole("button", { name: "收起过程组" })).toBe(header);
    expect(header?.textContent).toBe("已读取");
    expect(screen.getByText("最终正文", { exact: true })).toBeTruthy();
    for (const id of ["a", "b", "c"])
      expect(screen.getAllByTestId(`tool-${id}`)).toHaveLength(1);
  });

  it("End制品之后展示耗时、次数和步数、Token及缓存统计，且统计只出现一次", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      processingSteps: 5,
      totalToolCalls: 13,
      executionTimeMillis: 6500,
      assistant: [
        textEvent("最终正文", "final"),
        passthrough({
          type: AiChatEventTypeEnum.End,
          executionTimeMillis: 10000,
          totalUsage: {
            promptTokens: 70000,
            completionTokens: 4400,
            totalTokens: 74400,
          },
          nonFileArtifacts: [],
          artifacts: [
            {
              fileId: 7,
              fileSize: 100,
              fileName: "report.xlsx",
              mimeType: "application/vnd.ms-excel",
            },
          ],
        }),
      ],
    };
    render(createElement(AgentsChatMessage, { chatList: [item] }));
    const usage = screen.getByTestId("token-usage");
    expect(usage.textContent).toBe("74.4K");
    expect(usage.parentElement?.textContent).toBe("10s · 5次13步 · 74.4K");
    for (const label of ["10s", "5次13步"]) {
      const stats = screen.getAllByText(label);
      expect(stats).toHaveLength(1);
      expect(
        stats[0]!.compareDocumentPosition(usage) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        screen.getByTestId("artifacts").compareDocumentPosition(stats[0]!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it("统计行在复制按钮之后渲染业务扩展操作", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      assistant: [
        textEvent("最终正文", "final"),
        passthrough({
          type: AiChatEventTypeEnum.End,
          executionTimeMillis: 10000,
          totalUsage: {
            promptTokens: 70000,
            completionTokens: 4400,
            totalTokens: 74400,
          },
        }),
      ],
    };
    render(
      createElement(AgentsChatMessage, {
        chatList: [item],
        conversationId: "conversation-1",
        renderAssistantMessageStatsActions: ({ chatItem, conversationId }) =>
          createElement("button", {
            type: "button",
            "data-testid": "message-detail",
            "data-message-id": chatItem.id,
            "data-conversation-id": conversationId ?? "",
          }),
      }),
    );
    const detail = screen.getByTestId("message-detail");
    const copy = screen.getByRole("button", { name: "复制回复" });
    expect(detail.getAttribute("data-message-id")).toBe(item.id);
    expect(detail.getAttribute("data-conversation-id")).toBe("conversation-1");
    expect(
      copy.compareDocumentPosition(detail) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("重点模式过程默认收起，工具阶段展示业务摘要，思考/消息阶段切换为稳定标题", () => {
    const initial: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
      loading: true,
      assistant: [
        toolEvent("live", ToolCallStatusEnum.Running, "读取配置\n检查字段"),
      ],
    };
    const props = {};
    const view = render(
      createElement(AgentsChatMessage, { ...props, chatList: [initial] }),
    );
    const trigger = screen.getByRole("button", { name: "展开过程组" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.textContent).toBe("正在读取 · 读取配置 检查字段");
    expect(screen.queryByTestId("tool-live")).toBeNull();
    const updated = {
      ...initial,
      assistant: [
        ...initial.assistant,
        toolEvent("live", ToolCallStatusEnum.Success),
        textEvent("助手旧行\n助手最新行", "live-reply"),
      ],
    };
    view.rerender(
      createElement(AgentsChatMessage, { ...props, chatList: [updated] }),
    );
    act(() => vi.advanceTimersByTime(150));
    const settledTrigger = screen.getByRole("button", { name: "展开过程组" });
    expect(settledTrigger.textContent).toBe("正在生成回复");
    expect(settledTrigger.textContent).not.toContain("助手最新行");
    expect(settledTrigger.textContent).not.toContain("读取配置");
    expect(settledTrigger.getAttribute("aria-expanded")).toBe("false");
    view.rerender(
      createElement(AgentsChatMessage, {
        ...props,
        chatList: [
          {
            ...updated,
            loading: false,
            status: ConversationMessageStatus.COMPLETED,
          },
        ],
      }),
    );
    const completedTrigger = screen.getByRole("button", {
      name: "展开过程组",
    });
    expect(completedTrigger.textContent).toBe("已读取");
    expect(
      completedTrigger.querySelector("[title]")?.getAttribute("title"),
    ).toBe("已读取");
    expect(screen.getByText(/助手旧行\s+助手最新行/).textContent).toBe(
      "助手旧行\n助手最新行",
    );
  });

  it("重点模式非最新分组只显示工具汇总，即使旧工具缺少终态事件", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
      loading: true,
      assistant: [
        toolEvent("old", ToolCallStatusEnum.Running, "旧执行细节"),
        passthrough({
          type: AiChatEventTypeEnum.CompressorContextStart,
          key: "old-boundary",
        }),
        passthrough({
          ...toolEvent("current", ToolCallStatusEnum.Running, "最新执行细节"),
          action: ToolAction.SEARCH,
        }),
      ],
    };
    const view = render(
      createElement(AgentsChatMessage, {
        chatList: [item],
      }),
    );
    const triggers = screen.getAllByRole("button", { name: "展开过程组" });
    expect(triggers).toHaveLength(2);
    expect(triggers[0]?.textContent).toBe("已读取");
    expect(triggers[0]?.querySelector("[title]")?.getAttribute("title")).toBe(
      "已读取",
    );
    expect(triggers[1]?.textContent).toContain("正在搜索");
    expect(triggers[1]?.textContent).toContain("最新执行细节");
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [
          {
            ...item,
            loading: false,
            status: ConversationMessageStatus.COMPLETED,
          },
        ],
      }),
    );
    expect(
      screen
        .getAllByRole("button", { name: "展开过程组" })
        .map((trigger) => trigger.textContent),
    ).toEqual(["已读取", "已搜索"]);
  });

  it("执行中折叠行与底部均不展示跳秒计时，仅在消息完成后由底部展示后端总耗时", () => {
    const runningItem: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
      loading: true,
      startedAt: Date.now(),
      assistant: [
        toolEvent("stage-1", ToolCallStatusEnum.Running, "读取配置"),
      ],
    };
    const view = render(
      createElement(AgentsChatMessage, { chatList: [runningItem] }),
    );
    const activeTrigger = () => screen.getByRole("button", { name: "展开过程组" });
    expect(activeTrigger().textContent).toBe("正在读取 · 读取配置");
    // 执行中不渲染底部工作指示器或底部耗时
    expect(screen.queryByText(/^\(\s*\d+(?:ms|s)\s*\)$/)).toBeNull();

    // 即使执行持续超过 2 秒，折叠行仍仅通过呼吸点与扫光表达活跃，不插入秒表
    act(() => vi.advanceTimersByTime(5000));
    expect(activeTrigger().textContent).toBe("正在读取 · 读取配置");
    expect(activeTrigger().querySelector(".xlt-pulse-dot")).toBeTruthy();

    // 切入下一阶段后，旧折叠组收起为已完成标题且无脉冲点，新活跃组继续无跳秒展示
    const nextStageItem: ChatItem = {
      ...runningItem,
      assistant: [
        ...runningItem.assistant,
        toolEvent("stage-1", ToolCallStatusEnum.Success),
        passthrough({
          type: AiChatEventTypeEnum.CompressorContextStart,
          key: "stage-1-boundary",
        }),
        passthrough({
          ...toolEvent("stage-2", ToolCallStatusEnum.Running, "搜索文档"),
          action: ToolAction.SEARCH,
        }),
      ],
    };
    view.rerender(
      createElement(AgentsChatMessage, { chatList: [nextStageItem] }),
    );
    act(() => vi.advanceTimersByTime(65_000));
    const stageTriggers = screen.getAllByRole("button", { name: "展开过程组" });
    expect(stageTriggers).toHaveLength(2);
    expect(stageTriggers[0]?.querySelector(".xlt-pulse-dot")).toBeNull();
    expect(stageTriggers[0]?.textContent).toBe("已读取");
    expect(stageTriggers[1]?.querySelector(".xlt-pulse-dot")).toBeTruthy();
    expect(stageTriggers[1]?.textContent).toBe("正在搜索 · 搜索文档");

    // 整条消息完成后，所有折叠组均无脉冲点或计时，底部展示后端总耗时
    const completedItem: ChatItem = {
      ...nextStageItem,
      loading: false,
      status: ConversationMessageStatus.COMPLETED,
      executionTimeMillis: 5000,
      assistant: [
        ...nextStageItem.assistant,
        passthrough({
          ...toolEvent("stage-2", ToolCallStatusEnum.Success),
          action: ToolAction.SEARCH,
        }),
        textEvent("最终回复", "final-answer"),
        passthrough({
          type: AiChatEventTypeEnum.End,
          executionTimeMillis: 5000,
          totalUsage: {
            promptTokens: 100,
            completionTokens: 50,
            totalTokens: 150,
          },
          nonFileArtifacts: [],
        }),
      ],
    };
    view.rerender(
      createElement(AgentsChatMessage, { chatList: [completedItem] }),
    );
    const completedTriggers = screen.getAllByRole("button", {
      name: "展开过程组",
    });
    expect(completedTriggers.map((el) => el.textContent)).toEqual([
      "已读取",
      "已搜索",
    ]);
    for (const el of completedTriggers) {
      expect(el.querySelector(".xlt-pulse-dot")).toBeNull();
    }
    expect(screen.getByText("5s")).toBeTruthy();
  });

  it("耗时和次数和步数统计位于回复末尾，折叠组不隐藏统计且没有整轮开关", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      executionTimeMillis: 10000,
      processingSteps: 5,
      totalToolCalls: 13,
      assistant: [toolEvent("ordinary"), textEvent("最终正文", "answer")],
    };
    render(createElement(AgentsChatMessage, { chatList: [item] }));
    const assistant = screen
      .getByTestId("row-message")
      .querySelector('[data-role="assistant"]');
    expect(assistant?.lastElementChild?.textContent).toContain("10s");
    expect(assistant?.lastElementChild?.textContent).toBe("10s · 5次13步");
    expect(
      screen
        .getByRole("button", { name: "展开过程组" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
    expect(screen.queryByRole("button", { name: /普通过程/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "展开过程组" }));
    fireEvent.click(screen.getByRole("button", { name: "收起过程组" }));
    expect(screen.getByText("最终正文")).toBeTruthy();
    expect(screen.getByText("5次13步")).toBeTruthy();
  });

  it("思考与过程消息在过程组内默认收起，点击展开后才渲染Markdown且虚拟重挂保留状态", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      assistant: [
        passthrough({
          type: AiChatEventTypeEnum.Think,
          key: "think-1",
          message: "先分析问题",
        }),
        toolEvent("a"),
        textEvent("中间阶段\n第二行预览", "stage"),
        toolEvent("b"),
        textEvent("****", "empty-preview"),
        toolEvent("c"),
        textEvent("最后回复", "final"),
      ],
    };
    const props = { chatList: [item], conversationId: "lazy-process-persist" };
    const view = render(createElement(AgentsChatMessage, props));
    expect(screen.getAllByRole("button", { name: "展开过程组" })).toHaveLength(
      1,
    );
    // 初始仅渲染最终回复 Markdown，思考与过程消息均不渲染。
    expect(screen.queryByTestId("reasoning-content")).toBeNull();
    expect(
      screen.getAllByTestId("citation-markdown").map((el) => el.textContent),
    ).toEqual(["最后回复"]);

    // 展开过程组后，子项仅呈现纯文本触发行，仍不渲染 Markdown。
    fireEvent.click(screen.getByRole("button", { name: "展开过程组" }));
    expect(screen.getAllByTestId("tool-a")).toHaveLength(1);
    expect(screen.getAllByTestId("tool-b")).toHaveLength(1);
    expect(screen.queryByTestId("reasoning-content")).toBeNull();
    expect(
      screen.getAllByTestId("citation-markdown").map((el) => el.textContent),
    ).toEqual(["最后回复"]);

    const thinkTrigger = screen.getByRole("button", { name: "思考详情" });
    const stageTrigger = screen.getByRole("button", { name: "中间阶段" });
    const fallbackTrigger = screen.getByRole("button", { name: "过程说明" });
    expect(thinkTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(stageTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(fallbackTrigger.getAttribute("aria-expanded")).toBe("false");

    // 分别点击展开 think 与过程 message，才按需挂载并渲染 Markdown；展开后过程消息标题切为固定标签消除重复。
    fireEvent.click(thinkTrigger);
    fireEvent.click(stageTrigger);
    expect(screen.getByTestId("reasoning-content").textContent).toBe(
      "先分析问题",
    );
    expect(
      screen.getAllByTestId("citation-markdown").map((el) => el.textContent),
    ).toEqual(["中间阶段\n第二行预览", "最后回复"]);

    // 虚拟行卸载再挂载后，组及内部 think/message 的展开选择仍保留。
    virtualRows.hidden.add(item.id);
    view.rerender(createElement(AgentsChatMessage, props));
    expect(screen.queryByTestId("row-message")).toBeNull();
    virtualRows.hidden.clear();
    view.rerender(createElement(AgentsChatMessage, props));
    expect(screen.getByTestId("reasoning-content").textContent).toBe(
      "先分析问题",
    );
    expect(
      screen.getAllByTestId("citation-markdown").map((el) => el.textContent),
    ).toEqual(["中间阶段\n第二行预览", "最后回复"]);

    // 再次点击展开态的固定标签触发器可收起并卸载 Markdown 内容。
    const expandedStageTrigger = screen
      .getAllByRole("button", { name: "过程说明" })
      .find((btn) => btn.getAttribute("aria-expanded") === "true");
    expect(expandedStageTrigger).toBeTruthy();
    fireEvent.click(expandedStageTrigger!);
    expect(
      screen.getAllByTestId("citation-markdown").map((el) => el.textContent),
    ).toEqual(["最后回复"]);
  });

  it("单行短纯文本过程消息直接轻量展示，不伪折叠且不渲染重型 Markdown", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      assistant: [
        toolEvent("a"),
        textEvent("接下来我开始安装这三个组件。", "short-stage"),
        toolEvent("b"),
        textEvent("最后回复", "final"),
      ],
    };
    render(createElement(AgentsChatMessage, { chatList: [item] }));
    fireEvent.click(screen.getByRole("button", { name: "展开过程组" }));
    expect(screen.getByText("接下来我开始安装这三个组件。")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "接下来我开始安装这三个组件。" }),
    ).toBeNull();
    expect(
      screen.getAllByTestId("citation-markdown").map((el) => el.textContent),
    ).toEqual(["最后回复"]);
  });

  it("执行中保留过程入口且不重复tool，无视图切换按钮", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
      loading: true,
      assistant: [
        passthrough({
          type: AiChatEventTypeEnum.Think,
          key: "stream-think",
          message: "进行中思考",
        }),
        toolEvent("running", ToolCallStatusEnum.Running),
        textEvent("阶段回复", "stage"),
        toolEvent("running", ToolCallStatusEnum.Success),
        textEvent("最终回复", "final"),
      ],
    };
    render(
      createElement(AgentsChatMessage, {
        chatList: [item],
      }),
    );
    expect(screen.queryByRole("button", { name: "收起普通过程" })).toBeNull();
    expect(screen.queryByRole("button", { name: /重点|全部/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "展开过程组" }));
    expect(screen.getAllByTestId("tool-running")).toHaveLength(1);
    expect(screen.queryByTestId("reasoning-content")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "思考详情" }));
    expect(screen.getByTestId("reasoning-content").textContent).toBe(
      "进行中思考",
    );
  });

  it("普通工具与中间阶段文本（含加粗标题）默认收纳，富结果、末条文本、轮级错误和制品保持可见", () => {
    const rich = passthrough({
      ...toolEvent("rich"),
      extension: {
        category: TOOL_EXTENSION_CATEGORY.MATH_RESULT,
        specialRender: true,
        content: { result: "42" },
      },
    });
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      assistant: [
        toolEvent("ordinary"),
        textEvent("**重要提示** 阶段说明", "important"),
        rich,
        toolEvent("failed", ToolCallStatusEnum.Error, "工具失败原因"),
        textEvent("末条非空回复", "final"),
        toolEvent("after-final"),
        textEvent("   ", "empty"),
        passthrough({
          type: AiChatEventTypeEnum.Error,
          key: "error",
          message: "轮级错误",
        }),
        passthrough({
          type: AiChatEventTypeEnum.End,
          key: "end",
          executionTimeMillis: 100,
          totalUsage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
          nonFileArtifacts: [],
          artifacts: [
            {
              fileId: 7,
              fileSize: 100,
              fileName: "report.xlsx",
              mimeType: "application/vnd.ms-excel",
            },
          ],
        }),
      ],
    };
    render(createElement(AgentsChatMessage, { chatList: [item] }));
    expect(screen.queryByRole("button", { name: /普通过程/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: "展开过程组" })).toHaveLength(
      3,
    );
    expect(screen.queryByTestId("tool-ordinary")).toBeNull();
    expect(screen.queryByText("**重要提示** 阶段说明")).toBeNull();
    expect(screen.getByText("末条非空回复")).toBeTruthy();
    expect(screen.getByTestId("tool-rich").getAttribute("data-open")).toBe("true");
    expect(screen.queryByTestId("tool-failed")).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "展开过程组" })[1]!);
    expect(screen.getAllByTestId("tool-rich")).toHaveLength(1);
    expect(screen.getByTestId("tool-failed").textContent).toContain(
      "工具失败原因",
    );
    fireEvent.click(screen.getByRole("button", { name: "收起过程组" }));
    expect(screen.queryByTestId("tool-failed")).toBeNull();
    expect(screen.getByTestId("tool-rich").getAttribute("data-open")).toBe("true");
    expect(screen.getByText("轮级错误")).toBeTruthy();
    expect(screen.getByTestId("artifacts").textContent).toBe("report.xlsx");
    expect(screen.getByText("消息正文")).toBeTruthy();
    expect(screen.getByText("audio.m4a")).toBeTruthy();
  });

  it("跨阶段生命周期归并为唯一工具卡，组折叠可反复展开", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      assistant: [
        toolEvent("same", ToolCallStatusEnum.Running),
        textEvent("阶段回复", "stage"),
        toolEvent("same", ToolCallStatusEnum.Success, "真实结果"),
        textEvent("最终回复", "final"),
      ],
    };
    render(createElement(AgentsChatMessage, { chatList: [item] }));
    expect(screen.queryByTestId("tool-same")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "展开过程组" }));
    expect(screen.getAllByTestId("tool-same")).toHaveLength(1);
    expect(screen.getByTestId("tool-same").textContent).toContain("真实结果");
    fireEvent.click(screen.getByRole("button", { name: "收起过程组" }));
    expect(screen.queryByTestId("tool-same")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "展开过程组" }));
    expect(screen.getAllByTestId("tool-same")).toHaveLength(1);
  });

  it("所有中间阶段回复（含首行加粗标题）统一默认收纳且展开后按需渲染Markdown，仅末条文本直接可见", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      assistant: [
        textEvent("普通阶段回复\n详细阶段说明", "stage"),
        toolEvent("one"),
        textEvent("**重要阶段**\n阶段补充信息", "important"),
        toolEvent("two"),
        textEvent("最终非空文本", "final"),
      ],
    };
    render(createElement(AgentsChatMessage, { chatList: [item] }));
    expect(screen.queryByText("普通阶段回复")).toBeNull();
    expect(screen.queryByText("重要阶段")).toBeNull();
    expect(screen.getByText("最终非空文本")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "展开过程组" }));
    expect(
      screen.getByRole("button", { name: "普通阶段回复" }).getAttribute(
        "aria-expanded",
      ),
    ).toBe("false");
    expect(
      screen.getByRole("button", { name: "重要阶段" }).getAttribute(
        "aria-expanded",
      ),
    ).toBe("false");
    expect(
      screen.getAllByTestId("citation-markdown").map((el) => el.textContent),
    ).toEqual(["最终非空文本"]);
    fireEvent.click(screen.getByRole("button", { name: "普通阶段回复" }));
    expect(
      screen.getAllByTestId("citation-markdown").map((el) => el.textContent),
    ).toEqual(["普通阶段回复\n详细阶段说明", "最终非空文本"]);
  });

  it("虚拟行卸载、renderVersion更新仍恢复组、工具与思考/消息披露覆盖", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      assistant: [
        passthrough({
          type: AiChatEventTypeEnum.Think,
          key: "think",
          message: "稳定的思考内容",
        }),
        toolEvent("detail"),
        textEvent("普通阶段\n详细过程", "stage"),
        toolEvent("boundary"),
        textEvent("最后文本", "final"),
      ],
    };
    const view = render(
      createElement(AgentsChatMessage, {
        chatList: [item],
        conversationId: "persist",
      }),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "展开过程组" })[0]!);
    // 展开过程组后，思考与过程文本折叠项均默认收起、未渲染内容。
    expect(screen.queryByTestId("reasoning-content")).toBeNull();
    expect(
      screen.getByRole("button", { name: "思考详情" }).getAttribute(
        "aria-expanded",
      ),
    ).toBe("false");
    expect(
      screen.getByRole("button", { name: "普通阶段" }).getAttribute(
        "aria-expanded",
      ),
    ).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "详情-detail" }));
    fireEvent.click(screen.getByRole("button", { name: "思考详情" }));
    fireEvent.click(screen.getByRole("button", { name: "普通阶段" }));
    virtualRows.hidden.add(item.id);
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [...[item]],
        conversationId: "persist",
      }),
    );
    expect(screen.queryByTestId("row-message")).toBeNull();
    virtualRows.hidden.clear();
    const updated = {
      ...item,
      renderVersion: 2,
      assistant: [...item.assistant],
    };
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [updated],
        conversationId: "persist",
      }),
    );
    expect(screen.getByTestId("tool-detail").getAttribute("data-open")).toBe(
      "false",
    );
    expect(screen.getByTestId("reasoning-content").textContent).toBe(
      "稳定的思考内容",
    );
    expect(
      screen.getAllByTestId("citation-markdown").map((el) => el.textContent),
    ).toEqual(["普通阶段\n详细过程", "最后文本"]);
    expect(screen.getByRole("button", { name: "收起过程组" })).toBeTruthy();
  });

  it("组覆盖随虚拟行卸载保存，切换会话恢复默认值且没有整轮开关", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      assistant: [toolEvent("plain"), textEvent("最后回复", "final")],
    };
    const view = render(
      createElement(AgentsChatMessage, {
        chatList: [item],
        conversationId: "c1",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "展开过程组" }));
    virtualRows.hidden.add(item.id);
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [item],
        conversationId: "c1",
      }),
    );
    virtualRows.hidden.clear();
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [{ ...item, renderVersion: 5 }],
        conversationId: "c1",
      }),
    );
    expect(
      screen
        .getByRole("button", { name: "收起过程组" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(screen.getByText("最后回复")).toBeTruthy();
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [item],
        conversationId: "c2",
      }),
    );
    expect(
      screen
        .getByRole("button", { name: "展开过程组" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("后端真实零统计正常显示，pending统计不展示旧值或前端观测次数", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      processingSteps: 0,
      totalToolCalls: 0,
      messageStatsPending: false,
      assistant: [toolEvent("counted")],
    };
    const view = render(createElement(AgentsChatMessage, { chatList: [item] }));
    expect(screen.getByText("0次0步")).toBeTruthy();
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [{ ...item, messageStatsPending: true }],
      }),
    );
    expect(screen.queryByText("0次0步")).toBeNull();
    expect(screen.queryByText(/已观测.*工具调用/)).toBeNull();
  });

  it.each([ToolCallStatusEnum.Running, ToolCallStatusEnum.Error])(
    "只读问答%s保留待回答入口，失败结果收纳且无交互callback",
    (state) => {
      const item: ChatItem = {
        ...message("USER_MESSAGE"),
        assistant: [
          toolEvent("plain"),
          questionEvent(),
          toolEvent("ask", state),
          textEvent("最后回复", "final"),
        ],
      };
      render(createElement(AgentsChatMessage, { chatList: [item] }));
      expect(screen.queryByRole("button", { name: /普通过程/ })).toBeNull();
      if (state === ToolCallStatusEnum.Error) {
        expect(screen.queryByTestId("tool-ask")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "展开过程组" }));
      }
      expect(screen.getByText("只读也能看到问题？")).toBeTruthy();
      expect(
        screen.getByTestId("tool-ask").getAttribute("data-interactive"),
      ).toBe("false");
    },
  );

  it("纯空白回复不产生内容占位或披露按钮，后续有正文的空白前缀仍保留", () => {
    const item: ChatItem = {
      ...message("USER_MESSAGE"),
      assistant: [textEvent(" \n\t ", "only-whitespace")],
    };
    const view = render(
      createElement(AgentsChatMessage, {
        chatList: [item],
      }),
    );
    const assistant = screen
      .getByTestId("row-message")
      .querySelector('[data-role="assistant"]');
    expect(assistant?.childElementCount ?? 0).toBe(0);
    expect(
      screen.queryByRole("button", { name: /普通过程|阶段回复|过程组/ }),
    ).toBeNull();
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [
          {
            ...item,
            assistant: [
              textEvent(" \n", "leading-whitespace"),
              textEvent("保留正文", "after-leading"),
            ],
          },
        ],
      }),
    );
    expect(screen.getByText("保留正文").textContent).toBe(" \n保留正文");
  });

  it("最终回复之后的纯空白不会让历史轮凭空出现整轮或阶段开关", () => {
    const history: ChatItem = {
      ...message("USER_MESSAGE"),
      id: "whitespace-history",
      assistant: [
        textEvent("历史最终回答", "whitespace-final"),
        passthrough({
          type: AiChatEventTypeEnum.Error,
          key: "reply-boundary",
          message: "保留边界状态",
        }),
        textEvent(" \n\t ", "trailing-whitespace"),
      ],
    };
    const tail: ChatItem = {
      ...message("USER_MESSAGE"),
      id: "whitespace-tail",
      assistant: [textEvent("当前回答", "current-final")],
    };
    render(
      createElement(AgentsChatMessage, {
        chatList: [history, tail],
      }),
    );
    const assistant = screen
      .getByTestId("row-whitespace-history")
      .querySelector('[data-role="assistant"]');
    expect(assistant).not.toBeNull();
    expect(assistant!.childElementCount).toBe(2);
    expect(
      Array.from(assistant!.children).every((child) =>
        Boolean(child.textContent?.trim()),
      ),
    ).toBe(true);
    expect(screen.getByText("历史最终回答")).toBeTruthy();
    expect(screen.getByText("保留边界状态")).toBeTruthy();
    expect(screen.getByText("当前回答")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /普通过程|阶段回复|过程组/ }),
    ).toBeNull();
  });

  it("历史非末轮保留合并过程入口和最终回复，展开后可按需点开各阶段过程消息", () => {
    const history: ChatItem = {
      ...message("USER_MESSAGE"),
      id: "history",
      assistant: [
        toolEvent("history-one"),
        textEvent("历史第一阶段\n详情一", "history-stage-one"),
        toolEvent("history-two"),
        textEvent("历史第二阶段\n详情二", "history-stage-two"),
        toolEvent("history-three"),
        textEvent("历史最终非空回复", "history-final"),
      ],
    };
    const tail: ChatItem = {
      ...message("USER_MESSAGE"),
      id: "tail",
      assistant: [textEvent("当前最后一轮回复", "tail-final")],
    };
    render(createElement(AgentsChatMessage, { chatList: [history, tail] }));
    const assistant = screen
      .getByTestId("row-history")
      .querySelector('[data-role="assistant"]');
    expect(assistant).not.toBeNull();
    expect(assistant!.childElementCount).toBe(2);
    expect(
      assistant!.firstElementChild!.querySelector(
        'button[aria-expanded="false"]',
      ),
    ).toBeTruthy();
    expect(assistant!.lastElementChild!.textContent).toBe("历史最终非空回复");
    expect(
      Array.from(assistant!.children).every((child) =>
        Boolean(child.textContent?.trim()),
      ),
    ).toBe(true);
    expect(screen.queryByText("历史第一阶段")).toBeNull();
    expect(screen.queryByText("历史第二阶段")).toBeNull();
    expect(screen.queryByTestId("tool-history-one")).toBeNull();
    expect(screen.getByRole("button", { name: "展开过程组" })).toBeTruthy();
    expect(screen.getByText("当前最后一轮回复")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /普通过程/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "展开过程组" }));
    fireEvent.click(screen.getByRole("button", { name: "历史第一阶段" }));
    fireEvent.click(screen.getByRole("button", { name: "历史第二阶段" }));
    expect(
      screen.getAllByTestId("citation-markdown").map((el) => el.textContent),
    ).toEqual([
      "历史第一阶段\n详情一",
      "历史第二阶段\n详情二",
      "历史最终非空回复",
      "当前最后一轮回复",
    ]);
  });

  it("历史消息保留过程入口、异步回调提示、用户正文与末条助手回复", () => {
    const first: ChatItem = {
      ...message("ASYNC_TASK_NOTIFICATION"),
      id: "async",
      assistant: [
        toolEvent("async-plain"),
        textEvent("异步完成回复", "async-final"),
      ],
    };
    const second: ChatItem = {
      ...message("USER_MESSAGE"),
      id: "normal",
      assistant: [
        toolEvent("normal-plain"),
        textEvent("普通最终回复", "normal-final"),
      ],
    };
    render(createElement(AgentsChatMessage, { chatList: [first, second] }));
    expect(screen.getByTestId("row-async").textContent).toContain(
      "异步任务后续回复",
    );
    expect(screen.getByText("异步完成回复")).toBeTruthy();
    expect(screen.getByText("消息正文")).toBeTruthy();
    expect(screen.getByText("audio.m4a")).toBeTruthy();
    expect(screen.getByText("普通最终回复")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "展开过程组" })).toHaveLength(
      2,
    );
    expect(screen.queryByRole("button", { name: /普通过程/ })).toBeNull();
  });

  it("消息发出等待首事件期间默认渲染不可展开的正在思考，事件到达或终态后无缝切换", () => {
    const renderFooter = vi.fn(() =>
      createElement("div", { "data-testid": "assistant-footer" }, "footer"),
    );
    const pendingItem: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
      loading: true,
      loaded: true,
      assistant: [],
    };
    const view = render(
      createElement(AgentsChatMessage, {
        chatList: [pendingItem],
        conversationId: "waiting-turn",
        renderAssistantMessageFooter: renderFooter,
      }),
    );

    const assistant = view.container.querySelector('[data-role="assistant"]');
    expect(assistant).toBeTruthy();
    expect(assistant?.textContent).toBe("正在思考");
    expect(assistant?.querySelector(".xlt-pulse-dot")).toBeTruthy();
    expect(assistant?.querySelector(".lucide-brain")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "展开过程组" })).toBeNull();
    // 尚无真实助手事件时不提前触发宿主 footer 扩展。
    expect(renderFooter).not.toHaveBeenCalled();

    // 仅收到 UserQuery 等非可见事件时，仍保持「正在思考」不闪烁为空白。
    const withUserQuery = consumeChatEvent(
      pendingItem,
      passthrough({
        type: AiChatEventTypeEnum.UserQuery,
        query: "消息正文",
      }),
    );
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [withUserQuery],
        conversationId: "waiting-turn",
        renderAssistantMessageFooter: renderFooter,
      }),
    );
    expect(screen.getByText("正在思考")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "展开过程组" })).toBeNull();

    // 首个真实工具事件到达后无缝切换为可展开过程组。
    const withTool: ChatItem = {
      ...withUserQuery,
      assistant: [
        ...withUserQuery.assistant,
        toolEvent("first-tool", ToolCallStatusEnum.Running, "读取配置"),
      ],
    };
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [withTool],
        conversationId: "waiting-turn",
        renderAssistantMessageFooter: renderFooter,
      }),
    );
    const trigger = screen.getByRole("button", { name: "展开过程组" });
    expect(trigger.textContent).toBe("正在读取 · 读取配置");

    // 终态但无助手事件时不再显示「正在思考」。
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [
          {
            ...pendingItem,
            loading: false,
            status: ConversationMessageStatus.COMPLETED,
            assistant: [],
          },
        ],
        conversationId: "waiting-turn",
        renderAssistantMessageFooter: renderFooter,
      }),
    );
    expect(screen.queryByText("正在思考")).toBeNull();
    expect(view.container.querySelector('[data-role="assistant"]')).toBeNull();
  });

  it("排队与等待插队消息不渲染正在思考占位", () => {
    const queuedItem = message("USER_MESSAGE", ConversationMessageStatus.QUEUED);
    const steeringItem: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.QUEUED),
      id: "steering-msg",
      placement: AgentMessagePlacement.STEERING,
    };
    const { container } = render(
      createElement(AgentsChatMessage, {
        chatList: [queuedItem, steeringItem],
      }),
    );

    expect(screen.queryByText("正在思考")).toBeNull();
    expect(container.querySelector('[data-role="assistant"]')).toBeNull();
  });

  it("开启 enableFinalReplyReveal 后实时回合完成时渐进渲染且不重渲染历史行，结束后展示统计栏", () => {
    vi.useFakeTimers();
    try {
      const historyItem: ChatItem = {
        ...message("USER_MESSAGE", ConversationMessageStatus.COMPLETED),
        id: "hist-1",
        loading: false,
        assistant: [textEvent("历史回答正文内容", "h1"), passthrough({
          type: AiChatEventTypeEnum.End,
          sequence: 2,
          executionTimeMillis: 800,
          totalUsage: { promptTokens: 5, completionTokens: 10, totalTokens: 15 },
          nonFileArtifacts: [],
        })],
      };
      const longFinalText =
        "这是实时完成的最终长回复内容，用于验证逐帧渐进揭示与历史行零重渲染隔离效果。".repeat(
          14,
        );
      const liveStreamingItem: ChatItem = {
        ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
        id: "live-2",
        loading: true,
        assistant: [textEvent(longFinalText, "f1")],
      };
      const renderFooter = vi.fn(({ chatItem }: { chatItem: ChatItem }) =>
        createElement("div", { "data-testid": `footer-${chatItem.id}` }, "扩展尾注"),
      );

      const view = render(
        createElement(AgentsChatMessage, {
          chatList: [historyItem, liveStreamingItem],
          conversationId: "reveal-conv",
          enableFinalReplyReveal: true,
          renderAssistantMessageFooter: renderFooter,
        }),
      );

      const liveCompletedItem: ChatItem = {
        ...liveStreamingItem,
        loading: false,
        status: ConversationMessageStatus.COMPLETED,
        assistant: [
          textEvent(longFinalText, "f1"),
          passthrough({
            type: AiChatEventTypeEnum.End,
            sequence: 2,
            executionTimeMillis: 1500,
            totalUsage: {
              promptTokens: 10,
              completionTokens: 40,
              totalTokens: 50,
            },
            nonFileArtifacts: [],
          }),
        ],
      };

      view.rerender(
        createElement(AgentsChatMessage, {
          chatList: [historyItem, liveCompletedItem],
          conversationId: "reveal-conv",
          enableFinalReplyReveal: true,
          renderAssistantMessageFooter: renderFooter,
        }),
      );

      // 1. 传递了最后消息置顶锚点，且 DOM 附带 data-chat-reply-anchor
      expect(virtualRows.lastTailReplyAnchor).toMatchObject({
        messageId: "live-2",
        isTextReply: true,
      });
      const liveRow = screen.getByTestId("row-live-2");
      const anchorNode = liveRow.querySelector("[data-chat-reply-anchor]");
      expect(anchorNode).toBeTruthy();

      // 2. 方案 A 一次静态渲染 + 柔性幕布：首帧已完整渲染正文并附带揭示幕布，统计行与宿主 footer 预占位隐藏避免末尾高度跳动
      expect(
        liveRow.querySelector('[data-testid="citation-markdown"]')?.textContent,
      ).toBe(longFinalText);
      expect(anchorNode?.getAttribute("data-chat-reply-revealing")).toBe("true");
      expect(
        liveRow
          .querySelector("[data-chat-end-metrics-reveal]")
          ?.getAttribute("data-chat-end-metrics-reveal"),
      ).toBe("hidden");
      expect(
        liveRow
          .querySelector("[data-chat-footer-reveal]")
          ?.getAttribute("data-chat-footer-reveal"),
      ).toBe("hidden");

      // 3. 记录幕布推进前列表容器与历史行的渲染次数，验证推进与落定全程历史行与列表容器零陪绑重渲染
      const listRenderCountBeforeTick = virtualRows.listRenderCount;
      const historyFooterCallsBeforeTick = renderFooter.mock.calls.filter(
        ([ctx]) => ctx.chatItem.id === "hist-1",
      ).length;

      // 推进至幕布完成：揭示标记移除，统计行与宿主 footer 恢复交互可见，列表与历史行 0 次重渲染
      act(() => {
        vi.advanceTimersByTime(2500);
      });
      expect(
        liveRow.querySelector('[data-testid="citation-markdown"]')?.textContent,
      ).toBe(longFinalText);
      expect(anchorNode?.getAttribute("data-chat-reply-revealing")).toBeNull();
      expect(
        liveRow.querySelector("[data-chat-end-metrics-reveal]"),
      ).toBeNull();
      expect(liveRow.querySelector("[data-chat-footer-reveal]")).toBeNull();
      expect(screen.getByTestId("footer-live-2")).toBeTruthy();
      expect(liveRow.querySelector('button[aria-label="复制回复"]')).toBeTruthy();
      expect(virtualRows.listRenderCount).toBe(listRenderCountBeforeTick);
      expect(
        renderFooter.mock.calls.filter(([ctx]) => ctx.chatItem.id === "hist-1")
          .length,
      ).toBe(historyFooterCallsBeforeTick);
    } finally {
      vi.useRealTimers();
    }
  });

  it("默认关闭 enableFinalReplyReveal 时实时完成直接同步展示全文与统计栏，不产出置顶锚点", () => {
    const longFinalText = "默认关闭渐进揭示时用于内嵌子智能体与回放器场景。".repeat(
      14,
    );
    const streamingItem: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
      id: "sub-1",
      loading: true,
      assistant: [textEvent(longFinalText, "s1")],
    };
    const view = render(
      createElement(AgentsChatMessage, {
        chatList: [streamingItem],
        conversationId: "sub-conv",
      }),
    );
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [
          {
            ...streamingItem,
            loading: false,
            status: ConversationMessageStatus.COMPLETED,
            assistant: [
              textEvent(longFinalText, "s1"),
              passthrough({
                type: AiChatEventTypeEnum.End,
                sequence: 2,
                executionTimeMillis: 900,
                totalUsage: {
                  promptTokens: 5,
                  completionTokens: 20,
                  totalTokens: 25,
                },
                nonFileArtifacts: [],
              }),
            ],
          },
        ],
        conversationId: "sub-conv",
      }),
    );

    expect(virtualRows.lastTailReplyAnchor).toBeNull();
    const row = screen.getByTestId("row-sub-1");
    expect(
      row.querySelector('[data-testid="citation-markdown"]')?.textContent,
    ).toBe(longFinalText);
    expect(row.querySelector('button[aria-label="复制回复"]')).toBeTruthy();
  });

  it("流式多帧推进与回合启停期间，已挂载的已完成历史行 0 次重渲染（canSteer 收窄至 QUEUED 行）", () => {
    const historyItem: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.COMPLETED),
      id: "hist-memo-1",
      loading: false,
      assistant: [textEvent("已完成的历史回复", "h1")],
    };
    const stableSteer = vi.fn(async () => undefined);
    const renderFooter = vi.fn(({ chatItem }: { chatItem: ChatItem }) =>
      createElement("div", { "data-testid": `footer-${chatItem.id}` }, "尾注"),
    );

    const view = render(
      createElement(AgentsChatMessage, {
        chatList: [historyItem],
        isExecuting: false,
        conversationId: "memo-conv",
        onSteerQueuedMessage: stableSteer,
        renderAssistantMessageFooter: renderFooter,
      }),
    );

    const countHistoryRenders = () =>
      renderFooter.mock.calls.filter(([ctx]) => ctx.chatItem.id === "hist-memo-1")
        .length;
    const baselineHistoryRenders = countHistoryRenders();
    expect(baselineHistoryRenders).toBe(1);

    // 1. 新回合启动（isExecuting: false -> true）并经历多帧 Think / Message 流式提交
    const frames = [
      [passthrough({ type: AiChatEventTypeEnum.Think, key: "t1", message: "思考1" })],
      [passthrough({ type: AiChatEventTypeEnum.Think, key: "t1", message: "思考12" })],
      [
        passthrough({ type: AiChatEventTypeEnum.Think, key: "t1", message: "思考12" }),
        textEvent("**带标题回复**\n第一行", "m1"),
      ],
      [
        passthrough({ type: AiChatEventTypeEnum.Think, key: "t1", message: "思考12" }),
        textEvent("**带标题回复**\n第一行\n第二行", "m1"),
      ],
    ];
    for (const assistantEvents of frames) {
      view.rerender(
        createElement(AgentsChatMessage, {
          chatList: [
            historyItem,
            {
              ...message("USER_MESSAGE", ConversationMessageStatus.PENDING),
              id: "live-memo-2",
              loading: true,
              assistant: assistantEvents,
            },
          ],
          isExecuting: true,
          conversationId: "memo-conv",
          onSteerQueuedMessage: stableSteer,
          renderAssistantMessageFooter: renderFooter,
        }),
      );
    }

    // 2. 回合结束（isExecuting: true -> false）
    view.rerender(
      createElement(AgentsChatMessage, {
        chatList: [
          historyItem,
          {
            ...message("USER_MESSAGE", ConversationMessageStatus.COMPLETED),
            id: "live-memo-2",
            loading: false,
            assistant: [textEvent("**带标题回复**\n完整内容", "m1")],
          },
        ],
        isExecuting: false,
        conversationId: "memo-conv",
        onSteerQueuedMessage: stableSteer,
        renderAssistantMessageFooter: renderFooter,
      }),
    );

    expect(countHistoryRenders()).toBe(baselineHistoryRenders);
  });

  it("ERROR 终态消息将 messageInterrupted=true 传给工具块以收敛未决审批，且仅向命中末尾行透传标量 recoverablePlanToolId", () => {
    const historyItem: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.COMPLETED),
      id: "m-hist",
      assistant: [textEvent("历史轮次回复", "r-hist")],
    };
    const disconnectedErrorItem: ChatItem = {
      ...message("USER_MESSAGE", ConversationMessageStatus.ERROR),
      id: "m-err-plan",
      assistant: [
        passthrough({
          type: AiChatEventTypeEnum.ToolExecution,
          sequence: 1,
          toolId: "call-plan-err",
          toolName: "submit_plan",
          status: ToolCallStatusEnum.AwaitingApproval,
          extension: {
            category: TOOL_EXTENSION_CATEGORY.PLAN_APPROVAL,
            content: {
              previewFileId: 256,
              serverNow: "2027-01-02T14:44:14Z",
              approvalTimeoutAt: "2027-01-02T15:14:14Z",
            },
          },
        }),
        passthrough({
          type: AiChatEventTypeEnum.Error,
          sequence: 2,
          message: "消息执行节点失联且租约已过期，系统已自动终止",
        }),
        passthrough({
          type: AiChatEventTypeEnum.End,
          sequence: 3,
          executionTimeMillis: 1000,
          totalUsage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 },
        }),
      ],
    };

    const { container } = render(
      createElement(AgentsChatMessage, {
        chatList: [historyItem, disconnectedErrorItem],
        isExecuting: false,
        conversationId: "conv-err",
        recoverablePlanTarget: {
          messageId: "m-err-plan",
          toolId: "call-plan-err",
        },
      }),
    );

    const errRow = container.querySelector('[data-testid="row-m-err-plan"]');
    const toolEvents = errRow?.querySelector('[data-testid="tool-events"]');
    expect(toolEvents?.getAttribute("data-message-interrupted")).toBe("true");
    expect(toolEvents?.getAttribute("data-recoverable-plan-tool-id")).toBe(
      "call-plan-err",
    );
    // ERROR 消息不应额外渲染 INTERRUPTED 专属的“本轮已停止”条，保持原有红色错误事件展示
    expect(screen.queryByText("本轮已停止")).toBeNull();
  });
});
