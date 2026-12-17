import type {
  ImageEditIntentMode,
  NormalizedMaskBox,
} from "../../hooks/use-chat/schema";

/** 画布矩形选区操作（存储于原图逻辑像素坐标系）。 */
export interface CanvasRectOp {
  kind: "rect";
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 画布笔刷/橡皮擦操作（存储于原图逻辑像素坐标系）。 */
export interface CanvasStrokeOp {
  kind: "brush" | "eraser";
  points: Array<{ x: number; y: number }>;
  /** 原图逻辑坐标系下的笔刷直径（像素）。 */
  size: number;
}

/** 画布操作联合类型。 */
export type CanvasDrawOp = CanvasRectOp | CanvasStrokeOp;

/** 过滤误触矩形的最小归一化面积阈值。 */
export const MIN_NORMALIZED_BOX_AREA = 0.0001;

/** 二值蒙版离屏导出的长边像素上限。 */
export const MAX_MASK_EXPORT_EDGE = 4096;

/** 指令式选区外接框提取的离屏采样长边像素上限。 */
export const MAX_BOX_EXTRACTION_EDGE = 512;

/** 单次指令式选区提取保留的最大归一化外接框数量。 */
export const MAX_EXTRACTED_MASK_BOXES = 8;

/** 画布撤销/重做栈最大深度。 */
export const MAX_MASK_HISTORY_DEPTH = 20;

/** 保留 4 位小数。 */
export function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/** 判断操作历史是否为纯矩形（可走零文件上传的 `maskBoxes` 快路径）。 */
export function isPureRectHistory(ops: readonly CanvasDrawOp[]): boolean {
  return ops.length > 0 && ops.every((op) => op.kind === "rect");
}

/**
 * 将原图逻辑像素坐标系下的矩形选区归一化为 `[0, 1]` 矩形数组，并过滤极小误触框。
 */
export function extractNormalizedMaskBoxes(
  ops: readonly CanvasDrawOp[],
  naturalWidth: number,
  naturalHeight: number,
): NormalizedMaskBox[] {
  if (naturalWidth <= 0 || naturalHeight <= 0) return [];
  const boxes: NormalizedMaskBox[] = [];
  for (const op of ops) {
    if (op.kind !== "rect") continue;
    const x1 = Math.max(0, Math.min(naturalWidth, Math.min(op.x, op.x + op.width)));
    const y1 = Math.max(0, Math.min(naturalHeight, Math.min(op.y, op.y + op.height)));
    const x2 = Math.max(0, Math.min(naturalWidth, Math.max(op.x, op.x + op.width)));
    const y2 = Math.max(0, Math.min(naturalHeight, Math.max(op.y, op.y + op.height)));
    const nx = round4(x1 / naturalWidth);
    const ny = round4(y1 / naturalHeight);
    const nw = round4((x2 - x1) / naturalWidth);
    const nh = round4((y2 - y1) / naturalHeight);
    if (nw <= 0 || nh <= 0) continue;
    if (nw * nh < MIN_NORMALIZED_BOX_AREA) continue;
    const clampedW = Math.min(nw, round4(1 - nx));
    const clampedH = Math.min(nh, round4(1 - ny));
    if (clampedW <= 0 || clampedH <= 0) continue;
    boxes.push({
      x: nx,
      y: ny,
      width: clampedW,
      height: clampedH,
    });
  }
  return boxes;
}

/** 将归一化矩形列表还原为原图逻辑像素矩形操作（用于再次打开画布编辑已有选区）。 */
export function normalizedBoxesToRectOps(
  boxes: readonly NormalizedMaskBox[] | null | undefined,
  naturalWidth: number,
  naturalHeight: number,
): CanvasRectOp[] {
  if (!boxes || boxes.length === 0 || naturalWidth <= 0 || naturalHeight <= 0) {
    return [];
  }
  return boxes.map((box) => ({
    kind: "rect" as const,
    x: box.x * naturalWidth,
    y: box.y * naturalHeight,
    width: box.width * naturalWidth,
    height: box.height * naturalHeight,
  }));
}

/**
 * 计算离屏蒙版导出尺寸：长边超过 `maxEdge`（默认 4096）时等比缩放，否则保持原图尺寸。
 */
export function computeMaskExportDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxEdge = MAX_MASK_EXPORT_EDGE,
): { width: number; height: number } {
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    throw new Error("Invalid image dimensions for mask export");
  }
  const longest = Math.max(naturalWidth, naturalHeight);
  if (longest <= maxEdge) {
    return {
      width: Math.max(1, Math.round(naturalWidth)),
      height: Math.max(1, Math.round(naturalHeight)),
    };
  }
  const ratio = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(naturalWidth * ratio)),
    height: Math.max(1, Math.round(naturalHeight * ratio)),
  };
}

