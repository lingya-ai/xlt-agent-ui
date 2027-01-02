// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AskUserQuestionOption } from "../hooks/use-chat/schema";
import type { AskUserQuestionAnswer } from "../lib/ask-user-question";
import {
  ToolAwaitingInput,
  type ToolAwaitingInputProps,
} from "./tool-awaiting-input";
import {
  AiChatContextEventProvider,
  useAiChatContextEventValue,
} from "./events";

const mocks = vi.hoisted(() => ({
  fetchStatus: vi.fn(),
}));

vi.mock("../../i18n/runtime", () => ({
  useAgentMessages: () => ({
    singleChoice: "单选",
    multipleChoice: "多选",
    globalCustomAnswerLabel: "整体补充说明",
    checkingStatus: "正在确认问题状态…",
    interrupted: "已中断",
    recommended: "推荐",
    unavailable: "该问题已无法继续回答，请刷新本轮消息查看最新状态",
    statusFailed: "无法确认问题状态，提交已保持禁用",
    retryStatus: "重新确认状态",
    submitFailed: "回答提交失败",
    answered: "已回答",
    answeredMulti: ({ count }: { count: number }) => `已回答 ${count} 个问题`,
    multiQuestionCount: ({ count }: { count: number }) => `共 ${count} 题`,
    questionLabel: ({ index }: { index: number }) => `问题${index}`,
    customAnswerLabel: "自定义",
    showDetails: "展开详情",
    hideDetails: "收起详情",
  }),
}));

vi.mock("../../api/hooks/use-api-request", () => ({
  useApiRequest: (service: (...args: unknown[]) => unknown) => ({
    runAsync: (...args: unknown[]) => service(...args),
  }),
}));

vi.mock("../../ui/components/sonner", () => ({
  toast: { error: vi.fn(), warning: vi.fn() },
}));

vi.mock("../hooks/use-chat/use-hitl", () => ({
  useFetchUserInputStatus: () => mocks.fetchStatus,
}));

vi.mock("./context", () => ({
  useAiChatContext: () => ({ httpClient: {} }),
}));

vi.mock("../components/ask", () => ({
  Ask: ({
    onAnswer,
    loading,
  }: {
    children?: ReactNode;
    onAnswer: (answer: AskUserQuestionAnswer) => Promise<void> | void;
    loading?: boolean;
  }) =>
    createElement(
      "button",
      {
        type: "button",
        disabled: Boolean(loading),
        onClick: () =>
          void onAnswer({
            selectedOptions: ["选项A：继续测试"],
            customInput: null,
          }),
      },
      "提交测试答案",
    ),
  AskDetails: () => null,
  AskFooter: () => null,
  AskOptions: () => null,
  AskTitle: () => null,
}));

const options: AskUserQuestionOption[] = [
  { text: "选项A：继续测试", recommended: true },
  { text: "选项B：结束测试", recommended: false },
];

const baseProps: ToolAwaitingInputProps = {
  conversationId: "conversation-1",
  messageId: "message-1",
  questionId: "question-1",
  question: "是否继续？",
  questionDetails: "请选择一项",
  options,
  multiple: false,
  serverNow: "2026-09-12T10:52:53.781Z",
  timeoutSeconds: 1_800,
  interrupted: false,
  onAnswer: vi.fn().mockResolvedValue({ success: true }),
};

beforeEach(() => {
  mocks.fetchStatus.mockReset();
});

afterEach(() => {
  cleanup();
});

/** 展开终态摘要详情，显示全部选项。 */
function expandSummary() {
  fireEvent.click(screen.getByRole("button", { name: /展开详情/ }));
}

/** 取展开后的只读选项行（同名文本可能同时出现在回答摘要中）。 */
function getOptionRow(text: string) {
  const row = screen
    .getAllByText(text)
    .map((element) => element.parentElement)
    .find((element) => element?.hasAttribute("data-selected"));
  if (!row) throw new Error(`未找到选项行：${text}`);
  return row;
}

