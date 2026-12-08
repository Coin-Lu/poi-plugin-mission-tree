import React from 'react'
import { Intent, Tag, Tooltip } from '@blueprintjs/core'
import type { QuestProgress } from '../core/progress.ts'

/** Shared progress tag matching POI's quest-row progress display. */
export function QuestProgressTag(props: { progress: QuestProgress }): React.ReactElement {
  const { progress } = props
  return (
    <Tooltip
      disabled={progress.goals.length === 0}
      placement="left"
      content={
        <div className="mt-progress-tooltip">
          {progress.goals.map((goal) => (
            <div key={goal.key}>
              {goal.description}：{goal.count} / {goal.required}
            </div>
          ))}
        </div>
      }
    >
      <Tag
        minimal
        intent={progress.percent >= 100 ? Intent.SUCCESS : Intent.PRIMARY}
        className="mt-progress-tag"
      >
        {progress.count} / {progress.required}
      </Tag>
    </Tooltip>
  )
}
