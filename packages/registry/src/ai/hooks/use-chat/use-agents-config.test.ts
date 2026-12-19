import {describe, expect, it} from "vitest"

import {ThinkingLevel} from "../../lib/thinking"
import type {ConversationConfig} from "./use-conversation-config"
import {
  getDefaultModelSelectionKey,
  resolveAgentsConfig,
  type AgentsConfig,
  type ChatModelConfigWithThinking,
  type DefaultModelWithThinking,
} from "./use-agents-config"

const agentsConfig: AgentsConfig = {
  modelConfig: {
    defaultModel: {keyGroupId: 1, model: "default-model"},
    modelKeyGroups: [
      {
        keyGroupId: 1,
        keyGroupName: "默认组",
        models: [
          {
            maker: "maker",
            modelName: "default-model",
            modelLabel: "默认模型",
            modelDescription: "",
            maxContextTokens: 1000,
            maxOutputTokens: 100,
            supportImage: false,
            supportVideo: false,
            thinkingMode: false,
          },
        ],
      },
      {
        keyGroupId: 2,
        keyGroupName: "推理组",
        models: [
          {
            maker: "maker",
            modelName: "thinking-model",
            modelLabel: "推理模型",
            modelDescription: "",
            maxContextTokens: 2000,
            maxOutputTokens: 200,
            supportImage: false,
            supportVideo: false,
            thinkingMode: true,
          },
        ],
      },
    ],
  },
  supportAttachmentExt: [],
  maxAttachmentCount: 10,
}

describe("resolveAgentsConfig", () => {
  it("新会话使用 Agent 默认模型", () => {
    const resolved = resolveAgentsConfig(agentsConfig)

    expect(resolved.modelConfig.defaultModel).toEqual({
      keyGroupId: 1,
      model: "default-model",
      thinking: false,
      thinkingLevel: null,
    })
  })

  it("历史会话恢复最近使用的模型", () => {
    const conversationConfig: ConversationConfig = {
      planMode: false,
      lastChatModelSpec: {
        keyGroupId: 2,
        model: "thinking-model",
        thinking: true,
      },
    }

    const resolved = resolveAgentsConfig(agentsConfig, conversationConfig)

    expect(resolved.modelConfig.defaultModel).toEqual({
      keyGroupId: 2,
      model: "thinking-model",
      thinking: true,
      thinkingLevel: null,
    })
  })

  it("历史模型不可用时回退 Agent 默认模型", () => {
    const conversationConfig: ConversationConfig = {
      planMode: false,
      lastChatModelSpec: {
        keyGroupId: 9,
        model: "removed-model",
      },
    }

    const resolved = resolveAgentsConfig(agentsConfig, conversationConfig)

    expect(resolved.modelConfig.defaultModel).toEqual({
      keyGroupId: 1,
      model: "default-model",
      thinking: false,
      thinkingLevel: null,
    })
  })

  it("Agent 默认模型不可用时回退首个可用模型", () => {
    const resolved = resolveAgentsConfig({
      ...agentsConfig,
      modelConfig: {
        ...agentsConfig.modelConfig,
        defaultModel: {keyGroupId: 9, model: "removed-model"},
      },
    })

    expect(resolved.modelConfig.defaultModel).toEqual({
      keyGroupId: 1,
      model: "default-model",
      thinking: false,
      thinkingLevel: null,
    })
  })

  it("默认模型身份包含思考开关与思考等级", () => {
    expect(getDefaultModelSelectionKey({
      keyGroupId: 2,
      model: "thinking-model",
    })).toBe("2:thinking-model:false")
    expect(getDefaultModelSelectionKey({
      keyGroupId: 3,
      model: "gpt-5.1",
      thinking: true,
      thinkingLevel: ThinkingLevel.HIGH,
    })).toBe("3:gpt-5.1:true:HIGH")
  })

  it("新会话在默认模型未显式指定思考时严格遵循模型 defaultLevel（非空开、null 关）", () => {
    const deepseekHigh: ChatModelConfigWithThinking = {
      maker: "DEEPSEEK",
      modelName: "deepseek-flash",
      modelLabel: "DeepSeek Flash",
      modelDescription: "",
      maxContextTokens: 128000,
      maxOutputTokens: 32768,
      supportImage: false,
      supportVideo: false,
      thinkingMode: true,
      thinkingConfig: {
        alwaysOn: false,
        supportedLevels: [ThinkingLevel.LOW, ThinkingLevel.HIGH, ThinkingLevel.MAX],
        defaultLevel: ThinkingLevel.HIGH,
      },
    }
    const deepseekOff: ChatModelConfigWithThinking = {
      maker: "DEEPSEEK",
      modelName: "deepseek-flash-off",
      modelLabel: "DeepSeek Flash Default Off",
      modelDescription: "",
      maxContextTokens: 128000,
      maxOutputTokens: 32768,
      supportImage: false,
      supportVideo: false,
      thinkingMode: true,
      thinkingConfig: {
        alwaysOn: false,
        supportedLevels: [ThinkingLevel.LOW, ThinkingLevel.HIGH, ThinkingLevel.MAX],
        defaultLevel: null,
      },
    }
    const newConvConfig: AgentsConfig = {
      ...agentsConfig,
      modelConfig: {
        defaultModel: {keyGroupId: 3, model: "deepseek-flash"},
        modelKeyGroups: [
          {
            keyGroupId: 3,
            keyGroupName: "DeepSeek 组",
            models: [deepseekHigh, deepseekOff],
          },
        ],
      },
    }

    // 1. defaultLevel = HIGH 且宿主未指定 thinking → 新会话默认开启 HIGH
    expect(resolveAgentsConfig(newConvConfig).modelConfig.defaultModel).toEqual({
      keyGroupId: 3,
      model: "deepseek-flash",
      thinking: true,
      thinkingLevel: ThinkingLevel.HIGH,
    })

    // 2. 宿主显式 thinking = false（如 Agent 编辑页选关闭）→ 保持关闭
    expect(
      resolveAgentsConfig({
        ...newConvConfig,
        modelConfig: {
          ...newConvConfig.modelConfig,
          defaultModel: {keyGroupId: 3, model: "deepseek-flash", thinking: false} as DefaultModelWithThinking,
        },
      }).modelConfig.defaultModel,
    ).toEqual({
      keyGroupId: 3,
      model: "deepseek-flash",
      thinking: false,
      thinkingLevel: null,
    })

    // 3. 模型配置 defaultLevel = null（默认关闭）→ 新会话默认关闭
    expect(
      resolveAgentsConfig({
        ...newConvConfig,
        modelConfig: {
          ...newConvConfig.modelConfig,
          defaultModel: {keyGroupId: 3, model: "deepseek-flash-off"},
        },
      }).modelConfig.defaultModel,
    ).toEqual({
      keyGroupId: 3,
      model: "deepseek-flash-off",
      thinking: false,
      thinkingLevel: null,
    })
  })
})
