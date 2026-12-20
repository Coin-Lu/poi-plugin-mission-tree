import React from 'react'
import { Button } from '@blueprintjs/core'

export interface ToggleOption {
  id: string
  label: React.ReactNode
  active: boolean
  title?: string
  onClick: () => void
  /** Right-click action; when present the browser menu is suppressed. */
  onExclusive?: () => void
}

interface ToggleGroupProps {
  ariaLabel: string
  options: ToggleOption[]
  className?: string
}

/** Shared multi-select button group for filters and status controls. */
export function ToggleGroup(props: ToggleGroupProps): React.ReactElement {
  return (
    <div
      className={`mt-toggle-group${props.className ? ` ${props.className}` : ''}`}
      role="group"
      aria-label={props.ariaLabel}
    >
      {props.options.map((option) => (
        <Button
          key={option.id}
          active={option.active}
          variant="outlined"
          size="small"
          title={option.title}
          aria-pressed={option.active}
          onClick={option.onClick}
          onContextMenu={(event) => {
            if (!option.onExclusive) return
            event.preventDefault()
            option.onExclusive()
          }}
        >
          {option.label}
        </Button>
      ))}
    </div>
  )
}
