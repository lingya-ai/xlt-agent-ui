/**
 * Excalidraw 风格 SVG 素描转换器（基于与 Excalidraw 同源的 `roughjs`）。
 *
 * 设计要点（参考 Excalidraw `Shape.ts`）：
 * 1. 所有长方形、正方形、子图容器、时序参与者与便签框均采用自适应二次贝塞尔圆角
 *    （`r = min(maxRadius, min(w, h) * 0.25)`）绘制；
 * 2. 启用 `roughness: 1.55`、`bowing: 1.4`、`disableMultiStroke: false`、`preserveVertices: false`，
 *    让边框、圆角转角与连线产生真实可见的双笔触错位重叠手绘质感；
 * 3. 决策菱形同样采用圆角顶点 + 暖黄粉彩斜线排线（`hachureAngle: -41`）；
 * 4. 连线保留原不可见几何路径承载 `marker-end`/`marker-start` 箭头，确保箭头贴合节点且角度精准，
 *    同时叠加 Excalidraw 双遍重叠手绘曲线；
 * 5. 纯静态 SVG `<path>` 输出，100% 兼容奇安信 Chromium 102，且「下载 SVG」天然自包含。
 */

import rough from "roughjs";
import type { Drawable, Options } from "roughjs/bin/core";
import {
  MERMAID_HAND_DRAWN_SEED,
  buildExcalidrawPalette,
  type ExcalidrawPalette,
} from "./mermaid-config";

const SVG_NS = "http://www.w3.org/2000/svg";

const roughGenerator = rough.generator();

function numAttr(el: Element, name: string, fallback = 0): number {
  const raw = el.getAttribute(name);
  if (raw === null) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readInlineStyleProp(el: Element, prop: string): string | undefined {
  const style = el.getAttribute("style");
  if (!style) return undefined;
  const pattern = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, "i");
  const match = pattern.exec(style);
  const value = match?.[1]?.trim();
  if (!value || value === "none" || value === "transparent") return undefined;
  return value;
}

/**
 * 参考 Excalidraw `Shape.ts`（`roundness: type 3` 自适应圆角），
 * 使用二次贝塞尔 `Q` 指令构造圆角矩形路径，在 `roughjs` 下呈现自然的双笔触圆角重叠效果。
 */
export function buildExcalidrawRoundedRectPath(
  x: number,
  y: number,
  width: number,
  height: number,
  maxRadius = 14,
): string {
  const r = Math.max(0, Math.min(maxRadius, Math.min(width, height) * 0.25));
  const f = (n: number) => Number(n.toFixed(2));
  if (r < 1) {
    return `M ${f(x)} ${f(y)} L ${f(x + width)} ${f(y)} L ${f(x + width)} ${f(y + height)} L ${f(x)} ${f(y + height)} Z`;
  }
  return [
    `M ${f(x + r)} ${f(y)}`,
    `L ${f(x + width - r)} ${f(y)}`,
    `Q ${f(x + width)} ${f(y)}, ${f(x + width)} ${f(y + r)}`,
    `L ${f(x + width)} ${f(y + height - r)}`,
    `Q ${f(x + width)} ${f(y + height)}, ${f(x + width - r)} ${f(y + height)}`,
    `L ${f(x + r)} ${f(y + height)}`,
    `Q ${f(x)} ${f(y + height)}, ${f(x)} ${f(y + height - r)}`,
    `L ${f(x)} ${f(y + r)}`,
    `Q ${f(x)} ${f(y)}, ${f(x + r)} ${f(y)}`,
  ].join(" ");
}

/**
 * 构造 Excalidraw 风格的圆角多边形路径（用于决策菱形等顶点平滑过渡）。
 */
