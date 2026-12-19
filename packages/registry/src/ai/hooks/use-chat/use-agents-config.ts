import { useCallback } from "react";
import type {AgentsClient} from "@lingya-ai/agents-sdk/browser";
import {useAiChatRequestSignal} from "../../agents/context";
import {
  resolveThinkingSelectionForModel,
  type ThinkingCapabilityConfig,
  type ThinkingLevel,
} from "../../lib/thinking";

import type { ConversationConfig } from "./use-conversation-config";

import type {AgentsConfig, DefaultModel, ChatModelConfig} from "@lingya-ai/agents-sdk/browser";
export type {AgentsConfig, DefaultModel, ModelKeyGroup, ChatModelConfig as AiChatModelConfig, ModelConfig as AgentsModelConfig, AttachmentExtension as AttachmentExt, AgentsSpeechConfig, ConversationScheduleConfig} from "@lingya-ai/agents-sdk/browser";

export type DefaultModelWithThinking = DefaultModel & {
  thinking?: boolean | null;
  thinkingLevel?: ThinkingLevel | null;
};

export type ChatModelConfigWithThinking = ChatModelConfig & {
  thinkingConfig?: Partial<ThinkingCapabilityConfig> | null;
};

/**
 * 将会话最近使用的模型与当前 Agent 可用模型合并为前端实际配置。
 *
 * 会话模型不可用时回退 Agent 默认模型；Agent 默认模型也不可用时使用首个可用模型。
 */
export function resolveAgentsConfig(
  agentsConfig: AgentsConfig,
  conversationConfig?: ConversationConfig | null,
): AgentsConfig {
  const { modelKeyGroups } = agentsConfig.modelConfig;
  const findAvailableModel = (candidate: DefaultModel | null | undefined) => {
    if (!candidate) return undefined;
    const group = modelKeyGroups.find(
      (item) => item.keyGroupId === candidate.keyGroupId,
    );
    const model = group?.models.find(
      (item) => item.modelName === candidate.model,
    );
    return group && model ? { group, model } : undefined;
  };

  const conversationModel = findAvailableModel(
    conversationConfig?.lastChatModelSpec,
  );
  const agentDefaultModel = findAvailableModel(
    agentsConfig.modelConfig.defaultModel,
  );
  const fallbackGroup = modelKeyGroups.find((group) => group.models.length > 0);
  const fallbackModel = fallbackGroup?.models[0];
  const selected =
    conversationModel ??
    agentDefaultModel ??
    (fallbackGroup && fallbackModel
      ? { group: fallbackGroup, model: fallbackModel }
      : undefined);

  const effectiveImageCapabilities =
    conversationConfig?.imageToolsetCapabilities ??
    agentsConfig.imageToolsetCapabilities ??
    null;

  if (!selected) {
    return {
      ...agentsConfig,
      imageToolsetCapabilities: effectiveImageCapabilities,
      modelConfig: { ...agentsConfig.modelConfig, defaultModel: null },
    };
  }

  const thinkingSource = conversationModel
    ? (conversationConfig?.lastChatModelSpec as DefaultModelWithThinking | null | undefined)
    : !conversationConfig?.lastChatModelSpec && agentDefaultModel
      ? (agentsConfig.modelConfig.defaultModel as DefaultModelWithThinking | null | undefined)
      : null;

  const selectedModel = selected.model as ChatModelConfigWithThinking;
  const resolvedThinking = resolveThinkingSelectionForModel(
    selectedModel,
    thinkingSource,
  );

  const nextDefaultModel: DefaultModelWithThinking = {
    keyGroupId: selected.group.keyGroupId,
    model: selected.model.modelName,
    ...(resolvedThinking.thinking ? { thinking: true } : {}),
    ...(resolvedThinking.thinkingLevel != null
      ? { thinkingLevel: resolvedThinking.thinkingLevel }
      : {}),
  };

  return {
    ...agentsConfig,
    imageToolsetCapabilities: effectiveImageCapabilities,
    modelConfig: {
      ...agentsConfig.modelConfig,
      defaultModel: nextDefaultModel,
    },
  };
}

/** 默认模型身份，用于只在有效默认配置变化时重置输入区状态。 */
export function getDefaultModelSelectionKey(
  model: DefaultModelWithThinking | null | undefined,
): string {
  if (!model) return "none";
  const base = `${model.keyGroupId}:${model.model}`;
  if (model.thinkingLevel) {
    return `${base}:${model.thinking === true}:${model.thinkingLevel}`;
  }
  if (model.thinking === true) {
    return `${base}:true`;
  }
  return base;
}

// ============ Hook ============

export type UseAgentsConfigOptions = {
  httpClient: AgentsClient;
};

/**
 * 获取智能体配置（模型列表、附件扩展名、联网搜索开关）
 *
 * 调用 GET `<baseURL>/config`，返回智能体运行时配置。
 * httpClient 的 baseURL 应已指向具体智能体的聊天端点。
 *
 * @example
 * ```tsx
 * const fetchConfig = useAgentsConfig({httpClient})
 * const {data, loading} = useRequest(() => fetchConfig())
 * ```
 */
export function useAgentsConfig({ httpClient }: UseAgentsConfigOptions) {
  const signal=useAiChatRequestSignal(httpClient);
  return useCallback(
    () => httpClient.configuration.getAgentsConfig({signal}),
    [httpClient,signal],
  );
}
