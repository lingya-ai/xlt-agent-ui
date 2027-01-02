/**
 * Mermaid 渲染配置（单一 Excalidraw 风格手绘主题）、SVG viewBox 解析与可读尺度计算。
 *
 * 设计不变量：
 * 1. 全站统一采用 Excalidraw 风格手绘渲染：Mermaid 负责精确几何排版与 CJK 像素测宽，
 *    随后由 `mermaid-excalidraw.ts` 使用 Excalidraw 同源 `roughjs` 参数重绘全部图元
 *    （自适应圆角矩形/菱形 + `roughness: 1.55` / `bowing: 1.4` / `preserveVertices: false` 双线重叠）；
 * 2. 全部色彩使用静态 6 位 `#RRGGBB`（Excalidraw Open Color 柔和粉彩排线 + 高对比墨水描边），
 *    零 `color-mix()` / `oklch()` / `:has()`，严格兼容政企奇安信 Chromium 102；
 * 3. 不向 `mermaid.initialize()` 注入顶层 `layout` 字段，确保 `mindmap` 保留 `cose-bilkent` 布局；
 * 4. 中文图表最小可读缩放下限为 `MERMAID_READABLE_MIN_SCALE = 0.80`（14px 基准对应 >= 11.2px）。
 */

export interface MermaidSvgDimensions {
  width: number;
  height: number;
}

export interface MermaidDisplayGeometry {
  /** 图表原始宽度在最小可读比例下是否仍超过当前容器宽度 */
  isWideDiagram: boolean;
  /** 最终写入 SVG 的目标像素宽度 */
  renderWidth: number;
  /** 最终写入 SVG 的目标像素高度 */
  renderHeight: number;
  /** 渲染结果是否需要横向滚动（左对齐而非居中裁切） */
  overflowsX: boolean;
  /** 渲染结果是否超过内联纵向最大高度而需要纵向滚动 */
  overflowsY: boolean;
  /** 相对原始 viewBox 宽度的等效缩放比 */
  effectiveScale: number;
}

export interface ExcalidrawPalette {
  canvasBg: string;
  inkText: string;
  nodeFill: string;
  nodeStroke: string;
  decisionFill: string;
  decisionStroke: string;
  tertiaryFill: string;
  tertiaryStroke: string;
  clusterFill: string;
  clusterStroke: string;
  connectorStroke: string;
  arrowheadColor: string;
  edgeLabelBg: string;
  edgeLabelBorder: string;
  edgeLabelText: string;
  noteBg: string;
  noteBorder: string;
  noteText: string;
}

export interface MermaidRenderConfig {
  startOnLoad: false;
  securityLevel: "strict";
  suppressErrorRendering: true;
  theme: "base";
  look: "classic";
  handDrawnSeed: number;
  fontFamily: string;
  themeCSS: string;
  themeVariables: Record<string, string | boolean>;
  flowchart: {
    defaultRenderer: "dagre-wrapper";
    curve: "basis";
    useMaxWidth: true;
    htmlLabels: true;
    nodeSpacing: number;
    rankSpacing: number;
    padding: number;
    diagramPadding: number;
  };
  state: {
    defaultRenderer: "dagre-wrapper";
  };
  class: {
    defaultRenderer: "dagre-wrapper";
  };
  sequence: {
    useMaxWidth: true;
    diagramMarginX: number;
    diagramMarginY: number;
    actorMargin: number;
    messageMargin: number;
  };
}

/** 最小可读缩放下限（14px * 0.80 ≈ 11.2px，保证汉字清晰可辨）。 */
export const MERMAID_READABLE_MIN_SCALE = 0.8;

/** 超宽图在「可读尺寸」模式下的默认缩放比（14px * 0.88 ≈ 12.3px）。 */
export const MERMAID_READABLE_OVERFLOW_SCALE = 0.88;

/** 内联图表视口纵向最大高度（px），超出时启用纵向滚动并可点全屏精读。 */
export const MERMAID_INLINE_MAX_HEIGHT = 520;

/** 固定手绘随机种子，防止缩放或切换亮暗主题重绘时 roughjs 笔触随机跳动。 */
export const MERMAID_HAND_DRAWN_SEED = 42;

const EXCALIDRAW_FONT_STACK =
  '"Virgil", "Excalifont", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, -apple-system, sans-serif';

