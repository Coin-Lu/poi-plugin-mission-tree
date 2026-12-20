import React from 'react'
import type { FilterState, QuestCategory, QuestNodeData, QuestStatus } from '../types.ts'
import { Toolbar } from './Toolbar.tsx'
import { SyncBar, type SyncBarProps } from './SyncBar.tsx'
import { QuestList } from './QuestList.tsx'
import { Legend } from './Legend.tsx'

const noop = (): void => {}

export interface ListViewProps {
  filter: FilterState
  summary: Record<QuestStatus, number>
  categoryCounts: Record<QuestCategory, number>
  trackingCount: number
  quests: QuestNodeData[]
  expandedId: string | null
  sync: SyncBarProps
  onFilterChange: (next: FilterState) => void
  onSearch: (query: string) => void
  onQueryChange: (query: string) => void
  onOpenGraph: () => void
  onOpenTracking: () => void
  onToggle: (id: string) => void
  onOpenChain: (id: string) => void
  onOpenData: () => void
  onOpenLog: () => void
}

/** The card list view: toolbar, sync state, quest cards and the data-source footer. */
export function ListView(props: ListViewProps): React.ReactElement {
  return (
    <>
      <Toolbar
        mode="list"
        filter={props.filter}
        summary={props.summary}
        categoryCounts={props.categoryCounts}
        onFilterChange={props.onFilterChange}
        onSearch={props.onSearch}
        onQueryChange={props.onQueryChange}
        onOpenList={noop}
        onOpenGraph={props.onOpenGraph}
        onOpenTracking={props.onOpenTracking}
        onOpenData={props.onOpenData}
        trackingCount={props.trackingCount}
      />

      <SyncBar {...props.sync} />

      <QuestList
        quests={props.quests}
        expandedId={props.expandedId}
        searchQuery={props.filter.search}
        onToggle={props.onToggle}
        onOpenChain={props.onOpenChain}
      />

      <Legend onOpenData={props.onOpenData} onOpenLog={props.onOpenLog} />
    </>
  )
}