export function buildExcalidrawRoundedPolygonPath(
  points: ReadonlyArray<readonly [number, number]>,
  cornerRatio = 0.14,
): string {
  if (points.length < 3) return "";
  const f = (n: number) => Number(n.toFixed(2));
  const segments: string[] = [];

  for (let i = 0; i < points.length; i += 1) {
    const prev = points[(i - 1 + points.length) % points.length]!;
    const curr = points[i]!;
    const next = points[(i + 1) % points.length]!;

    const inX = curr[0] + (prev[0] - curr[0]) * cornerRatio;
    const inY = curr[1] + (prev[1] - curr[1]) * cornerRatio;
    const outX = curr[0] + (next[0] - curr[0]) * cornerRatio;
    const outY = curr[1] + (next[1] - curr[1]) * cornerRatio;

    if (i === 0) {
      segments.push(`M ${f(inX)} ${f(inY)}`);
    } else {
      segments.push(`L ${f(inX)} ${f(inY)}`);
    }
    segments.push(`Q ${f(curr[0])} ${f(curr[1])}, ${f(outX)} ${f(outY)}`);
  }

  // 闭合回首点入口，配合 preserveVertices: false 形成自然手绘收笔重叠
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const closeX = first[0] + (last[0] - first[0]) * cornerRatio;
  const closeY = first[1] + (last[1] - first[1]) * cornerRatio;
  segments.push(`L ${f(closeX)} ${f(closeY)}`);

  return segments.join(" ");
}

function parsePolygonPoints(raw: string): Array<[number, number]> {
  const nums = raw
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pairs.push([nums[i]!, nums[i + 1]!]);
  }
  return pairs;
}

function createRoughGroup(
  doc: Document,
  drawable: Drawable,
  options: {
    tag: string;
    fillOpacity: number;
    strokeOpacity?: number;
    strokeDasharray?: string;
    transform?: string | null;
  },
): SVGGElement {
  const group = doc.createElementNS(SVG_NS, "g");
  group.setAttribute("data-excalidraw", options.tag);
  if (options.transform) {
    group.setAttribute("transform", options.transform);
  }

  const paths = roughGenerator.toPaths(drawable);
  paths.forEach((info, index) => {
    const pathEl = doc.createElementNS(SVG_NS, "path");
    const fillVal = info.fill && info.fill !== "none" ? info.fill : "none";
    const strokeVal = info.stroke && info.stroke !== "none" ? info.stroke : "none";
    const strokeWidthVal = String(info.strokeWidth ?? 1.8);

    pathEl.setAttribute("d", info.d);
    pathEl.setAttribute("fill", fillVal);
    pathEl.setAttribute("stroke", strokeVal);
    pathEl.setAttribute("stroke-width", strokeWidthVal);
    pathEl.setAttribute("stroke-linecap", "round");
    pathEl.setAttribute("stroke-linejoin", "round");

    // 同步写入内联 style，防止 Mermaid 内置 `.node path { stroke: nodeBorder }` 样式表覆盖粉彩排线与菱形配色
    const styleParts = [
      `fill: ${fillVal}`,
      `stroke: ${strokeVal}`,
      `stroke-width: ${strokeWidthVal}px`,
      "stroke-linecap: round",
      "stroke-linejoin: round",
    ];

    // 多个 path 时首条为 hachure 排线填充，末条为双遍重叠手绘轮廓线
    const isHachureFill = paths.length > 1 && index === 0;
    if (isHachureFill) {
      pathEl.setAttribute("opacity", String(options.fillOpacity));
      styleParts.push(`opacity: ${options.fillOpacity}`);
    } else {
      if (options.strokeOpacity !== undefined) {
        pathEl.setAttribute("opacity", String(options.strokeOpacity));
        styleParts.push(`opacity: ${options.strokeOpacity}`);
      }
      if (options.strokeDasharray) {
        pathEl.setAttribute("stroke-dasharray", options.strokeDasharray);
        styleParts.push(`stroke-dasharray: ${options.strokeDasharray}`);
      }
    }
    pathEl.setAttribute("style", styleParts.join("; "));
    group.appendChild(pathEl);
  });

  return group;
}

function baseNodeRoughOptions(
  fill: string,
  stroke: string,
  isDark: boolean,
  seed: number,
  extra?: Partial<Options>,
): Options {
  return {
    roughness: 1.55,
    bowing: 1.4,
    stroke,
    strokeWidth: 1.8,
    fill,
    fillStyle: "hachure",
    hachureAngle: -41,
    hachureGap: isDark ? 8.5 : 9,
    fillWeight: isDark ? 1.5 : 1.25,
    disableMultiStroke: false,
    disableMultiStrokeFill: true,
    preserveVertices: false,
    seed,
    ...extra,
  };
}