/**
 * Excalidraw 风格亮/暗双模 Open Color 柔和粉彩 + 清晰手绘墨线色板（全部 6 位静态 HEX）。
 * - 亮色：白板纸底 + Open Color 柔蓝矩形排线 + 暖黄决策菱形 + 深炭墨线；
 * - 暗色：Excalidraw 深炭白板底 + 低饱和宝石蓝/暖琥珀排线 + 浅粉笔描边与高对比文字。
 */
export function buildExcalidrawPalette(isDark: boolean): ExcalidrawPalette {
  if (isDark) {
    return {
      canvasBg: "#121418",
      inkText: "#F1F3F5",
      nodeFill: "#1C354D",
      nodeStroke: "#74C0FC",
      decisionFill: "#422E14",
      decisionStroke: "#FFD43B",
      tertiaryFill: "#1B3A2F",
      tertiaryStroke: "#63E6BE",
      clusterFill: "#1C1F26",
      clusterStroke: "#6C757D",
      connectorStroke: "#CED4DA",
      arrowheadColor: "#DEE2E6",
      edgeLabelBg: "#1B1E24",
      edgeLabelBorder: "#495057",
      edgeLabelText: "#E9ECEF",
      noteBg: "#3B3117",
      noteBorder: "#FCC419",
      noteText: "#FFF3BF",
    };
  }

  return {
    canvasBg: "#FFFFFF",
    inkText: "#1E1E1E",
    nodeFill: "#DBEAFE",
    nodeStroke: "#1971C2",
    decisionFill: "#FEF3C7",
    decisionStroke: "#D97706",
    tertiaryFill: "#D3F9D8",
    tertiaryStroke: "#2F9E44",
    clusterFill: "#EDE9FE",
    clusterStroke: "#7950F2",
    connectorStroke: "#343A40",
    arrowheadColor: "#1E1E1E",
    edgeLabelBg: "#FFFFFF",
    edgeLabelBorder: "#ADB5BD",
    edgeLabelText: "#1E1E1E",
    noteBg: "#FFF9DB",
    noteBorder: "#F08C00",
    noteText: "#5C3D00",
  };
}

/**
 * 构建 Excalidraw 配套 `themeCSS`：
 * - 节点与连线几何由 `mermaid-excalidraw.ts` 通过 `roughjs` 输出圆角与双线重叠 `<path>`；
 * - 此处负责箭头颜色、非空纸签边标签（零 `:has()`、无字箭头零鬼影）及字体排版。
 */
function buildExcalidrawThemeCss(palette: ExcalidrawPalette): string {
  return `
g.cluster-label span,
g.cluster-label text {
  font-weight: 600;
  font-size: 13px;
}
.arrowheadPath {
  fill: ${palette.arrowheadColor};
  stroke: ${palette.arrowheadColor};
}
g.edgeLabel,
.edgeLabel p,
.edgeLabel .labelBkg {
  background-color: transparent !important;
}
.edgeLabel span.edgeLabel:not(:empty) {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 6px;
  background-color: ${palette.edgeLabelBg} !important;
  border: 1.25px solid ${palette.edgeLabelBorder};
  color: ${palette.edgeLabelText};
  font-size: 12.5px;
  line-height: 1.45;
  font-weight: 500;
}
.edgeLabel rect,
.relationshipLabelBox {
  rx: 6px;
  ry: 6px;
  fill: ${palette.edgeLabelBg};
  opacity: 0.96;
}
.nodeLabel,
.label {
  font-weight: 500;
  letter-spacing: 0.01em;
}
path[data-excalidraw-marker-carrier="true"],
line[data-excalidraw-marker-carrier="true"] {
  stroke: transparent !important;
  fill: none !important;
}
`.trim();
}

/**
 * 构建全站统一的 Excalidraw 风格 Mermaid 配置（纯 6 位静态 HEX）。
 * Mermaid 自身采用 `look: "classic"` 输出精确几何原语，随后由 `sketchifyMermaidSvgToExcalidraw`
 * 统一重绘为带圆角与双线重叠的 Excalidraw 手绘路径。
 */
