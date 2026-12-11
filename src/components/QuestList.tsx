import React from 'react'
import { NonIdealState } from '@blueprintjs/core'
import type { QuestNodeData } from '../types.ts'
import { QuestCard } from './QuestCard.tsx'
import { useQuestWorkspace } from './QuestWorkspace.tsx'

interface QuestListProps {
  quests: QuestNodeData[]
  expandedId: string | null
  searchQuery: string
  onToggle: (id: string) => void
  onOpenChain: (id: string) => void
}

export function QuestList(props: QuestListProps): React.ReactElement {
  const { statuses } = useQuestWorkspace()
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
        const status = statuses.get(node.id)
        if (!status) return null
        return (
          <QuestCard
            key={node.id}
            node={node}
            status={status}
            expanded={props.expandedId === node.id}
            searchQuery={props.searchQuery}
            onToggle={props.onToggle}
            onOpenChain={props.onOpenChain}
          />
        )
      })}
    </div>
  )
}
