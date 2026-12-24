import { describe, expect, it } from "vitest";
import {
  canMakerEnableThinking,
  clampThinkingLevel,
  getMakerSupportedThinkingLevels,
  getThinkingControlMode,
  normalizeThinkingCapabilityConfig,
  resolveThinkingSelectionForModel,
  thinkingCapabilityConfigSchema,
  ThinkingLevel,
} from "../thinking";
import {
  getDefaultModelSelectionKey,
  resolveAgentsConfig,
  type AgentsConfig,
} from "../../hooks/use-chat/use-agents-config";

describe("thinking lib", () => {
  it("clamps levels deterministically and chooses lower conservative level on tie", () => {
    expect(clampThinkingLevel(ThinkingLevel.HIGH, [])).toBeNull();
    expect(
      clampThinkingLevel(ThinkingLevel.MEDIUM, [
        ThinkingLevel.LOW,
        ThinkingLevel.HIGH,
      ]),
    ).toBe(ThinkingLevel.LOW);
    expect(
      clampThinkingLevel(ThinkingLevel.MAX, [
        ThinkingLevel.LOW,
        ThinkingLevel.MEDIUM,
        ThinkingLevel.HIGH,
      ]),
    ).toBe(ThinkingLevel.HIGH);
  });

  it("classifies all 5 thinking control modes accurately", () => {
    expect(getThinkingControlMode(false, null)).toBe("HIDDEN");
    expect(getThinkingControlMode(true, null)).toBe("TOGGLE");
    expect(
      getThinkingControlMode(true, {
        alwaysOn: true,
        supportedLevels: [],
      }),
    ).toBe("ALWAYS_ON_READONLY");
    expect(
      getThinkingControlMode(true, {
        alwaysOn: false,
        supportedLevels: [ThinkingLevel.LOW, ThinkingLevel.HIGH],
      }),
    ).toBe("LEVELS_OPTIONAL");
    expect(
      getThinkingControlMode(true, {
        alwaysOn: true,
        supportedLevels: [ThinkingLevel.LOW, ThinkingLevel.HIGH],
      }),
    ).toBe("LEVELS_ALWAYS_ON");
  });

  it("resolves and clamps thinking selection across model switches", () => {
    const fourLevelModel = {
      thinkingMode: true,
      thinkingConfig: normalizeThinkingCapabilityConfig({
        alwaysOn: false,
        supportedLevels: [
          ThinkingLevel.LOW,
          ThinkingLevel.MEDIUM,
          ThinkingLevel.HIGH,
          ThinkingLevel.XHIGH,
        ],
        defaultLevel: ThinkingLevel.MEDIUM,
      }),
    };
    const threeLevelModel = {
      thinkingMode: true,
      thinkingConfig: normalizeThinkingCapabilityConfig({
        alwaysOn: false,
        supportedLevels: [
          ThinkingLevel.LOW,
          ThinkingLevel.MEDIUM,
          ThinkingLevel.HIGH,
        ],
        defaultLevel: ThinkingLevel.MEDIUM,
      }),
    };
    const alwaysOnModel = {
      thinkingMode: true,
      thinkingConfig: normalizeThinkingCapabilityConfig({
        alwaysOn: true,
        supportedLevels: [ThinkingLevel.MINIMAL, ThinkingLevel.HIGH],
        defaultLevel: ThinkingLevel.HIGH,
      }),
    };

    expect(
      resolveThinkingSelectionForModel(threeLevelModel, {
        thinking: true,
        thinkingLevel: ThinkingLevel.XHIGH,
      }),
    ).toEqual({ thinking: true, thinkingLevel: ThinkingLevel.HIGH });

    expect(
      resolveThinkingSelectionForModel(alwaysOnModel, {
        thinking: false,
        thinkingLevel: null,
      }),
    ).toEqual({ thinking: true, thinkingLevel: ThinkingLevel.HIGH });

    expect(
      resolveThinkingSelectionForModel(fourLevelModel, {
        thinking: false,
        thinkingLevel: ThinkingLevel.XHIGH,
      }),
    ).toEqual({ thinking: false, thinkingLevel: null });

    // 未指定（AUTO / 新会话）时严格遵循模型自身默认态：
    // 1) defaultLevel 非空（如 HIGH）→ 默认开启并取 HIGH
    const defaultHighModel = {
      thinkingMode: true,
      thinkingConfig: normalizeThinkingCapabilityConfig({
        alwaysOn: false,
        supportedLevels: [
          ThinkingLevel.LOW,
          ThinkingLevel.HIGH,
          ThinkingLevel.MAX,
        ],
        defaultLevel: ThinkingLevel.HIGH,
      }),
    };
    expect(resolveThinkingSelectionForModel(defaultHighModel, null)).toEqual({
      thinking: true,
      thinkingLevel: ThinkingLevel.HIGH,
    });
    expect(
      resolveThinkingSelectionForModel(defaultHighModel, {
        thinking: null,
        thinkingLevel: null,
      }),
    ).toEqual({ thinking: true, thinkingLevel: ThinkingLevel.HIGH });
    // 显式关闭仍可覆盖模型默认开启态
    expect(
      resolveThinkingSelectionForModel(defaultHighModel, {
        thinking: false,
        thinkingLevel: null,
      }),
    ).toEqual({ thinking: false, thinkingLevel: null });

    // 2) 可开关模型 defaultLevel = null（配置为“默认关闭”）→ 新会话默认关闭，显式开启时兜底 MEDIUM → HIGH → 首档
    const defaultOffModel = {
      thinkingMode: true,
      thinkingConfig: normalizeThinkingCapabilityConfig({
        alwaysOn: false,
        supportedLevels: [
          ThinkingLevel.LOW,
          ThinkingLevel.HIGH,
          ThinkingLevel.MAX,
        ],
        defaultLevel: null,
      }),
    };
    expect(defaultOffModel.thinkingConfig.defaultLevel).toBeNull();
    expect(resolveThinkingSelectionForModel(defaultOffModel, null)).toEqual({
      thinking: false,
      thinkingLevel: null,
    });
    expect(
      resolveThinkingSelectionForModel(defaultOffModel, {
        thinking: true,
        thinkingLevel: null,
      }),
    ).toEqual({ thinking: true, thinkingLevel: ThinkingLevel.HIGH });
  });

  it("merges and clamps conversation lastChatModelSpec in resolveAgentsConfig", () => {
    const baseConfig: AgentsConfig = {
      modelConfig: {
        defaultModel: {
          keyGroupId: 1,
          model: "qwen3-max",
          thinking: true,
          thinkingLevel: ThinkingLevel.HIGH,
        },
        modelKeyGroups: [
          {
            keyGroupId: 1,
            keyGroupName: "Default",
            models: [
              {
                maker: "DASHSCOPE",
                modelName: "qwen3-max",
                modelLabel: "Qwen3-Max",
                modelDescription: "",
                maxContextTokens: 256000,
                maxOutputTokens: 64000,
                supportImage: true,
                supportVideo: false,
                thinkingMode: true,
                thinkingConfig: normalizeThinkingCapabilityConfig({
                  alwaysOn: false,
                  supportedLevels: [
                    ThinkingLevel.LOW,
                    ThinkingLevel.MEDIUM,
                    ThinkingLevel.HIGH,
                  ],
                  defaultLevel: ThinkingLevel.MEDIUM,
                }),
              },
            ],
          },
        ],
      },
      supportAttachmentExt: [],
      maxAttachmentCount: 10,
    };

    const resolved = resolveAgentsConfig(baseConfig, {
      lastChatModelSpec: {
        keyGroupId: 1,
        model: "qwen3-max",
        thinking: true,
        thinkingLevel: ThinkingLevel.MAX,
      },
      planMode: false,
    });

    expect(resolved.modelConfig.defaultModel).toEqual({
      keyGroupId: 1,
      model: "qwen3-max",
      thinking: true,
      thinkingLevel: ThinkingLevel.HIGH,
    });
    expect(getDefaultModelSelectionKey(resolved.modelConfig.defaultModel)).toBe(
      "1:qwen3-max:true:HIGH",
    );
  });

  it("exposes official maker standard levels and ignores legacy protocol keys on parse", () => {
    expect(getMakerSupportedThinkingLevels("DEEPSEEK")).toEqual([
      ThinkingLevel.LOW,
      ThinkingLevel.HIGH,
      ThinkingLevel.MAX,
    ]);
    expect(getMakerSupportedThinkingLevels("ZHI_PU")).toEqual([
      ThinkingLevel.LOW,
      ThinkingLevel.HIGH,
      ThinkingLevel.MAX,
    ]);
    expect(getMakerSupportedThinkingLevels("MOONSHOT")).toEqual([
      ThinkingLevel.LOW,
      ThinkingLevel.HIGH,
      ThinkingLevel.MAX,
    ]);
    expect(getMakerSupportedThinkingLevels("ANTHROPIC")).toEqual([
      ThinkingLevel.LOW,
      ThinkingLevel.MEDIUM,
      ThinkingLevel.HIGH,
      ThinkingLevel.XHIGH,
      ThinkingLevel.MAX,
    ]);
    expect(getMakerSupportedThinkingLevels("MINI_MAX")).toEqual([
      ThinkingLevel.LOW,
      ThinkingLevel.MEDIUM,
      ThinkingLevel.HIGH,
      ThinkingLevel.XHIGH,
      ThinkingLevel.MAX,
    ]);
    expect(getMakerSupportedThinkingLevels("GOOGLE")).toEqual([
      ThinkingLevel.MINIMAL,
      ThinkingLevel.LOW,
      ThinkingLevel.MEDIUM,
      ThinkingLevel.HIGH,
      ThinkingLevel.XHIGH,
    ]);
    expect(getMakerSupportedThinkingLevels("GEMINI_COMPATIBLE")).toEqual([
      ThinkingLevel.MINIMAL,
      ThinkingLevel.LOW,
      ThinkingLevel.MEDIUM,
      ThinkingLevel.HIGH,
      ThinkingLevel.XHIGH,
    ]);
    expect(canMakerEnableThinking("GOOGLE")).toBe(true);
    expect(canMakerEnableThinking("GEMINI_COMPATIBLE")).toBe(true);
    expect(getMakerSupportedThinkingLevels("OPENAI")).toHaveLength(6);
    expect(canMakerEnableThinking("LOCAL_ONNX")).toBe(false);

    // 历史库中残留的 wireProtocol 等字段解析时自动忽略
    const parsed = thinkingCapabilityConfigSchema.parse({
      alwaysOn: false,
      supportedLevels: ["LOW", "HIGH"],
      defaultLevel: "HIGH",
      wireProtocol: "OPENAI_REASONING_EFFORT",
      disabledWireValue: "none",
      levelWireValues: { HIGH: "high" },
      levelBudgetTokens: { LOW: 2048 },
    });
    expect(parsed).toEqual({
      alwaysOn: false,
      supportedLevels: [ThinkingLevel.LOW, ThinkingLevel.HIGH],
      defaultLevel: ThinkingLevel.HIGH,
    });
  });
});
