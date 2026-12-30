import { z } from "zod";

/**
 * 平台统一标准逻辑思考等级（按推理强度从低到高有序排列，与后端 `ThinkingLevel` 及 SDK 1.3.0 完全对齐）。
 */
export const ThinkingLevel = {
  MINIMAL: "MINIMAL",
  LOW: "LOW",
  MEDIUM: "MEDIUM",
  HIGH: "HIGH",
  XHIGH: "XHIGH",
  MAX: "MAX",
} as const;

export type ThinkingLevel = (typeof ThinkingLevel)[keyof typeof ThinkingLevel];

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
 * 聊天模型思考能力配置输入 Schema（仅 3 个业务字段，供表单与 zodResolver 使用）。
 */
export const thinkingCapabilityConfigInputSchema = z.object({
  alwaysOn: z.boolean(),
  supportedLevels: z.array(thinkingLevelSchema),
  defaultLevel: thinkingLevelSchema.nullable().optional(),
});

/**
 * 聊天模型思考能力配置输出 Schema（非 strict，兼容历史库中残留的废弃协议字段，与后端 `ThinkingCapabilityConfig` 对齐）。
 */
export const thinkingCapabilityConfigSchema = z.object({
  alwaysOn: z.boolean().default(false),
  supportedLevels: z.array(thinkingLevelSchema).default([]),
  defaultLevel: thinkingLevelSchema.nullable().optional(),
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

const ALL_SIX_LEVELS: readonly ThinkingLevel[] = [
  ThinkingLevel.MINIMAL,
  ThinkingLevel.LOW,
  ThinkingLevel.MEDIUM,
  ThinkingLevel.HIGH,
  ThinkingLevel.XHIGH,
  ThinkingLevel.MAX,
];

const FIVE_LEVELS_LOW_TO_MAX: readonly ThinkingLevel[] = [
  ThinkingLevel.LOW,
  ThinkingLevel.MEDIUM,
  ThinkingLevel.HIGH,
  ThinkingLevel.XHIGH,
  ThinkingLevel.MAX,
];

const FIVE_LEVELS_MINIMAL_TO_XHIGH: readonly ThinkingLevel[] = [
  ThinkingLevel.MINIMAL,
  ThinkingLevel.LOW,
  ThinkingLevel.MEDIUM,
  ThinkingLevel.HIGH,
  ThinkingLevel.XHIGH,
];

const THREE_LEVELS_LOW_HIGH_MAX: readonly ThinkingLevel[] = [
  ThinkingLevel.LOW,
  ThinkingLevel.HIGH,
  ThinkingLevel.MAX,
];

/**
 * 各供应商官方支持的全量标准思考等级（与后端 `ChatModelConfigValidator` 严格同源）。
 */
const SUPPORTED_THINKING_LEVELS_BY_MAKER: Readonly<
  Record<string, readonly ThinkingLevel[]>
> = {
  OPENAI: ALL_SIX_LEVELS,
  OPENAI_COMPATIBLE: ALL_SIX_LEVELS,
  LINGYA_GATEWAY: ALL_SIX_LEVELS,
  ANTHROPIC: FIVE_LEVELS_LOW_TO_MAX,
  ANTHROPIC_COMPATIBLE: FIVE_LEVELS_LOW_TO_MAX,
  GOOGLE: FIVE_LEVELS_MINIMAL_TO_XHIGH,
  GEMINI_COMPATIBLE: FIVE_LEVELS_MINIMAL_TO_XHIGH,
  DASHSCOPE: FIVE_LEVELS_LOW_TO_MAX,
  MINI_MAX: FIVE_LEVELS_LOW_TO_MAX,
  DEEPSEEK: THREE_LEVELS_LOW_HIGH_MAX,
  ZHI_PU: THREE_LEVELS_LOW_HIGH_MAX,
  ZHI_PU_CODING: THREE_LEVELS_LOW_HIGH_MAX,
  MOONSHOT: THREE_LEVELS_LOW_HIGH_MAX,
};

/** 返回指定供应商官方全量标准思考等级数组（按强度从低到高有序）；不支持思考等级时返回空数组。 */
export function getMakerSupportedThinkingLevels(
  maker: string | undefined,
): ThinkingLevel[] {
  if (!maker) return [];
  const levels = SUPPORTED_THINKING_LEVELS_BY_MAKER[maker];
  return levels ? [...levels] : [];
}

/** 判断指定供应商是否允许配置思考模式。 */
export function canMakerEnableThinking(maker: string | undefined): boolean {
  if (!maker) return false;
  return maker in SUPPORTED_THINKING_LEVELS_BY_MAKER;
}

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

/**
 * 在显式开启思考或常开模型缺少 `defaultLevel` 时的标准兜底档位
 * （与后端 `ThinkingCapabilityConfig.fallbackEnabledLevel` 同构：优先 `MEDIUM` → `HIGH` → 最低档）。
 */
export function getFallbackEnabledThinkingLevel(
  supported: readonly ThinkingLevel[],
): ThinkingLevel | null {
  if (!supported.length) return null;
  const ordered = THINKING_LEVEL_ORDER.filter((level) =>
    supported.includes(level),
  );
  if (!ordered.length) return null;
  if (ordered.includes(ThinkingLevel.MEDIUM)) return ThinkingLevel.MEDIUM;
  if (ordered.includes(ThinkingLevel.HIGH)) return ThinkingLevel.HIGH;
  return ordered[0]!;
}

/** 返回归一化后的思考能力配置（与后端 `ThinkingCapabilityConfig.normalized()` 同构）。 */
export function normalizeThinkingCapabilityConfig(
  config: Partial<ThinkingCapabilityConfig> | null | undefined,
): ThinkingCapabilityConfig {
  const alwaysOn = Boolean(config?.alwaysOn);
  const orderedLevels = getSupportedLevelsOrdered(config);

  if (orderedLevels.length === 0) {
    return {
      alwaysOn,
      supportedLevels: [],
      defaultLevel: null,
    };
  }

  let defaultLevel: ThinkingLevel | null;
  if (config?.defaultLevel && orderedLevels.includes(config.defaultLevel)) {
    defaultLevel = config.defaultLevel;
  } else if (config?.defaultLevel) {
    defaultLevel = clampThinkingLevel(config.defaultLevel, orderedLevels);
  } else if (!alwaysOn) {
    defaultLevel = null;
  } else {
    defaultLevel = getFallbackEnabledThinkingLevel(orderedLevels);
  }

  return {
    alwaysOn,
    supportedLevels: orderedLevels,
    defaultLevel,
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
 *
 * 三态语义：
 * - `thinking === false`：显式关闭（常开模型忽略关闭并回退至默认/兜底档位）；
 * - `thinking === true` 或 `thinkingLevel != null`：显式开启并按模型支持集合钳位；
 * - `thinking == null && thinkingLevel == null`（未指定 / 跟随模型默认）：
 *   严格遵循模型自身默认态（`alwaysOn` 或 `defaultLevel != null` 时开启并取 `defaultLevel`，否则关闭）。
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
  const enabledFallbackLevel =
    normalized.defaultLevel ?? getFallbackEnabledThinkingLevel(levels);

  if (normalized.alwaysOn) {
    const level = levels.length
      ? (clampThinkingLevel(current?.thinkingLevel, levels) ??
        enabledFallbackLevel)
      : null;
    return { thinking: true, thinkingLevel: level };
  }

  if (current?.thinking === false) {
    return { thinking: false, thinkingLevel: null };
  }

  if (current?.thinking === true || current?.thinkingLevel != null) {
    const level = levels.length
      ? (clampThinkingLevel(current?.thinkingLevel, levels) ??
        enabledFallbackLevel)
      : null;
    return { thinking: true, thinkingLevel: level };
  }

  if (normalized.defaultLevel != null) {
    return { thinking: true, thinkingLevel: normalized.defaultLevel };
  }
  return { thinking: false, thinkingLevel: null };
}
