import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ChainMode,
  FilterState,
  QuestCategory,
  QuestDataset,
  QuestStatus,
} from '../types.ts'
import { resolveQuestSearch } from '../core/search.ts'
import { matchingRewardQuestIds } from '../core/rewardFilter.ts'
import {
  chainScope,
  cloneDefaultFilter,
  filterFitKey,
  filterMatchIds,
  hasNarrowingFilter,
  scopeGraph,
  toggleChainDirection,
} from '../core/filter.ts'
import { layoutGraph } from '../core/layout.ts'
import { chainFocusIds, incompleteIds } from '../core/chainFocus.ts'
import { Toolbar } from './Toolbar.tsx'
import { GraphView } from './GraphView.tsx'
import type { GraphViewHandle, GraphViewTransform } from './GraphView.tsx'
import { scopeViewTransition } from '../core/scopeView.ts'
import { QuestDetails } from './QuestDetails.tsx'
import { useQuestWorkspace } from './QuestWorkspace.tsx'
import { useDetailsDrawer } from '../hooks/useDetailsDrawer.ts'

interface TaskGraphViewProps {
  dataset: QuestDataset
  summary: Record<QuestStatus, number>
  categoryCounts: Record<QuestCategory, number>
  initialTargetId: string | null
  initialChainMode?: ChainMode
  onOpenTracking: () => void
  onOpenList: () => void
  onClose: () => void
  onOpenData: () => void
}

