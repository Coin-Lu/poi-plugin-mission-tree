import React from 'react'
import type { QuestGraph, StatusInfo } from '../types.ts'
import type { QuestProgress } from '../core/progress.ts'
import { FREQUENCY_META } from '../core/statusMeta.ts'
import { categoryMeta } from '../core/category.ts'
import { requirementText, rewardSummary } from '../core/questSummary.ts'
import { QuestStatusOrProgress } from './QuestStatusOrProgress.tsx'

export interface RelationTipContentProps {
  id: string
  graph: QuestGraph
  statuses: Map<string, StatusInfo>
  progress: Record<string, QuestProgress>
}

/** Hover card body for a related quest; shared by every preview in the app. */
export function RelationTipContent(props: RelationTipContentProps): React.ReactElement | null {
  const node = props.graph.nodes.get(props.id)
  const status = props.statuses.get(props.id)
  const progress = props.progress[props.id]
  if (!node) return null
  const category = categoryMeta(node.category)
  const frequency = FREQUENCY_META[node.frequency]
  const rewards = rewardSummary(node.rewards)
  return (
    <div className="mt-rel-tip" role="tooltip">
      <div className="mt-rel-tip-head">
        <span className="mt-rel-tip-id">{node.wikiId} · #{node.id}</span>
        {status ? <QuestStatusOrProgress status={status} progress={progress} /> : null}
      </div>
      <div className="mt-rel-tip-title">{node.title}</div>
      <div className="mt-rel-tip-meta">
        {category.label} · {frequency.label}
      </div>
      <div className="mt-rel-tip-section">
        <span className="mt-rel-tip-label">要求</span>
        <span>{requirementText(node)}</span>
      </div>
      {rewards ? (
        <div className="mt-rel-tip-section">
          <span className="mt-rel-tip-label">奖励</span>
          <span>{rewards}</span>
        </div>
      ) : null}
      {progress ? (
        <div className="mt-rel-tip-progress">
          <div className="mt-rel-tip-progress-text">
            进度 {progress.count} / {progress.required} · {progress.percent}%
          </div>
          <div className="mt-rel-tip-track">
            <span style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      ) : null}
      <div className="mt-rel-tip-hint">单击查看详情</div>
    </div>
  )
}
