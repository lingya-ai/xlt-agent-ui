import { describe, expect, it } from "vitest";
import {
  ConversationExecutionType,
  describeExecution,
  isMachineInstruction,
  normalizeExecutionType,
  resolveConversationExecutionType,
} from "./conversation-execution-type";

describe("会话执行类型解析", () => {
  it.each([
    [undefined, undefined, "USER_MESSAGE"],
    [undefined, "ASYNC_TASK_NOTIFICATION", "ASYNC_TASK_NOTIFICATION"],
    ["SUBAGENT", undefined, "SUBAGENT"],
    ["ASYNC_TASK_NOTIFICATION", "USER_MESSAGE", "ASYNC_TASK_NOTIFICATION"],
    ["USER_MESSAGE", "ASYNC_TASK_NOTIFICATION", "USER_MESSAGE"],
    ["FUTURE_TYPE", "USER_MESSAGE", "FUTURE_TYPE"],
  ])("嵌套类型 %s 和外层类型 %s 解析为 %s", (nested, outer, expected) => {
    expect(resolveConversationExecutionType(nested === undefined ? undefined : {executionType: nested}, outer))
      .toBe(expected);
  });
});

describe("执行类型展示描述", () => {
  it.each([
    [ConversationExecutionType.UserMessage, "user-bubble", true, true, false],
    [ConversationExecutionType.AsyncTaskNotification, "inline-note", false, false, true],
    [ConversationExecutionType.SubagentAsyncExecution, "inline-note", false, false, true],
    [ConversationExecutionType.Subagent, "inline-note", false, false, false],
    [ConversationExecutionType.ContextCompression, "inline-note", false, false, false],
    [ConversationExecutionType.ContextInspection, "inline-note", false, false, false],
    [ConversationExecutionType.CollaborationNotification, "inline-note", false, false, true],
    [ConversationExecutionType.GoalContinuation, "inline-note", false, false, false],
    [ConversationExecutionType.ScheduleWakeup, "inline-note", false, false, false],
  ] as const)("%s 渲染为 %s", (executionType, surface, showInstruction, queueable, notification) => {
    expect(describeExecution(undefined, executionType)).toMatchObject({
      surface,
      showInstruction,
      queueable,
      notification,
    });
  });

  it("协作消息按会话角色区分方向", () => {
    // 子会话里是父级指令：用户气泡 + 父级徽标，正文可见。
    expect(describeExecution(undefined, ConversationExecutionType.CollaborationTurn, "child")).toMatchObject({
      surface: "user-bubble",
      badge: "parent-turn",
      showInstruction: true,
    });
    expect(describeExecution(undefined, ConversationExecutionType.CollaborationSteer, "child")).toMatchObject({
      surface: "user-bubble",
      badge: "parent-steer",
      showInstruction: true,
    });
    // 根会话里是子智能体回复：只展示来源说明，正文不渲染。
    expect(describeExecution(undefined, ConversationExecutionType.CollaborationTurn)).toMatchObject({
      surface: "inline-note",
      label: "subagent-reply",
      showInstruction: false,
      queueable: false,
    });
    expect(describeExecution(undefined, ConversationExecutionType.CollaborationSteer)).toMatchObject({
      surface: "inline-note",
      label: "subagent-steer",
      showInstruction: false,
      queueable: false,
    });
  });

  it("嵌套类型优先于外层类型", () => {
    expect(
      describeExecution(
        { executionType: ConversationExecutionType.CollaborationNotification },
        ConversationExecutionType.UserMessage,
      ).surface,
    ).toBe("inline-note");
  });

  it("未知类型回落到普通用户消息并保留正文", () => {
    expect(describeExecution(undefined, "FUTURE_TYPE")).toMatchObject({
      surface: "user-bubble",
      showInstruction: true,
      queueable: true,
      notification: false,
    });
    expect(isMachineInstruction(undefined, "FUTURE_TYPE")).toBe(false);
  });

  it("机器指令不会作为用户输入展示", () => {
    expect(isMachineInstruction(undefined, ConversationExecutionType.CollaborationNotification)).toBe(true);
    expect(isMachineInstruction(undefined, ConversationExecutionType.Subagent)).toBe(true);
    expect(isMachineInstruction(undefined, ConversationExecutionType.ScheduleWakeup)).toBe(true);
    expect(isMachineInstruction(undefined, ConversationExecutionType.UserMessage)).toBe(false);
  });

  it("归一化忽略未知值", () => {
    expect(normalizeExecutionType("COLLABORATION_NOTIFICATION"))
      .toBe(ConversationExecutionType.CollaborationNotification);
    expect(normalizeExecutionType("FUTURE_TYPE")).toBeUndefined();
    expect(normalizeExecutionType(undefined)).toBeUndefined();
  });
});
