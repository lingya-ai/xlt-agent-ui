"use client";

/**
 * AI 顾问悬浮窗公开控制上下文（纯 React Context，零 `next-intlayer` 依赖）。
 *
 * 允许业务报错卡片、空态视图与测试组件安全调用 `useAdvisorDrawer()?.openAndSubmit(...)`
 * 而不会引入 `next-intlayer` 或悬浮窗完整渲染栈。
 */

import { createContext, useContext } from "react";

import type { FloatingWindowMode } from "./advisor-geometry";

/** AI 顾问悬浮窗公开控制上下文。 */
export interface AdvisorDrawerContextValue {
  enabled: boolean;
  visible: boolean;
  configured: boolean;
  isOpen: boolean;
  mode: FloatingWindowMode;
  open: () => void;
  close: () => void;
  toggle: () => void;
  setMode: (mode: FloatingWindowMode) => void;
  openAndSubmit: (text: string) => void;
}

export const AdvisorDrawerContext =
  createContext<AdvisorDrawerContextValue | null>(null);

/** 读取 AI 顾问悬浮窗状态与动作（未在 Provider 内时返回 null）。 */
export function useAdvisorDrawer(): AdvisorDrawerContextValue | null {
  return useContext(AdvisorDrawerContext);
}
