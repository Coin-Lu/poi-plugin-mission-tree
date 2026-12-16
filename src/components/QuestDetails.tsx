import React, { useEffect, useRef } from 'react'
import { Button } from '@blueprintjs/core'
import type { QuestNodeData, StatusInfo } from '../types.ts'
import { FREQUENCY_META } from '../core/statusMeta.ts'
import { categoryIcon, categoryMeta } from '../core/category.ts'
import { provenanceLines } from '../core/provenance.ts'
import { QuestDetailBody } from './QuestDetailBody.tsx'
import { QuestStatusOrProgress } from './QuestStatusOrProgress.tsx'
import { HelpTip } from './HelpTip.tsx'
import { QuestDiffIndicator } from './QuestDiffIndicator.tsx'
import { HighlightText } from './HighlightText.tsx'
import { TrackStar } from './TrackStar.tsx'
import { useQuestWorkspace } from './QuestWorkspace.tsx'

export interface QuestDetailsProps {
  node: QuestNodeData
  status: StatusInfo
  searchQuery?: string
  onSelect: (id: string) => void
  onSetTarget: (id: string) => void
  onClose: () => void
}

export function QuestDetails(props: QuestDetailsProps): React.ReactElement {
  const { node, status } = props
  const { progressByQuest, trackedIds, onToggleTracking } = useQuestWorkspace()
  const progress = progressByQuest[node.id]
  const tracked = trackedIds.has(node.id)
  const closeRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    // Move keyboard focus into the drawer when it opens, without scrolling the
    // graph behind it.
    closeRef.current?.focus({ preventScroll: true })
  }, [node.id])

  const frequency = FREQUENCY_META[node.frequency]
  const category = categoryMeta(node.category)
  const categoryIconSrc = categoryIcon(node.category)

  return (
    <div className="mt-details-content">
      <div className="mt-details-head">
        <div className="mt-details-title has-track">
          <div className="mt-details-kicker">
            <span className="mt-cat-badge" title={`任务类型：${category.label}`}>
              {categoryIconSrc ? (
                <img src={categoryIconSrc} alt="" width={14} height={14} />
              ) : (
                <span className="mt-cat-symbol" style={{ color: category.color }}>
                  {category.symbol}
                </span>
              )}
              {category.label}
            </span>
            <HighlightText text={`#${node.id} / ${node.wikiId}`} query={props.searchQuery} />
            <span className="mt-freq-badge">{frequency.label}</span>
            <HelpTip label="任务来源与可信度" lines={provenanceLines(node, status.resetMonth)} />
            <QuestDiffIndicator node={node} onOpen={props.onSelect} />
          </div>
          <div className="mt-details-name-row">
            <h2>
              <button
                type="button"
                className="mt-details-title-btn"
                onClick={() => props.onSetTarget(node.id)}
                title="打开任务图"
              >
                <HighlightText text={node.title} query={props.searchQuery} />
              </button>
            </h2>
            <QuestStatusOrProgress status={status} progress={progress} />
          </div>
          <p className="mt-details-desc">
            <HighlightText
              text={node.description || '任务描述缺失。'}
              query={props.searchQuery}
            />
          </p>
        </div>
        <TrackStar
          className="mt-details-track"
          tracked={tracked}
          onToggle={() => onToggleTracking(node.id)}
        />
        <Button
          ref={closeRef}
          className="mt-details-close"
          variant="minimal"
          size="small"
          icon="cross"
          onClick={props.onClose}
          title="关闭详情（Esc）"
          aria-label="关闭任务详情"
        />
      </div>


      <QuestDetailBody
        node={node}
        progress={progress}
        searchQuery={props.searchQuery}
        onOpen={props.onSelect}
      />
    </div>
  )
}
