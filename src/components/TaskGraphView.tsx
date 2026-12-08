import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ChainMode,
  FilterState,
  QuestCategory,
  QuestDataset,
  QuestGraph,
  QuestStatus,
  StatusInfo,
  TsunKitImport,
} from '../types.ts'
import { resolveQuestSearch } from '../core/search.ts'
import { chainSelection, cloneDefaultFilter, filterFitKey, filterGraph } from '../core/filter.ts'
import { layoutGraph } from '../core/layout.ts'
import { chainFocusIds, incompleteIds } from '../core/chainFocus.ts'
import { Toolbar } from './Toolbar.tsx'
import { GraphView } from './GraphView.tsx'
import type { GraphViewHandle, GraphViewTransform } from './GraphView.tsx'
import { scopeViewTransition } from '../core/scopeView.ts'
import type { QuestProgress } from '../core/progress.ts'
import { QuestDetails } from './QuestDetails.tsx'

interface TaskGraphViewProps {
  dataset: QuestDataset
  graph: QuestGraph
  statuses: Map<string, StatusInfo>
  summary: Record<QuestStatus, number>
  categoryCounts: Record<QuestCategory, number>
  manualStatuses: Record<string, QuestStatus>
  progress: Record<string, QuestProgress>
  tsunkit: TsunKitImport | null
  initialTargetId: string | null
  initialChainMode?: ChainMode
  trackedIds: ReadonlySet<string>
  backLabel?: string
  onOpenTracking: () => void
  onSetStatus: (id: string, status: QuestStatus | null) => void
  onRestore: (id: string) => void
  onToggleTracking: (id: string) => void
  onOpenList: () => void
  onClose: () => void
}

