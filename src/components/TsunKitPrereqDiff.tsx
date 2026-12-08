import React from 'react'
import type { QuestGraph } from '../types.ts'
import { prerequisiteDiff } from '../core/tsunkit.ts'

interface TsunKitPrereqDiffProps {
  graph: QuestGraph
  current: string[]
  tsunkit: string[]
  onOpen: (id: string) => void
}

function IdList(props: {
  graph: QuestGraph
  ids: string[]
  onOpen: (id: string) => void
}): React.ReactElement | null {
  if (!props.ids.length) return null
  return (
    <span className="mt-prereq-diff-list">
      {props.ids.map((id) => {
        const node = props.graph.nodes.get(id)
        return (
          <button
            key={id}
            type="button"
            className="mt-link"
            title={node?.title || `任务 ${id}`}
            onClick={() => props.onOpen(id)}
          >
            {node?.wikiId || id}
          </button>
        )
      })}
    </span>
  )
}

export function TsunKitPrereqDiff(props: TsunKitPrereqDiffProps): React.ReactElement | null {
  const diff = prerequisiteDiff(props.current, props.tsunkit)
  if (!diff.added.length && !diff.removed.length) return null
  return (
    <div className="mt-prereq-diff">
      <div className="mt-prereq-diff-head">TsunKit 前置差异</div>
      {diff.added.length ? (
        <div className="mt-prereq-diff-row">
          <span className="mt-prereq-diff-label">TsunKit 有、当前没有</span>
          <IdList graph={props.graph} ids={diff.added} onOpen={props.onOpen} />
        </div>
      ) : null}
      {diff.removed.length ? (
        <div className="mt-prereq-diff-row">
          <span className="mt-prereq-diff-label">当前有、TsunKit 没有</span>
          <IdList graph={props.graph} ids={diff.removed} onOpen={props.onOpen} />
        </div>
      ) : null}
      <div className="mt-prereq-diff-note">仅展示差异，不自动合并到任务关系。</div>
    </div>
  )
}
