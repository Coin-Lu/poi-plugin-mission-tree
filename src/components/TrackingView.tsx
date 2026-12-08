import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Card, NonIdealState } from '@blueprintjs/core'
import type {
  FilterState,
  QuestCategory,
  QuestGraph,
  QuestNodeData,
  QuestStatus,
  StatusInfo,
  TsunKitImport,
} from '../types.ts'
import { cloneDefaultFilter } from '../core/filter.ts'
import { incompleteIds } from '../core/chainFocus.ts'
import { layoutGraph } from '../core/layout.ts'
import { displayStatus } from '../core/status.ts'
import { FREQUENCY_META, STATUS_META } from '../core/statusMeta.ts'
import type { QuestProgress } from '../core/progress.ts'
import {
  filterTrackedGraph,
  nextSteps,
  summarizeTracking,
} from '../core/tracking.ts'
import { Toolbar } from './Toolbar.tsx'
import { GraphView } from './GraphView.tsx'
import type { GraphViewHandle } from './GraphView.tsx'
import { QuestDetails } from './QuestDetails.tsx'
import { QuestProgressTag } from './QuestProgressTag.tsx'
import { QuestStatusOrProgress } from './QuestStatusOrProgress.tsx'
import { RelationPopover } from './QuestRelationTip.tsx'
import { TrackStar } from './TrackStar.tsx'

interface TrackingViewProps {
  graph: QuestGraph
  statuses: Map<string, StatusInfo>
  summary: Record<QuestStatus, number>
  categoryCounts: Record<QuestCategory, number>
  manualStatuses: Record<string, QuestStatus>
  progress: Record<string, QuestProgress>
  tsunkit: TsunKitImport | null
  trackedIds: string[]
  onToggleTracking: (id: string) => void
  onSetStatus: (id: string, status: QuestStatus | null) => void
  onRestore: (id: string) => void
  onOpenGraph: (id: string, mode?: 'upstream' | 'downstream' | 'both') => void
  onOpenGraphView: () => void
  onClose: () => void
}

interface TrackingItemProps {
  node: QuestNodeData
  status: StatusInfo
  progress?: QuestProgress
  progressByQuest: Record<string, QuestProgress>
  graph: QuestGraph
  statuses: Map<string, StatusInfo>
  selected: boolean
  onSelect: (id: string) => void
  onRemove: (id: string) => void
}

interface TrackingNextRowProps {
  id: string
  graph: QuestGraph
  statuses: Map<string, StatusInfo>
  progress?: QuestProgress
  onSelect: (id: string) => void
}

function TrackingNextRow(props: TrackingNextRowProps): React.ReactElement {
  const node = props.graph.nodes.get(props.id)
  const info = props.statuses.get(props.id)
  const meta = STATUS_META[info ? displayStatus(info) : 'unknown']
  return (
    <RelationPopover
      id={props.id}
      graph={props.graph}
      statuses={props.statuses}
      progress={props.progress ? { [props.id]: props.progress } : {}}
    >
      <Button
        className="mt-track-next-row"
        variant="minimal"
        size="small"
        fill
        alignText="start"
        onClick={(event) => {
          event.stopPropagation()
          props.onSelect(props.id)
        }}
        aria-label={`${node?.wikiId || props.id} ${node?.title || '任务数据缺失'}，单击查看详情`}
      >
        <span className="mt-track-next-dot" style={{ background: meta.color }} />
        <span className="mt-track-next-id">{node?.wikiId || props.id}</span>
        <span className="mt-track-next-title">{node?.title || '（任务数据缺失）'}</span>
        {props.progress ? <QuestProgressTag progress={props.progress} /> : null}
      </Button>
    </RelationPopover>
  )
}

