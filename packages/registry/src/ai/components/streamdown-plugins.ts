"use client";

import {cjk} from "@streamdown/cjk";
import {useEffect, useMemo, useState} from "react";
import type {ComponentProps, ComponentType} from "react";
import type {Streamdown} from "streamdown";
import type {MermaidDiagramBlockProps} from "../../file-preview/components/markdown/mermaid-diagram-block";

/**
 * Streamdown 插件集合类型。
 *
 * 取自 Streamdown 自身的 props，避免在业务侧重复声明插件形状。
 */
export type StreamdownPluginSet = NonNullable<
  ComponentProps<typeof Streamdown>["plugins"]
>;

/** 一条消息真正需要的富文本能力。 */
export interface RichMarkdownFeatures {
  /** 代码块高亮（shiki） */
  code: boolean;
  /** 数学公式（katex） */
  math: boolean;
  /** 流程图（mermaid） */
  mermaid: boolean;
}

const NO_RICH_FEATURES: RichMarkdownFeatures = {
  code: false,
  math: false,
  mermaid: false,
};

/** 代码围栏起始行，用于识别 ``` / ~~~ 以及紧跟的语言标识。 */
const FENCE_PATTERN = /(?:```|~~~)[^\n]*/g;
/** 围栏语言标识为 mermaid 时按图表处理。 */
const MERMAID_FENCE_PATTERN = /\bmermaid\b/i;
/** 内联或块级公式。 */
const MATH_PATTERN = /\$\$[\s\S]+?\$\$|\$[^\s$][^$\n]*\$/;
/** mermaid 图表声明（即使没写 ```mermaid 也能识别）。 */
const MERMAID_PATTERN =
  /\b(?:flowchart|sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|journey|gitGraph|mindmap|timeline|quadrantChart|graph\s+(?:TD|TB|LR|RL|BT))\b/;

/**
 * 判定一条消息需要哪些富文本能力。
 *
 * shiki / katex / mermaid 三个依赖体量都很大，必须按需分别加载：
 * 只含普通代码块的消息不该把 mermaid 一起拖下来，反之亦然。
 *
 * 这个函数在流式输出时每 32ms 会对整段文本重跑一次，所以用单次 `exec` 扫描
 * 围栏并在两个标记都命中时提前退出，避免 `match()` 产生中间数组。
 */
export function detectRichMarkdown(children: unknown): RichMarkdownFeatures {
  if (typeof children !== "string" || children.length === 0) {
    return NO_RICH_FEATURES;
  }

  let code = false;
  let mermaid = false;

  FENCE_PATTERN.lastIndex = 0;
  let fence = FENCE_PATTERN.exec(children);
  while (fence !== null) {
    if (MERMAID_FENCE_PATTERN.test(fence[0])) {
      mermaid = true;
    } else {
      code = true;
    }
    if (code && mermaid) break;
    fence = FENCE_PATTERN.exec(children);
  }

  return {
    code,
    math: MATH_PATTERN.test(children),
    mermaid: mermaid || MERMAID_PATTERN.test(children),
  };
}

type RichPluginKey = keyof RichMarkdownFeatures;

let loadedMermaidRenderer: ComponentType<MermaidDiagramBlockProps> | null =
  null;

const pluginLoaders: Record<RichPluginKey, () => Promise<unknown>> = {
  code: () => import("@streamdown/code").then((module) => module.code),
  math: () => import("@streamdown/math").then((module) => module.math),
  mermaid: async () => {
    const [mermaidMod, rendererMod] = await Promise.all([
      import("@streamdown/mermaid"),
      import("./mermaid-diagram-renderer"),
    ]);
    loadedMermaidRenderer = rendererMod.LocalizedMermaidDiagramBlock;
    return mermaidMod.mermaid;
  },
};

/** 已解析的富文本插件，模块级缓存，保证同一文档每个插件只加载一次。 */
const loadedPlugins = new Map<RichPluginKey, unknown>();

function readLoaded(): Partial<Record<RichPluginKey, unknown>> {
  return Object.fromEntries(loadedPlugins) as Partial<
    Record<RichPluginKey, unknown>
  >;
}

/**
 * 渐进式插件集合。
 *
 * 首帧只挂 `cjk`（体积极小、影响中文排版，不能省），随后按消息实际需要补齐
 * `code`/`math`/`mermaid`。普通对话消息不会触发这三者中任何一个。
 *
 * @param features {@link detectRichMarkdown} 的判定结果
 */
export function useStreamdownPlugins(
  features: RichMarkdownFeatures,
): StreamdownPluginSet {
  const [loaded, setLoaded] = useState<Partial<Record<RichPluginKey, unknown>>>(
    readLoaded,
  );

  const {code, math, mermaid} = features;

  useEffect(() => {
    // 直接按三个布尔字段挑出待加载能力，避免把上游每次渲染新建的 features 对象放进依赖。
    const wanted: RichPluginKey[] = [];
    if (code) wanted.push("code");
    if (math) wanted.push("math");
    if (mermaid) wanted.push("mermaid");
    const needed = wanted.filter((key) => !loadedPlugins.has(key));
    if (needed.length === 0) {
      // 命中模块级缓存时同步补齐，避免下一次 render 仍只有 cjk。
      const cached = readLoaded();
      setLoaded((previous) =>
        Object.keys(cached).length === Object.keys(previous).length
          ? previous
          : {...previous, ...cached},
      );
      return;
    }

    let active = true;
    void Promise.all(
      needed.map(async (key) => {
        const plugin = await pluginLoaders[key]();
        loadedPlugins.set(key, plugin);
        return [key, plugin] as const;
      }),
    )
      .then((entries) => {
        if (active) setLoaded((previous) => ({...previous, ...Object.fromEntries(entries)}));
      })
      .catch(() => {
        // 插件加载失败时保持轻量渲染，不阻塞消息展示。
      });

    return () => {
      active = false;
    };
  }, [code, math, mermaid]);

  return useMemo(() => {
    const base: Record<string, unknown> = {cjk, ...loaded};
    if (loaded.mermaid && loadedMermaidRenderer) {
      base.renderers = [
        {
          language: "mermaid",
          component: loadedMermaidRenderer,
        },
      ];
    }
    return base as StreamdownPluginSet;
  }, [loaded]);
}
