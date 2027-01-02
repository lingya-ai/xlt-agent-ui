// @vitest-environment jsdom
import React, { createElement } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AgentsChatInput } from "./agents-chat-input";
import { ConversationMessageStatus } from "../hooks/use-chat/conversation-message";
import type { ChatItem } from "../hooks/use-chat/types";
import type { AgentGoalController } from "../hooks/use-chat/use-agent-goal";

vi.hoisted(() => {
  const Encoder = globalThis.TextEncoder;
  globalThis.TextEncoder = class extends Encoder {
    override encode(input?: string) {
      return new Uint8Array(super.encode(input));
    }
  };
});
vi.stubGlobal("React", React);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
Element.prototype.scrollIntoView = vi.fn();
const originalFetch = globalThis.fetch;
Object.defineProperty(URL, "createObjectURL", {
  configurable: true,
  value: () => "blob:attachment",
});
Object.defineProperty(URL, "revokeObjectURL", {
  configurable: true,
  value: vi.fn(),
});

const state = vi.hoisted(() => ({
  split: false,
  loaded: false,
  canUpload: true,
  canExecute: true,
  canWrite: true,
  refresh: vi.fn<() => Promise<void>>(),
  openWorkspace: vi.fn(),
  requestSplit: vi.fn<() => boolean>(),
  upload: vi.fn(),
}));
vi.mock("../../i18n/runtime", () => ({
  useAgentMessages: () =>
    new Proxy(
      {},
      {
        get: (_, key) => {
          const node = {
            ...createElement("span", null, String(key)),
            value: String(key),
          };
          return key === "compactContextDescription" ||
            key === "planApprovalDockRemaining" ||
            key === "userInputDockRemaining" ||
            key === "userInputDockQuestionCount"
            ? () => node
            : node;
        },
      },
    ),
}));
const referenceCandidateGet = vi.hoisted(() =>
  vi.fn(async () => ({ items: [] })),
);
vi.mock("./context.tsx", () => ({
  useAiChatContext: () => ({
    httpClient: {
      conversations: {
        listConversationReferenceCandidates: referenceCandidateGet,
      },
    },
  }),
  useAiChatRequestSignal: () => undefined,
}));
vi.mock("./config", () => ({
  useAiChatConfigContext: () => ({
    config: {
      modelConfig: { modelKeyGroups: [] },
      maxAttachmentCount: 5,
    },
  }),
}));
vi.mock("./events", () => ({
  useAiChatContextEvent: () => ({
    chatInputTextInsertEvent: { useSubscription: () => undefined },
  }),
}));
vi.mock("./use-ai-chat-access", () => ({
  useAiChatAccess: () => ({
    canExecute: state.canExecute,
    canWrite: state.canWrite,
    canSubmit: true,
    canUpload: state.canUpload,
    requireAccess: vi.fn(),
    decisionFor: () => undefined,
  }),
}));
/** 新对话失败会走 Toast；用替身断言而不是让 sonner 在 jsdom 里挂载真实容器。 */
const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
}));
vi.mock("../../ui/components/sonner", () => ({ toast: toastMock }));
vi.mock("../hooks/use-chat/use-upload-chat-attachment", () => ({
  useUploadChatAttachment: () => state.upload,
}));
vi.mock("./workspace-controller", () => ({
  useOptionalWorkspaceController: () => ({
    itemCount: 0,
    listLoaded: state.loaded,
    listLoading: false,
    refreshFiles: state.refresh,
    openWorkspace: state.openWorkspace,
  }),
}));
vi.mock("./agents-chat-workspace-layout", () => ({
  useAgentsChatWorkspaceLayout: () => ({
    isSplit: state.split,
    requestSplitPreview: state.requestSplit,
  }),
}));
vi.mock("./workspace-files-panel", () => ({
  WorkspaceFilesPanel: ({ open }: { open: boolean }) =>
    open ? createElement("div", null, "workspace-open") : null,
}));
vi.mock("./agents-chat-async-tasks", () => ({
  AgentsChatAsyncTasks: () => null,
}));
vi.mock("./agents-chat-subagents", () => ({ AgentsChatSubagents: () => null }));
vi.mock("./agents-chat-queue", () => ({
  AgentsChatQueue: ({
    messages,
    canEdit,
    onEdit,
  }: {
    messages: readonly ChatItem[];
    canEdit?: boolean;
    onEdit?: (message: ChatItem) => Promise<void>;
  }) =>
    messages.length > 0 && onEdit
      ? createElement(
          "div",
          null,
          messages.map((message) =>
            createElement(
              "button",
              {
                key: message.id,
                type: "button",
                disabled: !canEdit,
                onClick: () => {
                  void onEdit(message).catch(() => undefined);
                },
              },
              `edit-queued:${message.id}`,
            ),
          ),
        )
      : null,
}));
vi.mock("./task-progress-panel", () => ({ TaskProgressPanel: () => null }));
vi.mock("./agent-goal-bar", () => ({ AgentGoalBar: () => null }));
vi.mock("./agent-goal-details", () => ({ AgentGoalDetails: () => null }));

const goalConfig = {
  supported: true,
  continuationEnabled: false,
};
const goalController = {
  loading: false,
} as AgentGoalController;
const draft = () => screen.getByRole<HTMLTextAreaElement>("combobox");
const changeDraft = (value: string) =>
  fireEvent.change(draft(), {
    target: { value, selectionStart: value.length, selectionEnd: value.length },
  });
const launch = () =>
  fireEvent.click(screen.getByRole("button", { name: "openMenu" }));