export function buildMermaidRenderConfig(isDark: boolean): MermaidRenderConfig {
  const palette = buildExcalidrawPalette(isDark);
  const themeVariables: Record<string, string | boolean> = {
    darkMode: isDark,
    background: palette.canvasBg,
    fontFamily: EXCALIDRAW_FONT_STACK,
    fontSize: "14px",
    primaryColor: palette.nodeFill,
    primaryTextColor: palette.inkText,
    primaryBorderColor: palette.nodeStroke,
    secondaryColor: palette.decisionFill,
    secondaryTextColor: palette.inkText,
    secondaryBorderColor: palette.decisionStroke,
    tertiaryColor: palette.tertiaryFill,
    tertiaryTextColor: palette.inkText,
    tertiaryBorderColor: palette.tertiaryStroke,
    lineColor: palette.connectorStroke,
    arrowheadColor: palette.arrowheadColor,
    textColor: palette.inkText,
    mainBkg: palette.nodeFill,
    nodeBorder: palette.nodeStroke,
    clusterBkg: palette.clusterFill,
    clusterBorder: palette.clusterStroke,
    edgeLabelBackground: palette.edgeLabelBg,
    actorBkg: palette.nodeFill,
    actorBorder: palette.nodeStroke,
    actorTextColor: palette.inkText,
    signalColor: palette.connectorStroke,
    signalTextColor: palette.inkText,
    labelBoxBkgColor: palette.edgeLabelBg,
    labelTextColor: palette.inkText,
    noteBkgColor: palette.noteBg,
    noteBorderColor: palette.noteBorder,
    noteTextColor: palette.noteText,
  };

  return {
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: "base",
    look: "classic",
    handDrawnSeed: MERMAID_HAND_DRAWN_SEED,
    fontFamily: EXCALIDRAW_FONT_STACK,
    themeCSS: buildExcalidrawThemeCss(palette),
    themeVariables,
    flowchart: {
      defaultRenderer: "dagre-wrapper",
      curve: "basis",
      useMaxWidth: true,
      htmlLabels: true,
      nodeSpacing: 44,
      rankSpacing: 52,
      padding: 16,
      diagramPadding: 16,
    },
    state: {
      defaultRenderer: "dagre-wrapper",
    },
    class: {
      defaultRenderer: "dagre-wrapper",
    },
    sequence: {
      useMaxWidth: true,
      diagramMarginX: 24,
      diagramMarginY: 16,
      actorMargin: 44,
      messageMargin: 34,
    },
  };
}

const FRONTMATTER_BLOCK_PATTERN = /^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/;
const INIT_DIRECTIVE_PATTERN = /%%\{\s*(?:init|initialize)\s*:([\s\S]*?)\}%%/gi;

function stripKeyFromInitDirective(directiveBody: string, key: "look" | "layout"): string {
  const propPattern = new RegExp(
    `(?:,\\s*)?["']?${key}["']?\\s*:\\s*(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)\\s*,?`,
    "gi",
  );
  return directiveBody
    .replace(propPattern, (matched) => (matched.startsWith(",") && matched.endsWith(",") ? "," : ""))
    .replace(/\{\s*,/g, "{")
    .replace(/,\s*\}/g, "}");
}

/**
 * 清理源码副本中覆盖全局默认手绘风格或引用未注册外部布局（如 `layout: elk`）的指令，
 * 保证所有图表统一呈现 Excalidraw 手绘风格且不会因外部布局声明报错；原始复制文本保持不变。
 */
export function normalizeMermaidSourceForHandDrawn(source: string): string {
  let next = source;

  const frontmatterMatch = FRONTMATTER_BLOCK_PATTERN.exec(next);
  if (frontmatterMatch?.[1]) {
    const yamlLines = frontmatterMatch[1]
      .split(/\r?\n/)
      .filter((line) => !/^\s*(?:look|layout)\s*:/i.test(line));

    const cleanedLines: string[] = [];
    for (let i = 0; i < yamlLines.length; i += 1) {
      const line = yamlLines[i] ?? "";
      if (/^\s*config\s*:\s*$/.test(line)) {
        const nextLine = yamlLines[i + 1];
        if (!nextLine || !/^\s{2,}\S/.test(nextLine)) {
          continue;
        }
      }
      cleanedLines.push(line);
    }

    const remainingYaml = cleanedLines.filter((line) => line.trim().length > 0).join("\n");
    const rest = next.slice(frontmatterMatch[0].length);
    next = remainingYaml ? `---\n${remainingYaml}\n---\n${rest}` : rest;
  }

  next = next.replace(INIT_DIRECTIVE_PATTERN, (fullMatch, body: string) => {
    const updated = stripKeyFromInitDirective(
      stripKeyFromInitDirective(body, "look"),
      "layout",
    );
    if (updated === body) return fullMatch;
    return `%%{init:${updated}}%%`;
  });

  return next;
}

