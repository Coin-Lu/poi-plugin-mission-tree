import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useSelector } from 'react-redux'
import questData from '../data/quests.json'
import type {
  ChainMode,
  FilterState,
  InferenceSettings,
  QuestCategory,
  QuestDataset,
  QuestStatus,
  RawQuestData,
  TsunKitImport,
} from './types.ts'
import { PACKAGE_NAME } from './constants.ts'
import { PLUGIN_STYLESHEET_HREF } from './stylesheet.ts'
import {
  selectAdmiralLevel,
  selectPendingListProgress,
  selectPluginSnapshot,
} from './core/pluginState.ts'
import { parseQuestData } from './core/data.ts'
import { buildGraph } from './core/graph.ts'
import { computeStatuses, summarizeStatuses } from './core/status.ts'
import { ALL_CATEGORIES } from './core/category.ts'
import { filterListQuests } from './core/list.ts'
import { summarizeQuestRecords } from './core/progress.ts'
import { cloneListFilter } from './core/filter.ts'
import { loadTrackedIds, saveTrackedIds, toggleTracked } from './core/tracking.ts'
import { loadSettings, resolveAssumeAbsentCompleted, saveSettings } from './core/settings.ts'
import {
  loadOverrides,
  manualStatusMap,
  restoreQuest,
  saveOverrides,
  setManualStatus,
} from './core/overrides.ts'
import { useQuestSnapshot } from './hooks/useQuestSnapshot.ts'
import {
  clearTsunKitImport,
  countMatchedTsunKitQuests,
  loadTsunKitImport,
  saveTsunKitImport,
} from './core/tsunkit.ts'
import { HoverPreviewProvider } from './components/HoverPreview.tsx'
import { Toolbar } from './components/Toolbar.tsx'
import { QuestList } from './components/QuestList.tsx'
import { TaskGraphView } from './components/TaskGraphView.tsx'
import { TrackingView } from './components/TrackingView.tsx'
import { Legend } from './components/Legend.tsx'
import { DataDialog } from './components/DataDialog.tsx'
import './styles.css'

const DATASET: QuestDataset = parseQuestData(questData as unknown as RawQuestData)

function timeLabel(at: number | null): string {
  if (!at) return '尚未收到'
  return new Date(at).toLocaleTimeString()
}