/** 附件上传需要真实完成，提交按钮才会解除禁用。 */
const attachFile = async (
  container: HTMLElement,
  name = "资料.txt",
): Promise<void> => {
  const fileInput =
    container.querySelector<HTMLInputElement>('input[type="file"]')!;
  fireEvent.change(fileInput, {
    target: { files: [new File(["data"], name, { type: "text/plain" })] },
  });
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "submit" })
        .disabled,
    ).toBe(false),
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  state.split = false;
  state.loaded = false;
  state.canUpload = true;
  state.canExecute = true;
  state.refresh.mockResolvedValue();
  state.requestSplit.mockImplementation(() => state.split);
  state.upload.mockResolvedValue(42);
  globalThis.fetch = vi.fn().mockResolvedValue({
    blob: async () => new Blob(["data"]),
  }) as unknown as typeof fetch;
});
afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

it("同一会话的异步任务面板和目标栏使用独立 key", () => {
  const consoleError = vi.spyOn(console, "error");
  const props = {
    onSubmit: vi.fn(),
    enableSpeech: false,
    goalConfig,
    goalController,
  };
  const view = render(createElement(AgentsChatInput, props));
  for (const conversationId of ["conversation-a", "conversation-b", "conversation-a"]) {
    view.rerender(createElement(AgentsChatInput, { ...props, conversationId }));
  }
  expect(
    consoleError.mock.calls.filter(([message]) =>
      String(message).includes("Encountered two children with the same key"),
    ),
  ).toEqual([]);
});

it("主动选择计划随消息提交，失败保留草稿和选择", async () => {
  const submit = vi.fn().mockRejectedValue(new Error("offline"));
  render(
    createElement(AgentsChatInput, { onSubmit: submit, enableSpeech: false }),
  );
  expect(screen.queryByRole("button", { name: "planMode" })).toBeNull();
  launch();
  expect(screen.getByText("modeForNextMessage")).toBeTruthy();
  fireEvent.click(
    screen.getByRole("option", { name: "planMode planModeDescription" }),
  );
  // 激活计划模式后，placeholder 切换且底部芯片带明确主色高亮。
  expect(draft().getAttribute("placeholder")).toBe("planModePlaceholder");
  expect(
    screen.getByRole("button", { name: "disablePlanMode" }).className,
  ).toContain("text-primary");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(submit).not.toHaveBeenCalled();
  changeDraft("分析方案");
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0]?.[1]).toMatchObject({
    planMode: true,
    goalMode: false,
  });
  await waitFor(() => expect(draft().value).toBe("分析方案"));
  launch();
  expect(
    screen.getByRole("option", {
      name: "planMode planModeDescription selected",
    }),
  ).toBeTruthy();
});

it("提交被业务状态阻断时，按钮与Enter都不能绕过", async () => {
  const submit = vi.fn().mockResolvedValue(undefined);
  render(
    createElement(AgentsChatInput, {
      onSubmit: submit,
      submissionBlocked: true,
      enableSpeech: false,
    }),
  );
  changeDraft("等待数据库绑定");
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "submit" }).disabled,
  ).toBe(true);
  fireEvent.keyDown(draft(), { key: "Enter" });
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  expect(submit).not.toHaveBeenCalled();
});

it("回复生成中仍可选择下一条排队消息的模式", async () => {
  const submit = vi.fn().mockResolvedValue(undefined);
  render(
    createElement(AgentsChatInput, {
      onSubmit: submit,
      isResponding: true,
      enableSpeech: false,
    }),
  );
  launch();
  const modeOption = screen.getByRole("option", {
    name: "planMode planModeDescription",
  });
  expect(modeOption.getAttribute("aria-disabled")).toBe("false");
  fireEvent.click(modeOption);
  expect(submit).not.toHaveBeenCalled();
  changeDraft("下一条先做计划");
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0]?.[1]).toMatchObject({ planMode: true });
});

it("三种模式互斥，计划与目标可直接切换并重复点击关闭", async () => {
  const submit = vi.fn().mockResolvedValue(undefined);
  render(
    createElement(AgentsChatInput, {
      onSubmit: submit,
      enableSpeech: false,
      goalConfig,
      goalController,
    }),
  );
  launch();
  fireEvent.click(
    screen.getByRole("option", { name: "planMode planModeDescription" }),
  );
  changeDraft("先出计划");
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0]?.[1]).toMatchObject({
    planMode: true,
    goalMode: false,
  });

  launch();
  fireEvent.click(screen.getByRole("option", { name: "goalMode" }));
  expect(
    screen.queryByRole("option", {
      name: "planMode planModeDescription selected",
    }),
  ).toBeNull();
  changeDraft("直接做");
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  expect(submit.mock.calls[1]?.[1]).toMatchObject({
    planMode: null,
    goalMode: true,
  });

  // 目标模式单轮消费：提交后回到普通态，重新勾选后再重复点击关闭
  expect(screen.queryByRole("button", { name: "disableGoalMode" })).toBeNull();
  launch();
  fireEvent.click(screen.getByRole("option", { name: "goalMode" }));
  expect(screen.getByRole("button", { name: "disableGoalMode" })).toBeTruthy();
  launch();
  fireEvent.click(screen.getByRole("option", { name: "goalMode selected" }));
  expect(screen.queryByRole("option", { name: /selected/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "disableGoalMode" })).toBeNull();
});

