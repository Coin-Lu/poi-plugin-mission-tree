import React from 'react'
import type { QuestGraph, StatusInfo } from '../types.ts'
import type { QuestProgress } from '../core/progress.ts'
import { RelationTipContent } from './RelationTipContent.tsx'

export interface HoverPreviewApi {
  /** Show the preview for a quest, anchored to the hovered element. */
  show: (id: string, target: Element | null) => void
  /** Hide the preview after a short grace period. */
  hide: () => void
  /** Hide the preview immediately, e.g. when its anchor is about to go away. */
  dismiss: () => void
}

const HoverPreviewContext = React.createContext<HoverPreviewApi | null>(null)

export function useHoverPreview(): HoverPreviewApi | null {
  return React.useContext(HoverPreviewContext)
}

interface PreviewState {
  id: string
  left: number
  top: number
  above: boolean
}

const MARGIN = 8
const PANEL_WIDTH = 288
const PANEL_HEIGHT = 210
const SHOW_DELAY = 150
const HIDE_DELAY = 120

/**
 * One shared hover card for every quest relation tag in the app.
 *
 * Mounting a popover per tag costs a floating-ui instance, an overlay portal and
 * its listeners each, which made a full quest list painfully slow. A single
 * panel keeps that cost constant and lets the tags stay plain elements, so their
 * markup never changes while the pointer moves over them.
 *
 * The api object is stable, so hovering never re-renders the tags themselves.
 */
export function HoverPreviewProvider(props: {
  graph: QuestGraph
  statuses: Map<string, StatusInfo>
  progress: Record<string, QuestProgress>
  children: React.ReactNode
}): React.ReactElement {
  const [preview, setPreview] = React.useState<PreviewState | null>(null)
  const timer = React.useRef<number | null>(null)
  const visible = React.useRef(false)
  const pending = React.useRef<PreviewState | null>(null)

  const clearTimer = React.useCallback(() => {
    if (timer.current === null) return
    window.clearTimeout(timer.current)
    timer.current = null
  }, [])

  const commit = React.useCallback((next: PreviewState | null) => {
    visible.current = next !== null
    setPreview(next)
  }, [])

  const dismiss = React.useCallback(() => {
    clearTimer()
    pending.current = null
    commit(null)
  }, [clearTimer, commit])

  const hide = React.useCallback(() => {
    clearTimer()
    pending.current = null
    timer.current = window.setTimeout(() => {
      timer.current = null
      commit(null)
    }, HIDE_DELAY)
  }, [clearTimer, commit])

  const show = React.useCallback(
    (id: string, target: Element | null) => {
      clearTimer()
      if (!target) return
      const rect = target.getBoundingClientRect()
      const maxLeft = Math.max(MARGIN, window.innerWidth - PANEL_WIDTH - MARGIN)
      const next: PreviewState = {
        id,
        left: Math.min(Math.max(rect.left, MARGIN), maxLeft),
        top: rect.bottom + 6,
        above: rect.bottom + PANEL_HEIGHT + MARGIN > window.innerHeight,
      }
      if (next.above) next.top = rect.top - 6
      // Switching between neighbouring tags should feel instant; opening the
      // first preview waits a moment so passing over tags does not flash.
      if (visible.current) {
        commit(next)
        return
      }
      pending.current = next
      timer.current = window.setTimeout(() => {
        timer.current = null
        const queued = pending.current
        pending.current = null
        if (queued) commit(queued)
      }, SHOW_DELAY)
    },
    [clearTimer, commit]
  )

  React.useEffect(() => clearTimer, [clearTimer])

  // Scrolling invalidates the anchor position and a click usually opens another
  // view, so both drop the preview instead of leaving it floating over the app.
  React.useEffect(() => {
    if (!preview) return undefined
    window.addEventListener('scroll', dismiss, true)
    document.addEventListener('pointerdown', dismiss, true)
    return () => {
      window.removeEventListener('scroll', dismiss, true)
      document.removeEventListener('pointerdown', dismiss, true)
    }
  }, [preview, dismiss])

  const api = React.useMemo<HoverPreviewApi>(
    () => ({ show, hide, dismiss }),
    [show, hide, dismiss]
  )

  return (
    <HoverPreviewContext.Provider value={api}>
      {props.children}
      {preview ? (
        <div
          className="mt-hover-preview"
          style={{
            left: preview.left,
            top: preview.top,
            transform: preview.above ? 'translateY(-100%)' : undefined,
          }}
        >
          <RelationTipContent
            id={preview.id}
            graph={props.graph}
            statuses={props.statuses}
            progress={props.progress}
          />
        </div>
      ) : null}
    </HoverPreviewContext.Provider>
  )
}
