/**
 * Mermaid 运行时引擎加载与串行渲染队列（单一 Excalidraw 风格手绘模式）。
 *
 * 将引擎动态加载集中在此模块内，同时为跨包 `@workspace/ai` Vitest 单测提供稳定可替换接缝。
 */

import {
  buildMermaidRenderConfig,
  normalizeMermaidSourceForHandDrawn,
  parseSvgViewBox,
  type MermaidRenderConfig,
  type MermaidSvgDimensions,
} from "./mermaid-config";
import { sketchifyMermaidSvgToExcalidraw } from "./mermaid-excalidraw";

export interface MermaidRenderRequest {
  id: string;
  source: string;
  isDark: boolean;
}

export interface MermaidRenderResult {
  rawSvg: string;
  dimensions: MermaidSvgDimensions;
}

export interface MermaidEngineAdapter {
  initialize: (config: MermaidRenderConfig) => void;
  render: (id: string, source: string) => Promise<{ svg: string }>;
}

export interface MermaidRuntimeLoaders {
  loadMermaid: () => Promise<MermaidEngineAdapter>;
}

const defaultLoaders: MermaidRuntimeLoaders = {
  loadMermaid: async () => {
    const mod = await import("mermaid");
    const mmd = mod.default;
    return {
      initialize(config) {
        mmd.initialize(config);
      },
      render(id, source) {
        return mmd.render(id, source);
      },
    };
  },
};

let activeLoaders: MermaidRuntimeLoaders = defaultLoaders;

/** 串行化 initialize + render，避免多图并发切换亮暗主题时污染 Mermaid 全局单例。 */
let renderQueue: Promise<unknown> = Promise.resolve();

/** 仅供单元测试注入/重置运行时加载器。 */
export function setMermaidRuntimeLoadersForTest(
  loaders: MermaidRuntimeLoaders | null,
): void {
  activeLoaders = loaders ?? defaultLoaders;
}

/** 串行执行单次 Excalidraw 手绘风格 Mermaid 渲染并解析固有尺寸。 */
export function renderMermaidDiagram(
  request: MermaidRenderRequest,
): Promise<MermaidRenderResult> {
  const job = renderQueue.then(async (): Promise<MermaidRenderResult> => {
    const engine = await activeLoaders.loadMermaid();
    const preparedSource = normalizeMermaidSourceForHandDrawn(request.source);
    const config = buildMermaidRenderConfig(request.isDark);

    engine.initialize(config);
    const { svg } = await engine.render(request.id, preparedSource);
    const sketchedSvg = sketchifyMermaidSvgToExcalidraw(svg, request.isDark);
    const dimensions = parseSvgViewBox(sketchedSvg) ?? { width: 640, height: 320 };

    return {
      rawSvg: sketchedSvg,
      dimensions,
    };
  });

  // 保持队列不断链，单次渲染失败不影响后续图表。
  renderQueue = job.catch(() => undefined);
  return job;
}
