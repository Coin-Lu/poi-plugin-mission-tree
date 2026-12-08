import React from 'react'

interface TrackStarProps {
  tracked: boolean
  onToggle: () => void
  className?: string
}

/** Shared star control used by cards, details and the tracking list. */
export function TrackStar(props: TrackStarProps): React.ReactElement {
  const label = props.tracked ? '取消追踪此任务' : '追踪此任务'
  return (
    <button
      type="button"
      className={`mt-track-btn${props.tracked ? ' is-on' : ''}${props.className ? ` ${props.className}` : ''}`}
      onClick={(event) => {
        event.stopPropagation()
        props.onToggle()
      }}
      title={label}
      aria-label={label}
      aria-pressed={props.tracked}
    >
      {props.tracked ? '★' : '☆'}
    </button>
  )
}
