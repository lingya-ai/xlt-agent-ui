import {useCallback} from "react"
import {z} from "zod"

import type {AgentsClient} from "@lingya-ai/agents-sdk/browser";

import {useAiChatRequestSignal} from '../../agents/context';
import {askUserQuestionItemAnswerSchema} from './schema';
export type {
  OperationResult as UserInputAnswerOutput,
  PlanApprovalResult as PlanApprovalOutput,
  UserInputStatus as UserInputStatusOutput,
  ClientToolCallStatusOutput,
  ClientToolResultInput,
  ClientToolResultOutput,
} from '@lingya-ai/agents-sdk/browser';
import type {ClientToolResultInput, PlanApprovalResult as PlanApprovalOutput} from '@lingya-ai/agents-sdk/browser';

// ============ Schema ============


export const userInputAnswerParamsSchema = z.object({
  questionId: z.string().min(1),
  selectedOptions: z.array(z.string().min(1)),
  customInput: z.string().trim().min(1).nullable(),
  answers: z.array(askUserQuestionItemAnswerSchema).optional(),
  conversationId: z.string().min(1),
  messageId: z.string().min(1),
}).refine(({selectedOptions, customInput, answers}) => {
  if (answers && answers.length > 0) {
    return answers.every((item) => {
      const hasCustom = Boolean(item.customInput?.trim())
      return hasCustom ? item.selectedOptions.length === 0 : item.selectedOptions.length > 0
    })
  }
  return customInput ? selectedOptions.length === 0 : selectedOptions.length > 0
}, {
  message: "预设选项和自定义回答必须且只能提供一种",
  path: ["selectedOptions"],
})




// ============ Types ============

export type {UserInputAnswerInput as UserInputAnswerParams, PlanApprovalInput as PlanApprovalParams} from "@lingya-ai/agents-sdk/browser";
import type {UserInputAnswerInput as UserInputAnswerParams, PlanApprovalInput as PlanApprovalParams} from "@lingya-ai/agents-sdk/browser";

export type UserInputAnswerMessageParams = Omit<UserInputAnswerParams, "conversationId">

export type PlanApprovalMessageParams = {
  approved: boolean;
  feedback?: string;
  messageId: string;
  /** 仅用于前端按 messageId + toolId 索引本地决策态及断线续接精确路由。 */
  toolId?: string;
  /** 计划审批静态快照文件 ID，用于断线续接时精确标识目标计划快照。 */
  previewFileId?: number;
  /** 是否已明确处于断线/超时终态，命中时直接走统一对话入口续接而不再请求在线审批。 */
  disconnected?: boolean;
};

export type PlanApprovalHandlerResult =
  | void
  | PlanApprovalOutput
  | Promise<PlanApprovalOutput | void>;



// ============ Hooks ============

/**
 * 提交用户对智能体提问的回答
 * @param httpClient - 已配置 basePath 的 HTTP 客户端
 */
export function useSubmitUserInputAnswer(httpClient: AgentsClient) {
  const signal = useAiChatRequestSignal(httpClient);
  return useCallback(async (params: UserInputAnswerParams) => {
    return httpClient.interactions.answerUserInput(userInputAnswerParamsSchema.parse(params), {signal})
  }, [httpClient, signal])
}

/**
 * 查询智能体提问是否仍在等待回答。
 * @param httpClient - 已配置 basePath 的 HTTP 客户端
 */
export function useFetchUserInputStatus(httpClient: AgentsClient) {
  const signal = useAiChatRequestSignal(httpClient);
  return useCallback(async (questionId: string, conversationId: string, messageId: string) => {
    return httpClient.interactions.getUserInputStatus(questionId, {conversationId, messageId, signal})
  }, [httpClient, signal])
}

/**
 * 提交计划审批结果
 * @param httpClient - 已配置 basePath 的 HTTP 客户端
 */
export function useSubmitPlanApproval(httpClient: AgentsClient) {
  const signal = useAiChatRequestSignal(httpClient);
  return useCallback(async (params: PlanApprovalParams) => {
    return httpClient.interactions.approvePlan(params, {signal})
  }, [httpClient, signal])
}

/**
 * 获取计划审批状态（含计划内容）
 * @param httpClient - 已配置 basePath 的 HTTP 客户端
 */
export function useFetchPlanApprovalStatus(httpClient: AgentsClient) {
  const signal = useAiChatRequestSignal(httpClient);
  return useCallback(async (planId: string, _conversationId: string) => {
    return httpClient.interactions.getPlanStatus(planId, {signal})
  }, [httpClient, signal])
}

/**
 * 查询外部客户端工具调用是否仍处于挂起等待状态（重连/回放前置核验）。
 * @param httpClient - 已配置 basePath 的 HTTP 客户端
 */
export function useFetchClientToolStatus(httpClient: AgentsClient) {
  const signal = useAiChatRequestSignal(httpClient);
  return useCallback(async (callId: string, conversationId: string, messageId: string) => {
    return httpClient.interactions.getClientToolStatus(callId, {conversationId, messageId, signal})
  }, [httpClient, signal])
}

/**
 * 提交外部客户端工具执行结果并唤醒服务端 Agent 推理。
 * @param httpClient - 已配置 basePath 的 HTTP 客户端
 */
export function useSubmitClientToolResult(httpClient: AgentsClient) {
  const signal = useAiChatRequestSignal(httpClient);
  return useCallback(async (params: ClientToolResultInput) => {
    return httpClient.interactions.submitClientToolResult(params, {signal})
  }, [httpClient, signal])
}
