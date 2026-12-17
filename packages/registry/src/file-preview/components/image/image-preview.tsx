'use client'

import {useEffect, useMemo, useRef, useState} from 'react'
import Viewer from 'viewerjs'
import 'viewerjs/dist/viewer.css'
import {cn} from "../../../ui/lib/utils"
import type {PreviewerProps} from "../../types"
import {usePreviewControls} from "../../contexts/preview-controls-context"
import {fetchAsArrayBuffer} from "../../utils/fetch-file"
import {PreviewError} from "../preview-error"
import {PreviewLoading} from "../preview-loading"
import {createMaskedViewerBlobUrl, drawImageMaskOverlay} from "../../utils/image-mask-overlay"

export type ImagePreviewProps = PreviewerProps

/**
 * 图片预览器（基于 viewer.js，支持可选叠加蒙版层）。
 *
 * - 原始图片源与蒙版层分离：缩放、旋转与全屏同步变换，下载动作始终保持原始图片不变；
 * - 存在蒙版时，点击图片打开 Viewer.js 灯箱也会同步展示带蒙版的合成视图。
 */
export function ImagePreview({source, fileName, config, className}: ImagePreviewProps) {
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const viewerUrlRef = useRef<string | null>(null)

  const [url, setUrl] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error>()
  const [viewportSize, setViewportSize] = useState({width: 0, height: 0})
  const [naturalSize, setNaturalSize] = useState<{width: number; height: number} | null>(null)
  const [loadedMaskImage, setLoadedMaskImage] = useState<HTMLImageElement | null>(null)
  const previewState = usePreviewControls({zoom: config.initialZoom ?? 1})

  const imageOverlay = config.imageOverlay
  const overlayMode = imageOverlay?.mode ?? 'highlight-selected'
  const maskBoxes = imageOverlay?.maskBoxes
  const maskSrc = imageOverlay?.maskSrc
  const maskAlphaSemantics = imageOverlay?.maskAlphaSemantics ?? 'transparent-selected'
  const hasBoxes = Boolean(maskBoxes && maskBoxes.length > 0)
  const hasCanvasOverlay = hasBoxes || Boolean(loadedMaskImage)

  useEffect(() => {
    const blob = new Blob([source])
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    setLoading(true)
    setError(undefined)
    setNaturalSize(null)

    return () => {
      URL.revokeObjectURL(objectUrl)
    }
  }, [source])

  // 监听预览视口尺寸，计算与 object-contain 完全一致的图片渲染包围盒
  useEffect(() => {
    if (!containerEl) return
    const updateSize = () => {
      const rect = containerEl.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        })
      }
    }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(containerEl)
    return () => observer.disconnect()
  }, [containerEl])

  // 加载可选像素蒙版图源（通过 fetchAsArrayBuffer -> Blob URL 避免跨域画布污染）
  useEffect(() => {
    if (!maskSrc) {
      setLoadedMaskImage(null)
      return
    }
    const controller = new AbortController()
    let cancelled = false
    let maskObjectUrl: string | null = null

    void fetchAsArrayBuffer(maskSrc, {signal: controller.signal})
      .then((buffer) => {
        if (cancelled) return
        const blob = new Blob([buffer], {type: 'image/png'})
        maskObjectUrl = URL.createObjectURL(blob)
        const maskImg = new Image()
        maskImg.onload = () => {
          if (!cancelled) {
            setLoadedMaskImage(maskImg)
          }
        }
        maskImg.onerror = () => {
          if (!cancelled) {
            setLoadedMaskImage(null)
          }
        }
        maskImg.src = maskObjectUrl
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedMaskImage(null)
        }
      })

    return () => {
      cancelled = true
      controller.abort()
      if (maskObjectUrl) {
        URL.revokeObjectURL(maskObjectUrl)
      }
    }
  }, [maskSrc])

  // 初始化 viewer.js 并读取图片原始宽高
  useEffect(() => {
    if (!imgRef.current || !url) return

    const img = imgRef.current
    const handleLoad = () => {
      setLoading(false)
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setNaturalSize({width: img.naturalWidth, height: img.naturalHeight})
      }
    }
    const handleError = () => {
      setError(new Error('图片加载失败'))
      setLoading(false)
    }
    img.addEventListener('load', handleLoad)
    img.addEventListener('error', handleError)
    if (img.complete && img.naturalWidth > 0) {
      handleLoad()
    }

    const viewer = new Viewer(img, {
      inline: false,
      button: false,
      navbar: false,
      title: false,
      url: () => viewerUrlRef.current ?? img.src,
      toolbar: {
        zoomIn: true,
        zoomOut: true,
        oneToOne: true,
        reset: true,
        prev: false,
        next: false,
        play: false,
        rotateLeft: true,
        rotateRight: true,
        flipHorizontal: true,
        flipVertical: true,
      },
      ready: () => setLoading(false),
    })
    viewerRef.current = viewer

    return () => {
      img.removeEventListener('load', handleLoad)
      img.removeEventListener('error', handleError)
      viewer.destroy()
      viewerRef.current = null
    }
  }, [url])

  const fittedSize = useMemo(() => {
    if (!naturalSize || viewportSize.width <= 0 || viewportSize.height <= 0) {
      return null
    }
    const scale = Math.min(
      viewportSize.width / naturalSize.width,
      viewportSize.height / naturalSize.height,
      1,
    )
    return {
      width: Math.max(1, Math.round(naturalSize.width * scale)),
      height: Math.max(1, Math.round(naturalSize.height * scale)),
    }
  }, [naturalSize, viewportSize.height, viewportSize.width])

  // 在与图片严格重合的叠加 Canvas 上绘制蒙版层（高分屏适配）
  useEffect(() => {
    const canvas = overlayCanvasRef.current
    if (!canvas || !fittedSize || !hasCanvasOverlay) return

    const dpr = window.devicePixelRatio || 1
    const physW = Math.max(1, Math.round(fittedSize.width * dpr))
    const physH = Math.max(1, Math.round(fittedSize.height * dpr))
    if (canvas.width !== physW || canvas.height !== physH) {
      canvas.width = physW
      canvas.height = physH
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, fittedSize.width, fittedSize.height)
    drawImageMaskOverlay(ctx, fittedSize.width, fittedSize.height, {
      mode: overlayMode,
      maskBoxes,
      maskImage: loadedMaskImage,
      maskAlphaSemantics,
    })
  }, [
    fittedSize,
    hasCanvasOverlay,
    loadedMaskImage,
    maskAlphaSemantics,
    maskBoxes,
    overlayMode,
  ])

  // 同步生成 Viewer.js 灯箱查看用的带蒙版 Blob URL
  useEffect(() => {
    let cancelled = false
    let generatedUrl: string | null = null

    if (!hasCanvasOverlay || !naturalSize || !imgRef.current) {
      if (viewerUrlRef.current) {
        URL.revokeObjectURL(viewerUrlRef.current)
        viewerUrlRef.current = null
      }
      return
    }

    void createMaskedViewerBlobUrl(imgRef.current, {
      mode: overlayMode,
      maskBoxes,
      maskImage: loadedMaskImage,
      maskAlphaSemantics,
    }).then((nextUrl) => {
      if (cancelled) {
        if (nextUrl) URL.revokeObjectURL(nextUrl)
        return
      }
      if (viewerUrlRef.current) {
        URL.revokeObjectURL(viewerUrlRef.current)
      }
      generatedUrl = nextUrl
      viewerUrlRef.current = nextUrl
    })

    return () => {
      cancelled = true
      if (generatedUrl) {
        if (viewerUrlRef.current === generatedUrl) {
          viewerUrlRef.current = null
        }
        URL.revokeObjectURL(generatedUrl)
      }
    }
  }, [
    hasCanvasOverlay,
    loadedMaskImage,
    maskAlphaSemantics,
    maskBoxes,
    naturalSize,
    overlayMode,
  ])

  if (loading && !url) {
    return <PreviewLoading className={className}/>
  }
  if (error) {
    return <PreviewError error={error} variant="parse" className={className}/>
  }

  return (
    <div className={cn('flex flex-col min-h-0', className)}>
      <div
        ref={setContainerEl}
        className="flex-1 min-h-0 bg-muted/20 flex items-center justify-center overflow-hidden"
      >
        {url ? (
          <div
            className={cn(
              'relative flex items-center justify-center',
              fittedSize ? 'shrink-0' : 'max-w-full max-h-full',
            )}
            style={{
              ...(fittedSize
                ? {width: fittedSize.width, height: fittedSize.height}
                : undefined),
              transform: `scale(${previewState.zoom}) rotate(${previewState.rotation}deg)`,
              transformOrigin: 'center center',
              transition: 'transform 0.2s ease-out',
            }}
          >
            <img
              ref={imgRef}
              src={url}
              alt={fileName ?? '图片预览'}
              className={cn(
                'block cursor-zoom-in',
                fittedSize ? 'size-full' : 'max-w-full max-h-full object-contain',
              )}
              draggable={false}
            />
            {hasCanvasOverlay && fittedSize ? (
              <canvas
                ref={overlayCanvasRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 size-full"
              />
            ) : null}
            {imageOverlay?.render && fittedSize ? (
              <div className="pointer-events-none absolute inset-0 size-full">
                {imageOverlay.render}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