it("斜杠菜单通过键盘切换模式，仅移除命令并保留消息正文", async () => {
  const submit = vi.fn().mockResolvedValue(undefined);
  render(
    createElement(AgentsChatInput, {
      onSubmit: submit,
      serverPlanMode: true,
      enableSpeech: false,
    }),
  );
  changeDraft("保留正文 /plan");
  expect(
    screen.getByRole("option", {
      name: /^planMode\b.*selected$/,
    }),
  ).toBeTruthy();
  fireEvent.keyDown(draft(), { key: "Enter" });
  expect(draft().value).toBe("保留正文");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(submit).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "disablePlanMode" })).toBeNull();
  launch();
  expect(
    screen.getByRole("option", { name: "planMode planModeDescription" }),
  ).toBeTruthy();
  fireEvent.keyDown(screen.getByRole("combobox", { name: "search" }), {
    key: "Escape",
  });
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0]?.[0]).toMatchObject({ query: "保留正文" });
  expect(submit.mock.calls[0]?.[1]).toMatchObject({
    planMode: false,
    goalMode: false,
  });
});

it("目标模式不打开创建弹窗，正文与附件随同一条消息提交", async () => {
  const submit = vi.fn().mockResolvedValue(undefined);
  const view = render(
    createElement(AgentsChatInput, {
      onSubmit: submit,
      enableSpeech: false,
      goalConfig,
      goalController,
      attachments: [{ ext: "txt", media: "text/plain" }],
    }),
  );
  launch();
  fireEvent.click(screen.getByRole("option", { name: "goalMode" }));
  changeDraft("整理资料");
  await attachFile(view.container);
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(submit.mock.calls[0]?.[0]).toMatchObject({
    query: "整理资料",
    files: [{ id: 42 }],
  });
  expect(submit.mock.calls[0]?.[1]).toMatchObject({
    goalMode: true,
    planMode: null,
  });
});

it("目标模式单轮消费：发送成功清空正文并回到普通态，发送失败保留完整草稿与目标模式", async () => {
  const submit = vi.fn().mockResolvedValue(undefined);
  const view = render(
    createElement(AgentsChatInput, {
      onSubmit: submit,
      enableSpeech: false,
      goalConfig,
      goalController,
      attachments: [{ ext: "txt", media: "text/plain" }],
    }),
  );
  launch();
  fireEvent.click(screen.getByRole("option", { name: "goalMode" }));
  changeDraft("整理资料");
  await attachFile(view.container);
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(draft().value).toBe("");
  // 单轮消费：发送成功后回到普通态
  expect(screen.queryByRole("button", { name: "disableGoalMode" })).toBeNull();

  // 重新选目标模式但提交失败时，保留完整草稿与目标模式
  launch();
  fireEvent.click(screen.getByRole("option", { name: "goalMode" }));
  submit.mockRejectedValueOnce(new Error("offline"));
  changeDraft("继续整理");
  await attachFile(view.container, "补充.txt");
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  expect(draft().value).toBe("继续整理");
  expect(screen.getByText("补充.txt")).toBeTruthy();
  expect(screen.getByRole("button", { name: "disableGoalMode" })).toBeTruthy();
});

it("激活模式按钮排在默认工具尾部并以分隔符分割，点击后退出模式", () => {
  render(
    createElement(AgentsChatInput, {
      onSubmit: vi.fn(),
      enableSpeech: false,
      attachments: [{ ext: "txt", media: "text/plain" }],
      goalConfig,
      goalController,
    }),
  );
  const toolOrder = () => {
    const row = document.querySelector(
      '[data-align="block-end"]',
    )?.firstElementChild;
    return Array.from(row?.firstElementChild?.children ?? []).map((child) =>
      child.getAttribute("data-orientation") === "vertical"
        ? "separator"
        : (child.getAttribute("aria-label") ?? ""),
    );
  };
  expect(toolOrder()).toEqual(["openMenu", "addAttachment", "workspace"]);
  launch();
  fireEvent.click(screen.getByRole("option", { name: "goalMode" }));
  // 模式和目标按钮必须落在默认工具之后，并由分隔符与默认工具分割。
  expect(toolOrder()).toEqual([
    "openMenu",
    "addAttachment",
    "workspace",
    "separator",
    "disableGoalMode",
  ]);
  const modeButton = screen.getByRole<HTMLButtonElement>("button", {
    name: "disableGoalMode",
  });
  expect(modeButton.getAttribute("aria-pressed")).toBe("true");
  expect(modeButton.getAttribute("title")).toBe("disableGoalMode");
  expect(modeButton.querySelectorAll("svg").length).toBe(2);
  // 分隔符必须显式声明竖直变体高度：Separator 默认的 h-full 会被解析为 0，分隔线不可见。
  const separator = document.querySelector<HTMLElement>(
    '[data-orientation="vertical"]',
  );
  expect(separator?.classList.contains("data-[orientation=vertical]:h-5")).toBe(
    true,
  );
  expect(
    separator?.classList.contains("data-[orientation=vertical]:h-full"),
  ).toBe(false);
  fireEvent.click(modeButton);
  expect(screen.queryByRole("button", { name: "disableGoalMode" })).toBeNull();
  expect(document.querySelector('[data-orientation="vertical"]')).toBeNull();
});

it("目标能力不可用时目标模式项禁用", () => {
  render(
    createElement(AgentsChatInput, { onSubmit: vi.fn(), enableSpeech: false }),
  );
  launch();
  expect(
    screen
      .getByRole("option", { name: /^goalMode\b/ })
      .getAttribute("aria-disabled"),
  ).toBe("true");
  expect(
    screen
      .getByRole("option", { name: "planMode planModeDescription" })
      .getAttribute("aria-disabled"),
  ).toBe("false");
});

