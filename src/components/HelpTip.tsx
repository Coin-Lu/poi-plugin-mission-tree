import React from 'react'
import { PopoverInteractionKind, PopoverNext } from '@blueprintjs/core'

/**
 * Small help marker with a Blueprint popover. Blueprint handles portal,
 * placement, scroll and viewport collision so the details drawer cannot clip it.
 *
 * The popover is created on the first hover or focus: a help marker is rendered
 * once per quest card, and a mounted popover costs a floating-ui instance plus
 * an overlay portal each.
 */
export function HelpTip(props: { label: string; lines: string[] }): React.ReactElement {
  const [armed, setArmed] = React.useState(false)
  if (!armed) {
    return (
      <button
        type="button"
        className="mt-help-trigger"
        aria-label={props.label}
        onMouseEnter={() => setArmed(true)}
        onFocus={() => setArmed(true)}
      >
        ?
      </button>
    )
  }
  return (
    <PopoverNext
      defaultIsOpen
      interactionKind={PopoverInteractionKind.HOVER}
      hoverOpenDelay={100}
      hoverCloseDelay={0}
      openOnTargetFocus
      popoverClassName="mt-help-popover"
      content={
        <div className="mt-help-pop" role="tooltip">
          {props.lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      }
      renderTarget={({ isOpen: _isOpen, ref, ...targetProps }) => (
        <button
          {...targetProps}
          ref={ref}
          type="button"
          className="mt-help-trigger"
          aria-label={props.label}
        >
          ?
        </button>
      )}
    />
  )
}