/**
 * 对临时掩码层的 RGBA 像素数据执行严格硬阈值二值化（`alpha >= 128` 判为选中）。
 *
 * - `REPAINT_SELECTED`：选中像素写 `(0, 0, 0, 0)`（待重绘），未选像素写 `(0, 0, 0, 255)`（锁定保留）；
 * - `LOCK_SELECTED`：选中像素写 `(0, 0, 0, 255)`（锁定保留），未选像素写 `(0, 0, 0, 0)`（待重绘）。
 */
export function binarizeMaskPixels(
  selectionRgba: Uint8ClampedArray,
  editMode: Extract<ImageEditIntentMode, "REPAINT_SELECTED" | "LOCK_SELECTED">,
): {
  rgba: Uint8ClampedArray<ArrayBuffer>;
  transparentCount: number;
  opaqueCount: number;
} {
  const out = new Uint8ClampedArray(new ArrayBuffer(selectionRgba.length));
  let transparentCount = 0;
  let opaqueCount = 0;

  for (let i = 0; i < selectionRgba.length; i += 4) {
    const selected = (selectionRgba[i + 3] ?? 0) >= 128;
    const isRepaint =
      editMode === "REPAINT_SELECTED" ? selected : !selected;
    out[i] = 0;
    out[i + 1] = 0;
    out[i + 2] = 0;
    if (isRepaint) {
      out[i + 3] = 0;
      transparentCount += 1;
    } else {
      out[i + 3] = 255;
      opaqueCount += 1;
    }
  }

  return { rgba: out, transparentCount, opaqueCount };
}

