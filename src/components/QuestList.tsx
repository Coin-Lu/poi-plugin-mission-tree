import React from 'react'
import { NonIdealState } from '@blueprintjs/core'
import type {
  QuestGraph,
  QuestNodeData,
  QuestStatus,
  StatusInfo,
  TsunKitImport,
} from '../types.ts'
import type { QuestProgress } from '../core/progress.ts'
import { QuestCard } from './QuestCard.tsx'

interface QuestListProps {
  quests: QuestNodeData[]
  progress: Record<string, QuestProgress>
  graph: QuestGraph
  statuses: Map<string, StatusInfo>
  manualStatuses: Record<string, QuestStatus>
  tsunkit: TsunKitImport | null
  expandedId: string | null
  trackedIds: ReadonlySet<string>
  searchQuery: string
  onToggle: (id: string) => void
  onToggleTracking: (id: string) => void
  onOpenChain: (id: string) => void
  onSetStatus: (id: string, status: QuestStatus | null) => void
  onRestore: (id: string) => void
}

export function QuestList(props: QuestListProps): React.ReactElement {
  if (!props.quests.length) {
    return (
      <div className="mt-list-wrap">
        <NonIdealState
          icon="search"
          title="当前没有可显示的任务"
          description="接取任务后会自动出现在这里；也可以调整筛选条件。"
        />
      </div>
    )
  }

  return (
    <div className="mt-list-wrap">
      {props.quests.map((node) => {
        const status = props.statuses.get(node.id)
        if (!status) return null
        return (
          <QuestCard
            key={node.id}
            node={node}
            status={status}
            graph={props.graph}
            statuses={props.statuses}
            manualStatus={props.manualStatuses[node.id]}
            tsunkit={props.tsunkit}
            progress={props.progress[node.id]}
            progressByQuest={props.progress}
            expanded={props.expandedId === node.id}
            tracked={props.trackedIds.has(node.id)}
            searchQuery={props.searchQuery}
            onToggle={props.onToggle}
            onToggleTracking={props.onToggleTracking}
            onOpenChain={props.onOpenChain}
            onSetStatus={props.onSetStatus}
            onRestore={props.onRestore}
          />
        )
      })}
    </div>
  )
}