describe("工具等待用户输入终态", () => {
  it("刷新后消息已中断时直接展示中断终态", () => {
    render(
      createElement(ToolAwaitingInput, { ...baseProps, interrupted: true }),
    );

    expect(screen.getByText("是否继续？")).toBeTruthy();
    expect(screen.queryByText("选项A：继续测试")).toBeNull();
    expandSummary();
    expect(screen.getByText("请选择一项")).toBeTruthy();
    expect(screen.getByText("选项A：继续测试")).toBeTruthy();
    expect(screen.getByText("选项B：结束测试")).toBeTruthy();
    expect(screen.getByText("推荐")).toBeTruthy();
    expect(getOptionRow("选项A：继续测试").getAttribute("data-selected")).toBe(
      "false",
    );
    expect(getOptionRow("选项B：结束测试").getAttribute("data-selected")).toBe(
      "false",
    );
    expect(screen.getByText("已中断")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "提交测试答案" })).toBeNull();
    expect(mocks.fetchStatus).not.toHaveBeenCalled();
  });

  it("终态问题文本保留换行", () => {
    render(
      createElement(ToolAwaitingInput, {
        ...baseProps,
        question: "第一行问题\n第二行问题",
        interrupted: true,
      }),
    );

    const question = screen.getByText((text) => text.includes("第一行问题"));
    expect(question.textContent).toBe("第一行问题\n第二行问题");
    expect(question.className).toContain("whitespace-pre-wrap");
    expect(question.getAttribute("data-slot")).toBe("ask-summary-question");
  });

  it("多题卡片中断时列出全部题目而非仅第 1 题", () => {
    render(
      createElement(ToolAwaitingInput, {
        ...baseProps,
        interrupted: true,
        questions: [
          {
            question: "面向角色",
            questionDetails: "决定默认首页",
            options,
            multiple: false,
          },
          {
            question: "界面风格",
            questionDetails: "决定主题配色",
            options: [
              { text: "通透瓷白", recommended: true },
              { text: "暗色指挥舱", recommended: false },
            ],
            multiple: false,
          },
        ],
      }),
    );

    expect(screen.getByText("已中断")).toBeTruthy();
    expect(screen.getByText("共 2 题")).toBeTruthy();
    expect(screen.getByText("面向角色")).toBeTruthy();
    expect(screen.getByText("界面风格")).toBeTruthy();
    expandSummary();
    expect(screen.getByText("暗色指挥舱")).toBeTruthy();
  });

  it("中断后忽略已发出的问题状态查询结果", async () => {
    let resolveStatus:
      | ((value: {
          pending: true;
          question: string;
          questionDetails: string;
          options: AskUserQuestionOption[];
          multiple: boolean;
        }) => void)
      | undefined;
    mocks.fetchStatus.mockReturnValue(
      new Promise((resolve) => {
        resolveStatus = resolve;
      }),
    );
    const view = render(createElement(ToolAwaitingInput, baseProps));
    await waitFor(() => expect(mocks.fetchStatus).toHaveBeenCalledTimes(1));

    view.rerender(
      createElement(ToolAwaitingInput, { ...baseProps, interrupted: true }),
    );
    expect(screen.getByText("已中断")).toBeTruthy();

    await act(async () => {
      resolveStatus?.({
        pending: true,
        question: "服务端问题",
        questionDetails: "服务端详情",
        options: [
          { text: "选项A", recommended: true },
          { text: "选项B", recommended: false },
        ],
        multiple: false,
      });
      await Promise.resolve();
    });

    expect(screen.getByText("已中断")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "提交测试答案" })).toBeNull();
  });

  it("本地回答提交成功后优先展示已回答结果", async () => {
    mocks.fetchStatus.mockResolvedValue({
      pending: true,
      question: baseProps.question,
      questionDetails: baseProps.questionDetails,
      options: [
        { text: "选项A", recommended: true },
        { text: "选项B", recommended: false },
      ],
      multiple: false,
    });
    const onAnswer = vi.fn().mockResolvedValue({ success: true });
    const view = render(
      createElement(ToolAwaitingInput, { ...baseProps, onAnswer }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "提交测试答案" }),
    );
    expect(await screen.findByText("选项A：继续测试")).toBeTruthy();
    expect(screen.getByText("已回答")).toBeTruthy();
    expandSummary();
    expect(screen.getByText("选项B：结束测试")).toBeTruthy();
    expect(screen.queryByText("选项A")).toBeNull();
    expect(screen.queryByText("选项B")).toBeNull();
    expect(getOptionRow("选项A：继续测试").getAttribute("data-selected")).toBe(
      "true",
    );
    expect(getOptionRow("选项B：结束测试").getAttribute("data-selected")).toBe(
      "false",
    );
    expect(onAnswer).toHaveBeenCalledTimes(1);

    view.rerender(
      createElement(ToolAwaitingInput, {
        ...baseProps,
        interrupted: true,
        onAnswer,
      }),
    );

    expect(screen.getAllByText("选项A：继续测试").length).toBeGreaterThan(0);
    expect(screen.queryByText("已中断")).toBeNull();
  });

  it("服务端回答扩展存在时优先展示已回答结果", () => {
    render(
      createElement(ToolAwaitingInput, {
        ...baseProps,
        interrupted: true,
        selectedOptions: ["选项B：结束测试"],
      }),
    );

    expect(screen.getByText("选项B：结束测试")).toBeTruthy();
    expandSummary();
    expect(screen.getByText("选项A：继续测试")).toBeTruthy();
    expect(getOptionRow("选项B：结束测试").getAttribute("data-selected")).toBe(
      "true",
    );
    expect(screen.queryByText("已中断")).toBeNull();
    expect(mocks.fetchStatus).not.toHaveBeenCalled();
  });

  it("非中断消息 pending 为 false 时保留不可用提示", async () => {
    mocks.fetchStatus.mockResolvedValue({ pending: false });
    render(createElement(ToolAwaitingInput, baseProps));

    expect(
      await screen.findByText(
        "该问题已无法继续回答，请刷新本轮消息查看最新状态",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("已中断")).toBeNull();
  });

  it("传入会话级 localAnswer 时免于重查并直接展示已回答态（免疫虚拟列表重挂）", () => {
    render(
      createElement(ToolAwaitingInput, {
        ...baseProps,
        localAnswer: {
          selectedOptions: [],
          customInput: "通过底部输入框提交的自定义回答",
        },
      }),
    );

    expect(
      screen.getByText("通过底部输入框提交的自定义回答"),
    ).toBeTruthy();
    expect(mocks.fetchStatus).not.toHaveBeenCalled();
  });

  it("收到同 questionId 的 userInputAnswerEvent 后实时切换为已回答态", async () => {
    mocks.fetchStatus.mockResolvedValue({
      pending: true,
      question: baseProps.question,
      questionDetails: baseProps.questionDetails,
      options,
      multiple: false,
    });

    let emitAnswer: (() => void) | undefined;
    function Harness() {
      const eventValue = useAiChatContextEventValue("conversation-1");
      emitAnswer = () =>
        eventValue.userInputAnswerEvent.emit({
          conversationId: "conversation-1",
          messageId: "message-1",
          questionId: "question-1",
          selectedOptions: ["选项B：结束测试"],
          customInput: null,
        });
      return createElement(
        AiChatContextEventProvider,
        { value: eventValue },
        createElement(ToolAwaitingInput, baseProps),
      );
    }

    render(createElement(Harness));
    expect(
      await screen.findByRole("button", { name: "提交测试答案" }),
    ).toBeTruthy();

    act(() => {
      emitAnswer?.();
    });

    expect(screen.queryByRole("button", { name: "提交测试答案" })).toBeNull();
    expandSummary();
    expect(getOptionRow("选项B：结束测试").getAttribute("data-selected")).toBe(
      "true",
    );
  });

  it("externalSubmitting 为 true 时同步锁定卡片内提交按钮", async () => {
    mocks.fetchStatus.mockResolvedValue({
      pending: true,
      question: baseProps.question,
      questionDetails: baseProps.questionDetails,
      options,
      multiple: false,
    });
    render(
      createElement(ToolAwaitingInput, {
        ...baseProps,
        externalSubmitting: true,
      }),
    );

    const submitButton = await screen.findByRole<HTMLButtonElement>("button", {
      name: "提交测试答案",
    });
    expect(submitButton.disabled).toBe(true);
  });

  it("多题模式下收到 userInputAnswerEvent 携带 answers 或整卡自由补充时实时按题回显", async () => {
    const multiQuestions = [
      {
        question: "面向角色",
        questionDetails: "决定默认首页",
        options: [{ text: "团队协作", recommended: true }],
        multiple: false,
      },
      {
        question: "界面风格",
        questionDetails: "决定主题配色",
        options: [{ text: "通透瓷白", recommended: true }],
        multiple: false,
      },
    ];
    mocks.fetchStatus.mockResolvedValue({
      pending: true,
      question: "面向角色",
      questionDetails: "决定默认首页",
      options: [{ text: "团队协作", recommended: true }],
      multiple: false,
      questions: multiQuestions,
    });

    let emitMultiAnswer: (() => void) | undefined;
    function MultiHarness() {
      const eventValue = useAiChatContextEventValue("conversation-1");
      emitMultiAnswer = () =>
        eventValue.userInputAnswerEvent.emit({
          conversationId: "conversation-1",
          messageId: "message-1",
          questionId: "question-1",
          selectedOptions: [],
          customInput: null,
          answers: [
            { question: "面向角色", selectedOptions: ["团队协作"], customInput: null },
            { question: "界面风格", selectedOptions: [], customInput: "暗色科技指挥舱" },
          ],
        });
      return createElement(
        AiChatContextEventProvider,
        { value: eventValue },
        createElement(ToolAwaitingInput, {
          ...baseProps,
          questions: multiQuestions,
        }),
      );
    }

    render(createElement(MultiHarness));
    expect(
      await screen.findByRole("button", { name: "提交测试答案" }),
    ).toBeTruthy();

    act(() => {
      emitMultiAnswer?.();
    });

    expect(screen.getByText("面向角色")).toBeTruthy();
    expect(screen.getByText("团队协作")).toBeTruthy();
    expect(screen.getByText("界面风格")).toBeTruthy();
    expect(screen.getByText("暗色科技指挥舱")).toBeTruthy();
  });

  it("初始 onAnswer 尚未就绪时先显不可回答，回调就绪后自动复核并恢复交互卡片", async () => {
    mocks.fetchStatus.mockResolvedValue({
      pending: true,
      question: baseProps.question,
      questionDetails: baseProps.questionDetails,
      options,
      multiple: false,
    });

    const view = render(
      createElement(ToolAwaitingInput, {
        ...baseProps,
        onAnswer: undefined,
      }),
    );

    expect(
      screen.getByText("该问题已无法继续回答，请刷新本轮消息查看最新状态"),
    ).toBeTruthy();
    expect(mocks.fetchStatus).not.toHaveBeenCalled();

    const firstOnAnswer = vi.fn().mockResolvedValue({ success: true });
    view.rerender(
      createElement(ToolAwaitingInput, {
        ...baseProps,
        onAnswer: firstOnAnswer,
      }),
    );

    expect(
      await screen.findByRole("button", { name: "提交测试答案" }),
    ).toBeTruthy();
    expect(mocks.fetchStatus).toHaveBeenCalledTimes(1);

    // 仅替换 onAnswer 函数引用时不应重复拉取状态
    const secondOnAnswer = vi.fn().mockResolvedValue({ success: true });
    view.rerender(
      createElement(ToolAwaitingInput, {
        ...baseProps,
        onAnswer: secondOnAnswer,
      }),
    );
    expect(mocks.fetchStatus).toHaveBeenCalledTimes(1);

    // 切换回只读（onAnswer 变为 undefined）时自动收敛为不可回答态
    view.rerender(
      createElement(ToolAwaitingInput, {
        ...baseProps,
        onAnswer: undefined,
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByText("该问题已无法继续回答，请刷新本轮消息查看最新状态"),
      ).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "提交测试答案" })).toBeNull();
  });

  it("多题整体补充说明终态摘要与补充区块均占满卡片整宽", () => {
    const { container } = render(
      createElement(ToolAwaitingInput, {
        ...baseProps,
        questions: [
          {
            question: "选择导出格式",
            questionDetails: "",
            options: [{ text: "Excel", recommended: true }],
            multiple: false,
          },
          {
            question: "选择时间范围",
            questionDetails: "",
            options: [{ text: "近 30 天", recommended: true }],
            multiple: false,
          },
        ],
        selectedOptions: [],
        customInput: "按默认轻量配置输出即可",
        onAnswer: undefined,
      }),
    );

    const summary = container.querySelector('[data-slot="ask-summary"]');
    expect(summary?.className).toContain("items-stretch");

    const supplementText = screen.getByText("按默认轻量配置输出即可");
    const supplementCard = supplementText.closest(".rounded-md");
    expect(supplementCard?.className).toContain("w-full");
  });
});
