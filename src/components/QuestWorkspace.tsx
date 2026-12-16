import React, { createContext, useContext, useMemo } from 'react'
import type {
  EquipmentTypeInfo,
  QuestGraph,
  QuestStatus,
  StatusInfo,
  TsunKitImport,
  UseItemInfo,
} from '../types.ts'
import type { QuestProgress } from '../core/progress.ts'

export interface QuestWorkspaceValue {
  graph: QuestGraph
  statuses: Map<string, StatusInfo>
  manualStatuses: Record<string, QuestStatus>
  progressByQuest: Record<string, QuestProgress>
  tsunkit: TsunKitImport | null
  equipTypes: Readonly<Record<string, EquipmentTypeInfo>>
  useItems: Readonly<Record<string, UseItemInfo>>
  trackedIds: ReadonlySet<string>
  onToggleTracking: (id: string) => void
  onSetStatus: (id: string, status: QuestStatus | null) => void
  onRestore: (id: string) => void
}

const QuestWorkspaceContext = createContext<QuestWorkspaceValue | null>(null)

export function QuestWorkspaceProvider(
  props: QuestWorkspaceValue & { children: React.ReactNode }
): React.ReactElement {
  const {
    graph,
    statuses,
    manualStatuses,
    progressByQuest,
    tsunkit,
    equipTypes,
    useItems,
    trackedIds,
    onToggleTracking,
    onSetStatus,
    onRestore,
    children,
  } = props
  const value = useMemo<QuestWorkspaceValue>(
    () => ({
      graph,
      statuses,
      manualStatuses,
      progressByQuest,
      tsunkit,
      equipTypes,
      useItems,
      trackedIds,
      onToggleTracking,
      onSetStatus,
      onRestore,
    }),
    [
      graph,
      statuses,
      manualStatuses,
      progressByQuest,
      tsunkit,
      equipTypes,
      useItems,
      trackedIds,
      onToggleTracking,
      onSetStatus,
      onRestore,
    ]
  )
  return (
    <QuestWorkspaceContext.Provider value={value}>{children}</QuestWorkspaceContext.Provider>
  )
}

export function useQuestWorkspace(): QuestWorkspaceValue {
  const value = useContext(QuestWorkspaceContext)
  if (!value) {
    throw new Error('useQuestWorkspace must be used within QuestWorkspaceProvider')
  }
  return value
}
