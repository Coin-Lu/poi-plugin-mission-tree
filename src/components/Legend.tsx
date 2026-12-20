import React from 'react'
import { Button } from '@blueprintjs/core'

interface LegendProps {
  onOpenData: () => void
  onOpenLog: () => void
}

/**
 * The list footer intentionally contains only a subdued data-source link.
 * Status counts and graph statistics live elsewhere and would make the list
 * footer compete with the quest cards.
 */
export function Legend(props: LegendProps): React.ReactElement {
  return (
    <footer className="mt-legend mt-legend-minimal">
      <Button
        className="mt-legend-link"
        variant="minimal"
        size="small"
        onClick={props.onOpenLog}
        text="日志查询"
      />
      <Button
        className="mt-legend-link"
        variant="minimal"
        size="small"
        onClick={props.onOpenData}
        text="数据来源"
      />
    </footer>
  )
}
