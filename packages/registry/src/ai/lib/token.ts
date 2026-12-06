/** 十进制 token 单位常量。 */
export const TOKENS_PER_K = 1_000
export const TOKENS_PER_M = 1_000_000
export const TOKENS_PER_B = 1_000_000_000

/** 单档紧凑单位：阈值与后缀。 */
interface CompactTokenUnit {
  threshold: number
  suffix: string
}

/**
 * 紧凑 Token 单位阶梯，从大到小匹配，上限到 B（十亿）。
 *
 * 单轮用量的极限在十亿级，再往上不再引入 T 之类的后续单位，
 * 超过十亿仍用 B 表达，保证同一数值在所有入口读起来一致。
 */
const COMPACT_TOKEN_UNITS: readonly CompactTokenUnit[] = [
  {threshold: TOKENS_PER_B, suffix: "B"},
  {threshold: TOKENS_PER_M, suffix: "M"},
  {threshold: TOKENS_PER_K, suffix: "K"},
]

/**
 * 保留一位小数，并去掉 `.0` 这类无意义的小数位。
 *
 * `toFixed(1)` 会把整千、整百万、整十亿输出成 `1.0`，直接拼单位会得到 `1.0K`、`1.0M`，
 * 与其他入口的期望值不一致，因此统一在这里裁剪。
 */
function formatScaledToken(scaled: number): string {
  const fixed = scaled.toFixed(1)
  return fixed.endsWith(".0") ? fixed.slice(0, -2) : fixed
}

/**
 * 格式化 Token 数量。
 *
 * Token 用量通常出现在空间有限的消息指标与列表列中；统一使用十进制 K/M/B 紧凑单位，
 * 保证聊天消息尾部、悬浮详情、会话列表、时间线等入口对同一数值展示一致。
 *
 * 单位上限到 B：十亿级用 `B` 表达，超过十亿继续用 `B`（例如 `1500B`），
 * 避免同一数值在不同实现里跳档。
 *
 * @param tokenCount - 需要展示的 Token 数量
 * @returns 最多保留一位小数的紧凑格式，例如 `999`、`47.8K`、`1.2M`、`1.5B`
 */
export function formatCompactToken(tokenCount: number): string {
  if (!Number.isFinite(tokenCount)) {
    return String(tokenCount)
  }

  const magnitude = Math.abs(tokenCount)
  const unitIndex = COMPACT_TOKEN_UNITS.findIndex((unit) => magnitude >= unit.threshold)
  const unit = unitIndex === -1 ? undefined : COMPACT_TOKEN_UNITS[unitIndex]

  if (!unit) {
    return String(tokenCount)
  }

  const scaled = tokenCount / unit.threshold
  const largerUnit = COMPACT_TOKEN_UNITS[unitIndex - 1]

  // 999_999_999 这类值保留一位小数后正好到达上一档，改用更大单位，避免出现 `1000M`
  if (largerUnit && Math.abs(Number(scaled.toFixed(1))) >= TOKENS_PER_K) {
    return `${formatScaledToken(tokenCount / largerUnit.threshold)}${largerUnit.suffix}`
  }

  return `${formatScaledToken(scaled)}${unit.suffix}`
}

/** 将存储的 token 数量转换为模型配置输入框使用的十进制 K 数值。 */
export function tokenCountToK(tokenCount: number): number {
  return tokenCount / TOKENS_PER_K
}

/**
 * 将模型配置输入框中的十进制 K 数值转换为整数 token 数量。
 *
 * 非有限值和负数表示无效输入，调用方应保留当前值。
 */
export function parseTokenKInput(value: string): number | undefined {
  if (value.trim() === "") return undefined
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) return undefined
  return Math.round(parsed * TOKENS_PER_K)
}