/** 在指定 2D 上下文中重放全部选区操作（`source-over` 绘制选中区域，`destination-out` 擦除）。 */
export function replaySelectionOps(
  ctx: CanvasRenderingContext2D,
  ops: readonly CanvasDrawOp[],
  scaleX = 1,
  scaleY = 1,
): void {
  const strokeScale = (scaleX + scaleY) / 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const op of ops) {
    if (op.kind === "rect") {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "rgba(0, 0, 0, 1)";
      const x = Math.min(op.x, op.x + op.width) * scaleX;
      const y = Math.min(op.y, op.y + op.height) * scaleY;
      const w = Math.abs(op.width) * scaleX;
      const h = Math.abs(op.height) * scaleY;
      ctx.fillRect(x, y, w, h);
      continue;
    }

    if (op.points.length === 0) continue;
    ctx.globalCompositeOperation =
      op.kind === "eraser" ? "destination-out" : "source-over";
    ctx.strokeStyle = "rgba(0, 0, 0, 1)";
    ctx.fillStyle = "rgba(0, 0, 0, 1)";
    const radius = Math.max(1, (op.size * strokeScale) / 2);

    if (op.points.length === 1) {
      const pt = op.points[0]!;
      ctx.beginPath();
      ctx.arc(pt.x * scaleX, pt.y * scaleY, radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.lineWidth = Math.max(1, op.size * strokeScale);
      ctx.beginPath();
      const first = op.points[0]!;
      ctx.moveTo(first.x * scaleX, first.y * scaleY);
      for (let idx = 1; idx < op.points.length; idx += 1) {
        const pt = op.points[idx]!;
        ctx.lineTo(pt.x * scaleX, pt.y * scaleY);
      }
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "source-over";
}

/**
 * 从选区掩码层的 RGBA 像素数据中提取连通域外接归一化矩形列表。
 *
 * - 使用 8 邻域迭代 BFS（避免递归栈溢出），以 `alpha >= 128` 判定有效选中像素；
 * - 过滤归一化面积小于 [MIN_NORMALIZED_BOX_AREA] 的误触微点；
 * - 若连通域数量超过 `maxBoxes`，优先保留面积最大的若干区域，最终按从上到下、从左到右排序。
 */
export function extractConnectedBoundingBoxesFromPixels(
  selectionRgba: Uint8ClampedArray,
  width: number,
  height: number,
  maxBoxes = MAX_EXTRACTED_MASK_BOXES,
): NormalizedMaskBox[] {
  const totalPixels = width * height;
  if (
    width <= 0 ||
    height <= 0 ||
    maxBoxes <= 0 ||
    selectionRgba.length < totalPixels * 4
  ) {
    return [];
  }

  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  const boxes: NormalizedMaskBox[] = [];

  for (let startIdx = 0; startIdx < totalPixels; startIdx += 1) {
    if (visited[startIdx] === 1) continue;
    if ((selectionRgba[startIdx * 4 + 3] ?? 0) < 128) continue;

    visited[startIdx] = 1;
    let head = 0;
    let tail = 0;
    queue[tail] = startIdx;
    tail += 1;

    const startX = startIdx % width;
    const startY = (startIdx - startX) / width;
    let minX = startX;
    let maxX = startX;
    let minY = startY;
    let maxY = startY;

    while (head < tail) {
      const idx = queue[head]!;
      head += 1;
      const cx = idx % width;
      const cy = (idx - cx) / width;

      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      const yFrom = cy > 0 ? cy - 1 : 0;
      const yTo = cy + 1 < height ? cy + 1 : height - 1;
      const xFrom = cx > 0 ? cx - 1 : 0;
      const xTo = cx + 1 < width ? cx + 1 : width - 1;

      for (let ny = yFrom; ny <= yTo; ny += 1) {
        const rowOffset = ny * width;
        for (let nx = xFrom; nx <= xTo; nx += 1) {
          const nIdx = rowOffset + nx;
          if (visited[nIdx] === 1) continue;
          if ((selectionRgba[nIdx * 4 + 3] ?? 0) < 128) continue;
          visited[nIdx] = 1;
          queue[tail] = nIdx;
          tail += 1;
        }
      }
    }

    const nx = round4(minX / width);
    const ny = round4(minY / height);
    const nw = round4((maxX - minX + 1) / width);
    const nh = round4((maxY - minY + 1) / height);
    const clampedW = Math.min(nw, round4(1 - nx));
    const clampedH = Math.min(nh, round4(1 - ny));
    if (clampedW <= 0 || clampedH <= 0) continue;
    if (clampedW * clampedH < MIN_NORMALIZED_BOX_AREA) continue;

    boxes.push({
      x: nx,
      y: ny,
      width: clampedW,
      height: clampedH,
    });
  }

  const trimmed =
    boxes.length > maxBoxes
      ? [...boxes]
          .sort((a, b) => b.width * b.height - a.width * a.height)
          .slice(0, maxBoxes)
      : boxes;

  return trimmed.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
}

/**
 * 从任意选区操作历史（画笔涂抹、橡皮擦、矩形框选混合）提取归一化外接矩形列表。
 *
 * - 纯矩形历史直接走零离屏渲染的 [extractNormalizedMaskBoxes] 快路径；
 * - 包含画笔/橡皮擦操作时在离屏小尺寸画布（长边上限 [MAX_BOX_EXTRACTION_EDGE]）重放选区并做连通域提取。
 */
export function extractSelectionBoundingBoxes(
  ops: readonly CanvasDrawOp[],
  naturalWidth: number,
  naturalHeight: number,
): NormalizedMaskBox[] {
  if (ops.length === 0 || naturalWidth <= 0 || naturalHeight <= 0) {
    return [];
  }
  if (isPureRectHistory(ops)) {
    return extractNormalizedMaskBoxes(ops, naturalWidth, naturalHeight);
  }

  const { width, height } = computeMaskExportDimensions(
    naturalWidth,
    naturalHeight,
    MAX_BOX_EXTRACTION_EDGE,
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable");
  }
  ctx.imageSmoothingEnabled = false;
  replaySelectionOps(ctx, ops, width / naturalWidth, height / naturalHeight);
  const rawData = ctx.getImageData(0, 0, width, height).data;
  return extractConnectedBoundingBoxesFromPixels(rawData, width, height);
}

export class EmptyMaskExportError extends Error {
  constructor() {
    super("Mask has no transparent editable region");
    this.name = "EmptyMaskExportError";
  }
}

/**
 * 离屏渲染并导出严格二值 RGBA PNG 蒙版文件。
 *
 * - 关闭抗锯齿并执行硬阈值二值化，杜绝灰边污染锁定区；
 * - 校验至少存在 1 个 `alpha == 0` 的待重绘像素，否则抛出 [EmptyMaskExportError]。
 */
export async function exportBinaryMaskPngFile(
  ops: readonly CanvasDrawOp[],
  naturalWidth: number,
  naturalHeight: number,
  editMode: Extract<ImageEditIntentMode, "REPAINT_SELECTED" | "LOCK_SELECTED">,
  initialMaskImage?: HTMLImageElement | null,
): Promise<File> {
  const { width, height } = computeMaskExportDimensions(
    naturalWidth,
    naturalHeight,
  );
  const scaleX = width / naturalWidth;
  const scaleY = height / naturalHeight;

  const selectionCanvas = document.createElement("canvas");
  selectionCanvas.width = width;
  selectionCanvas.height = height;
  const selectionCtx = selectionCanvas.getContext("2d", {
    willReadFrequently: true,
  });
  if (!selectionCtx) {
    throw new Error("Canvas 2D context unavailable");
  }
  selectionCtx.imageSmoothingEnabled = false;

  // 若基于既有蒙版二次编辑，先把既有蒙版的透明/不透明区域还原到选区层。
  if (initialMaskImage) {
    selectionCtx.drawImage(initialMaskImage, 0, 0, width, height);
    const existingData = selectionCtx.getImageData(0, 0, width, height);
    const restored = new Uint8ClampedArray(
      new ArrayBuffer(existingData.data.length),
    );
    for (let i = 0; i < existingData.data.length; i += 4) {
      const wasTransparent = (existingData.data[i + 3] ?? 255) < 128;
      const isSelected =
        editMode === "REPAINT_SELECTED" ? wasTransparent : !wasTransparent;
      restored[i] = 0;
      restored[i + 1] = 0;
      restored[i + 2] = 0;
      restored[i + 3] = isSelected ? 255 : 0;
    }
    selectionCtx.putImageData(new ImageData(restored, width, height), 0, 0);
  }

  replaySelectionOps(selectionCtx, ops, scaleX, scaleY);

  const rawData = selectionCtx.getImageData(0, 0, width, height).data;
  const { rgba, transparentCount } = binarizeMaskPixels(rawData, editMode);
  if (transparentCount === 0) {
    throw new EmptyMaskExportError();
  }

  const outCanvas = document.createElement("canvas");
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext("2d");
  if (!outCtx) {
    throw new Error("Canvas 2D context unavailable");
  }
  outCtx.imageSmoothingEnabled = false;
  outCtx.putImageData(new ImageData(rgba, width, height), 0, 0);

  const blob = await new Promise<Blob | null>((resolve) => {
    outCanvas.toBlob((result) => resolve(result), "image/png");
  });
  if (!blob) {
    throw new Error("Failed to encode binary PNG mask");
  }
  return new File([blob], `mask-${Date.now()}.png`, { type: "image/png" });
}
