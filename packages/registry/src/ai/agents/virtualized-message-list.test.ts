// @vitest-environment jsdom
import {createElement, type ReactNode} from "react"
import {act, cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react"
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest"

import type {ChatItem} from "../hooks/use-chat/types"
import {VirtualizedMessageList} from "./virtualized-message-list"

interface TestVirtualItem {
  key: string
  index: number
  start: number
  end: number
  size: number
  lane: number
}

interface VirtualizerOptions {
  count: number
  overscan: number
  estimateSize: () => number
  anchorTo: string
  followOnAppend: boolean | string
  scrollEndThreshold: number
  useFlushSync: boolean
  useScrollendEvent: boolean
  initialOffset?: number | (() => number)
  onChange: (instance: {isAtEnd: (threshold: number) => boolean}) => void
}

const virtualizerState = vi.hoisted(() => ({
  items: [] as TestVirtualItem[],
  options: undefined as VirtualizerOptions | undefined,
  scrollOffset: 0,
  viewportHeight: 720,
  isAtEnd: true,
  totalSize: null as number | null,
  measureElement: vi.fn(),
  scrollToEnd: vi.fn(),
  scrollToIndex: vi.fn(),
  scrollToOffset: vi.fn(),
}))

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: (options: VirtualizerOptions) => {
    virtualizerState.options = options
    return {
      getVirtualItems: () => virtualizerState.items,
      getTotalSize: () =>
        virtualizerState.totalSize ?? options.count * options.estimateSize(),
      measureElement: virtualizerState.measureElement,
      scrollOffset: virtualizerState.scrollOffset,
      scrollRect: {height: virtualizerState.viewportHeight},
      scrollToEnd: virtualizerState.scrollToEnd,
      scrollToIndex: virtualizerState.scrollToIndex,
      scrollToOffset: virtualizerState.scrollToOffset,
      isAtEnd: () => virtualizerState.isAtEnd,
    }
  },
}))

vi.mock("../../i18n/runtime", () => ({
  useAgentMessages: () => ({
    scrollToBottom: {value: "回到底部"},
    loadingOlderMessages: {value: "正在加载更早的消息..."},
    messageLoading: {value: "内容加载中..."},
  }),
}))

vi.mock("./message-navigator", () => ({
  MessageNavigator: ({
    items,
    onNavigate,
  }: {
    items: ChatItem[]
    onNavigate?: (messageId: string, index: number) => void
  }) => createElement("button", {type: "button", onClick: () => onNavigate?.(items[20]?.id ?? "", 20)}, "跳转消息"),
}))

vi.mock("../../ui/components/button", () => ({
  Button: ({children, ...props}: {children: ReactNode; [key: string]: unknown}) =>
    createElement("button", props, children),
}))

function createMessages(count: number): ChatItem[] {
  return Array.from({length: count}, (_, index) => ({
    id: `message-${index}`,
    loading: false,
    loaded: true,
    assistant: [],
  }))
}

function setVirtualWindow(startIndex: number, count: number) {
  virtualizerState.scrollOffset = startIndex * 240
  virtualizerState.items = Array.from({length: count}, (_, offset) => {
    const index = startIndex + offset
    return {
      key: `message-${index}`,
      index,
      start: index * 240,
      end: (index + 1) * 240,
      size: 240,
      lane: 0,
    }
  })
}

/**
 * jsdom 不实现滚动几何，底部判定改由 DOM 距离驱动后必须显式打桩。
 * 打桩后调用一次 onChange（组件在该回调里重算距离）即可同步状态。
 */
function setViewportMetrics(
  container: HTMLElement,
  metrics: {scrollHeight: number; clientHeight: number; scrollTop: number},
) {
  const viewport = container.querySelector("[data-chat-scroll]")
    ?.parentElement as HTMLElement
  Object.defineProperties(viewport, {
    scrollHeight: {value: metrics.scrollHeight, configurable: true},
    clientHeight: {value: metrics.clientHeight, configurable: true},
    scrollTop: {value: metrics.scrollTop, writable: true, configurable: true},
  })
  return viewport
}