function TrackingItem(props: TrackingItemProps): React.ReactElement {
  const { node, status, progress, progressByQuest, graph, statuses } = props
  const frequency = FREQUENCY_META[node.frequency]
  const displayed = displayStatus(status)
  const next = nextSteps(graph, statuses, node.id)
  const completed = displayed === 'completed'

  return (
    <Card
      className={`mt-track-item${props.selected ? ' is-selected' : ''}`}
      interactive
      selected={props.selected}
      role="button"
      tabIndex={0}
      onClick={() => props.onSelect(node.id)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          props.onSelect(node.id)
        }
      }}
      aria-label={`${node.title}，${completed ? '已完成' : '未完成'}，单击在图里查看`}
    >
      <div className="mt-track-item-head">
        <QuestStatusOrProgress status={status} progress={progress} />
        <span className="mt-track-item-kicker">
          {node.wikiId} · {frequency.label}
        </span>
        <TrackStar tracked onToggle={() => props.onRemove(node.id)} />
      </div>
      <div className="mt-track-item-title">{node.title}</div>

      <div className="mt-track-item-next">
        {completed ? (
          <span className="mt-track-next-done">已完成，可手动移出追踪</span>
        ) : next.length ? (
          <>
            <span className="mt-track-next-label">下一步</span>
            <div className="mt-track-next-list">
              {next.map((id) => (
                <TrackingNextRow
                  key={id}
                  id={id}
                  graph={graph}
                  statuses={statuses}
                  progress={progressByQuest[id]}
                  onSelect={props.onSelect}
                />
              ))}
            </div>
          </>
        ) : (
          <span className="mt-track-next-ready">暂无可执行的下一步</span>
        )}
      </div>
    </Card>
  )
}

