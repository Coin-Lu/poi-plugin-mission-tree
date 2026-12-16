import React from 'react'
import type { QuestGraph, QuestNodeData, StatusInfo } from '../types.ts'
import { FREQUENCY_META, STATUS_META } from '../core/statusMeta.ts'
import { displayStatus } from '../core/status.ts'
import { categoryIcon, categoryMeta } from '../core/category.ts'
import type { QuestProgress } from '../core/progress.ts'
import { provenanceLines } from '../core/provenance.ts'
import { QuestDetailBody } from './QuestDetailBody.tsx'
import { HighlightText } from './HighlightText.tsx'
import { HelpTip } from './HelpTip.tsx'
import { QuestDiffIndicator } from './QuestDiffIndicator.tsx'
import { RelationPopover } from './QuestRelationTip.tsx'
import { QuestStatusOrProgress } from './QuestStatusOrProgress.tsx'
import { TrackStar } from './TrackStar.tsx'
import { useQuestWorkspace } from './QuestWorkspace.tsx'

interface QuestCardProps {
  node: QuestNodeData
  status: StatusInfo
  expanded: boolean
  searchQuery: string
  onToggle: (id: string) => void
  onOpenChain: (id: string) => void
}

function relationLabel(graph: QuestGraph, id: string): string {
  const node = graph.nodes.get(id)
  return node?.wikiId || id
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  return Boolean(
    element?.closest?.(
      'button, a, input, label, select, textarea, .mt-card-tag-relation, .mt-reward-item'
    )
  )
}

function RelationTags(props: {
  graph: QuestGraph
  ids: string[]
  label: string
  statuses: Map<string, StatusInfo>
  progress: Record<string, QuestProgress>
  onOpen: (id: string) => void
}): React.ReactElement | null {
  if (!props.ids.length) return null
  const shown = props.ids.slice(0, 6)
  const hidden = props.ids.length - shown.length
  return (
    <span className="mt-card-tag-group">
      <span className="mt-card-tag-label">{props.label}</span>
      {shown.map((id) => {
        const status = props.statuses.get(id)
        const meta = STATUS_META[displayStatus(status)]
        const progress = props.progress[id]
        const label = `${relationLabel(props.graph, id)} · ${meta.label}${
          progress ? ` · ${progress.count}/${progress.required}` : ''
        }`
        return (
          <RelationPopover key={id} id={id} graph={props.graph}>
            <span
              className="mt-card-tag mt-card-tag-relation"
              style={{ borderColor: meta.border, background: meta.soft, color: 'var(--mt-text)' }}
              role="button"
              tabIndex={0}
              aria-label={`${props.label} ${label}，单击查看详情`}
              onClick={(event) => {
                event.stopPropagation()
                props.onOpen(id)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  event.stopPropagation()
                  props.onOpen(id)
                }
              }}
            >
              {relationLabel(props.graph, id)}
            </span>
          </RelationPopover>
        )
      })}
      {hidden > 0 ? <span className="mt-card-tag">+{hidden}</span> : null}
    </span>
  )
}

function QuestCardView(props: QuestCardProps): React.ReactElement {
  const { node, status, expanded } = props
  const { graph, statuses, progressByQuest, trackedIds, onToggleTracking } = useQuestWorkspace()
  const category = categoryMeta(node.category)
  const icon = categoryIcon(node.category)
  const frequency = FREQUENCY_META[node.frequency]
  const pres = graph.pre.get(node.id) || []
  const posts = graph.post.get(node.id) || []
  const detailId = `mt-card-detail-${node.id}`
  const progress = progressByQuest[node.id]
  const tracked = trackedIds.has(node.id)

  const handleCardClick = (event: React.MouseEvent<HTMLElement>): void => {
    if (isInteractiveTarget(event.target)) return
    props.onToggle(node.id)
  }

  const handleTitleClick = (event: React.MouseEvent<HTMLElement>): void => {
    event.stopPropagation()
    props.onOpenChain(node.id)
  }

  const handleTitleKey = (event: React.KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      props.onOpenChain(node.id)
    }
  }

  const handleCardKey = (event: React.KeyboardEvent<HTMLElement>): void => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      props.onToggle(node.id)
    }
  }

  return (
    <article className={`mt-card mt-card-${status.status}${expanded ? ' is-expanded' : ''}`}>
      <span className="mt-card-accent" style={{ background: category.color }} />
      <div
        className="mt-card-main"
        role="button"
        tabIndex={0}
        onClick={handleCardClick}
        onKeyDown={handleCardKey}
        aria-expanded={expanded}
        aria-controls={detailId}
        aria-label={`${node.title}，单击展开详情；单击标题打开任务图`}
      >
        <span className="mt-card-head">
          {icon ? (
            <img className="mt-card-icon" src={icon} alt="" width={28} height={28} />
          ) : (
            <span className="mt-card-icon mt-card-icon-fallback" style={{ color: category.color }}>
              {category.symbol}
            </span>
          )}
          <span className="mt-card-title">
            <span className="mt-card-kicker-row">
              <span className="mt-card-kicker">
                <HighlightText
                  text={`${node.wikiId} · #${node.id} · ${frequency.label}`}
                  query={props.searchQuery}
                />
              </span>
              <HelpTip label="任务来源与可信度" lines={provenanceLines(node, status.resetMonth)} />
              <QuestDiffIndicator node={node} onOpen={props.onOpenChain} />
            </span>
            <span
              className="mt-card-name"
              role="button"
              tabIndex={0}
              onClick={handleTitleClick}
              onKeyDown={handleTitleKey}
              title="单击打开任务图"
              aria-label={`${node.title}，单击打开任务图`}
            >
              <HighlightText text={node.title} query={props.searchQuery} />
            </span>
          </span>
          <span className="mt-card-status-group">
            <span className="mt-card-status-row">
              <QuestStatusOrProgress status={status} progress={progress} />
              <TrackStar
                tracked={tracked}
                onToggle={() => onToggleTracking(node.id)}
              />
            </span>
          </span>
        </span>

        <span className="mt-card-desc">
          <HighlightText text={node.description || '任务描述缺失。'} query={props.searchQuery} />
        </span>
        {node.rewards ? (
          <span className="mt-card-rewards">
            <HighlightText text={node.rewards} query={props.searchQuery} />
          </span>
        ) : null}
        <span className="mt-card-tags">
          <RelationTags
            graph={graph}
            ids={pres}
            label="前置"
            statuses={statuses}
            progress={progressByQuest}
            onOpen={props.onOpenChain}
          />
          <RelationTags
            graph={graph}
            ids={posts}
            label="后置"
            statuses={statuses}
            progress={progressByQuest}
            onOpen={props.onOpenChain}
          />
        </span>
      </div>

      {expanded ? (
        <div className="mt-card-detail" id={detailId} onClick={handleCardClick}>
          <QuestDetailBody
            node={node}
            progress={progress}
            searchQuery={props.searchQuery}
            onOpen={props.onOpenChain}
          />
        </div>
      ) : null}

    </article>
  )
}

/**
 * The list re-renders on every filter change and can hold hundreds of cards, so
 * skip the cards whose props did not change. QuestList passes stable references
 * for the shared maps and callbacks, which keeps this comparison cheap.
 */
export const QuestCard = React.memo(QuestCardView)
