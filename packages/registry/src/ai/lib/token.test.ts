import {describe, expect, it} from "vitest"

import {formatCompactToken, parseTokenKInput, tokenCountToK} from "./token"

describe("formatCompactToken", () => {
  it("将大额 Token 格式化为最多一位小数的紧凑单位", () => {
    expect(formatCompactToken(1_234)).toBe("1.2K")
    expect(formatCompactToken(12_345)).toBe("12.3K")
    expect(formatCompactToken(47_800)).toBe("47.8K")
  })

  it("保留不足一千的 Token 数值", () => {
    expect(formatCompactToken(0)).toBe("0")
    expect(formatCompactToken(95)).toBe("95")
    expect(formatCompactToken(999)).toBe("999")
  })

  it("使用十进制 K、M 和 B 阈值", () => {
    expect(formatCompactToken(1_000)).toBe("1K")
    expect(formatCompactToken(1_000_000)).toBe("1M")
    expect(formatCompactToken(1_000_000_000)).toBe("1B")
  })

  it("单位上限到 B，超过十亿仍用 B 表达", () => {
    expect(formatCompactToken(1_234_567_890)).toBe("1.2B")
    expect(formatCompactToken(1_500_000_000_000)).toBe("1500B")
  })

  it("四舍五入跨档时逐级进位，不出现 1000K 或 1000M", () => {
    expect(formatCompactToken(999_999)).toBe("1M")
    expect(formatCompactToken(999_949)).toBe("999.9K")
    expect(formatCompactToken(999_999_999)).toBe("1B")
  })

  it("非法输入按原值透出，避免显示空白", () => {
    expect(formatCompactToken(Number.NaN)).toBe("NaN")
    expect(formatCompactToken(Number.POSITIVE_INFINITY)).toBe("Infinity")
  })
})

describe("token K 输入转换", () => {
  it("在显示值和存储值之间使用 1000 换算", () => {
    expect(tokenCountToK(64_000)).toBe(64)
    expect(parseTokenKInput("64")).toBe(64_000)
    expect(parseTokenKInput("1.234")).toBe(1_234)
  })

  it("拒绝空值、负数和非有限值", () => {
    expect(parseTokenKInput("")).toBeUndefined()
    expect(parseTokenKInput("-1")).toBeUndefined()
    expect(parseTokenKInput("Infinity")).toBeUndefined()
  })
})