export function TaskGraphView(props: TaskGraphViewProps): React.ReactElement {
  const {
    dataset,
    graph,
    statuses,
    summary,
    categoryCounts,
    manualStatuses,
    progress,
    tsunkit,
    initialTargetId,
    initialChainMode = 'upstream',
  } = props
  const graphRef = useRef<GraphViewHandle>(null)
  const detailsRef = useRef<HTMLElement | null>(null)
  const [detailsInset, setDetailsInset] = useState(0)
  const [layoutVersion, setLayoutVersion] = useState(0)
  const [filter, setFilter] = useState<FilterState>(() => {
    const base = cloneDefaultFilter()
    return initialTargetId
      ? {
          ...base,
          scope: 'chain',
          ...chainSelection(initialChainMode),
          targetId: initialTargetId,
        }
      : base
  })
  const [selectedId, setSelectedId] = useState<string | null>(initialTargetId)
  const [focusRequest, setFocusRequest] = useState(initialTargetId ? 1 : 0)
  const [fitRequest, setFitRequest] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [searchMatches, setSearchMatches] = useState<ReadonlySet<string>>(() => new Set())
  const [searchQuery, setSearchQuery] = useState('')
  const savedAllView = useRef<GraphViewTransform | null>(null)
  const pendingRestore = useRef<GraphViewTransform | null>(null)
  const fitKey = filterFitKey(filter)

  const visible = useMemo(() => filterGraph(graph, statuses, filter), [graph, statuses, filter])
  const chainIds = useMemo(
    () => chainFocusIds(graph, statuses, filter, visible),
    [graph, statuses, filter, visible]
  )
  const fitIds = useMemo(() => {
    if (filter.scope === 'all') return chainIds
    const active = incompleteIds(chainIds, statuses)
    // If the chain has no incomplete nodes, keep the full chain visible.
    return active.size > 0 ? active : chainIds
  }, [chainIds, filter.scope, statuses])
  const layoutIds = filter.scope === 'chain' ? visible.ids : undefined
  const layout = useMemo(
    () => layoutGraph(graph, layoutIds),
    [graph.signature, layoutVersion, filter.scope, layoutIds]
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

  useEffect(() => {
    const element = detailsRef.current
    if (!selectedNode || !element) {
      setDetailsInset(0)
      return undefined
    }
    const update = (): void => {
      const rect = element.getBoundingClientRect()
      // On narrow screens the drawer becomes a bottom sheet. In that layout
      // it does not steal horizontal room from the graph.
      const isSideSheet = rect.width > 0 && rect.width < window.innerWidth * 0.8
      setDetailsInset(isSideSheet ? Math.round(rect.width) : 0)
    }
    update()
    window.addEventListener('resize', update)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(element)
    return () => {
      window.removeEventListener('resize', update)
      observer?.disconnect()
    }
  }, [selectedNode])

  const handleSelect = useCallback((id: string | null) => setSelectedId(id), [])

  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!selectedId) return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setSelectedId(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedId])

  const handleFilterChange = useCallback(
    (next: FilterState) => {
      let adjusted = next
      if (adjusted.scope === 'chain' && !adjusted.targetId) {
        const target = selectedId || filter.targetId
        if (!target) {
          setNotice('请先选择一个任务，或在顶部输入任务编号搜索。')
          return
        }
        adjusted = { ...adjusted, targetId: target }
      }
      if (adjusted.scope === 'all') adjusted = { ...adjusted, targetId: null }
      const transition = scopeViewTransition(filter.scope, adjusted.scope)
      if (transition === 'capture') {
        savedAllView.current = graphRef.current?.getView() ?? null
      } else if (transition === 'restore') {
        pendingRestore.current = savedAllView.current
      }
      setFilter(adjusted)
      setNotice(null)
    },
    [filter.scope, filter.targetId, selectedId]
  )

  const focusChain = useCallback((id: string, mode: 'upstream' | 'downstream') => {
    if (filter.scope === 'all') savedAllView.current = graphRef.current?.getView() ?? null
    const base = cloneDefaultFilter()
    setFilter({
      ...base,
      scope: 'chain',
      ...chainSelection(mode),
      targetId: id,
    })
    setSelectedId(id)
    setFocusRequest((value) => value + 1)
    setFitRequest((value) => value + 1)
    setNotice(null)
  }, [filter.scope])

  const handleSearch = useCallback(
    (raw: string) => {
      const query = raw.trim().replace(/^#/, '')
      if (!query) {
        setSearchMatches(new Set())
        setSearchQuery('')
        setNotice('请输入任务编号、Wiki 编号或任务名称。')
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
        focusChain(result.matches[0].id, 'upstream')
        return
      }
      setSearchMatches(new Set(result.matches.map((node) => node.id)))
      setSearchQuery(query)
      setFilter((current) =>
        current.scope === 'all' ? current : { ...current, scope: 'all', targetId: null }
      )
      setNotice(`找到 ${result.matches.length} 个匹配任务，已高亮；点击任务查看详情。`)
    },
    [dataset, graph, focusChain]
  )

  const handleRelayout = useCallback(() => {
    setLayoutVersion((value) => value + 1)
    setFitRequest((value) => value + 1)
  }, [])

  return (
    <div className="mt-graph-view">
      <Toolbar
        mode="graph"
        backLabel={props.backLabel || '← 任务列表'}
        filter={filter}
        summary={summary}
        categoryCounts={categoryCounts}
        notice={null}
        onFilterChange={handleFilterChange}
        onSearch={handleSearch}
        onBack={props.onClose}
        onOpenList={props.onOpenList}
        onOpenTracking={props.onOpenTracking}
        trackingCount={props.trackedIds.size}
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
          trackedIds={props.trackedIds}
          searchMatchIds={searchMatches}
          searchQuery={searchQuery}
          notice={notice}
          targetId={filter.targetId}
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
              graph={graph}
              statuses={statuses}
              manualStatus={manualStatuses[selectedNode.id]}
              progress={progress[selectedNode.id]}
              progressByQuest={progress}
              tsunkit={tsunkit}
              tracked={props.trackedIds.has(selectedNode.id)}
              searchQuery={searchQuery}
              onToggleTracking={props.onToggleTracking}
              onSelect={setSelectedId}
              onSetStatus={props.onSetStatus}
              onRestore={props.onRestore}
              onSetTarget={(id) => focusChain(id, 'upstream')}
              onClose={() => setSelectedId(null)}
            />
          ) : null}
        </aside>
      </div>
    </div>
  )
}