export function TrackingView(props: TrackingViewProps): React.ReactElement {
  const {
    graph,
    statuses,
    summary,
    categoryCounts,
    manualStatuses,
    progress,
    tsunkit,
    trackedIds,
  } = props
  const graphRef = useRef<GraphViewHandle>(null)
  const detailsRef = useRef<HTMLElement | null>(null)
  const [detailsInset, setDetailsInset] = useState(0)
  const [filter, setFilter] = useState<FilterState>(() => cloneDefaultFilter())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [focusRequest, setFocusRequest] = useState(0)
  const [fitRequest, setFitRequest] = useState(0)
  const [layoutVersion, setLayoutVersion] = useState(0)

  const trackedSet = useMemo(() => new Set(trackedIds), [trackedIds])
  const trackedKey = useMemo(() => trackedIds.join('\u0000'), [trackedIds])
  const visible = useMemo(
    () => filterTrackedGraph(graph, statuses, trackedIds, filter),
    [graph, statuses, trackedIds, filter]
  )
  const fitIds = useMemo(() => {
    const active = incompleteIds(visible.ids, statuses)
    return active.size > 0 ? active : visible.ids
  }, [visible.ids, statuses])
  const layout = useMemo(
    () => layoutGraph(graph, visible.ids),
    [graph.signature, visible.ids, layoutVersion]
  )
  const trackedQuests = useMemo(
    () =>
      trackedIds
        .map((id) => graph.nodes.get(id))
        .filter((node): node is QuestNodeData => Boolean(node && statuses.has(node.id))),
    [trackedIds, graph, statuses]
  )
  const stats = useMemo(
    () => summarizeTracking(graph, statuses, trackedIds),
    [graph, statuses, trackedIds]
  )
  const filterKey = useMemo(() => JSON.stringify(filter), [filter])
  const selectedNode = selectedId ? graph.nodes.get(selectedId) || null : null
  const selectedStatus = selectedId ? statuses.get(selectedId) || null : null

  useEffect(() => {
    if (!trackedIds.length) setSelectedId(null)
  }, [trackedIds.length])

  useEffect(() => {
    const timer = window.setTimeout(() => graphRef.current?.fit(), 40)
    return () => window.clearTimeout(timer)
  }, [trackedKey, filterKey, fitRequest])

  useEffect(() => {
    const element = detailsRef.current
    if (!selectedNode || !element) {
      setDetailsInset(0)
      return undefined
    }
    const update = (): void => {
      const rect = element.getBoundingClientRect()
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

  useEffect(() => {
    if (!selectedId) return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setSelectedId(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedId])

  const handleFilterChange = useCallback((next: FilterState) => {
    setFilter(next)
  }, [])

  const handleRemove = useCallback((id: string) => {
    props.onToggleTracking(id)
    setSelectedId((current) => (current === id ? null : current))
  }, [props])

  const handleRelayout = useCallback(() => {
    setLayoutVersion((value) => value + 1)
    setFitRequest((value) => value + 1)
  }, [])


  return (
    <div className="mt-tracking-view">
      <Toolbar
        mode="tracking"
        backLabel="← 任务列表"
        filter={filter}
        summary={summary}
        categoryCounts={categoryCounts}
        notice={null}
        onFilterChange={handleFilterChange}
        onBack={props.onClose}
        onOpenList={props.onClose}
        onOpenGraph={props.onOpenGraphView}
        trackingCount={props.trackedIds.length}
      />

      {trackedQuests.length === 0 ? (
        <div className="mt-tracking-empty">
          <NonIdealState
            icon="path-search"
            title="还没有追踪任务"
            description="返回任务列表，点击卡片右上角的 ☆ 添加追踪。"
            action={
              <Button size="small" onClick={props.onClose} text="返回任务列表" />
            }
          />
        </div>
      ) : (
        <div className="mt-tracking-body">
          <aside className="mt-tracking-panel" aria-label="追踪任务列表">
            <div className="mt-tracking-panel-head">
              <strong>追踪列表</strong>
              <span>{stats.total} 个</span>
            </div>
            <div className="mt-tracking-summary">
              <span>进行中 {stats.active}</span>
              <span>待推进 {stats.pending}</span>
              <span>已完成 {stats.completed}</span>
            </div>
            {stats.next.length ? (
              <div className="mt-tracking-next-summary">
                <span className="mt-track-next-label">当前下一步</span>
                <div className="mt-track-next-list">
                  {stats.next.map((id) => (
                    <TrackingNextRow
                      key={id}
                      id={id}
                      graph={graph}
                      statuses={statuses}
                      progress={progress[id]}
                      onSelect={(nextId) => {
                        setSelectedId(nextId)
                        setFocusRequest((value) => value + 1)
                      }}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-tracking-items">
              {trackedQuests.map((node) => {
                const status = statuses.get(node.id)
                if (!status) return null
                return (
                  <TrackingItem
                    key={node.id}
                    node={node}
                    status={status}
                    progress={progress[node.id]}
                    progressByQuest={progress}
                    graph={graph}
                    statuses={statuses}
                    selected={selectedId === node.id}
                    onSelect={(id) => {
                      setSelectedId(id)
                      setFocusRequest((value) => value + 1)
                    }}
                    onRemove={handleRemove}
                  />
                )
              })}
            </div>
          </aside>

          <div className={`mt-tracking-graph${selectedNode ? ' is-details-open' : ''}`}>
            <GraphView
              ref={graphRef}
              graph={graph}
              layout={layout}
              visible={visible}
              fitIds={fitIds}
              fitInsetRight={detailsInset}
              statuses={statuses}
              filter={filter}
              trackedIds={trackedSet}
              dimCompleted
              selectedId={selectedId}
              focusRequest={focusRequest}
              onSelect={setSelectedId}
              onRelayout={handleRelayout}
            />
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
                  tracked={trackedSet.has(selectedNode.id)}
                  onToggleTracking={props.onToggleTracking}
                  onSelect={setSelectedId}
                  onSetStatus={props.onSetStatus}
                  onRestore={props.onRestore}
                  onSetTarget={(id) => props.onOpenGraph(id, 'upstream')}
                  onClose={() => setSelectedId(null)}
                />
              ) : null}
            </aside>
          </div>
        </div>
      )}
    </div>
  )
}