function resolveRectColors(
  rect: Element,
  palette: ExcalidrawPalette,
  kind: "node" | "cluster" | "actor" | "note",
): { fill: string; stroke: string } {
  const inlineFill = readInlineStyleProp(rect, "fill");
  const inlineStroke = readInlineStyleProp(rect, "stroke");

  if (kind === "cluster") {
    return {
      fill: inlineFill ?? palette.clusterFill,
      stroke: inlineStroke ?? palette.clusterStroke,
    };
  }
  if (kind === "note") {
    return {
      fill: inlineFill ?? palette.noteBg,
      stroke: inlineStroke ?? palette.noteBorder,
    };
  }
  return {
    fill: inlineFill ?? palette.nodeFill,
    stroke: inlineStroke ?? palette.nodeStroke,
  };
}

function detectStrokeDasharray(el: Element): string | undefined {
  const attr = el.getAttribute("stroke-dasharray")?.trim();
  if (attr && attr !== "none" && attr !== "0") return attr;
  const className = el.getAttribute("class") ?? "";
  if (className.includes("edge-pattern-dotted")) return "2 5";
  if (className.includes("edge-pattern-dashed") || className.includes("messageLine1")) {
    return "6 4";
  }
  return undefined;
}

/**
 * 将 Mermaid 输出的几何 SVG 重绘为 Excalidraw 风格手绘白板 SVG：
 * - 长方形 / 正方形 / 子图 / 参与者 / 便签 -> 自适应圆角 + 双线错位重叠；
 * - 决策菱形 -> 圆角菱形 + 暖黄粉彩斜线 + 双线重叠；
 * - 连线与箭头 -> 双遍重叠手绘曲线 + 精准几何箭头锚定。
 */
