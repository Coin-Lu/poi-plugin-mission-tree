import React from 'react'
import type { StatusInfo } from '../types.ts'
import { STATUS_META } from '../core/statusMeta.ts'
import { displayStatus } from '../core/status.ts'

/** The shared status pill used by the card header and the details drawer. */
export function QuestStatusBadge(props: { status: StatusInfo }): React.ReactElement {
  const meta = STATUS_META[displayStatus(props.status)]
  return (
    <span
      className="mt-status-badge"
      style={{
        borderColor: meta.border,
        background: meta.badge,
        color: 'var(--mt-text)',
      }}
      title={`${meta.label}：${props.status.reason}`}
    >
      <span className="mt-status-badge-dot" style={{ background: meta.color }} />
      {meta.label}
    </span>
  )
}
