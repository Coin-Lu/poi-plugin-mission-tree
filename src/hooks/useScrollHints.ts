import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  NO_SCROLL_HINTS,
  sameScrollHintEdges,
  scrollHintEdges,
  type ScrollHintEdges,
} from '../core/scrollHints.ts'

const useIsomorphicLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect

export function useScrollHints<T extends HTMLElement>(): {
  ref: (node: T | null) => void
  edges: ScrollHintEdges
} {
  const elementRef = useRef<T | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)
  const [edges, setEdges] = useState<ScrollHintEdges>(NO_SCROLL_HINTS)

  const update = useCallback(() => {
    const element = elementRef.current
    if (!element) {
      setEdges((current) => (sameScrollHintEdges(current, NO_SCROLL_HINTS) ? current : NO_SCROLL_HINTS))
      return
    }
    const next = scrollHintEdges(element)
    setEdges((current) => (sameScrollHintEdges(current, next) ? current : next))
  }, [])

  // Use a callback ref: Dialog portals can mount their children after the
  // parent's mount effects have already run, so an effect keyed on a ref object
  // may never see the scroll element come into existence.
  const ref = useCallback(
    (node: T | null) => {
      cleanupRef.current?.()
      cleanupRef.current = null
      elementRef.current = node
      if (!node) return
      update()
      node.addEventListener('scroll', update, { passive: true })
      const observer =
        typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => update())
      observer?.observe(node)
      cleanupRef.current = () => {
        node.removeEventListener('scroll', update)
        observer?.disconnect()
      }
    },
    [update]
  )

  useEffect(
    () => () => {
      cleanupRef.current?.()
      cleanupRef.current = null
      elementRef.current = null
    },
    []
  )

  // Content changes (picked group, search results, loaded icons) can alter the
  // scrollable extent without resizing the scrollport itself. Run before paint
  // so stale edge hints are not shown for a frame after switching groups.
  useIsomorphicLayoutEffect(() => {
    update()
  })

  return { ref, edges }
}