/** 从 Mermaid 生成的 SVG 字符串中解析固有 `viewBox` 宽高，缺省时回退到数值 `width`/`height`。 */
export function parseSvgViewBox(svgMarkup: string): MermaidSvgDimensions | null {
  const openTagMatch = /<svg\b[^>]*>/i.exec(svgMarkup);
  if (!openTagMatch) return null;
  const openTag = openTagMatch[0];

  const viewBoxMatch = /\bviewBox\s*=\s*["']([^"']+)["']/i.exec(openTag);
  if (viewBoxMatch?.[1]) {
    const parts = viewBoxMatch[1]
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const width = parts[2];
    const height = parts[3];
    if (
      parts.length === 4 &&
      width !== undefined &&
      height !== undefined &&
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      width > 0 &&
      height > 0
    ) {
      return { width, height };
    }
  }

  const widthMatch = /\bwidth\s*=\s*["'](\d+(?:\.\d+)?)(?:px)?["']/i.exec(openTag);
  const heightMatch = /\bheight\s*=\s*["'](\d+(?:\.\d+)?)(?:px)?["']/i.exec(openTag);
  if (widthMatch?.[1] && heightMatch?.[1]) {
    const width = Number(widthMatch[1]);
    const height = Number(heightMatch[1]);
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return { width, height };
    }
  }

  return null;
}

/**
 * 计算图表最终渲染尺寸：
 * - 常规图（`vbWidth * 0.80 <= containerWidth`）按原生或满宽居中显示，绝不虚胖放大；
 * - 超宽图（`vbWidth * 0.80 > containerWidth`）固定维持 `0.88x` 清晰字号并左对齐横向滚动。
 */
export function computeMermaidDisplayGeometry({
  viewBoxWidth,
  viewBoxHeight,
  containerWidth,
  zoom,
}: {
  viewBoxWidth: number;
  viewBoxHeight: number;
  containerWidth: number;
  zoom: number;
}): MermaidDisplayGeometry {
  const safeContainer = Math.max(240, containerWidth);
  const safeVbWidth = Math.max(1, viewBoxWidth);
  const safeVbHeight = Math.max(1, viewBoxHeight);
  const safeZoom = Math.min(2.5, Math.max(0.5, zoom));

  const isWideDiagram = safeVbWidth * MERMAID_READABLE_MIN_SCALE > safeContainer;

  const baseWidth = isWideDiagram
    ? Math.round(safeVbWidth * MERMAID_READABLE_OVERFLOW_SCALE)
    : Math.min(safeVbWidth, safeContainer);

  const renderWidth = Math.max(120, Math.round(baseWidth * safeZoom));
  const renderHeight = Math.max(
    48,
    Math.round((renderWidth * safeVbHeight) / safeVbWidth),
  );

  return {
    isWideDiagram,
    renderWidth,
    renderHeight,
    overflowsX: renderWidth > safeContainer + 2,
    overflowsY: renderHeight > MERMAID_INLINE_MAX_HEIGHT - 32,
    effectiveScale: renderWidth / safeVbWidth,
  };
}

/**
 * 改写根 `<svg>` 标签的几何 `width`/`height` 与内联 `style`，
 * 彻底消除 Flex 收缩项对 `width="100%"` 导致的 `300px` 坍缩与 `max-width` 截断，
 * 同时用于导出独立 `.svg` 文件时写入固有像素宽高。
 */
export function applyExplicitSvgDimensions(
  svgMarkup: string,
  width: number,
  height: number,
): string {
  return svgMarkup.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let cleaned = attrs
      .replace(/\s+\bwidth\s*=\s*["'][^"']*["']/gi, "")
      .replace(/\s+\bheight\s*=\s*["'][^"']*["']/gi, "");

    const styleMatch = /\s+\bstyle\s*=\s*["']([^"']*)["']/i.exec(cleaned);
    if (styleMatch) {
      const nextStyle = (styleMatch[1] ?? "")
        .replace(/(?:^|;)\s*max-width\s*:[^;]*/gi, "")
        .replace(/^;\s*/, "")
        .trim();
      cleaned = cleaned.replace(
        styleMatch[0],
        nextStyle
          ? ` style="${nextStyle}; display: block; max-width: none;"`
          : ' style="display: block; max-width: none;"',
      );
    } else {
      cleaned += ' style="display: block; max-width: none;"';
    }

    return `<svg${cleaned} width="${width}" height="${height}">`;
  });
}