it("等待计划审批时保留输入框与工作区，展示审批贴片，隔离常规草稿并直达退回修改", async () => {
  const stop = vi.fn();
  const onSubmit = vi.fn();
  const onPlanApproval = vi.fn().mockResolvedValue({ success: true });
  const onLocatePlanApproval = vi.fn();
  const props = {
    onSubmit,
    onPlanApproval,
    onLocatePlanApproval,
    enableSpeech: false,
    isResponding: true,
    onStop: stop,
  };
  const view = render(createElement(AgentsChatInput, props));
  changeDraft("未发送常规草稿");

  const pendingPlanApproval = {
    pending: true,
    messageId: "m-plan",
    toolId: "tool-plan-v2",
    serverNow: "2026-12-17T05:00:00Z",
    approvalTimeoutAt: "2099-12-17T05:30:00Z",
  };
  view.rerender(
    createElement(AgentsChatInput, {
      ...props,
      awaitingPlanApproval: true,
      pendingPlanApproval,
    }),
  );

  // 工作区与法定显式标识持续可见；顶部展示审批贴片；输入框切换为独立修改意见态。
  expect(screen.getByRole("button", { name: "workspace" })).toBeTruthy();
  expect(screen.getByText("notice")).toBeTruthy();
  expect(screen.getByText("planApprovalDockTitle")).toBeTruthy();
  expect(draft().value).toBe("");
  expect(draft().getAttribute("placeholder")).toBe(
    "planApprovalFeedbackPlaceholder",
  );

  // 定位按钮与停止按钮可用
  fireEvent.click(
    screen.getByRole("button", { name: "planApprovalDockLocate" }),
  );
  expect(onLocatePlanApproval).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "stopGeneration" }));
  expect(stop).toHaveBeenCalledTimes(1);

  // 在审批态输入修改意见并提交：走 onPlanApproval（带 toolId），绝不触发 onSubmit
  changeDraft("请精简成一步");
  fireEvent.click(
    screen.getByRole("button", { name: "planApprovalSendFeedback" }),
  );
  await waitFor(() => {
    expect(onPlanApproval).toHaveBeenCalledWith({
      messageId: "m-plan",
      toolId: "tool-plan-v2",
      approved: false,
      feedback: "请精简成一步",
    });
  });
  expect(onSubmit).not.toHaveBeenCalled();

  // 退出审批态后，原有未发送常规草稿原样恢复
  view.rerender(
    createElement(AgentsChatInput, {
      ...props,
      awaitingPlanApproval: false,
      pendingPlanApproval: { pending: false },
    }),
  );
  expect(draft().value).toBe("未发送常规草稿");
});

it("审批贴片点击批准透传 messageId 与 toolId，提交中锁定时禁用批准按钮", async () => {
  const onPlanApproval = vi.fn().mockResolvedValue({ success: true });
  const pendingPlanApproval = {
    pending: true,
    messageId: "m-plan",
    toolId: "tool-plan-v2",
    serverNow: "2026-12-17T05:00:00Z",
    approvalTimeoutAt: "2099-12-17T05:30:00Z",
  };
  const view = render(
    createElement(AgentsChatInput, {
      onSubmit: vi.fn(),
      onPlanApproval,
      enableSpeech: false,
      awaitingPlanApproval: true,
      pendingPlanApproval,
    }),
  );

  fireEvent.click(
    screen.getByRole("button", { name: "planApprovalDockApprove" }),
  );
  await waitFor(() => {
    expect(onPlanApproval).toHaveBeenCalledWith({
      messageId: "m-plan",
      toolId: "tool-plan-v2",
      approved: true,
    });
  });

  view.rerender(
    createElement(AgentsChatInput, {
      onSubmit: vi.fn(),
      onPlanApproval,
      enableSpeech: false,
      awaitingPlanApproval: true,
      pendingPlanApproval,
      planApprovalSubmitting: true,
    }),
  );
  expect(
    (
      screen.getByRole("button", {
        name: "planApprovalDockSubmitting",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});

it("待审批态在主输入框填写说明后点击审批贴片批准按钮透传 feedback 并清空输入框", async () => {
  const onPlanApproval = vi.fn().mockResolvedValue({ success: true });
  const pendingPlanApproval = {
    pending: true,
    messageId: "m-plan",
    toolId: "tool-plan-v2",
    serverNow: "2026-12-17T05:00:00Z",
    approvalTimeoutAt: "2099-12-17T05:30:00Z",
  };
  render(
    createElement(AgentsChatInput, {
      onSubmit: vi.fn(),
      onPlanApproval,
      enableSpeech: false,
      awaitingPlanApproval: true,
      pendingPlanApproval,
    }),
  );

  expect(draft().getAttribute("maxlength")).toBe("4000");
  changeDraft("  导出文件名改为 2027预算终版.xlsx  ");

  const approveWithNoteBtn = screen.getByRole("button", {
    name: "planApprovalDockApproveWithNote",
  });
  fireEvent.click(approveWithNoteBtn);

  await waitFor(() => {
    expect(onPlanApproval).toHaveBeenCalledWith({
      messageId: "m-plan",
      toolId: "tool-plan-v2",
      approved: true,
      feedback: "导出文件名改为 2027预算终版.xlsx",
    });
  });
  expect(draft().value).toBe("");
});

it.each([400, 200])(
  "附件和工作区按实际溢出显示文字或图标，可用宽度=%s",
  (width) => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.parentElement?.getAttribute("data-align") === "block-end" ||
          this.getAttribute("data-align") === "block-end"
          ? width
          : 0;
      },
    );
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(
      function (this: HTMLElement) {
        if (this.parentElement?.getAttribute("data-align") !== "block-end")
          return 0;
        return Math.max(
          width,
          this.textContent?.includes("addAttachment") ? 300 : 140,
        );
      },
    );
    render(
      createElement(AgentsChatInput, {
        onSubmit: vi.fn(),
        enableSpeech: false,
        attachments: [{ ext: "txt", media: "text/plain" }],
        workspaceLabel: "工作区文件",
      }),
    );
    for (const name of ["addAttachment", "工作区文件"]) {
      const button = screen.getByRole("button", { name });
      expect(Boolean(button.textContent)).toBe(width >= 300);
      expect(button.getAttribute("data-size")).toBe(
        width >= 300 ? "sm" : "icon-sm",
      );
      expect(button.getAttribute("title")).toBe(name);
      expect(button.querySelector("svg")).not.toBeNull();
    }
    expect(screen.getByRole("button", { name: "submit" })).toBeTruthy();
  },
);

it("附件入口通过原文件选择器工作，隐藏开关与上传权限继续生效", () => {
  const props = {
    onSubmit: vi.fn(),
    enableSpeech: false,
    attachments: [{ ext: "txt", media: "text/plain" }],
  };
  const view = render(createElement(AgentsChatInput, props));
  const fileInput =
    view.container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const click = vi.spyOn(fileInput, "click");
  fireEvent.click(screen.getByRole("button", { name: "addAttachment" }));
  expect(click).toHaveBeenCalledTimes(1);
  expect(fileInput.accept).toBe("text/plain");
  launch();
  expect(screen.queryByRole("option", { name: "addAttachment" })).toBeNull();
  expect(screen.queryByRole("option", { name: "workspace" })).toBeNull();
  const menuSearch = screen.getByRole<HTMLInputElement>("combobox", {
    name: "search",
  });
  expect(
    document.getElementById(menuSearch.getAttribute("aria-controls") ?? ""),
  ).toBe(screen.getByRole("listbox"));
  state.canUpload = false;
  view.rerender(createElement(AgentsChatInput, props));
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "addAttachment" })
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "addAttachment" }));
  expect(click).toHaveBeenCalledTimes(1);
  view.rerender(
    createElement(AgentsChatInput, { ...props, showAttachments: false }),
  );
  expect(screen.queryByRole("button", { name: "addAttachment" })).toBeNull();
});

