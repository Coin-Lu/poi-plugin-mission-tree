export interface FitBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface FitViewport {
  width: number
  height: number
}

export interface FitOptions {
  /** Width of a right-side overlay that must not cover the graph. */
  insetRight?: number
  padding?: number
  maxScale?: number
}

export interface FitTransform {
  x: number
  y: number
  scale: number
}

export const MIN_VIEW_SCALE = 0.1
export const MAX_VIEW_SCALE = 2.6

export function clampViewScale(scale: number): number {
  return Math.max(MIN_VIEW_SCALE, Math.min(MAX_VIEW_SCALE, scale))
}

/** Center bounds inside the viewport area left of an optional right overlay. */
export function computeFitTransform(
  bounds: FitBounds,
  viewport: FitViewport,
  options: FitOptions = {}
): FitTransform {
  const insetRight = Math.max(0, options.insetRight ?? 0)
  const padding = Math.max(0, options.padding ?? 32)
  const maxScale = options.maxScale ?? 1.1
  const availableWidth = Math.max(1, viewport.width - insetRight)
  const availableHeight = Math.max(1, viewport.height)
  const boundsWidth = Math.max(1, bounds.maxX - bounds.minX)
  const boundsHeight = Math.max(1, bounds.maxY - bounds.minY)
  const scale = clampViewScale(
    Math.min(
      Math.max(1, availableWidth - padding * 2) / boundsWidth,
      Math.max(1, availableHeight - padding * 2) / boundsHeight,
      maxScale
    )
  )
  const centerX = (bounds.minX + bounds.maxX) / 2
  const centerY = (bounds.minY + bounds.maxY) / 2
  return {
    scale,
    x: availableWidth / 2 - centerX * scale,
    y: availableHeight / 2 - centerY * scale,
  }
}

/** Center a single point without changing the current zoom level. */
export function computeCenterTransform(
  point: { x: number; y: number },
  viewport: FitViewport,
  scale: number,
  options: { insetRight?: number } = {}
): FitTransform {
  const insetRight = Math.max(0, options.insetRight ?? 0)
  const availableWidth = Math.max(1, viewport.width - insetRight)
  const availableHeight = Math.max(1, viewport.height)
  const safeScale = clampViewScale(scale)
  return {
    scale: safeScale,
    x: availableWidth / 2 - point.x * safeScale,
    y: availableHeight / 2 - point.y * safeScale,
  }
}
