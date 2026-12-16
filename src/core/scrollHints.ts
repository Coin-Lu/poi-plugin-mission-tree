export interface ScrollHintMetrics {
  scrollTop: number
  clientHeight: number
  scrollHeight: number
}

export interface ScrollHintEdges {
  top: boolean
  bottom: boolean
}

export const NO_SCROLL_HINTS: ScrollHintEdges = {
  top: false,
  bottom: false,
}

export function scrollHintEdges(metrics: ScrollHintMetrics): ScrollHintEdges {
  const { scrollTop, clientHeight, scrollHeight } = metrics
  return {
    top: scrollTop > 1,
    bottom: scrollTop + clientHeight < scrollHeight - 1,
  }
}

export function sameScrollHintEdges(a: ScrollHintEdges, b: ScrollHintEdges): boolean {
  return a.top === b.top && a.bottom === b.bottom
}