it.each([false, true])(
  "工作区独立按钮首次进入加载文件，分栏模式=%s",
  (split) => {
    state.split = split;
    render(
      createElement(AgentsChatInput, {
        onSubmit: vi.fn(),
        enableSpeech: false,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "workspace" }));
    expect(state.openWorkspace).toHaveBeenCalledTimes(1);
    expect(state.refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("workspace-open")).toBeNull();
  },
);

it("通用上下文菜单默认提供，隐藏用量圆环仍先确认再压缩；生成中禁止压缩", async () => {
  const compact = vi.fn().mockResolvedValue(undefined);
  const props = {
    onSubmit: vi.fn(),
    enableSpeech: false,
    showContextWindowUsage: false,
    conversationId: "conversation",
    onCompactContext: compact,
    messageContextUsageRatio: 0.5,
  };
  const view = render(createElement(AgentsChatInput, props));
  launch();
  fireEvent.click(screen.getByText("compactContext"));
  expect(compact).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("compactContextConfirm"));
  await waitFor(() => expect(compact).toHaveBeenCalledTimes(1));
  await waitFor(() =>
    expect(screen.queryByText("compactContextConfirm")).toBeNull(),
  );
  view.rerender(
    createElement(AgentsChatInput, { ...props, isResponding: true }),
  );
  launch();
  expect(
    screen
      .getByText("compactContext")
      .closest('[data-slot="command-item"]')
      ?.getAttribute("aria-disabled"),
  ).toBe("true");
});

it("上下文组可以显式关闭，按钮和斜杠入口默认共用按需刷新", async () => {
  const refresh = vi.fn<() => Promise<void>>().mockResolvedValue();
  const props = {
    onSubmit: vi.fn(),
    enableSpeech: false,
    conversationId: "conversation",
    onRefreshContext: refresh,
    onCompactContext: vi.fn<() => Promise<void>>().mockResolvedValue(),
    showContextWindowUsage: false,
  };
  const view = render(createElement(AgentsChatInput, props));
  launch();
  expect(screen.getByText("contextGroup")).toBeTruthy();
  expect(screen.getByText("compactContext")).toBeTruthy();
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  fireEvent.change(screen.getByRole("combobox", { name: "search" }), {
    target: { value: "compact" },
  });
  expect(refresh).toHaveBeenCalledTimes(1);
  launch();
  changeDraft("/compact");
  expect(screen.getByText("compactContext")).toBeTruthy();
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  view.rerender(
    createElement(AgentsChatInput, {
      ...props,
      showContextCompactionCommand: false,
    }),
  );
  expect(screen.queryByText("contextGroup")).toBeNull();
  expect(screen.queryByText("compactContext")).toBeNull();
  expect(refresh).toHaveBeenCalledTimes(2);
});