export function sketchifyMermaidSvgToExcalidraw(
  svgMarkup: string,
  isDark: boolean,
): string {
  if (typeof document === "undefined" || !svgMarkup.includes("<svg")) {
    return svgMarkup;
  }

  const host = document.createElement("div");
  host.innerHTML = svgMarkup;
  const svg = host.querySelector("svg");
  if (!svg) return svgMarkup;

  const palette = buildExcalidrawPalette(isDark);
  const fillOpacity = isDark ? 0.72 : 0.6;
  const clusterFillOpacity = isDark ? 0.42 : 0.38;
  let seedCounter = MERMAID_HAND_DRAWN_SEED;
  const nextSeed = () => {
    seedCounter += 7;
    return seedCounter;
  };

  // 1. 重绘所有矩形 / 正方形 / 子图 / 时序图参与者与便签框为 Excalidraw 圆角手绘框
  const rects = Array.from(svg.querySelectorAll("rect"));
  for (const rect of rects) {
    if (rect.closest("defs, marker, clipPath, mask, .edgeLabel")) continue;
    const classes = (rect.getAttribute("class") ?? "").split(/\s+/);
    if (classes.includes("text")) continue;

    const isCluster = rect.parentElement?.classList.contains("cluster") ?? false;
    const isActor = classes.includes("actor");
    const isNote = classes.includes("note");
    const isNodeBox =
      (classes.includes("basic") && classes.includes("label-container")) ||
      classes.includes("entityBox") ||
      (classes.includes("basic") && Boolean(rect.closest(".statediagram-state, .node"))) ||
      Boolean(rect.parentElement?.classList.contains("classGroup"));

    if (!isCluster && !isActor && !isNote && !isNodeBox) continue;

    const w = numAttr(rect, "width");
    const h = numAttr(rect, "height");
    if (w <= 4 || h <= 4) continue;
    const x = numAttr(rect, "x");
    const y = numAttr(rect, "y");

    const kind = isCluster ? "cluster" : isNote ? "note" : isActor ? "actor" : "node";
    const { fill, stroke } = resolveRectColors(rect, palette, kind);
    const maxRadius = isCluster ? 18 : isNote || isActor ? 10 : 14;
    const pathD = buildExcalidrawRoundedRectPath(x, y, w, h, maxRadius);

    const drawable = roughGenerator.path(
      pathD,
      baseNodeRoughOptions(fill, stroke, isDark, nextSeed(), {
        roughness: isCluster ? 1.35 : 1.55,
        bowing: isCluster ? 1.2 : 1.4,
        strokeWidth: isCluster ? 1.55 : 1.8,
        hachureGap: isCluster ? 10 : isDark ? 6.5 : 7.5,
      }),
    );

    const roughGroup = createRoughGroup(document, drawable, {
      tag: kind,
      fillOpacity: isCluster ? clusterFillOpacity : fillOpacity,
      strokeDasharray: isCluster ? "7 4" : undefined,
      transform: rect.getAttribute("transform"),
    });
    rect.replaceWith(roughGroup);
  }

  // 2. 重绘决策菱形与多边形节点为圆角 Excalidraw 暖黄手绘菱形
  const polygons = Array.from(svg.querySelectorAll("g.node polygon"));
  for (const poly of polygons) {
    if (poly.closest("defs, marker")) continue;
    const pts = parsePolygonPoints(poly.getAttribute("points") ?? "");
    if (pts.length < 3) continue;

    const inlineFill = readInlineStyleProp(poly, "fill");
    const inlineStroke = readInlineStyleProp(poly, "stroke");
    const pathD = buildExcalidrawRoundedPolygonPath(pts, 0.13);
    if (!pathD) continue;

    const drawable = roughGenerator.path(
      pathD,
      baseNodeRoughOptions(
        inlineFill ?? palette.decisionFill,
        inlineStroke ?? palette.decisionStroke,
        isDark,
        nextSeed(),
      ),
    );
    const roughGroup = createRoughGroup(document, drawable, {
      tag: "diamond",
      fillOpacity,
      transform: poly.getAttribute("transform"),
    });
    poly.replaceWith(roughGroup);
  }

  // 3. 重绘圆形 / 椭圆节点
  const circles = Array.from(svg.querySelectorAll("g.node circle.basic.label-container"));
  for (const circle of circles) {
    const r = numAttr(circle, "r");
    if (r <= 2) continue;
    const cx = numAttr(circle, "cx");
    const cy = numAttr(circle, "cy");
    const inlineFill = readInlineStyleProp(circle, "fill");
    const inlineStroke = readInlineStyleProp(circle, "stroke");
    const drawable = roughGenerator.circle(
      cx,
      cy,
      r * 2,
      baseNodeRoughOptions(
        inlineFill ?? palette.tertiaryFill,
        inlineStroke ?? palette.tertiaryStroke,
        isDark,
        nextSeed(),
      ),
    );
    const roughGroup = createRoughGroup(document, drawable, {
      tag: "circle",
      fillOpacity,
      transform: circle.getAttribute("transform"),
    });
    circle.replaceWith(roughGroup);
  }

  // 4. 重绘连线为 Excalidraw 双遍重叠手绘曲线，同时保留原不可见路径锚定精准箭头
  const edgeEls = Array.from(
    svg.querySelectorAll(
      "path.flowchart-link, path.transition, path.relationshipLine, line.messageLine0, line.messageLine1",
    ),
  );
  for (const edge of edgeEls) {
    if (edge.closest("defs, marker")) continue;
    const d =
      edge.tagName.toLowerCase() === "line"
        ? `M ${numAttr(edge, "x1")} ${numAttr(edge, "y1")} L ${numAttr(edge, "x2")} ${numAttr(edge, "y2")}`
        : (edge.getAttribute("d") ?? "").trim();
    if (!d) continue;

    const inlineStroke = readInlineStyleProp(edge, "stroke");
    const dash = detectStrokeDasharray(edge);
    const drawable = roughGenerator.path(d, {
      roughness: 1.35,
      bowing: 1.2,
      stroke: inlineStroke ?? palette.connectorStroke,
      strokeWidth: 1.65,
      fill: "none",
      disableMultiStroke: false,
      preserveVertices: false,
      seed: nextSeed(),
    });

    const roughEdge = createRoughGroup(document, drawable, {
      tag: "edge",
      fillOpacity: 1,
      strokeDasharray: dash,
      transform: edge.getAttribute("transform"),
    });

    // 原路径仅保留 marker-end / marker-start 精准箭头定位，线条本体置透明交由 roughEdge 双线绘制
    edge.setAttribute("data-excalidraw-marker-carrier", "true");
    edge.parentNode?.insertBefore(roughEdge, edge);
  }

  return host.innerHTML;
}
