import { z } from "zod";

/**
 * 平台统一标准逻辑思考等级（按推理强度从低到高有序排列，与后端 `ThinkingLevel` 完全对齐）。
 */
export enum ThinkingLevel {
  MINIMAL = "MINIMAL",
  LOW = "LOW",
  MEDIUM = "MEDIUM",
  HIGH = "HIGH",
  XHIGH = "XHIGH",
  MAX = "MAX",
}

export const THINKING_LEVEL_ORDER: readonly ThinkingLevel[] = [
  ThinkingLevel.MINIMAL,
  ThinkingLevel.LOW,
  ThinkingLevel.MEDIUM,
  ThinkingLevel.HIGH,
  ThinkingLevel.XHIGH,
  ThinkingLevel.MAX,
] as const;

export const thinkingLevelSchema = z.nativeEnum(ThinkingLevel);

/**
 * 思考线协议形态（与后端 `ThinkingWireProtocol` 完全对齐）。
 */
export enum ThinkingWireProtocol {
  AUTO = "AUTO",
  THINKING_TOGGLE = "THINKING_TOGGLE",
  OPENAI_REASONING_EFFORT = "OPENAI_REASONING_EFFORT",
  DEEPSEEK_THINKING_AND_EFFORT = "DEEPSEEK_THINKING_AND_EFFORT",
  OPENROUTER_REASONING = "OPENROUTER_REASONING",
  ANTHROPIC_ADAPTIVE_EFFORT = "ANTHROPIC_ADAPTIVE_EFFORT",
  DASHSCOPE_REASONING_EFFORT = "DASHSCOPE_REASONING_EFFORT",
  ANTHROPIC_BUDGET = "ANTHROPIC_BUDGET",
  DASHSCOPE_THINKING_BUDGET = "DASHSCOPE_THINKING_BUDGET",
}

export const thinkingWireProtocolSchema = z.nativeEnum(ThinkingWireProtocol);

const WIRE_VALUE_REGEX = /^[a-zA-Z0-9._-]{1,32}$/;

/**
 * 聊天模型思考能力与线协议配置 Schema（与后端 `ThinkingCapabilityConfig` 完全对齐）。
 */
export const thinkingCapabilityConfigSchema = z.object({
  alwaysOn: z.boolean().default(false),
  supportedLevels: z.array(thinkingLevelSchema).default([]),
  defaultLevel: thinkingLevelSchema.nullable().optional(),
  wireProtocol: thinkingWireProtocolSchema.default(ThinkingWireProtocol.AUTO),
  disabledWireValue: z
    .string()
    .trim()
    .regex(WIRE_VALUE_REGEX)
    .nullable()
    .optional(),
  levelWireValues: z.record(z.string(), z.string()).default({}),
  levelBudgetTokens: z.record(z.string(), z.number().int().positive()).default({}),
});

export type ThinkingCapabilityConfig = z.infer<
  typeof thinkingCapabilityConfigSchema
>;

/** 思考选择状态（与后端 `MergedThinkingOptions` 同构）。 */
export type ThinkingSelection = {
  thinking: boolean;
  thinkingLevel: ThinkingLevel | null;
};

/** 前端渲染形态枚举。 */
export type ThinkingControlMode =
  | "HIDDEN"
  | "TOGGLE"
  | "ALWAYS_ON_READONLY"
  | "LEVELS_OPTIONAL"
  | "LEVELS_ALWAYS_ON";

const LEVEL_INDEX: Record<ThinkingLevel, number> = {
  [ThinkingLevel.MINIMAL]: 0,
  [ThinkingLevel.LOW]: 1,
  [ThinkingLevel.MEDIUM]: 2,
  [ThinkingLevel.HIGH]: 3,
  [ThinkingLevel.XHIGH]: 4,
  [ThinkingLevel.MAX]: 5,
};

/** 返回按强度有序去重后的支持思考等级数组。 */
export function getSupportedLevelsOrdered(
  config: Partial<ThinkingCapabilityConfig> | null | undefined,
): ThinkingLevel[] {
  if (!config?.supportedLevels?.length) return [];
  const unique = new Set<ThinkingLevel>(config.supportedLevels);
  return THINKING_LEVEL_ORDER.filter((level) => unique.has(level));
}

/**
 * 将请求思考等级确定性钳位到模型支持集合内（与后端 `ThinkingLevel.clampToSupported` 100% 同构）。
 */
