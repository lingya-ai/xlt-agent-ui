'use client'

import type {ImagePreviewMaskBox, ImagePreviewMaskMode} from "../types"

export interface DrawImageMaskOverlayOptions {
  mode: ImagePreviewMaskMode
  maskBoxes?: readonly ImagePreviewMaskBox[]
  maskImage?: HTMLImageElement | null
  maskAlphaSemantics?: 'transparent-selected' | 'opaque-selected'
}

const MAX_COMPOSITE_EDGE = 2048

/**
 * 在指定 2D 上下文上绘制与编辑器视觉一致的蒙版叠加层（坐标系为 `[0, width] x [0, height]`）。
 *
 * - `highlight-selected`：选区叠加半透明主题蓝（`rgba(59, 130, 246, 0.38)`），矩形选区附加蓝色虚线边框；
 * - `dim-unselected`：未选区叠加暗色半透明遮罩与细斜纹，保留选区清晰可见，矩形选区附加绿色虚线边框。
 */
export function drawImageMaskOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: DrawImageMaskOverlayOptions,
): void {
  const {
    mode,
    maskBoxes,
    maskImage,
    maskAlphaSemantics = 'transparent-selected',
  } = options
  const hasBoxes = Boolean(maskBoxes && maskBoxes.length > 0)
  if (width <= 0 || height <= 0 || (!hasBoxes && !maskImage)) return

  const drawW = Math.max(1, Math.round(width))
  const drawH = Math.max(1, Math.round(height))

  const maskLayer = document.createElement('canvas')
  maskLayer.width = drawW
  maskLayer.height = drawH
  const maskCtx = maskLayer.getContext('2d', {willReadFrequently: true})
  if (!maskCtx) return

  if (maskImage) {
    maskCtx.drawImage(maskImage, 0, 0, drawW, drawH)
    const imageData = maskCtx.getImageData(0, 0, drawW, drawH)
    const {data} = imageData
    for (let i = 0; i < data.length; i += 4) {
      const wasTransparent = (data[i + 3] ?? 255) < 128
      const isSelected = resolveMaskPixelSelected(wasTransparent, mode, maskAlphaSemantics)
      data[i] = 0
      data[i + 1] = 0
      data[i + 2] = 0
      data[i + 3] = isSelected ? 255 : 0
    }
    maskCtx.putImageData(imageData, 0, 0)
  }

  if (maskBoxes && maskBoxes.length > 0) {
    maskCtx.fillStyle = 'rgba(0, 0, 0, 1)'
    for (const box of maskBoxes) {
      maskCtx.fillRect(
        box.x * drawW,
        box.y * drawH,
        box.width * drawW,
        box.height * drawH,
      )
    }
  }

  const tinted = document.createElement('canvas')
  tinted.width = drawW
  tinted.height = drawH
  const tintedCtx = tinted.getContext('2d')
  if (!tintedCtx) return

  if (mode === 'highlight-selected') {
    tintedCtx.drawImage(maskLayer, 0, 0)
    tintedCtx.globalCompositeOperation = 'source-in'
    tintedCtx.fillStyle = 'rgba(59, 130, 246, 0.38)'
    tintedCtx.fillRect(0, 0, drawW, drawH)
  } else {
    tintedCtx.fillStyle = 'rgba(15, 23, 42, 0.56)'
    tintedCtx.fillRect(0, 0, drawW, drawH)
    tintedCtx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
    tintedCtx.lineWidth = 1
    const step = 12
    for (let pos = -drawH; pos < drawW + drawH; pos += step) {
      tintedCtx.beginPath()
      tintedCtx.moveTo(pos, 0)
      tintedCtx.lineTo(pos - drawH, drawH)
      tintedCtx.stroke()
    }
    tintedCtx.globalCompositeOperation = 'destination-out'
    tintedCtx.drawImage(maskLayer, 0, 0)
  }

  ctx.drawImage(tinted, 0, 0, width, height)

  if (maskBoxes && maskBoxes.length > 0) {
    ctx.save()
    ctx.setLineDash([6, 4])
    ctx.lineWidth = 1.5
    ctx.strokeStyle =
      mode === 'highlight-selected'
        ? 'rgba(37, 99, 235, 0.95)'
        : 'rgba(16, 185, 129, 0.95)'
    for (const box of maskBoxes) {
      ctx.strokeRect(
        box.x * width,
        box.y * height,
        box.width * width,
        box.height * height,
      )
    }
    ctx.restore()
  }
}

/** 判定二值蒙版像素是否属于当前极性下的选中区域。 */
export function resolveMaskPixelSelected(
  wasTransparent: boolean,
  mode: ImagePreviewMaskMode,
  maskAlphaSemantics: 'transparent-selected' | 'opaque-selected' = 'transparent-selected',
): boolean {
  const transparentIsSelected = maskAlphaSemantics === 'transparent-selected'
  if (mode === 'highlight-selected') {
    return transparentIsSelected ? wasTransparent : !wasTransparent
  }
  return transparentIsSelected ? !wasTransparent : wasTransparent
}

/**
 * 为 Viewer.js 点击放大视图生成带蒙版叠加层的临时 Blob URL，
 * 使全屏灯箱查看与内联预览保持一致的蒙版视觉效果。
 */
export async function createMaskedViewerBlobUrl(
  sourceImage: HTMLImageElement,
  options: DrawImageMaskOverlayOptions,
): Promise<string | null> {
  const natW = sourceImage.naturalWidth
  const natH = sourceImage.naturalHeight
  if (natW <= 0 || natH <= 0) return null

  const longest = Math.max(natW, natH)
  const scale = longest > MAX_COMPOSITE_EDGE ? MAX_COMPOSITE_EDGE / longest : 1
  const outW = Math.max(1, Math.round(natW * scale))
  const outH = Math.max(1, Math.round(natH * scale))

  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.drawImage(sourceImage, 0, 0, outW, outH)
  drawImageMaskOverlay(ctx, outW, outH, options)

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/png')
  })
  return blob ? URL.createObjectURL(blob) : null
}