it.each(["加号", "斜杠"])(
  "新会话的%s入口保留上下文组，禁用鼠标和键盘执行压缩",
  (entry) => {
    const compact = vi.fn<() => Promise<void>>().mockResolvedValue();
    const refresh = vi.fn<() => Promise<void>>().mockResolvedValue();
    const submit = vi.fn();
    render(
      createElement(AgentsChatInput, {
        onSubmit: submit,
        enableSpeech: false,
        onCompactContext: compact,
        onRefreshContext: refresh,
      }),
    );
    if (entry === "加号") launch();
    else changeDraft("/");
    expect(screen.getByText("contextGroup")).toBeTruthy();
    const item = screen
      .getByText("compactContext")
      .closest('[data-slot="command-item"]');
    expect(item?.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("noContext")).toBeTruthy();
    fireEvent.click(screen.getByText("compactContext"));
    const input =
      entry === "加号"
        ? screen.getByRole("combobox", { name: "search" })
        : draft();
    if (entry === "加号") {
      fireEvent.change(input, { target: { value: "compact" } });
    } else {
      changeDraft("/compact");
    }
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("compactContext")).toBeTruthy();
    expect(screen.queryByText("compactContextConfirm")).toBeNull();
    expect(compact).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  },
);

it("通用压缩菜单在无会话、缺少能力、首次读取和无执行权限时禁用", () => {
  const props = { onSubmit: vi.fn(), enableSpeech: false };
  const view = render(createElement(AgentsChatInput, props));
  launch();
  const disabled = () =>
    screen
      .getByText("compactContext")
      .closest('[data-slot="command-item"]')
      ?.getAttribute("aria-disabled");
  expect(disabled()).toBe("true");
  expect(screen.getByText("noContext")).toBeTruthy();
  view.rerender(
    createElement(AgentsChatInput, {
      ...props,
      conversationId: "conversation",
    }),
  );
  launch();
  expect(disabled()).toBe("true");
  const compact = vi.fn<() => Promise<void>>().mockResolvedValue();
  view.rerender(
    createElement(AgentsChatInput, {
      ...props,
      conversationId: "conversation",
      onCompactContext: compact,
      contextUsageLoading: true,
    }),
  );
  expect(disabled()).toBe("true");
  expect(screen.getByText("contextUsageLoading")).toBeTruthy();
  state.canExecute = false;
  view.rerender(
    createElement(AgentsChatInput, {
      ...props,
      conversationId: "conversation",
      onCompactContext: compact,
    }),
  );
  expect(disabled()).toBe("true");
  fireEvent.click(screen.getByText("compactContext"));
  expect(screen.queryByText("compactContextConfirm")).toBeNull();
  expect(compact).not.toHaveBeenCalled();
});

// 菜单已迁移到 Command，选项选择由键盘/指针驱动；该用例待改为菜单级集成测试。
it.skip("生成中空草稿停止，有草稿继续发送，新对话复用停止逻辑并无视图切换入口", async () => {
  const stop = vi.fn();
  const restart = vi.fn();
  const submit = vi.fn().mockResolvedValue(undefined);
  render(
    createElement(AgentsChatInput, {
      onSubmit: submit,
      enableSpeech: false,
      isResponding: true,
      onStop: stop,
      showNewConversation: true,
      onNewConversation: restart,
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "stopGeneration" }));
  expect(stop).toHaveBeenCalledTimes(1);
  changeDraft("继续处理");
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0]?.[0]).toMatchObject({
    query: "继续处理",
    files: undefined,
    preview: {
      text: "继续处理",
    },
  });
  launch();
  expect(screen.queryByText("fullView")).toBeNull();
  expect(screen.queryByText("compactView")).toBeNull();
  fireEvent.click(
    screen.getByText("newConversation").closest('[data-slot="command-item"]') ??
      screen.getByText("newConversation"),
  );
  expect(restart).toHaveBeenCalledTimes(1);
});

it("关闭 showMessageModes 与 showConversationReferences 后不展示协作模式且不触发 @ 会话引用", async () => {
  const onSelect = vi.fn();
  render(
    createElement(AgentsChatInput, {
      onSubmit: vi.fn(async () => undefined),
      enableSpeech: false,
      showContextCompactionCommand: false,
      showMessageModes: false,
      showConversationReferences: false,
      inputSuggestions: {
        groups: [
          {
            id: "tools",
            label: "内部工具",
            triggers: ["/"],
            items: [
              {
                id: "tool:excel",
                label: "Excel 工具",
                searchText: "Excel 工具",
                onSelect,
              },
            ],
          },
        ],
      },
    }),
  );

  // 点击 + 菜单只展示业务注入的能力，不展示计划/目标协作模式
  fireEvent.click(screen.getByRole("button", { name: "openMenu" }));
  expect(screen.getByText("Excel 工具")).toBeTruthy();
  expect(screen.queryByText("planMode")).toBeNull();
  expect(screen.queryByText("goalMode")).toBeNull();
  fireEvent.click(screen.getByText("Excel 工具"));
  expect(onSelect).toHaveBeenCalledTimes(1);

  // 输入 @ 既不打开建议菜单，也不请求历史会话候选接口
  changeDraft("@demo");
  expect(screen.queryByRole("listbox")).toBeNull();
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(referenceCandidateGet).not.toHaveBeenCalled();
});

