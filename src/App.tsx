import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useSelector } from 'react-redux'
import questData from '../data/quests.json'
import equipTypesData from '../data/equip-types.json'
import useItemsData from '../data/useitems.json'
import type {
  ChainMode,
  EquipmentTypeInfo,
  FilterState,
  QuestCategory,
  QuestDataset,
  QuestStatus,
  RawQuestData,
  UseItemInfo,
} from './types.ts'
import { PACKAGE_NAME } from './constants.ts'
import { PLUGIN_STYLESHEET_HREF } from './stylesheet.ts'
import {
  type PoiRootState,
  selectActiveQuestCapacity,
  selectActiveQuestCount,
  selectActiveQuests,
  selectPendingClaims,
  selectPendingListProgress,
  selectPluginSnapshot,
  selectQuestRecords,
} from './core/pluginState.ts'
import { parseQuestData } from './core/data.ts'
import { buildGraph } from './core/graph.ts'
import { computeStatuses, summarizeStatuses } from './core/status.ts'
import { ALL_CATEGORIES } from './core/category.ts'
import { filterListQuests } from './core/list.ts'
import { summarizeQuestRecords } from './core/progress.ts'
import { cloneListFilter, hasNarrowingFilter } from './core/filter.ts'
import { toggleTracked } from './core/tracking.ts'
import {
  manualStatusMap,
  resetOverridesForActiveQuests,
  restoreQuest,
  setManualStatus,
} from './core/overrides.ts'
import { useQuestSnapshot } from './hooks/useQuestSnapshot.ts'
import { usePluginStorage } from './hooks/usePluginStorage.ts'
import { useQuestLog } from './hooks/useQuestLog.ts'
import { buildRewardSource, countMatchedTsunKitQuests } from './core/tsunkit.ts'
import { matchingRewardQuestIds } from './core/rewardFilter.ts'
import { HoverPreviewProvider } from './components/HoverPreview.tsx'
import { QuestWorkspaceProvider } from './components/QuestWorkspace.tsx'
import { ListView } from './components/ListView.tsx'
import { TaskGraphView } from './components/TaskGraphView.tsx'
import { TrackingView } from './components/TrackingView.tsx'
import { DataDialog } from './components/DataDialog.tsx'
import { QuestLogDialog } from './components/QuestLogDialog.tsx'
import './styles.css'

const DATASET: QuestDataset = parseQuestData(questData as unknown as RawQuestData)
const EQUIP_TYPES: Readonly<Record<string, EquipmentTypeInfo>> = (
  equipTypesData as unknown as { equipment: Record<string, EquipmentTypeInfo> }
).equipment
const USE_ITEMS: Readonly<Record<string, UseItemInfo>> = (
  useItemsData as unknown as { useitems: Record<string, UseItemInfo> }
).useitems

type RouteState =
  | { view: 'list' }
  | { view: 'tracking' }
  | {
      view: 'graph'
      targetId: string | null
      returnView: 'list' | 'tracking'
      chainMode: ChainMode
    }

