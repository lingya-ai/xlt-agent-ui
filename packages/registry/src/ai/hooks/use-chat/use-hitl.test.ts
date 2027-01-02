import {
  AiChatAwaitingInputBriefEventFromJSON,
  AskUserQuestionExtensionContentFromJSON,
  OperationResultFromJSON,
  PlanApprovalResultFromJSON,
  UserInputStatusFromJSON,
} from "@lingya-ai/agents-sdk/browser";
import {describe, expect, it} from "vitest";

import {userInputAnswerParamsSchema} from "./use-hitl";
import {AiChatEventTypeEnum, normalizeAskUserQuestions} from "./schema";

describe("用户提问接口响应契约", () => {
  it("解析仍在等待回答的状态", () => {
    expect(UserInputStatusFromJSON({
      pending: true,
      question: "请选择发布环境",
      questionDetails: "发布环境会影响后续执行目标。",
      options: [
        {text: "测试环境", recommended: true},
        {text: "生产环境", recommended: false},
      ],
      multiple: false,
    })).toEqual({
      pending: true,
      question: "请选择发布环境",
      questionDetails: "发布环境会影响后续执行目标。",
      options: [
        {text: "测试环境", recommended: true},
        {text: "生产环境", recommended: false},
      ],
      multiple: false,
      questions: undefined,
    });
  });

  it("兼容已结束状态中的空字段", () => {
    expect(UserInputStatusFromJSON({
      pending: false,
      question: null,
      questionDetails: null,
      options: null,
      multiple: null,
    })).toEqual({
      pending: false,
      question: null,
      questionDetails: null,
      options: null,
      multiple: null,
      questions: undefined,
    });
  });

  it("保留 SDK 未提供的问题详细说明", () => {
    expect(UserInputStatusFromJSON({
      pending: true,
      question: "请选择发布环境",
      options: [{text: "测试环境"}],
      multiple: false,
    }).questionDetails).toBeUndefined();
  });

  it("解析重复提交等业务失败响应", () => {
    expect(OperationResultFromJSON({
      success: false,
      message: "该问题已回答或已过期",
    })).toEqual({
      success: false,
      message: "该问题已回答或已过期",
    });
  });

  it("解析计划审批断线需转入续接流响应", () => {
    expect(PlanApprovalResultFromJSON({
      success: false,
      requiresContinuation: true,
      message: "原执行连接已中断，正在继续处理审批结果",
    })).toEqual({
      success: false,
      requiresContinuation: true,
      message: "原执行连接已中断，正在继续处理审批结果",
    });
  });

  it("预设选项回答显式提交空 customInput", () => {
    expect(userInputAnswerParamsSchema.parse({
      conversationId: "conversation-1",
      messageId: "message-1",
      questionId: "question-1",
      selectedOptions: ["测试环境"],
      customInput: null,
    })).toMatchObject({
      selectedOptions: ["测试环境"],
      customInput: null,
    });
  });

  it("自定义回答必须清空预设选项", () => {
    expect(userInputAnswerParamsSchema.parse({
      conversationId: "conversation-1",
      messageId: "message-1",
      questionId: "question-1",
      selectedOptions: [],
      customInput: "  其他环境  ",
    })).toMatchObject({
      selectedOptions: [],
      customInput: "其他环境",
    });

    expect(() => userInputAnswerParamsSchema.parse({
      conversationId: "conversation-1",
      messageId: "message-1",
      questionId: "question-1",
      selectedOptions: ["测试环境"],
      customInput: "其他环境",
    })).toThrow();
  });

  it("支持单卡多题 awaiting 事件与状态响应双向兼容归一化", () => {
    const multiQuestions = [
      {
        question: "使用角色",
        questionDetails: "决定首页布局与权限分层",
        options: [
          {text: "团队协作", recommended: true},
          {text: "仅高管", recommended: false},
        ],
        multiple: false,
      },
      {
        question: "扩展能力",
        questionDetails: "可多选，确定首版范围",
        options: [
          {text: "导入导出", recommended: true},
          {text: "审批流", recommended: true},
        ],
        multiple: true,
      },
    ];
    const parsedEvent = AiChatAwaitingInputBriefEventFromJSON({
      type: AiChatEventTypeEnum.ToolExecutionAwaitingUserInput,
      toolCallId: "tool-1",
      toolName: "askUserQuestion",
      questionId: "q-multi",
      question: multiQuestions[0]!.question,
      questionDetails: multiQuestions[0]!.questionDetails,
      options: multiQuestions[0]!.options,
      multiple: false,
      questions: multiQuestions,
      serverNow: "2026-09-12T00:00:00Z",
      timeoutSeconds: 1800,
    });
    expect(normalizeAskUserQuestions(parsedEvent)).toEqual(multiQuestions);

    const legacyEvent = AiChatAwaitingInputBriefEventFromJSON({
      type: AiChatEventTypeEnum.ToolExecutionAwaitingUserInput,
      toolCallId: "tool-2",
      toolName: "askUserQuestion",
      questionId: "q-legacy",
      question: "是否继续？",
      options: [{text: "继续", recommended: true}],
      serverNow: "2026-09-12T00:00:00Z",
      timeoutSeconds: 1800,
    });
    expect(normalizeAskUserQuestions(legacyEvent)).toEqual([
      {
        question: "是否继续？",
        questionDetails: "",
        options: [{text: "继续", recommended: true}],
        multiple: false,
      },
    ]);

    const parsedStatus = UserInputStatusFromJSON({
      pending: true,
      question: multiQuestions[0]!.question,
      questionDetails: multiQuestions[0]!.questionDetails,
      options: multiQuestions[0]!.options,
      multiple: false,
      questions: multiQuestions,
    });
    expect(parsedStatus.pending && parsedStatus.questions).toEqual(multiQuestions);
  });

  it("兼容后端生成的三类 askUserQuestion 扩展结果与多题提交参数校验", () => {
    const singleExtension = AskUserQuestionExtensionContentFromJSON({
      selectedOptions: ["继续"],
      customInput: null,
    });
    expect(singleExtension.selectedOptions).toEqual(["继续"]);

    const multiExtension = AskUserQuestionExtensionContentFromJSON({
      selectedOptions: [],
      customInput: "1. 使用角色：团队协作\n2. 扩展能力：导入导出、审批流",
      answers: [
        {question: "使用角色", selectedOptions: ["团队协作"], customInput: null},
        {question: "扩展能力", selectedOptions: ["导入导出", "审批流"], customInput: null},
      ],
    });
    expect(multiExtension.answers).toHaveLength(2);

    const freeTextExtension = AskUserQuestionExtensionContentFromJSON({
      selectedOptions: [],
      customInput: "全部按推荐执行并支持 Excel 导出",
    });
    expect(freeTextExtension.customInput).toBe("全部按推荐执行并支持 Excel 导出");

    // 多题提交参数允许顶层空选项空文本 + 合法 answers
    expect(userInputAnswerParamsSchema.safeParse({
      conversationId: "c-1",
      messageId: "m-1",
      questionId: "q-1",
      selectedOptions: [],
      customInput: null,
      answers: [
        {question: "使用角色", selectedOptions: ["团队协作"], customInput: null},
        {question: "界面风格", selectedOptions: [], customInput: "深色指挥舱"},
      ],
    }).success).toBe(true);

    // 拦截任一子题空答或双填
    expect(userInputAnswerParamsSchema.safeParse({
      conversationId: "c-1",
      messageId: "m-1",
      questionId: "q-1",
      selectedOptions: [],
      customInput: null,
      answers: [
        {question: "使用角色", selectedOptions: [], customInput: null},
      ],
    }).success).toBe(false);
    expect(userInputAnswerParamsSchema.safeParse({
      conversationId: "c-1",
      messageId: "m-1",
      questionId: "q-1",
      selectedOptions: [],
      customInput: null,
      answers: [
        {question: "使用角色", selectedOptions: ["团队协作"], customInput: "同时填写"},
      ],
    }).success).toBe(false);
  });
});