export function clampThinkingLevel(
  requested: ThinkingLevel | null | undefined,
  supported: readonly ThinkingLevel[],
): ThinkingLevel | null {
  if (!supported.length) return null;
  const ordered = THINKING_LEVEL_ORDER.filter((level) =>
    supported.includes(level),
  );
  if (!ordered.length) return null;
  if (!requested) return null;
  if (ordered.includes(requested)) return requested;

  const targetIdx = LEVEL_INDEX[requested];
  let best = ordered[0]!;
  let bestDist = Math.abs(LEVEL_INDEX[best] - targetIdx);
  for (let i = 1; i < ordered.length; i++) {
    const candidate = ordered[i]!;
    const dist = Math.abs(LEVEL_INDEX[candidate] - targetIdx);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

/** 规范化思考能力配置（供前端渲染与表单状态归一化使用）。 */
export function normalizeThinkingCapabilityConfig(
  config: Partial<ThinkingCapabilityConfig> | null | undefined,
): ThinkingCapabilityConfig {
  const alwaysOn = Boolean(config?.alwaysOn);
  const supportedLevels = getSupportedLevelsOrdered(config);
  const wireProtocol = config?.wireProtocol ?? ThinkingWireProtocol.AUTO;
  const defaultLevel =
    supportedLevels.length > 0
      ? config?.defaultLevel && supportedLevels.includes(config.defaultLevel)
        ? config.defaultLevel
        : supportedLevels[0] ?? null
      : null;

  const levelWireValues: Record<string, string> = {};
  if (config?.levelWireValues) {
    for (const level of supportedLevels) {
      const value = config.levelWireValues[level]?.trim();
      if (value) levelWireValues[level] = value;
    }
  }

  const levelBudgetTokens: Record<string, number> = {};
  if (config?.levelBudgetTokens) {
    for (const level of supportedLevels) {
      const budget = config.levelBudgetTokens[level];
      if (typeof budget === "number" && Number.isFinite(budget) && budget > 0) {
        levelBudgetTokens[level] = Math.trunc(budget);
      }
    }
  }

  const rawDisabled =
    !alwaysOn && config?.disabledWireValue?.trim()
      ? config.disabledWireValue.trim()
      : undefined;

  return {
    alwaysOn,
    supportedLevels,
    defaultLevel,
    wireProtocol,
    ...(rawDisabled ? { disabledWireValue: rawDisabled } : {}),
    levelWireValues,
    levelBudgetTokens,
  };
}

/** 根据模型能力判断五种 UI 形态之一。 */
export function getThinkingControlMode(
  thinkingMode: boolean | undefined,
  thinkingConfig: Partial<ThinkingCapabilityConfig> | null | undefined,
): ThinkingControlMode {
  if (!thinkingMode) return "HIDDEN";
  const normalized = normalizeThinkingCapabilityConfig(thinkingConfig);
  const hasLevels = normalized.supportedLevels.length > 0;
  if (hasLevels) {
    return normalized.alwaysOn ? "LEVELS_ALWAYS_ON" : "LEVELS_OPTIONAL";
  }
  return normalized.alwaysOn ? "ALWAYS_ON_READONLY" : "TOGGLE";
}

/**
 * 按目标模型能力钳位并归一当前的 `(thinking, thinkingLevel)` 选择状态。
 */
export function resolveThinkingSelectionForModel(
  model: {
    thinkingMode?: boolean;
    thinkingConfig?: Partial<ThinkingCapabilityConfig> | null;
  } | null | undefined,
  current: {
    thinking?: boolean | null;
    thinkingLevel?: ThinkingLevel | null;
  } | null | undefined,
): ThinkingSelection {
  if (!model?.thinkingMode) {
    return { thinking: false, thinkingLevel: null };
  }
  const normalized = normalizeThinkingCapabilityConfig(model.thinkingConfig);
  const levels = normalized.supportedLevels;
  const fallbackLevel = normalized.defaultLevel ?? levels[0] ?? null;

  if (normalized.alwaysOn) {
    const level = levels.length
      ? (clampThinkingLevel(current?.thinkingLevel, levels) ?? fallbackLevel)
      : null;
    return { thinking: true, thinkingLevel: level };
  }

  const requestedThinking =
    current?.thinking ?? (current?.thinkingLevel != null ? true : false);
  if (!requestedThinking) {
    return { thinking: false, thinkingLevel: null };
  }

  const level = levels.length
    ? (clampThinkingLevel(current?.thinkingLevel, levels) ?? fallbackLevel)
    : null;
  return { thinking: true, thinkingLevel: level };
}