export function App(): React.ReactElement {
  // POI wraps plugin reducers as state.ext[packageName]._; selectPluginSnapshot
  // accepts both the wrapped and flat shapes.
  const snapshot = useSelector((state: PoiRootState) =>
    selectPluginSnapshot(state?.ext?.[PACKAGE_NAME])
  )
  const pendingList = useSelector((state: PoiRootState) =>
    selectPendingListProgress(state?.ext?.[PACKAGE_NAME])
  )
  const pendingClaims = useSelector((state: PoiRootState) =>
    selectPendingClaims(state?.ext?.[PACKAGE_NAME])
  )
  const activeQuests = useSelector(selectActiveQuests)
  const questRecords = useSelector(selectQuestRecords)
  // POI keeps the accepted count from every questlist response (not just the
  // all-quests tab) and decrements it when a reward is claimed, so it is the
  // live number; the snapshot only carries the count of the last full list.
  const activeNum = useSelector(selectActiveQuestCount)
  const activeCapacity = useSelector(selectActiveQuestCapacity)

  const {
    snapshot: effectiveSnapshot,
    observed,
    cachedAt,
    clearObserved,
    clearInferredObserved,
  } = useQuestSnapshot(
    snapshot,
    DATASET,
    activeQuests,
    pendingClaims
  )

  const {
    events: questLogEvents,
    addManualCompletion,
    clearQuestLog,
  } = useQuestLog(snapshot, DATASET, observed)

  const {
    overrides: statusOverrides,
    setOverrides: setStatusOverrides,
    trackedIds,
    setTrackedIds,
    tsunkit,
    importTsunKit,
    clearTsunKit,
  } = usePluginStorage()

  useEffect(() => {
    if (!effectiveSnapshot) return
    setStatusOverrides((current) =>
      resetOverridesForActiveQuests(current, effectiveSnapshot, DATASET)
    )
  }, [effectiveSnapshot, setStatusOverrides])

  const manualStatuses = useMemo(() => manualStatusMap(statusOverrides), [statusOverrides])
  const trackedSet = useMemo(() => new Set(trackedIds), [trackedIds])

  const tsunkitMatched = useMemo(
    () => countMatchedTsunKitQuests(tsunkit, DATASET.nodes.keys()),
    [tsunkit]
  )
  const rewardSource = useMemo(() => buildRewardSource(DATASET, tsunkit), [tsunkit])

  const graph = useMemo(() => buildGraph(DATASET, effectiveSnapshot), [effectiveSnapshot])
  const statuses = useMemo(
    () =>
      computeStatuses(graph, {
        snapshot: effectiveSnapshot,
        observed,
        manual: statusOverrides.statuses,
      }),
    [graph, effectiveSnapshot, observed, statusOverrides.statuses]
  )
  const summary = useMemo(() => summarizeStatuses(statuses), [statuses])
  const categoryCounts = useMemo(() => {
    const counts = Object.fromEntries(ALL_CATEGORIES.map((category) => [category, 0])) as Record<
      QuestCategory,
      number
    >
    for (const node of graph.nodes.values()) counts[node.category] += 1
    return counts
  }, [graph])
  const questProgress = useMemo(() => summarizeQuestRecords(questRecords), [questRecords])

  const [route, setRoute] = useState<RouteState>({ view: 'list' })
  const [listFilter, setListFilter] = useState<FilterState>(() => cloneListFilter())
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [dataOpen, setDataOpen] = useState(false)
  const [logOpen, setLogOpen] = useState(false)

  const listRewardQuestIds = useMemo(
    () =>
      listFilter.reward
        ? matchingRewardQuestIds(rewardSource, listFilter.reward, DATASET.nodes.keys())
        : null,
    [rewardSource, listFilter.reward]
  )
  const listQuests = useMemo(
    () => filterListQuests(graph, statuses, listFilter, listRewardQuestIds),
    [graph, statuses, listFilter, listRewardQuestIds]
  )
  const listSearchActive = Boolean(listFilter.search.trim())
  // Always surface the task count while the list has tasks, including when
  // only the reward picker or another filter narrows the list.
  const listSearchFeedback =
    listQuests.length > 0
      ? listSearchActive
        ? `找到 ${listQuests.length} 个任务`
        : `当前显示 ${listQuests.length} 个任务`
      : listSearchActive || hasNarrowingFilter(listFilter)
        ? '当前筛选下没有匹配任务'
        : '输入任务编号、Wiki 编号、名称或奖励进行搜索'

  useEffect(() => {
    if (rewardSource) return
    setListFilter((current) => (current.reward ? { ...current, reward: null } : current))
  }, [rewardSource])

  const handleFilterChange = useCallback((next: FilterState) => {
    setListFilter(next)
  }, [])

  const handleSearch = useCallback((raw: string) => {
    const query = raw.trim().replace(/^#/, '')
    setListFilter((current) => ({ ...current, search: query }))
  }, [])

  const handleListQueryChange = useCallback((raw: string) => {
    setListFilter((current) => ({ ...current, search: raw }))
  }, [])

  const handleSetStatus = useCallback((id: string, status: QuestStatus | null) => {
    setStatusOverrides((current) => setManualStatus(current, id, status))
    if (status === 'completed') addManualCompletion(id)
  }, [addManualCompletion])

  const handleRestore = useCallback((id: string) => {
    setStatusOverrides((current) => restoreQuest(current, id))
  }, [])

  const handleToggleCard = useCallback((id: string) => {
    setExpandedId((current) => (current === id ? null : id))
  }, [])

  const handleToggleTracking = useCallback((id: string) => {
    setTrackedIds((current) => toggleTracked(current, id))
  }, [])

  const openGraph = useCallback(
    (
      targetId: string | null,
      returnView: 'list' | 'tracking' = 'list',
      chainMode: ChainMode = 'upstream'
    ) => {
      setRoute({ view: 'graph', targetId, returnView, chainMode })
    },
    []
  )

  const handleOpenChain = useCallback((id: string) => openGraph(id), [openGraph])

  const openList = useCallback(() => {
    setRoute({ view: 'list' })
  }, [])

  const openTracking = useCallback(() => {
    setRoute({ view: 'tracking' })
  }, [])

  const closeGraph = useCallback(() => {
    setRoute((current) =>
      current.view === 'graph' && current.returnView === 'tracking'
        ? { view: 'tracking' }
        : { view: 'list' }
    )
  }, [])

  const appBody = (
    <div className="mt-app">
      {PLUGIN_STYLESHEET_HREF ? (
        <link rel="stylesheet" href={PLUGIN_STYLESHEET_HREF} />
      ) : null}

      {route.view === 'tracking' ? (
        <TrackingView
          summary={summary}
          categoryCounts={categoryCounts}
          trackedIds={trackedIds}
          onOpenGraph={(id, mode = 'upstream') => openGraph(id, 'tracking', mode)}
          onOpenGraphView={() => openGraph(null, 'tracking')}
          onClose={openList}
          onOpenData={() => setDataOpen(true)}
        />
      ) : route.view === 'graph' ? (
        <TaskGraphView
          dataset={DATASET}
          summary={summary}
          categoryCounts={categoryCounts}
          initialTargetId={route.targetId}
          initialChainMode={route.chainMode}
          onOpenTracking={openTracking}
          onOpenList={openList}
          onClose={closeGraph}
          onOpenData={() => setDataOpen(true)}
        />
      ) : (
        <ListView
          filter={listFilter}
          summary={summary}
          categoryCounts={categoryCounts}
          trackingCount={trackedIds.length}
          quests={listQuests}
          expandedId={expandedId}
          sync={{
            cachedAt,
            snapshotAt: effectiveSnapshot?.at ?? null,
            tabId: effectiveSnapshot?.tabId ?? null,
            pendingList,
            acceptedCount: activeNum ?? effectiveSnapshot?.execCount ?? summary.active,
            capacity: activeCapacity,
            cycleCount: graph.cycles.length,
            hasSnapshot: Boolean(effectiveSnapshot),
            searchFeedback: listSearchFeedback,
          }}
          onFilterChange={handleFilterChange}
          onSearch={handleSearch}
          onQueryChange={handleListQueryChange}
          onOpenGraph={() => openGraph(null)}
          onOpenTracking={openTracking}
          onToggle={handleToggleCard}
          onOpenChain={handleOpenChain}
          onOpenData={() => setDataOpen(true)}
          onOpenLog={() => setLogOpen(true)}
        />
      )}

      {dataOpen ? (
        <DataDialog
          dataset={DATASET}
          observed={observed}
          tsunkit={tsunkit}
          tsunkitMatched={tsunkitMatched}
          onImportTsunKit={importTsunKit}
          onClearTsunKit={clearTsunKit}
          onClose={() => setDataOpen(false)}
          onClearObserved={clearObserved}
          onClearInferredObserved={clearInferredObserved}
        />
      ) : null}

      {logOpen ? (
        <QuestLogDialog
          events={questLogEvents}
          nodes={graph.nodes}
          onClearLog={clearQuestLog}
          onClose={() => setLogOpen(false)}
        />
      ) : null}
    </div>
  )

  return (
    <QuestWorkspaceProvider
      graph={graph}
      statuses={statuses}
      manualStatuses={manualStatuses}
      progressByQuest={questProgress}
      tsunkit={tsunkit}
      rewardSource={rewardSource}
      equipTypes={EQUIP_TYPES}
      useItems={USE_ITEMS}
      trackedIds={trackedSet}
      questLogEvents={questLogEvents}
      onToggleTracking={handleToggleTracking}
      onSetStatus={handleSetStatus}
      onRestore={handleRestore}
    >
      <HoverPreviewProvider graph={graph} statuses={statuses} progress={questProgress}>
        {appBody}
      </HoverPreviewProvider>
    </QuestWorkspaceProvider>
  )
}
