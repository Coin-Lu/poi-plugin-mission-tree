import React from 'react'
import type { QuestGraph, QuestNodeData } from '../types.ts'
import type { QuestDifferenceData } from '../core/questDiff.ts'

interface QuestDiffContentProps {
  graph: QuestGraph
  differences: QuestDifferenceData
  onOpen?: (id: string) => void
}

function DiffIdList(props: {
  graph: QuestGraph
  ids: string[]
  onOpen?: (id: string) => void
}): React.ReactElement | null {
  if (!props.ids.length) return null
  return (
    <span className="mt-prereq-diff-list">
      {props.ids.map((id) => {
        const node = props.graph.nodes.get(id)
        const label = node?.wikiId || id
        const title = node?.title || `任务 ${id}`
        return props.onOpen ? (
          <button
            key={id}
            type="button"
            className="mt-link"
            title={title}
            onClick={() => props.onOpen?.(id)}
          >
            {label}
          </button>
        ) : (
          <span key={id} className="mt-prereq-diff-id" title={title}>
            {label}
          </span>
        )
      })}
    </span>
  )
}

export function QuestDiffContent(props: QuestDiffContentProps): React.ReactElement {
  const { differences } = props
  return (
    <div className="mt-diff-content">
      {differences.warnings.map((text, index) => (
        <div key={index} className="mt-warning">
          {text}
        </div>
      ))}
      {differences.prereq ? (
        <div className="mt-prereq-diff">
          <div className="mt-prereq-diff-head">{differences.prereq.sourceLabel}</div>
          {differences.prereq.added.length ? (
            <div className="mt-prereq-diff-row">
              <span className="mt-prereq-diff-label">TsunKit 有、当前没有</span>
              <DiffIdList graph={props.graph} ids={differences.prereq.added} onOpen={props.onOpen} />
            </div>
          ) : null}
          {differences.prereq.removed.length ? (
            <div className="mt-prereq-diff-row">
              <span className="mt-prereq-diff-label">当前有、TsunKit 没有</span>
              <DiffIdList
                graph={props.graph}
                ids={differences.prereq.removed}
                onOpen={props.onOpen}
              />
            </div>
          ) : null}
          <div className="mt-prereq-diff-note">仅展示差异，不自动合并到任务关系。</div>
        </div>
      ) : null}
    </div>
  )
}
