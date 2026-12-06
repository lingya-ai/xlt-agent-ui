'use client'

import {useSyncExternalStore} from 'react'

/** 系统级深色偏好，仅在没有任何显式主题标记时兜底。 */
const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)'

/**
 * 读取当前是否为深色主题。
 *
 * Studio、Portal 均通过 next-themes 把 `dark` 类挂在 `<html>` 上（`attribute="class"`），
 * 因此这里只认 DOM 上的最终结果：`html.dark` / `html.light` / `html[data-theme]`，
 * 都没有时再回退系统偏好。共享包不能直接 `useTheme()`——两个应用安装的是
 * `@ecosy/next-themes`，与 `packages/ui` 的 `next-themes` 不是同一份 context 实例。
 */
function readIsDarkTheme(): boolean {
  if (typeof document === 'undefined') return false
  const root = document.documentElement
  if (root.classList.contains('dark')) return true
  if (root.classList.contains('light')) return false
  const attributeTheme = root.getAttribute('data-theme')
  if (attributeTheme === 'dark') return true
  if (attributeTheme === 'light') return false
  // jsdom、部分内嵌浏览器没有 matchMedia，此时按浅色处理。
  if (typeof window.matchMedia !== 'function') return false
  return window.matchMedia(DARK_MEDIA_QUERY).matches
}

/** 订阅主题变化：`<html>` 的 class/data-theme 变更，以及系统偏好切换。 */
function subscribeToThemeChange(onChange: () => void): () => void {
  if (typeof document === 'undefined') return () => {}
  // 只监听这两个属性，避免页面上其他属性变更触发无意义的重渲染。
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme'],
  })
  const media = typeof window.matchMedia === 'function' ? window.matchMedia(DARK_MEDIA_QUERY) : undefined
  media?.addEventListener('change', onChange)
  return () => {
    observer.disconnect()
    media?.removeEventListener('change', onChange)
  }
}

/**
 * 返回当前是否处于深色主题，并在主题切换时重新渲染。
 *
 * 使用 `useSyncExternalStore`：服务端渲染与首帧返回 `false`（浅色），挂载后立刻校正，
 * 既避免 hydration 不一致，也让调用方拿到的是真实 DOM 状态。
 */
export function useDarkTheme(): boolean {
  return useSyncExternalStore(subscribeToThemeChange, readIsDarkTheme, () => false)
}
