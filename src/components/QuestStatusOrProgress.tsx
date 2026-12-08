import React from 'react'
import type { StatusInfo } from '../types.ts'
import type { QuestProgress } from '../core/progress.ts'
import { displayStatus } from '../core/status.ts'
import { QuestProgressTag } from './QuestProgressTag.tsx'
import { QuestStatusBadge } from './QuestStatusBadge.tsx'

/** Active quests show their live progress in place of the status pill. */
export function QuestStatusOrProgress(props: {
  status: StatusInfo
  progress?: QuestProgress
}): React.ReactElement {
  if (displayStatus(props.status) === 'active' && props.progress) {
    return <QuestProgressTag progress={props.progress} />
  }
  return <QuestStatusBadge status={props.status} />
}