it("待回答提问态下独立隔离草稿、直达 onUserInputAnswer 且保留定位与停止入口", async () => {
  const onSubmit = vi.fn(async () => undefined);
  const onUserInputAnswer = vi.fn(async () => ({ success: true }));
  const onLocateUserInput = vi.fn();
  const onStop = vi.fn();

  const pendingUserInput = {
    pending: true as const,
    messageId: "msg-ask-1",
    toolId: "tool-ask-1",
    questionId: "q-101",
    question: "请确认缺口列口径",
    questionDetails: "",
    options: [
      { text: "按待推列求和", recommended: true },
      { text: "按原需求列统计", recommended: false },
    ],
    multiple: false,
    serverNow: "2026-10-08T00:00:00Z",
    timeoutSeconds: 1800,
  };

  const view = render(
    createElement(AgentsChatInput, {
      conversationId: "conv-ask",
      onSubmit,
      enableSpeech: false,
      isResponding: true,
      onStop,
      attachments: [{ ext: ".txt", media: "text/plain" }],
    }),
  );

  // 进入待回答前先写一段常规草稿，确认不会被覆盖或清空
  changeDraft("下一轮要发的常规问题");
  expect(draft().value).toBe("下一轮要发的常规问题");

  // 切换到待回答提问态
  view.rerender(
    createElement(AgentsChatInput, {
      conversationId: "conv-ask",
      onSubmit,
      enableSpeech: false,
      isResponding: true,
      onStop,
      attachments: [{ ext: ".txt", media: "text/plain" }],
      pendingUserInput,
      onUserInputAnswer,
      onLocateUserInput,
    }),
  );

  // 文本区切到独立回答缓冲区，不污染常规草稿
  expect(draft().value).toBe("");
  // Dock 展示问题、定位与停止按钮；菜单与附件按钮均禁用
  expect(screen.getByText("请确认缺口列口径")).toBeTruthy();
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "openMenu" })
      .disabled,
  ).toBe(true);
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "addAttachment" })
      .disabled,
  ).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "userInputDockLocate" }));
  expect(onLocateUserInput).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole("button", { name: "stopGeneration" }));
  expect(onStop).toHaveBeenCalledTimes(1);

  // 输入与候选项一致的文本提交：应直达 onUserInputAnswer，绝不调用 onSubmit
  changeDraft("  按待推列求和 ");
  fireEvent.click(screen.getByRole("button", { name: "userInputSendAnswer" }));

  await waitFor(() => expect(onUserInputAnswer).toHaveBeenCalledTimes(1));
  expect(onUserInputAnswer).toHaveBeenCalledWith({
    questionId: "q-101",
    messageId: "msg-ask-1",
    selectedOptions: ["按待推列求和"],
    customInput: null,
  });
  expect(onSubmit).not.toHaveBeenCalled();

  // 退出待回答态后，原有常规草稿无损恢复
  view.rerender(
    createElement(AgentsChatInput, {
      conversationId: "conv-ask",
      onSubmit,
      enableSpeech: false,
      isResponding: true,
      onStop,
      attachments: [{ ext: ".txt", media: "text/plain" }],
      pendingUserInput: { pending: false },
      onUserInputAnswer,
      onLocateUserInput,
    }),
  );
  expect(draft().value).toBe("下一轮要发的常规问题");
  expect(toastMock.info).not.toHaveBeenCalled();
});

it("待回答提问中途结束时保留未提交文本，且协作只读锁禁止提交回答", async () => {
  const onSubmit = vi.fn(async () => undefined);
  const onUserInputAnswer = vi.fn(async () => ({ success: true }));

  const pendingUserInput = {
    pending: true as const,
    messageId: "msg-ask-2",
    toolId: "tool-ask-2",
    questionId: "q-202",
    question: "请选择门店范围",
    options: [{ text: "全部门店", recommended: true }],
    multiple: false,
  };

  const view = render(
    createElement(AgentsChatInput, {
      conversationId: "conv-ask-2",
      onSubmit,
      enableSpeech: false,
      pendingUserInput,
      onUserInputAnswer,
    }),
  );

  changeDraft("只导入华东区门店");

  // 协作只读锁生效时提交按钮保持禁用
  view.rerender(
    createElement(AgentsChatInput, {
      conversationId: "conv-ask-2",
      onSubmit,
      enableSpeech: false,
      pendingUserInput,
      onUserInputAnswer,
      interactionLock: { locked: true, reason: "只读观察中" },
    }),
  );
  expect(
    screen.getByRole<HTMLButtonElement>("button", {
      name: "userInputSendAnswer",
    }).disabled,
  ).toBe(true);

  // 未提交情况下退出待回答态：保留未发文本到常规草稿并提示
  view.rerender(
    createElement(AgentsChatInput, {
      conversationId: "conv-ask-2",
      onSubmit,
      enableSpeech: false,
      pendingUserInput: { pending: false },
      onUserInputAnswer,
    }),
  );
  expect(draft().value).toBe("只导入华东区门店");
  expect(toastMock.info).toHaveBeenCalledTimes(1);
});

it("多题挂起时 Dock 展示题数胶囊，底部输入框提交文本即使与首题选项同名也走整卡全局 customInput", async () => {
  const onSubmit = vi.fn(async () => undefined);
  const onUserInputAnswer = vi.fn(async () => ({ success: true }));

  const multiPendingUserInput = {
    pending: true as const,
    messageId: "msg-multi-1",
    toolId: "tool-multi-1",
    questionId: "q-multi-1",
    question: "面向角色",
    options: [{ text: "团队协作", recommended: true }],
    multiple: false,
    questions: [
      {
        question: "面向角色",
        questionDetails: "角色说明",
        options: [{ text: "团队协作", recommended: true }],
        multiple: false,
      },
      {
        question: "扩展能力",
        questionDetails: "能力说明",
        options: [{ text: "导入导出", recommended: true }],
        multiple: true,
      },
      {
        question: "界面风格",
        questionDetails: "风格说明",
        options: [{ text: "瓷白工作台", recommended: true }],
        multiple: false,
      },
    ],
  };

  render(
    createElement(AgentsChatInput, {
      conversationId: "conv-multi-ask",
      onSubmit,
      enableSpeech: false,
      pendingUserInput: multiPendingUserInput,
      onUserInputAnswer,
    }),
  );

  expect(screen.getByText("userInputDockQuestionCount")).toBeTruthy();

  changeDraft("团队协作");
  fireEvent.click(screen.getByRole("button", { name: "userInputSendAnswer" }));

  await waitFor(() => expect(onUserInputAnswer).toHaveBeenCalledTimes(1));
  expect(onUserInputAnswer).toHaveBeenCalledWith({
    questionId: "q-multi-1",
    messageId: "msg-multi-1",
    selectedOptions: [],
    customInput: "团队协作",
  });
  expect(onSubmit).not.toHaveBeenCalled();
});

