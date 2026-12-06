"use client"

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type RefObject,
} from "react"

export const DEFAULT_AUTO_RESIZE_TEXTAREA_MAX_HEIGHT_PX = 192

/**
 * 用离屏镜像测量 textarea 的内容高度。
 *
 * 不能把真实 textarea 的 `height` 先写成 `auto` 再读 `scrollHeight`：textarea 的 auto
 * 高度由 `rows` 决定（通常只有 1 行），不是内容高度。多行输入框每次测量都会短暂塌回
 * 一行，上方聊天列表随之变高，浏览器会把列表的 `scrollTop` 就地夹到变矮后的最大值；
 * 高度恢复后滚动位置已经被吃掉。中文输入法组合期间每次候选更新都会触发一次，
 * 表现就是候选框出现时列表疯狂闪动。
 *
 * 镜像复制真实输入框的字体、内边距和换行规则，只参与测量，不进入布局流。
 */
function measureContentHeight(
  element: HTMLTextAreaElement,
  mirrorRef: RefObject<HTMLTextAreaElement | null>,
): number {
  // 单元测试或未挂载时没有可用的计算样式，退回元素自身的 scrollHeight。
  if (!element.isConnected || typeof document === "undefined") {
    return element.scrollHeight
  }

  const style = getComputedStyle(element)
  let mirror = mirrorRef.current
  if (!mirror || !mirror.isConnected) {
    mirror = document.createElement("textarea")
    mirror.setAttribute("aria-hidden", "true")
    mirror.tabIndex = -1
    mirror.readOnly = true
    mirror.style.position = "absolute"
    mirror.style.top = "-9999px"
    mirror.style.left = "0"
    mirror.style.visibility = "hidden"
    mirror.style.pointerEvents = "none"
    mirror.style.overflow = "hidden"
    mirror.style.resize = "none"
    mirror.style.boxSizing = "border-box"
    mirror.style.border = "0"
    document.body.appendChild(mirror)
    mirrorRef.current = mirror
  }

  // 真实元素已被滚动条占用的宽度由 clientWidth 反映，镜像与它保持同一内容宽度。
  mirror.style.width = `${element.clientWidth}px`
  mirror.style.padding = style.padding
  mirror.style.fontFamily = style.fontFamily
  mirror.style.fontSize = style.fontSize
  mirror.style.fontWeight = style.fontWeight
  mirror.style.fontStyle = style.fontStyle
  mirror.style.lineHeight = style.lineHeight
  mirror.style.letterSpacing = style.letterSpacing
  mirror.style.wordSpacing = style.wordSpacing
  mirror.style.textTransform = style.textTransform
  mirror.style.whiteSpace = "pre-wrap"
  mirror.style.overflowWrap = style.overflowWrap
  mirror.style.wordBreak = style.wordBreak
  mirror.value = element.value || " "

  const borderTop = Number.parseFloat(style.borderTopWidth) || 0
  const borderBottom = Number.parseFloat(style.borderBottomWidth) || 0
  return mirror.scrollHeight + borderTop + borderBottom
}

/**
 * 自动伸高 textarea 的 hook（兼容所有浏览器，替代 CSS `field-sizing: content`）
 *
 * 背景：`field-sizing: content` 是 Chrome 123+ 才支持的新特性，奇安信等国产 Chromium
 * 浏览器（尤其政企终端版本滞后）可能不支持或行为异常，导致 textarea 高度坍塌为 0。
 * 本 hook 通过 JS 重算高度，所有浏览器行为一致。
 *
 * 关键约束：**每次输入只能改一次高度，且绝不产生「塌缩再长高」的中间布局**。
 * 输入框高度直接决定上方消息列表的视口高度，一次按键里先塌回一行再长回来，会让列表的
 * scrollTop 被浏览器夹到旧位置，表现为打字（尤其输入法组合）时列表上下抽搐。
 *
 * @param ref textarea 的 ref
 * @param value 受控值（值变化时也要重新计算高度，如外部 setValue 清空）
 * @param maxHeightPx 最大高度（像素），超出后出现滚动条；默认 192px（对应 max-h-48）
 *
 * @example
 * const ref = useRef<HTMLTextAreaElement>(null)
 * useAutoResizeTextarea(ref, value)
 * return <textarea ref={ref} value={value} onChange={...} />
 */
export function useAutoResizeTextarea(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
  maxHeightPx = DEFAULT_AUTO_RESIZE_TEXTAREA_MAX_HEIGHT_PX,
): void {
  /** 最近一次已按之测量高度的文本，用于区分「用户输入已量过」和「程序化改写待补测」。 */
  const resizedValueRef = useRef<string | undefined>(undefined)
  const mirrorRef = useRef<HTMLTextAreaElement | null>(null)

  const resize = useCallback(() => {
    const el = ref.current
    if (!el) return
    // 内容比可视区高时 scrollHeight 就是内容高度，可以直接长高；
    // 否则用离屏镜像测量，绝不把真实输入框先塌成 rows 高度。
    const contentHeight =
      el.scrollHeight > el.clientHeight + 0.5
        ? el.scrollHeight
        : measureContentHeight(el, mirrorRef)
    const nextHeight = Math.min(contentHeight, maxHeightPx)
    el.style.height = `${nextHeight}px`
    // 超过 maxHeight 时启用滚动条
    el.style.overflowY = contentHeight > maxHeightPx ? "auto" : "hidden"
    resizedValueRef.current = el.value
  }, [ref, maxHeightPx])

  // 程序化改写受控值时补测（清空、回填）。用户打字时 input 事件已经量过当前文本，
  // 这里跳过，避免同一次按键改两次高度。
  useLayoutEffect(() => {
    if (resizedValueRef.current === value) return
    resize()
  }, [resize, value])

  // 订阅只能挂载一次：挂载时补测一帧（字体/换行可能尚未稳定）并跟随宽度变化重算。
  // 早期实现把监听和观察器放在 [value] 依赖里，每次按键都会重建观察器并额外安排
  // 一帧 rAF 重算，等于每敲一个字就改两次高度，聊天列表跟着上下抖。
  useEffect(() => {
    const el = ref.current
    if (!el) return

    el.addEventListener("input", resize)

    // 首帧测量可能发生在字体/布局稳定之前（移动端实测会按两行记成 72px），
    // 下一帧再测一次。
    const frame = typeof requestAnimationFrame === "function"
      ? requestAnimationFrame(resize)
      : undefined

    // 跟随宽度变化重算，避免空输入框长期停留在错误高度。
    let lastWidth = el.clientWidth
    const observer = typeof ResizeObserver === "undefined"
      ? undefined
      : new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width ?? el.clientWidth
        if (Math.abs(width - lastWidth) < 1) return
        lastWidth = width
        resize()
      })
    observer?.observe(el)

    return () => {
      el.removeEventListener("input", resize)
      if (frame !== undefined && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(frame)
      }
      observer?.disconnect()
      mirrorRef.current?.remove()
      mirrorRef.current = null
    }
  }, [ref, resize])
}
