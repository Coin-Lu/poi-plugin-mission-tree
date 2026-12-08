import React from 'react'
import type { QuestGraph, StatusInfo } from '../types.ts'
import type { QuestProgress } from '../core/progress.ts'
import { useHoverPreview } from './HoverPreview.tsx'

interface RelationPopoverProps {
  /** Quest to preview on hover or focus. */
  id: string
  /** Used to skip ids that are not part of the graph. */
  graph: QuestGraph
  children: React.ReactElement<React.HTMLAttributes<HTMLElement> & { ref?: React.Ref<HTMLElement> }>
}

/**
 * Hover behaviour for a related quest. The child element is cloned with hover
 * and focus handlers only: it stays a plain element, the preview itself is a
 * single shared panel rendered by HoverPreviewProvider.
 */
export function RelationPopover(props: RelationPopoverProps): React.ReactElement {
  const preview = useHoverPreview()
  const child = props.children
  if (!preview || !props.graph.nodes.has(props.id)) return child
  return React.cloneElement(child, {
    ...child.props,
    onMouseEnter: (event: React.MouseEvent<HTMLElement>) => {
      child.props.onMouseEnter?.(event)
      preview.show(props.id, event.currentTarget)
    },
    onMouseLeave: (event: React.MouseEvent<HTMLElement>) => {
      child.props.onMouseLeave?.(event)
      preview.hide()
    },
    onFocus: (event: React.FocusEvent<HTMLElement>) => {
      child.props.onFocus?.(event)
      preview.show(props.id, event.currentTarget)
    },
    onBlur: (event: React.FocusEvent<HTMLElement>) => {
      child.props.onBlur?.(event)
      preview.hide()
    },
    onClick: (event: React.MouseEvent<HTMLElement>) => {
      child.props.onClick?.(event)
      // The click usually opens the details drawer or another view, which would
      // otherwise leave the preview behind with no pointer to leave the tag.
      preview.dismiss()
    },
  })
}