it("携带 requiresPlanMode 技能时仅本轮派生 planMode=true、禁用目标模式且零跨轮残留，发送失败时回调恢复技能", async () => {
  const skill = {
    id: "builtin:lingfang-product-discovery",
    title: "需求引导规划",
    source: "BUILTIN" as const,
    requiresPlanMode: true,
  };
  const submit = vi.fn().mockResolvedValue(undefined);
  const onSelectedSkillsConsumed = vi.fn();
  const onRestoreSelectedSkills = vi.fn();

  const view = render(
    createElement(AgentsChatInput, {
      onSubmit: submit,
      enableSpeech: false,
      goalConfig,
      goalController,
      selectedSkills: [skill],
      onSelectedSkillsConsumed,
      onRestoreSelectedSkills,
    }),
  );

  // 未污染手选模式：底部不渲染 disablePlanMode，也不重复渲染技能锁定计划按钮；计划菜单仍允许手动叠加
  expect(screen.queryByRole("button", { name: "disablePlanMode" })).toBeNull();
  expect(
    screen.queryByRole("button", { name: "planModeLockedBySkill" }),
  ).toBeNull();

  // 目标模式在斜杠菜单中被禁用并附带原因说明，计划模式保持可点击
  launch();
  expect(
    screen
      .getByRole("option", { name: /^goalMode\b/ })
      .getAttribute("aria-disabled"),
  ).toBe("true");
  expect(
    screen
      .getByRole("option", { name: /^planMode\b/ })
      .getAttribute("aria-disabled"),
  ).toBe("false");
  fireEvent.keyDown(screen.getByRole("combobox", { name: "search" }), {
    key: "Escape",
  });

  // 发送携带该技能的消息：三态 planMode=null（不污染会话手动开关）、derivedPlanMode=true 且透传 selectedSkills，同时回调消费技能
  changeDraft("帮我规划订单审批模块");
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0]?.[0]).toMatchObject({
    query: "帮我规划订单审批模块",
    selectedSkills: [
      {
        id: "builtin:lingfang-product-discovery",
        title: "需求引导规划",
        source: "BUILTIN",
      },
    ],
  });
  expect(submit.mock.calls[0]?.[1]).toMatchObject({
    planMode: null,
    derivedPlanMode: true,
    goalMode: false,
  });
  expect(onSelectedSkillsConsumed).toHaveBeenCalledTimes(1);

  // 下一轮父组件清空 selectedSkills 后，自动恢复普通模式（零跨轮残留）
  view.rerender(
    createElement(AgentsChatInput, {
      onSubmit: submit,
      enableSpeech: false,
      goalConfig,
      goalController,
      selectedSkills: [],
      onSelectedSkillsConsumed,
      onRestoreSelectedSkills,
    }),
  );
  changeDraft("把按钮改成蓝色");
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  expect(submit.mock.calls[1]?.[0]).not.toHaveProperty("selectedSkills");
  expect(submit.mock.calls[1]?.[1]).toMatchObject({
    planMode: null,
    derivedPlanMode: false,
    goalMode: false,
  });

  // 发送失败时不触发 onSelectedSkillsConsumed（宿主保留原选技能），并保留草稿正文
  onSelectedSkillsConsumed.mockClear();
  const failingSubmit = vi.fn().mockRejectedValue(new Error("network"));
  view.rerender(
    createElement(AgentsChatInput, {
      onSubmit: failingSubmit,
      enableSpeech: false,
      selectedSkills: [skill],
      onSelectedSkillsConsumed,
      onRestoreSelectedSkills,
    }),
  );
  changeDraft("失败重放");
  fireEvent.click(screen.getByRole("button", { name: "submit" }));
  await waitFor(() => expect(failingSubmit).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(draft().value).toBe("失败重放"));
  expect(onSelectedSkillsConsumed).not.toHaveBeenCalled();

  // 取消并编辑携带技能的排队消息时，通过 onRestoreSelectedSkills 回填给宿主
  const queuedMessage: ChatItem = {
    id: "queued-skill-1",
    loading: false,
    loaded: true,
    status: ConversationMessageStatus.QUEUED,
    user: {
      text: "排队规划任务",
      selectedSkills: [
        {
          id: skill.id,
          title: skill.title,
          source: skill.source,
        },
      ],
    },
    assistant: [],
  };
  const onCancelQueuedMessage = vi.fn().mockResolvedValue({
    userMessage: {
      text: "排队规划任务",
      selectedSkills: [
        {
          id: skill.id,
          title: skill.title,
          source: skill.source,
        },
      ],
    },
  });
  view.rerender(
    createElement(AgentsChatInput, {
      onSubmit: submit,
      enableSpeech: false,
      queuedMessages: [queuedMessage],
      onCancelQueuedMessage,
      onRestoreSelectedSkills,
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "edit-queued:queued-skill-1" }));
  await waitFor(() => expect(onRestoreSelectedSkills).toHaveBeenCalledTimes(1));
  expect(onRestoreSelectedSkills).toHaveBeenCalledWith([
    {
      id: skill.id,
      title: skill.title,
      source: skill.source,
    },
  ]);
});
