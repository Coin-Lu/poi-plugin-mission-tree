import React from 'react'
import { Button, Card, NonIdealState } from '@blueprintjs/core'
import type { QuestGraph, QuestNodeData, StatusInfo } from '../types.ts'
import { displayStatus } from '../core/status.ts'
import { FREQUENCY_META, STATUS_META } from '../core/statusMeta.ts'
import type { QuestProgress } from '../core/progress.ts'
import { nextSteps, type TrackingStats } from '../core/tracking.ts'
import { QuestProgressTag } from './QuestProgressTag.tsx'
import { QuestStatusOrProgress } from './QuestStatusOrProgress.tsx'
import { RelationPopover } from './QuestRelationTip.tsx'
import { TrackStar } from './TrackStar.tsx'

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
  const meta = STATUS_META[displayStatus(info)]
  return (
    <RelationPopover id={props.id} graph={props.graph}>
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

export interface TrackingPanelProps {
  graph: QuestGraph
  statuses: Map<string, StatusInfo>
  progressByQuest: Record<string, QuestProgress>
  trackedQuests: QuestNodeData[]
  stats: TrackingStats
  selectedId: string | null
  onSelect: (id: string) => void
  onRemove: (id: string) => void
}

export function TrackingPanel(props: TrackingPanelProps): React.ReactElement {
  const { graph, statuses, progressByQuest, trackedQuests, stats, selectedId } = props
  return (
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
                progress={progressByQuest[id]}
                onSelect={props.onSelect}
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
              progress={progressByQuest[node.id]}
              progressByQuest={progressByQuest}
              graph={graph}
              statuses={statuses}
              selected={selectedId === node.id}
              onSelect={props.onSelect}
              onRemove={props.onRemove}
            />
          )
        })}
      </div>
    </aside>
  )
}

export function TrackingEmptyState(props: { onOpenList: () => void }): React.ReactElement {
  return (
    <div className="mt-tracking-empty">
      <NonIdealState
        icon="path-search"
        title="还没有追踪任务"
        description="返回任务列表，点击卡片右上角的 ☆ 添加追踪。"
        action={<Button size="small" onClick={props.onOpenList} text="返回任务列表" />}
      />
    </div>
  )
}
