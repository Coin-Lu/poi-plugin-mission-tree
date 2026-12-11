import type React from 'react'
import { useEffect, useRef, useState } from 'react'

export interface DetailsDrawerState {
  detailsRef: React.RefObject<HTMLElement>
  detailsInset: number
}

/**
 * Measure the details drawer width when it renders as a side sheet (so graph
 * fit/center keeps nodes clear of it) and close it on Escape.
 */
export function useDetailsDrawer(isOpen: boolean, onClose: () => void): DetailsDrawerState {
  const detailsRef = useRef<HTMLElement>(null)
  const [detailsInset, setDetailsInset] = useState(0)

  useEffect(() => {
    const element = detailsRef.current
    if (!isOpen || !element) {
      setDetailsInset(0)
      return undefined
    }
    const update = (): void => {
      const rect = element.getBoundingClientRect()
      // On narrow screens the drawer becomes a bottom sheet and does not steal
      // horizontal room from the graph.
      const isSideSheet = rect.width > 0 && rect.width < window.innerWidth * 0.8
      setDetailsInset(isSideSheet ? Math.round(rect.width) : 0)
    }
    update()
    window.addEventListener('resize', update)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(element)
    return () => {
      window.removeEventListener('resize', update)
      observer?.disconnect()
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  return { detailsRef, detailsInset }
}