export function App(): React.ReactElement {
  // POI wraps plugin reducers as state.ext[packageName]._; selectPluginSnapshot
  // accepts both the wrapped and flat shapes.
  const snapshot = useSelector((state: any) => selectPluginSnapshot(state?.ext?.[PACKAGE_NAME]))
  const pendingList = useSelector((state: any) =>
    selectPendingListProgress(state?.ext?.[PACKAGE_NAME])
  )
  const admiralLevel = useSelector((state: any) => selectAdmiralLevel(state?.info?.basic))
  const activeQuests = useSelector((state: any) => state?.info?.quests?.activeQuests)
  const questRecords = useSelector((state: any) => state?.info?.quests?.records)
  // POI keeps the accepted count from every questlist response (not just the
  // all-quests tab) and decrements it when a reward is claimed, so it is the
  // live number; the snapshot only carries the count of the last full list.
  const activeNum = useSelector((state: any) => {
    const value = Number(state?.info?.quests?.activeNum)
    return Number.isFinite(value) && value >= 0 ? value : null
  })
  const activeCapacity = useSelector(
    (state: any) => Number(state?.info?.quests?.activeCapacity) || 5
  )

  const {
    snapshot: effectiveSnapshot,
    observed,
    cachedAt,
    clearObserved,
  } = useQuestSnapshot(
    snapshot,
    DATASET,
    activeQuests
  )

  const [statusOverrides, setStatusOverrides] = useState(() => loadOverrides())
  const [inference, setInference] = useState<InferenceSettings>(() => loadSettings())
  const manualStatuses = useMemo(() => manualStatusMap(statusOverrides), [statusOverrides])
  const aggressiveInference = useMemo(
    () => resolveAssumeAbsentCompleted(inference, admiralLevel),
    [inference, admiralLevel]
  )
  const [trackedIds, setTrackedIds] = useState<string[]>(() => loadTrackedIds())
  const [tsunkit, setTsunKit] = useState<TsunKitImport | null>(() => loadTsunKitImport())
  useEffect(() => {
    saveOverrides(statusOverrides)
  }, [statusOverrides])
  useEffect(() => {
    saveSettings(inference)
  }, [inference])
  useEffect(() => {
    saveTrackedIds(trackedIds)
  }, [trackedIds])
  const trackedSet = useMemo(() => new Set(trackedIds), [trackedIds])

  const tsunkitMatched = useMemo(
    () => countMatchedTsunKitQuests(tsunkit, DATASET.nodes.keys()),
    [tsunkit]
  )

  const graph = useMemo(() => buildGraph(DATASET, effectiveSnapshot), [effectiveSnapshot])
  const statuses = useMemo(
    () =>
      computeStatuses(graph, {
        snapshot: effectiveSnapshot,
        observed,
        manual: statusOverrides.statuses,
        settings: { assumeAbsentCompleted: aggressiveInference },
      }),
    [graph, effectiveSnapshot, observed, statusOverrides.statuses, aggressiveInference]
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

  const [view, setView] = useState<'list' | 'graph' | 'tracking'>('list')
  const [graphTargetId, setGraphTargetId] = useState<string | null>(null)
  const [graphReturnView, setGraphReturnView] = useState<'list' | 'tracking'>('list')
  const [graphChainMode, setGraphChainMode] = useState<ChainMode>('upstream')
  const [listFilter, setListFilter] = useState<FilterState>(() => cloneListFilter())
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [queryNotice, setQueryNotice] = useState<string | null>(null)
  const [dataOpen, setDataOpen] = useState(false)

  const listQuests = useMemo(
    () => filterListQuests(graph, statuses, listFilter),
    [graph, statuses, listFilter]
  )
  const listSearchActive = Boolean(listFilter.search.trim())
  const listSearchFeedback = listSearchActive
    ? listQuests.length > 0
      ? `找到 ${listQuests.length} 个任务`
      : '当前筛选下没有匹配任务'
    : '输入任务编号、Wiki 编号或名称进行搜索'

  useEffect(() => {
    if (!queryNotice) return undefined
    const timer = window.setTimeout(() => setQueryNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [queryNotice])

  const handleFilterChange = useCallback((next: FilterState) => {
    setListFilter(next)
    setQueryNotice(null)
  }, [])

  const handleSearch = useCallback(
    (raw: string) => {
      const query = raw.trim().replace(/^#/, '')
      setListFilter({ ...listFilter, search: query })
      setQueryNotice(null)
    },
    [listFilter]
  )

  const handleListQueryChange = useCallback((raw: string) => {
    setListFilter((current) => ({ ...current, search: raw }))
    setQueryNotice(null)
  }, [])

  const handleSetStatus = useCallback(
    (id: string, status: QuestStatus | null) => {
      setStatusOverrides(setManualStatus(statusOverrides, id, status))
    },
    [statusOverrides]
  )

  const handleRestore = useCallback(
    (id: string) => {
      setStatusOverrides(restoreQuest(statusOverrides, id))
    },
    [statusOverrides]
  )

  const handleToggleCard = useCallback((id: string) => {
    setExpandedId((current) => (current === id ? null : id))
  }, [])

  const handleToggleTracking = useCallback((id: string) => {
    setTrackedIds((current) => toggleTracked(current, id))
  }, [])

  const handleImportTsunKit = useCallback((data: TsunKitImport): boolean => {
    if (!saveTsunKitImport(data)) return false
    setTsunKit(data)
    return true
  }, [])

  const handleClearTsunKit = useCallback(() => {
    clearTsunKitImport()
    setTsunKit(null)
  }, [])

  const openGraph = useCallback(
    (
      targetId: string | null,
      returnView: 'list' | 'tracking' = 'list',
      chainMode: ChainMode = 'upstream'
    ) => {
      setGraphTargetId(targetId)
      setGraphChainMode(chainMode)
      setGraphReturnView(returnView)
      setView('graph')
    },
    []
  )

  const handleOpenChain = useCallback((id: string) => openGraph(id), [openGraph])

  const openList = useCallback(() => {
    setView('list')
    setGraphTargetId(null)
    setGraphReturnView('list')
  }, [])

  const closeGraph = useCallback(() => {
    setView(graphReturnView)
    setGraphTargetId(null)
    setGraphReturnView('list')
  }, [graphReturnView])

  const activeCount = summary.active

  const appBody = (
    <div className="mt-app">
      {PLUGIN_STYLESHEET_HREF ? (
        <link rel="stylesheet" href={PLUGIN_STYLESHEET_HREF} />
      ) : null}

      {view === 'tracking' ? (
        <TrackingView
          graph={graph}
          statuses={statuses}
          summary={summary}
          categoryCounts={categoryCounts}
          manualStatuses={manualStatuses}
          progress={questProgress}
          tsunkit={tsunkit}
          trackedIds={trackedIds}
          onToggleTracking={handleToggleTracking}
          onSetStatus={handleSetStatus}
          onRestore={handleRestore}
          onOpenGraph={(id, mode = 'upstream') => openGraph(id, 'tracking', mode)}
          onOpenGraphView={() => openGraph(null, 'tracking')}
          onClose={openList}
        />
      ) : view === 'graph' ? (
        <TaskGraphView
          dataset={DATASET}
          graph={graph}
          statuses={statuses}
          summary={summary}
          categoryCounts={categoryCounts}
          manualStatuses={manualStatuses}
          progress={questProgress}
          tsunkit={tsunkit}
          initialTargetId={graphTargetId}
          initialChainMode={graphChainMode}
          trackedIds={trackedSet}
          backLabel={graphReturnView === 'tracking' ? '← 任务追踪' : '← 任务列表'}
          onSetStatus={handleSetStatus}
          onRestore={handleRestore}
          onToggleTracking={handleToggleTracking}
          onOpenTracking={() => setView('tracking')}
          onOpenList={openList}
          onClose={closeGraph}
        />
      ) : (
        <>
          <Toolbar
            mode="list"
            filter={listFilter}
            summary={summary}
            categoryCounts={categoryCounts}
            notice={queryNotice}
            onFilterChange={handleFilterChange}
            onSearch={handleSearch}
            onQueryChange={handleListQueryChange}
            onOpenList={openList}
            onOpenGraph={() => openGraph(null)}
            onOpenTracking={() => setView('tracking')}
            trackingCount={trackedIds.length}
          />

          <div className="mt-syncbar">
            <span
              className={
                cachedAt ? 'mt-sync-cached' : effectiveSnapshot ? 'mt-sync-ok' : 'mt-sync-wait'
              }
              title={
                cachedAt
                  ? '当前显示来自本地缓存；收到新的任务列表后会自动更新'
                  : undefined
              }
            >
              {cachedAt ? '使用本地缓存' : effectiveSnapshot ? '任务列表已同步' : '等待任务列表'}
            </span>
            <span>
              最后响应：{timeLabel(effectiveSnapshot?.at ?? null)}
              {effectiveSnapshot?.tabId !== null && effectiveSnapshot?.tabId !== undefined
                ? ` · 页签 ${effectiveSnapshot.tabId}`
                : ''}
            </span>
            {pendingList ? (
              <span
                className="mt-sync-cached"
                title="响应没有覆盖“全部”页签的全部任务，收到完整列表前不更新状态"
              >
                列表不完整（{pendingList.received}/{pendingList.total}），暂不更新状态
              </span>
            ) : null}
            {cachedAt ? <span>缓存于 {timeLabel(cachedAt)}</span> : null}
            <span title="已接受任务数 / 当前可接受任务上限">
              已接受 {activeNum ?? effectiveSnapshot?.execCount ?? activeCount} / 可接受上限{' '}
              {activeCapacity}
            </span>
            <span className="mt-spacer" />
            {graph.cycles.length ? (
              <span className="mt-sync-danger">检测到 {graph.cycles.length} 个循环依赖，布局已临时断开</span>
            ) : null}
            {effectiveSnapshot ? null : (
              <span className="mt-sync-hint">打开游戏任务面板后，本插件会自动接收并合并各页签的任务状态。</span>
            )}
            <span className="mt-sync-search" role="status" aria-live="polite">
              {listSearchFeedback}
            </span>
          </div>

          <QuestList
            quests={listQuests}
            progress={questProgress}
            graph={graph}
            statuses={statuses}
            manualStatuses={manualStatuses}
            tsunkit={tsunkit}
            expandedId={expandedId}
            trackedIds={trackedSet}
            searchQuery={listFilter.search}
            onToggle={handleToggleCard}
            onToggleTracking={handleToggleTracking}
            onOpenChain={handleOpenChain}
            onSetStatus={handleSetStatus}
            onRestore={handleRestore}
          />

          <Legend onOpenData={() => setDataOpen(true)} />
        </>
      )}

      {dataOpen ? (
        <DataDialog
          dataset={DATASET}
          settings={inference}
          admiralLevel={admiralLevel}
          onChangeSettings={setInference}
          observed={observed}
          tsunkit={tsunkit}
          tsunkitMatched={tsunkitMatched}
          onImportTsunKit={handleImportTsunKit}
          onClearTsunKit={handleClearTsunKit}
          onClose={() => setDataOpen(false)}
          onClearObserved={clearObserved}
        />
      ) : null}
    </div>
  )

  return (
    <HoverPreviewProvider graph={graph} statuses={statuses} progress={questProgress}>
      {appBody}
    </HoverPreviewProvider>
  )
}
