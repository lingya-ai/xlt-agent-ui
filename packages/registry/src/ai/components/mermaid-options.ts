"use client";

import {useEffect, useMemo, useState} from "react";
import {
  buildMermaidRenderConfig,
  type MermaidRenderConfig,
} from "../../file-preview/utils/mermaid-config";

type DocumentTheme = "dark" | "light";

/** Streamdown 的 mermaid 选项形状。 */
interface MermaidStreamdownOptions {
  config: MermaidRenderConfig;
}

/** 读取 html 上的主题标记（next-themes 使用 class 策略）。 */
function readDocumentTheme(): DocumentTheme {
  if (typeof document === "undefined") return "light";
  const root = document.documentElement;
  if (root.classList.contains("dark")) return "dark";
  if (root.dataset.theme === "dark") return "dark";
  return "light";
}

/**
 * 跟随应用主题。
 *
 * 宿主（Portal / Studio）都用 next-themes 的 `attribute="class"`，这里直接观察
 * `html` 的 class / data-theme 变化，避免 `@workspace/ai` 依赖具体主题实现。
 */
export function useDocumentTheme(): DocumentTheme {
  const [theme, setTheme] = useState<DocumentTheme>(readDocumentTheme);

  useEffect(() => {
    const root = document.documentElement;
    const update = () => setTheme(readDocumentTheme());
    update();

    const observer = new MutationObserver(update);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });

    return () => observer.disconnect();
  }, []);

  return theme;
}

/**
 * 关掉 mermaid 图内的滚轮缩放，只保留左下角的放大/缩小/重置按钮。
 *
 * streamdown 的图表容器用原生 `addEventListener("wheel", …, {passive:false})`
 * 把滚轮当缩放（`preventDefault` + 改 scale），在聊天里滚动经过图表就被缩放。
 * 上游没有提供开关，这里在 document 捕获阶段拦截：只 `stopPropagation`，
 * 不 `preventDefault`，所以页面照常滚动。
 * 通过 `document.documentElement.dataset.xltMermaidWheelGuard` 与 `@workspace/file-preview`
 * 跨包共享单次幂等注册标记。
 */
export function useMermaidWheelGuard(): void {
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (root.dataset.xltMermaidWheelGuard === "1") return;
    root.dataset.xltMermaidWheelGuard = "1";

    document.addEventListener(
      "wheel",
      (event) => {
        const target = event.target;
        if (
          target instanceof Element &&
          target.closest('[data-streamdown="mermaid-block"]')
        ) {
          event.stopPropagation();
        }
      },
      {capture: true, passive: true},
    );
  }, []);
}

/**
 * mermaid 选项 + 主题。
 *
 * 返回值里的 `theme` 需要作为 `<Streamdown key>`：streamdown 会按 hast 节点缓存
 * 已渲染的图表，仅换 config 不会重新出图，切换主题时必须重挂载才能生效。
 */
export function useMermaidOptions(): {
  theme: DocumentTheme;
  options: MermaidStreamdownOptions;
} {
  const theme = useDocumentTheme();
  useMermaidWheelGuard();

  const options = useMemo<MermaidStreamdownOptions>(
    () => ({config: buildMermaidRenderConfig(theme === "dark")}),
    [theme],
  );

  return {theme, options};
}