/** 触发一次组件的底部状态重算。 */
function syncScrollState() {
  act(() => {
    virtualizerState.options?.onChange({isAtEnd: () => false})
  })
}

/** jsdom 没有 ResizeObserver：用可控桩模拟「视口被输入框压缩」。 */
class MockResizeObserver {
  static instances: MockResizeObserver[] = []
  callback: ResizeObserverCallback
  targets = new Set<Element>()

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
    MockResizeObserver.instances.push(this)
  }

  observe = (target: Element) => {
    this.targets.add(target)
  }
  unobserve = (target: Element) => {
    this.targets.delete(target)
  }
  disconnect = () => {
    this.targets.clear()
  }
  emit(entries: Array<{target: Element; height: number}>) {
    this.callback(
      entries.map((entry) => ({
        target: entry.target,
        contentRect: {height: entry.height},
      })) as unknown as ResizeObserverEntry[],
      this as unknown as ResizeObserver,
    )
  }
}

beforeEach(() => {
  virtualizerState.options = undefined
  virtualizerState.isAtEnd = true
  virtualizerState.totalSize = null
  virtualizerState.measureElement.mockClear()
  virtualizerState.scrollToEnd.mockClear()
  virtualizerState.scrollToIndex.mockClear()
  virtualizerState.scrollToOffset.mockClear()
  setVirtualWindow(95, 5)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("动态高度消息虚拟列表", () => {
  it("只挂载虚拟窗口内的消息，并使用兼容 Chromium 102 的配置", () => {
    const items = createMessages(100)
    const {container} = render(
      createElement(VirtualizedMessageList, {
        items,
        showMessageNavigator: false,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )

    const rows = container.querySelectorAll("[data-chat-message-list] > [data-message-id]")
    expect(rows).toHaveLength(5)
    expect(rows[0]?.getAttribute("data-message-id")).toBe("message-95")
    expect(rows[4]?.getAttribute("data-message-id")).toBe("message-99")
    expect(virtualizerState.options?.overscan).toBe(3)
    expect(virtualizerState.options?.estimateSize()).toBe(240)
    expect(virtualizerState.options?.anchorTo).toBe("end")
    expect(virtualizerState.options?.followOnAppend).toBe(false)
    expect(virtualizerState.options?.scrollEndThreshold).toBe(-1)
    expect(virtualizerState.options?.useFlushSync).toBe(false)
    expect(virtualizerState.options?.useScrollendEvent).toBe(false)
    expect(virtualizerState.measureElement).toHaveBeenCalledTimes(5)
    // 回归：initialOffset 曾经是 Number.MAX_SAFE_INTEGER，该值会先落进虚拟器的
    // scrollOffset 记账，首帧就把 9e15 量级的偏移带进 translateY 与容器高度，
    // Chromium 为超大布局块分配图层后主线程长时间无法返回。
    expect(virtualizerState.options?.initialOffset).toBeUndefined()
    // 首屏贴底写的是 DOM 的真实最大偏移；jsdom 里 scrollHeight == clientHeight，
    // 说明「已经在底部」，此时跳过写入，避免流式输出期间每 32ms 重复写 scrollTop。
    expect(virtualizerState.scrollToOffset).not.toHaveBeenCalled()
  })

  it("接近顶部时只触发一次上一页加载", async () => {
    setVirtualWindow(1, 5)
    const onLoadOlderMessages = vi.fn()
    const props = {
      items: createMessages(100),
      showMessageNavigator: false,
      hasOlderMessages: true,
      onLoadOlderMessages,
      renderItem: (item: ChatItem) => createElement("span", null, item.id),
    }
    const view = render(createElement(VirtualizedMessageList, props))

    await waitFor(() => expect(onLoadOlderMessages).toHaveBeenCalledTimes(1))
    view.rerender(createElement(VirtualizedMessageList, props))
    expect(onLoadOlderMessages).toHaveBeenCalledTimes(1)
  })

  it("导航到未挂载消息时瞬时定位并在下一帧校准", () => {
    let nextFrame: FrameRequestCallback | undefined
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      nextFrame = callback
      return 1
    })
    vi.stubGlobal("cancelAnimationFrame", vi.fn())

    render(
      createElement(VirtualizedMessageList, {
        items: createMessages(100),
        showMessageNavigator: true,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )
    fireEvent.click(screen.getByRole("button", {name: "跳转消息"}))

    expect(virtualizerState.scrollToIndex).toHaveBeenCalledWith(20, {
      align: "start",
      behavior: "auto",
    })
    act(() => nextFrame?.(0))
    expect(virtualizerState.scrollToIndex).toHaveBeenCalledTimes(2)
  })

  it("用户离开底部后显示回到底部入口", async () => {
    const view = render(
      createElement(VirtualizedMessageList, {
        items: createMessages(100),
        showMessageNavigator: false,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )

    // 距底 80px：超过「离开底部」的滞回阈值（40px），入口应出现。
    setViewportMetrics(view.container, {
      scrollHeight: 1000,
      clientHeight: 400,
      scrollTop: 520,
    })
    syncScrollState()
    // 状态在稳定 AT_BOTTOM_SETTLE_MS 后才提交，等它落定
    await waitFor(() => expect(screen.getByRole("button", {name: "回到底部"})).toBeTruthy())
    fireEvent.click(screen.getByRole("button", {name: "回到底部"}))
    // 贴底写入 DOM 的真实最大偏移（scrollHeight 1000 - clientHeight 400 = 600）
    expect(virtualizerState.scrollToOffset).toHaveBeenLastCalledWith(600, {
      align: "start",
    })
  })

  it("距底 8px 以内视为已在底部，不显示入口", () => {
    const view = render(
      createElement(VirtualizedMessageList, {
        items: createMessages(100),
        showMessageNavigator: false,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )

    setViewportMetrics(view.container, {
      scrollHeight: 1000,
      clientHeight: 400,
      scrollTop: 592,
    })
    syncScrollState()
    expect(screen.queryByRole("button", {name: "回到底部"})).toBeNull()
  })

  it("还有更早消息时顶部常驻加载位，加载中才显示文案", () => {
    const props = {
      items: createMessages(100),
      showMessageNavigator: false,
      renderItem: (item: ChatItem) => createElement("span", null, item.id),
    }
    const view = render(
      createElement(VirtualizedMessageList, {
        ...props,
        hasOlderMessages: true,
        isLoadingOlder: true,
      }),
    )
    expect(screen.getByText("正在加载更早的消息...")).toBeTruthy()

    view.rerender(
      createElement(VirtualizedMessageList, {
        ...props,
        hasOlderMessages: true,
        isLoadingOlder: false,
      }),
    )
    expect(screen.queryByText("正在加载更早的消息...")).toBeNull()
  })

  it("没有更早消息时不渲染顶部加载位", () => {
    render(
      createElement(VirtualizedMessageList, {
        items: createMessages(100),
        showMessageNavigator: false,
        hasOlderMessages: false,
        isLoadingOlder: true,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )
    expect(screen.queryByText("正在加载更早的消息...")).toBeNull()
  })

  it("执行中切换为跳动圆点并保持可点击，结束后恢复箭头，到达底部后隐藏", async () => {
    const props = {
      items: createMessages(100),
      showMessageNavigator: false,
      renderItem: (item: ChatItem) => createElement("span", null, item.id),
    }
    const view = render(
      createElement(VirtualizedMessageList, {...props, isExecuting: true}),
    )
    expect(screen.queryByRole("button", {name: "回到底部"})).toBeNull()

    setViewportMetrics(view.container, {
      scrollHeight: 1000,
      clientHeight: 400,
      scrollTop: 520,
    })
    syncScrollState()
    await waitFor(() => expect(screen.getByRole("button", {name: "回到底部"})).toBeTruthy())
    const button = screen.getByRole("button", {name: "回到底部"})
    const dots = button.querySelectorAll(".animate-bounce")
    expect(dots).toHaveLength(3)
    for (const dot of dots) {
      expect(dot.classList.contains("motion-reduce:animate-none")).toBe(true)
    }
    expect(button.hasAttribute("disabled")).toBe(false)
    virtualizerState.scrollToOffset.mockClear()
    fireEvent.click(button)
    expect(virtualizerState.scrollToOffset).toHaveBeenCalledExactlyOnceWith(
      600,
      {align: "start"},
    )

    view.rerender(
      createElement(VirtualizedMessageList, {...props, isExecuting: false}),
    )
    expect(button.querySelectorAll(".animate-bounce")).toHaveLength(0)
    expect(button.querySelector("svg")).not.toBeNull()

    setViewportMetrics(view.container, {
      scrollHeight: 1000,
      clientHeight: 400,
      scrollTop: 600,
    })
    syncScrollState()
    await waitFor(() =>
      expect(screen.queryByRole("button", {name: "回到底部"})).toBeNull(),
    )
  })

  it("输入框长高压缩视口时立即贴底，不等 settle 静默期", () => {
    vi.stubGlobal("ResizeObserver", MockResizeObserver)
    MockResizeObserver.instances = []
    const view = render(
      createElement(VirtualizedMessageList, {
        items: createMessages(100),
        showMessageNavigator: false,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )
    const observer = MockResizeObserver.instances[0]
    expect(observer).toBeTruthy()

    // 视口从 400 被输入框压到 300：maxOffset 从 600 涨到 700。
    // 若不立即补写，底部消息会一直处于被裁掉的状态，直到打字停下 300ms 后才弹回。
    const viewport = setViewportMetrics(view.container, {
      scrollHeight: 1000,
      clientHeight: 300,
      scrollTop: 600,
    })
    virtualizerState.scrollToOffset.mockClear()
    act(() => observer?.emit([{target: viewport, height: 300}]))
    expect(virtualizerState.scrollToOffset).toHaveBeenCalledExactlyOnceWith(
      700,
      {align: "start"},
    )
  })

  it("外部把列表拉离底部时在滚动事件内立即纠正", () => {
    const view = render(
      createElement(VirtualizedMessageList, {
        items: createMessages(100),
        showMessageNavigator: false,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    );
    // 模拟浏览器在输入框长高后把 scrollTop 恢复到「旧视口的底部」：
    // 视口 400、内容 1000，却被写回 520（距底 80px）。
    const viewport = setViewportMetrics(view.container, {
      scrollHeight: 1000,
      clientHeight: 400,
      scrollTop: 520,
    });
    virtualizerState.scrollToOffset.mockClear();
    fireEvent.scroll(viewport);
    expect(virtualizerState.scrollToOffset).toHaveBeenCalledExactlyOnceWith(
      600,
      { align: "start" },
    );
  });

  it("实测起点非有限时退回索引估算，不写出非法 transform", () => {
    virtualizerState.items = [
      {key: "message-0", index: 0, start: 0, end: 240, size: 240, lane: 0},
      {
        key: "message-1",
        index: 1,
        start: Number.NaN,
        end: Number.NaN,
        size: Number.NaN,
        lane: 0,
      },
      {
        key: "message-2",
        index: 2,
        start: Number.POSITIVE_INFINITY,
        end: Number.POSITIVE_INFINITY,
        size: Number.POSITIVE_INFINITY,
        lane: 0,
      },
    ]

    const {container} = render(
      createElement(VirtualizedMessageList, {
        items: createMessages(100),
        showMessageNavigator: false,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )

    const rows = Array.from(
      container.querySelectorAll("[data-chat-message-list] > [data-message-id]"),
    ) as HTMLElement[]
    expect(rows.map((row) => row.style.transform)).toEqual([
      "translateY(0px)",
      "translateY(240px)",
      "translateY(480px)",
    ])
  })

  it("总高被污染成非有限值时收敛容器高度，避免超大布局块", () => {
    virtualizerState.totalSize = Number.POSITIVE_INFINITY

    const {container} = render(
      createElement(VirtualizedMessageList, {
        items: createMessages(100),
        showMessageNavigator: false,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )

    const list = container.querySelector(
      "[data-chat-message-list]",
    ) as HTMLElement
    expect(list.style.height).toBe("0px")
  })

  it("收到 scrollToMessageRequest 时调用 virtualizer.scrollToIndex 定位目标虚拟行", () => {
    const items = createMessages(50)
    const { rerender } = render(
      createElement(VirtualizedMessageList, {
        items,
        showMessageNavigator: false,
        scrollToMessageRequest: null,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )

    virtualizerState.scrollToIndex.mockClear()
    rerender(
      createElement(VirtualizedMessageList, {
        items,
        showMessageNavigator: false,
        scrollToMessageRequest: { messageId: "message-12", nonce: 1 },
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )

    expect(virtualizerState.scrollToIndex).toHaveBeenCalledWith(12, {
      align: "start",
      behavior: "auto",
    })
  })

  it("向上滚动触及未加载消息时在顶部显示加载状态并拦截超限滚动，加载完成后恢复滚动", async () => {
    vi.useFakeTimers()
    try {
      const items = createMessages(20).map((item, index) => ({
        ...item,
        loaded: index >= 12,
      }))
      setVirtualWindow(11, 5)
      virtualizerState.scrollOffset = 12 * 240
      const onLoadMessageEvents = vi.fn()
      const props = {
        items,
        showMessageNavigator: false,
        onLoadMessageEvents,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }
      const view = render(createElement(VirtualizedMessageList, props))

      // 推进首屏 reveal 超时使列表进入可交互状态
      act(() => {
        vi.advanceTimersByTime(800)
      })

      const viewport = setViewportMetrics(view.container, {
        scrollHeight: 4800,
        clientHeight: 600,
        scrollTop: 12 * 240 + 20,
      })
      virtualizerState.scrollToOffset.mockClear()

      // 模拟用户向上滚动跨越已加载边界（item-12 top 为 2880，item-11 end 为 2880）
      const wheelEvent = new WheelEvent("wheel", {
        deltaY: -400,
        cancelable: true,
        bubbles: true,
      })
      act(() => {
        viewport.dispatchEvent(wheelEvent)
      })

      expect(wheelEvent.defaultPrevented).toBe(true)
      expect(onLoadMessageEvents).toHaveBeenCalledWith([
        "m-6".replace("m-", "message-"),
        "message-7",
        "message-8",
        "message-9",
        "message-10",
        "message-11",
      ])
      expect(
        view.container.querySelector('[data-scroll-loading="up"]')?.textContent,
      ).toContain("内容加载中...")
      // 拦截在边界处（2880 - 48 = 2832），不会一次性冲到顶部 0
      expect(virtualizerState.scrollToOffset).toHaveBeenLastCalledWith(2832, {
        align: "start",
      })

      // 同步 viewport.scrollTop 到边界并模拟这批消息加载完成
      viewport.scrollTop = 2832
      virtualizerState.scrollToOffset.mockClear()
      const loadedItems = items.map((item, index) =>
        index >= 6 ? { ...item, loaded: true } : item,
      )
      view.rerender(
        createElement(VirtualizedMessageList, {
          ...props,
          items: loadedItems,
        }),
      )

      expect(
        view.container.querySelector('[data-scroll-loading="up"]'),
      ).toBeNull()
      // 解除门禁后按有界步长（600 * 0.35 = 210）恢复向上滚动：2832 - 210 = 2622
      expect(virtualizerState.scrollToOffset).toHaveBeenCalledWith(2622, {
        align: "start",
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it("向下滚动触及未加载消息时在底部显示加载状态并拦截超限滚动，加载完成后恢复", () => {
    vi.useFakeTimers()
    try {
      const items = createMessages(20).map((item, index) => ({
        ...item,
        loaded: index <= 3 || index >= 14,
      }))
      setVirtualWindow(0, 5)
      virtualizerState.scrollOffset = 200
      const onLoadMessageEvents = vi.fn()
      const props = {
        items,
        showMessageNavigator: false,
        onLoadMessageEvents,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }
      const view = render(createElement(VirtualizedMessageList, props))

      act(() => {
        vi.advanceTimersByTime(800)
      })

      const viewport = setViewportMetrics(view.container, {
        scrollHeight: 4800,
        clientHeight: 600,
        scrollTop: 200,
      })
      // 先触发一次非贴底滚动退出贴底意图
      act(() => {
        viewport.dispatchEvent(new Event("pointerdown", { bubbles: true }))
      })
      virtualizerState.scrollToOffset.mockClear()

      // item-4 起点为 4*240=960，boundary 为 960+48-600 = 408；向下滚 500px 超过边界
      const wheelEvent = new WheelEvent("wheel", {
        deltaY: 500,
        cancelable: true,
        bubbles: true,
      })
      act(() => {
        viewport.dispatchEvent(wheelEvent)
      })

      expect(wheelEvent.defaultPrevented).toBe(true)
      expect(onLoadMessageEvents).toHaveBeenCalledWith([
        "message-4",
        "message-5",
        "message-6",
        "message-7",
        "message-8",
        "message-9",
      ])
      expect(
        view.container.querySelector('[data-scroll-loading="down"]')?.textContent,
      ).toContain("内容加载中...")
      expect(virtualizerState.scrollToOffset).toHaveBeenLastCalledWith(408, {
        align: "start",
      })

      viewport.scrollTop = 408
      virtualizerState.scrollToOffset.mockClear()
      const loadedItems = items.map((item, index) =>
        index <= 9 ? { ...item, loaded: true } : item,
      )
      view.rerender(
        createElement(VirtualizedMessageList, {
          ...props,
          items: loadedItems,
        }),
      )

      expect(
        view.container.querySelector('[data-scroll-loading="down"]'),
      ).toBeNull()
      // 408 + 210 = 618
      expect(virtualizerState.scrollToOffset).toHaveBeenCalledWith(618, {
        align: "start",
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it("最后一条消息超过一屏时停在消息开头，流式增长与结束均不自动滚到底部", () => {
    vi.stubGlobal("ResizeObserver", MockResizeObserver)
    MockResizeObserver.instances = []
    let frameCallback: FrameRequestCallback | undefined
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      frameCallback = cb
      return 1
    })
    vi.stubGlobal("cancelAnimationFrame", vi.fn())

    const items = createMessages(5)
    virtualizerState.items = [
      {key: "message-3", index: 3, start: 560, end: 800, size: 240, lane: 0},
      {key: "message-4", index: 4, start: 800, end: 2000, size: 1200, lane: 0},
    ]
    const props = {
      items,
      showMessageNavigator: false,
      renderItem: (item: ChatItem) => createElement("span", null, item.id),
    }
    const view = render(
      createElement(VirtualizedMessageList, {...props, isExecuting: true}),
    )
    const observer = MockResizeObserver.instances[0]
    expect(observer).toBeTruthy()

    const messageList = view.container.querySelector(
      "[data-chat-message-list]",
    ) as HTMLElement

    // 最后一条消息起点为 800、总高 2000、视口 600（maxOffset = 1400）：
    // 流式增高时应停在消息开头 800，而不是滚到最底端 1400。
    const viewport = setViewportMetrics(view.container, {
      scrollHeight: 2000,
      clientHeight: 600,
      scrollTop: 500,
    })
    virtualizerState.scrollToOffset.mockClear()
    act(() => observer?.emit([{target: messageList, height: 2000}]))
    act(() => frameCallback?.(0))
    expect(virtualizerState.scrollToOffset).toHaveBeenCalledExactlyOnceWith(
      800,
      {align: "start"},
    )

    // 已停在消息开头 800 后，消息继续流式长到 2800（maxOffset = 2200）也不再滚动。
    viewport.scrollTop = 800
    setViewportMetrics(view.container, {
      scrollHeight: 2800,
      clientHeight: 600,
      scrollTop: 800,
    })
    virtualizerState.scrollToOffset.mockClear()
    frameCallback = undefined
    act(() => observer?.emit([{target: messageList, height: 2800}]))
    act(() => frameCallback?.(0))
    expect(virtualizerState.scrollToOffset).not.toHaveBeenCalled()

    // 流式结束（isExecuting: false）时依然停在消息开头 800，不自动拉到底部 2200。
    view.rerender(
      createElement(VirtualizedMessageList, {...props, isExecuting: false}),
    )
    expect(virtualizerState.scrollToOffset).not.toHaveBeenCalled()
  })

  it("末尾追加新消息时定位到新消息开头；手动点击回到底部仍可直达最底端", async () => {
    const initialItems = createMessages(5)
    virtualizerState.items = [
      {key: "message-3", index: 3, start: 560, end: 800, size: 240, lane: 0},
      {key: "message-4", index: 4, start: 800, end: 1040, size: 240, lane: 0},
    ]
    const view = render(
      createElement(VirtualizedMessageList, {
        items: initialItems,
        showMessageNavigator: false,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )

    // 追加第 6 条长消息（start = 1040, size = 1200, scrollHeight = 2240, clientHeight = 600, maxOffset = 1640）
    const appendedItems: ChatItem[] = [
      ...initialItems,
      {id: "message-5", loading: true, loaded: true, assistant: []},
    ]
    virtualizerState.items = [
      {key: "message-4", index: 4, start: 800, end: 1040, size: 240, lane: 0},
      {key: "message-5", index: 5, start: 1040, end: 2240, size: 1200, lane: 0},
    ]
    setViewportMetrics(view.container, {
      scrollHeight: 2240,
      clientHeight: 600,
      scrollTop: 440,
    })
    virtualizerState.scrollToOffset.mockClear()

    view.rerender(
      createElement(VirtualizedMessageList, {
        items: appendedItems,
        isExecuting: true,
        showMessageNavigator: false,
        renderItem: (item: ChatItem) => createElement("span", null, item.id),
      }),
    )
    // 定位到新消息起点 1040，而不是最底端 1640
    expect(virtualizerState.scrollToOffset).toHaveBeenLastCalledWith(1040, {
      align: "start",
    })

    // 停在 1040 时距底 600px，显示「回到底部」按钮；用户显式点击后直达最底端 1640
    setViewportMetrics(view.container, {
      scrollHeight: 2240,
      clientHeight: 600,
      scrollTop: 1040,
    })
    syncScrollState()
    await waitFor(() =>
      expect(screen.getByRole("button", {name: "回到底部"})).toBeTruthy(),
    )
    virtualizerState.scrollToOffset.mockClear()
    fireEvent.click(screen.getByRole("button", {name: "回到底部"}))
    expect(virtualizerState.scrollToOffset).toHaveBeenLastCalledWith(1640, {
      align: "start",
    })
  })

  it("未加载请求超时后自动解除滚动门禁，避免永久卡死", () => {
    vi.useFakeTimers()
    try {
      const items = createMessages(20).map((item, index) => ({
        ...item,
        loaded: index >= 12,
      }))
      setVirtualWindow(11, 5)
      virtualizerState.scrollOffset = 12 * 240
      const view = render(
        createElement(VirtualizedMessageList, {
          items,
          showMessageNavigator: false,
          renderItem: (item: ChatItem) => createElement("span", null, item.id),
        }),
      )

      act(() => {
        vi.advanceTimersByTime(800)
      })

      const viewport = setViewportMetrics(view.container, {
        scrollHeight: 4800,
        clientHeight: 600,
        scrollTop: 12 * 240 + 20,
      })
      act(() => {
        viewport.dispatchEvent(
          new WheelEvent("wheel", {
            deltaY: -400,
            cancelable: true,
            bubbles: true,
          }),
        )
      })
      expect(
        view.container.querySelector('[data-scroll-loading="up"]'),
      ).toBeTruthy()

      act(() => {
        vi.advanceTimersByTime(8500)
      })
      expect(
        view.container.querySelector('[data-scroll-loading="up"]'),
      ).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