export function TaskGraphView(props: TaskGraphViewProps): React.ReactElement {
  const {
    dataset,
    summary,
    categoryCounts,
    initialTargetId,
    initialChainMode = 'upstream',
  } = props
  const { graph, statuses, trackedIds, tsunkit, rewardSource } = useQuestWorkspace()
  const graphRef = useRef<GraphViewHandle>(null)
  const [layoutVersion, setLayoutVersion] = useState(0)
  const [filter, setFilter] = useState<FilterState>(() => {
    const base = cloneDefaultFilter()
    return initialTargetId
      ? {
          ...base,
          scope: chainScope(initialTargetId, initialChainMode),
        }
      : base
  })
  const [selectedId, setSelectedId] = useState<string | null>(initialTargetId)
  const [focusRequest, setFocusRequest] = useState(initialTargetId ? 1 : 0)
  const [fitRequest, setFitRequest] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [searchMatches, setSearchMatches] = useState<ReadonlySet<string>>(() => new Set())
  const [searchQuery, setSearchQuery] = useState('')
  const [matchIndex, setMatchIndex] = useState(0)
  const savedAllView = useRef<GraphViewTransform | null>(null)
  const pendingRestore = useRef<GraphViewTransform | null>(null)
  const fitKey = filterFitKey(filter)

  const rewardQuestIds = useMemo(
    () =>
      filter.reward
        ? matchingRewardQuestIds(rewardSource, filter.reward, graph.nodes.keys())
        : null,
    [rewardSource, filter.reward, graph]
  )
  // Only the chain scope hides nodes. Narrowing filters are rendered as
  // highlights through the same path as search matches.
  const visible = useMemo(() => scopeGraph(graph, filter), [graph, filter])
  const filterMatches = useMemo(
    () =>
      hasNarrowingFilter(filter)
        ? filterMatchIds(graph, statuses, filter, visible.ids, rewardQuestIds)
        : new Set<string>(),
    [graph, statuses, filter, visible.ids, rewardQuestIds]
  )
  const highlightIds = useMemo(() => {
    const ids = new Set<string>(searchMatches)
    for (const id of filterMatches) ids.add(id)
    return ids
  }, [searchMatches, filterMatches])
  useEffect(() => {
    if (rewardSource || !filter.reward) return
    setFilter((current) => (current.reward ? { ...current, reward: null } : current))
  }, [rewardSource, filter.reward])
  // Only matches the current filters leave visible are worth stepping through:
  // centering on a node that is not rendered would just move the canvas.
  const matchIds = useMemo(
    () => [...searchMatches].filter((id) => visible.ids.has(id)),
    [searchMatches, visible.ids]
  )
  const currentMatchIndex = matchIds.length ? matchIndex % matchIds.length : 0
  const chainIds = useMemo(
    () => chainFocusIds(graph, statuses, filter, visible),
    [graph, statuses, filter, visible]
  )
  const fitIds = useMemo(() => {
    if (filter.scope.kind === 'all') return chainIds
    const active = incompleteIds(chainIds, statuses)
    // If the chain has no incomplete nodes, keep the full chain visible.
    return active.size > 0 ? active : chainIds
  }, [chainIds, filter.scope.kind, statuses])
  const layoutIds = filter.scope.kind === 'chain' ? visible.ids : undefined
  const layout = useMemo(
    () => layoutGraph(graph, layoutIds),
    [graph.signature, layoutVersion, filter.scope.kind, layoutIds]
  )

  useEffect(() => {
    // Returning to the full graph should restore the exact view the user left.
    const restore = pendingRestore.current
    if (restore) {
      pendingRestore.current = null
      const timer = window.setTimeout(() => graphRef.current?.restoreView(restore), 0)
      return () => window.clearTimeout(timer)
    }
    // Refit after a scope or chain change so a small chain is not shown at the
    // stale full-graph zoom level. Status filters do not change the key.
    const timer = window.setTimeout(() => graphRef.current?.fit(), 40)
    return () => window.clearTimeout(timer)
  }, [fitKey, fitRequest])
  const selectedNode = selectedId ? graph.nodes.get(selectedId) || null : null
  const selectedStatus = selectedId ? statuses.get(selectedId) || null : null
  const closeDetails = useCallback(() => setSelectedId(null), [])
  const { detailsRef, detailsInset } = useDetailsDrawer(Boolean(selectedNode), closeDetails)

  const handleSelect = useCallback((id: string | null) => setSelectedId(id), [])

  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const handleFilterChange = useCallback(
    (next: FilterState) => {
      const transition = scopeViewTransition(filter.scope.kind, next.scope.kind)
      if (transition === 'capture') {
        savedAllView.current = graphRef.current?.getView() ?? null
      } else if (transition === 'restore') {
        pendingRestore.current = savedAllView.current
      }
      setFilter(next)
      setNotice(null)
    },
    [filter.scope.kind]
  )

  const handleToggleChain = useCallback(
    (direction: 'pre' | 'post') => {
      const next = toggleChainDirection(filter, direction, selectedId)
      if (!next) {
        setNotice('请先选择一个任务，或在顶部输入任务编号搜索。')
        return
      }
      handleFilterChange(next)
    },
    [filter, selectedId, handleFilterChange]
  )

  const focusChain = useCallback(
    (id: string, mode: 'upstream' | 'downstream') => {
      if (filter.scope.kind === 'all') savedAllView.current = graphRef.current?.getView() ?? null
      const base = cloneDefaultFilter()
      setFilter({
        ...base,
        scope: chainScope(id, mode),
      })
      setSelectedId(id)
      setFocusRequest((value) => value + 1)
      setFitRequest((value) => value + 1)
      setNotice(null)
    },
    [filter.scope.kind]
  )

  const handleSearch = useCallback(
    (raw: string) => {
      const query = raw.trim().replace(/^#/, '')
      if (!query) {
        setSearchMatches(new Set())
        setSearchQuery('')
        setNotice('请输入任务编号、Wiki 编号、任务名称或奖励内容。')
        return
      }
      const result = resolveQuestSearch(dataset, graph, query)
      if (result.kind === 'none') {
        setSearchMatches(new Set())
        setSearchQuery('')
        setNotice(`未找到任务：${query}。不会创建猜测节点。`)
        return
      }
      if (result.kind === 'unique') {
        setSearchMatches(new Set())
        setSearchQuery(query)
        setMatchIndex(0)
        focusChain(result.matches[0].id, 'upstream')
        return
      }
      setSearchMatches(new Set(result.matches.map((node) => node.id)))
      setSearchQuery(query)
      setMatchIndex(0)
      setFilter((current) =>
        current.scope.kind === 'all' ? current : { ...current, scope: { kind: 'all' } }
      )
      setNotice(`找到 ${result.matches.length} 个匹配任务，已高亮；可用“上一个 / 下一个”逐个定位。`)
    },
    [dataset, graph, focusChain]
  )

  const handleClearSearch = useCallback(() => {
    setSearchMatches(new Set())
    setSearchQuery('')
    setMatchIndex(0)
    setNotice(null)
  }, [])

  const handleStepMatch = useCallback(
    (delta: number) => {
      if (!matchIds.length) return
      const next = (matchIndex + delta + matchIds.length) % matchIds.length
      const id = matchIds[next]
      setMatchIndex(next)
      setSelectedId(id)
      graphRef.current?.focus(id)
    },
    [matchIds, matchIndex]
  )
  const handleRelayout = useCallback(() => {
    setLayoutVersion((value) => value + 1)
    setFitRequest((value) => value + 1)
  }, [])

  return (
    <div className="mt-graph-view">
      <Toolbar
        mode="graph"
        filter={filter}
        summary={summary}
        categoryCounts={categoryCounts}
        onFilterChange={handleFilterChange}
        onSearch={handleSearch}
        onClearSearch={handleClearSearch}
        onStepMatch={handleStepMatch}
        searchMatchCount={matchIds.length}
        searchMatchIndex={currentMatchIndex}
        onToggleChain={handleToggleChain}
        onOpenList={props.onOpenList}
        onOpenTracking={props.onOpenTracking}
        onOpenGraph={() => handleFilterChange({ ...filter, scope: { kind: 'all' } })}
        onOpenData={props.onOpenData}
        trackingCount={trackedIds.size}
      />
      <div className={`mt-body${selectedNode ? ' is-details-open' : ''}`}>
        <GraphView
          ref={graphRef}
          graph={graph}
          layout={layout}
          visible={visible}
          fitIds={fitIds}
          fitInsetRight={detailsInset}
          statuses={statuses}
          filter={filter}
          tsunkit={tsunkit}
          trackedIds={trackedIds}
          searchMatchIds={highlightIds}
          searchQuery={searchQuery}
          notice={notice}
          targetId={filter.scope.kind === 'chain' ? filter.scope.targetId : null}
          selectedId={selectedId}
          focusRequest={focusRequest}
          onSelect={handleSelect}
          onRelayout={handleRelayout}
        />
        {/* Keep the drawer shell mounted. Adding or removing a composited
            overlay over the SVG made Chromium drop the node layer for a frame
            on some Linux/GPU combinations. Only its contents and transform
            change here. */}
        <aside
          ref={detailsRef}
          className={`mt-details${selectedNode ? ' is-open' : ''}`}
          aria-label="任务详情"
          aria-hidden={!selectedNode}
        >
          {selectedNode && selectedStatus ? (
            <QuestDetails
              key={selectedNode.id}
              node={selectedNode}
              status={selectedStatus}
              searchQuery={searchQuery}
              onSelect={setSelectedId}
              onSetTarget={(id) => focusChain(id, 'upstream')}
              onClose={() => setSelectedId(null)}
            />
          ) : null}
        </aside>
      </div>
    </div>
  )
}
