// @vitest-environment jsdom
import { createElement, type ReactElement } from "react";
import { cleanup, fireEvent, render as baseRender, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "../../ui/components/tooltip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConversationMessageStatus } from "../hooks/use-chat/conversation-message";
import type { ChatItem } from "../hooks/use-chat/types";
import type { TokenUsage } from "../lib/token-usage";
import { TokenUsageDetails } from "./token-usage-details";
import { TurnExecutionStats } from "./turn-execution-stats";

vi.mock("../../i18n/runtime", () => ({
  useAgentMessages: (key: string) => {
    if (key === "turn-execution-stats") {
      return {
        roundSteps: ({ rounds, steps }: { rounds: number | string; steps: number | string }) => `${rounds}次${steps}步`,
        completedAt: ({ time }: { time: string }) => `完成于 ${time}`,
      };
    }
    if (key === "token-usage-details") {
      return {
        inputTokens: "输入 Token",
        reasoningTokens: "推理 Token",
        outputTokens: "输出 Token",
        totalTokens: "总 Token",
        uncachedInputTokens: "普通输入",
        cachedInputTokens: "缓存输入",
        cacheCreationInputTokens: "缓存创建输入",
        cacheHitRate: "缓存命中率",
        unavailable: "-",
        compactAriaLabel: { value: "查看 Token 用量详情" },
      };
    }
    throw new Error(`测试缺少独立字典 mock: ${key}`);
  },
}));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const item: ChatItem = {
  id: "turn-1",
  loaded: true,
  loading: false,
  status: ConversationMessageStatus.COMPLETED,
  assistant: [],
  executionTimeMillis: 3000,
  processingSteps: 1,
  totalToolCalls: 0,
};

const usage: TokenUsage = {
  inputTokens: 13700,
  outputTokens: 95,
  totalTokens: 13795,
  reasoningTokens: null,
  inputTokenBreakdown: {
    observedInputTokens: 13700,
    uncachedInputTokens: 180,
    cachedInputTokens: 13520,
    cacheCreationInputTokens: null,
  },
  cacheHitRate: 13520 / 13700,
  inputBreakdownCoverageRate: 1,
};

function render(ui: ReactElement) {
  const view = baseRender(createElement(TooltipProvider, { delay: 0 }, ui));
  return {
    ...view,
    rerender: (nextUi: ReactElement) =>
      view.rerender(createElement(TooltipProvider, { delay: 0 }, nextUi)),
  };
}

function hoverTrigger(trigger: HTMLElement) {
  const enterEvent = new PointerEvent("pointerenter", { bubbles: true, pointerType: "mouse" });
  fireEvent(trigger, enterEvent);
  fireEvent.mouseEnter(trigger);
  const moveEvent = new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" });
  fireEvent(trigger, moveEvent);
}

describe("每轮统计", () => {
  it("使用点分隔统计，Token 触发器保留完整的八项悬浮详情", async () => {
    const view = render(createElement(TurnExecutionStats, { item, usage }));
    expect(view.container.textContent).toBe("3s · 1次0步 · 13.8K");
    const trigger = screen.getByRole("button", { name: "查看 Token 用量详情" });
    expect(trigger.querySelector("svg")).toBeNull();
    expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
    hoverTrigger(trigger);
    await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).not.toBeNull());
    const panel = document.querySelector('[data-slot="tooltip-content"]');
    expect(panel?.classList.contains("bg-popover")).toBe(true);
    expect(panel?.classList.contains("text-popover-foreground")).toBe(true);
    expect(panel?.classList.contains("[&_svg]:bg-popover")).toBe(false);
    const arrow = panel?.querySelector('[data-slot="tooltip-arrow"]');
    expect(arrow).not.toBeNull();
    expect(arrow?.classList.contains("bg-popover")).toBe(true);
    expect(arrow?.classList.contains("bg-foreground")).toBe(false);
    expect(arrow?.classList.contains("border-border")).toBe(true);
    expect(arrow?.classList.contains("data-[side=top]:border-r")).toBe(true);
    expect(arrow?.classList.contains("data-[side=top]:border-b")).toBe(true);
    const metrics = Array.from(panel?.querySelectorAll(".min-w-0") ?? []).slice(0, 8);
    expect(metrics.map(metric => Array.from(metric.querySelectorAll("p")).map(p => p.textContent))).toEqual([
      ["输入 Token", "13.7K"],
      ["推理 Token", "-"],
      ["输出 Token", "95"],
      ["总 Token", "13.8K"],
      ["普通输入", "180"],
      ["缓存输入", "13.5K"],
      ["缓存创建输入", "-"],
      ["缓存命中率", "98.7%"],
    ]);
  });

  it.each([
    { processingSteps: undefined, totalToolCalls: 0, label: "—次0步" },
    { processingSteps: 1, totalToolCalls: undefined, label: "1次—步" },
    { processingSteps: 0, totalToolCalls: 0, label: "0次0步" },
  ])("区分缺失计数和真实零值：$label", ({ label, ...counts }) => {
    const view = render(createElement(TurnExecutionStats, { item: { ...item, ...counts } }));
    expect(view.container.textContent).toBe(`3s · ${label}`);
  });

  it.each([
    { messageStatsPending: true },
    { loading: true },
    { status: ConversationMessageStatus.PENDING },
  ])("统计尚未结算时仅使用 End 的耗时和用量：%j", state => {
    const view = render(createElement(TurnExecutionStats, {
      item: { ...item, ...state }, endDuration: 6000, usage,
    }));
    expect(view.container.textContent).toBe("6s · 13.8K");
  });

  it("两个计数均缺失时隐藏次数和步数项，不留下多余分隔符", () => {
    const view = render(createElement(TurnExecutionStats, {
      item: { ...item, processingSteps: undefined, totalToolCalls: undefined }, usage,
    }));
    expect(view.container.textContent).toBe("3s · 13.8K");
  });

  it("计数补全时保留 Token 触发器和已打开的悬浮面板", async () => {
    const view = render(createElement(TurnExecutionStats, {
      item: { ...item, messageStatsPending: true }, endDuration: 3000, usage,
    }));
    const trigger = screen.getByRole("button", { name: "查看 Token 用量详情" });
    hoverTrigger(trigger);
    await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).not.toBeNull());
    view.rerender(createElement(TurnExecutionStats, { item, endDuration: 3000, usage }));
    expect(screen.getByRole("button", { name: "查看 Token 用量详情" })).toBe(trigger);
    expect(document.querySelector('[data-slot="tooltip-content"]')).not.toBeNull();
    expect(view.container.textContent).toBe("3s · 1次0步 · 13.8K");
  });

  it("仅有用量时不显示前导分隔符", () => {
    const view = render(createElement(TurnExecutionStats, {
      item: { ...item, executionTimeMillis: undefined, processingSteps: undefined, totalToolCalls: undefined },
      usage,
    }));
    expect(view.container.textContent).toBe("13.8K");
  });

  it("总 Token 为零时正常展示", () => {
    const view = render(createElement(TurnExecutionStats, {
      item,
      usage: { ...usage, inputTokens: 0, outputTokens: 0, totalTokens: 0, inputTokenBreakdown: null, cacheHitRate: 0 },
    }));
    expect(view.container.textContent).toBe("3s · 1次0步 · 0");
  });

  it.each([
    { totalTokens: 95, label: "95" },
    { totalTokens: 1_000, label: "1K" },
    { totalTokens: 47_800, label: "47.8K" },
    { totalTokens: 1_000_000, label: "1M" },
    { totalTokens: 1_234_567, label: "1.2M" },
    { totalTokens: 1_500_000_000, label: "1.5B" },
  ])("Token 总量 $totalTokens 使用共享的 K/M/B 紧凑单位：$label", ({ totalTokens, label }) => {
    render(createElement(TurnExecutionStats, { item, usage: { ...usage, totalTokens } }));
    expect(screen.getByRole("button", { name: "查看 Token 用量详情" }).textContent).toBe(label);
  });

  it("尾部与悬浮面板的总 Token 使用同一格式", async () => {
    const view = render(createElement(TurnExecutionStats, {
      item,
      usage: { ...usage, totalTokens: 1_234_567 },
    }));
    const trigger = screen.getByRole("button", { name: "查看 Token 用量详情" });
    expect(trigger.textContent).toBe("1.2M");
    hoverTrigger(trigger);
    await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).not.toBeNull());
    const panel = document.querySelector('[data-slot="tooltip-content"]');
    const totalMetric = Array.from(panel?.querySelectorAll(".min-w-0") ?? [])
      .find(metric => metric.querySelector("p")?.textContent === "总 Token");
    expect(totalMetric?.querySelectorAll("p")[1]?.textContent).toBe("1.2M");
    expect(view.container.textContent).toContain("1.2M");
  });

  it("没有可靠统计和用量时不生成空统计行", () => {
    const view = render(createElement(TurnExecutionStats, { item: { ...item, messageStatsPending: true } }));
    expect(view.container.childElementCount).toBe(0);
  });

  it("终态时间作为最后一项显示完成于", () => {
    const view = render(createElement(TurnExecutionStats, {
      item,
      usage,
      terminalTime: "2026-10-30T14:32:00Z",
      formatMessageTime: () => "14:32",
    }));
    expect(view.container.textContent).toBe("3s · 1次0步 · 13.8K · 完成于 14:32");
  });

  it("没有统计但存在终态时间时仍显示完成于", () => {
    const view = render(createElement(TurnExecutionStats, {
      item: { ...item, executionTimeMillis: undefined, processingSteps: undefined, totalToolCalls: undefined },
      terminalTime: "2026-10-30T14:32:00Z",
      formatMessageTime: () => "14:32",
    }));
    expect(view.container.textContent).toBe("完成于 14:32");
  });

  it("其他紧凑用量触发器继续显示图标和原有格式", () => {
    render(createElement(TokenUsageDetails, { usage, variant: "compact" }));
    const trigger = screen.getByRole("button", { name: "查看 Token 用量详情" });
    expect(trigger.textContent).toBe("13.8K");
    expect(trigger.querySelector("svg")).not.toBeNull();
  });
});
