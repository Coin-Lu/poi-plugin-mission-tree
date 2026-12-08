import React, { useMemo } from 'react'
import { Button } from '@blueprintjs/core'
import type { QuestGraph, StatusInfo } from '../types.ts'
import type { QuestProgress } from '../core/progress.ts'
import { STATUS_META } from '../core/statusMeta.ts'
import { displayStatus } from '../core/status.ts'
import { RelationPopover } from './QuestRelationTip.tsx'

interface QuestRelationSectionProps {
  nodeId: string
  direction: 'pre' | 'post'
  graph: QuestGraph
  statuses: Map<string, StatusInfo>
  progress: Record<string, QuestProgress>
  onOpen: (id: string) => void
}

/** Shared prerequisite/successor list for cards and the details drawer. */
export function QuestRelationSection(props: QuestRelationSectionProps): React.ReactElement {
  const ids = props.direction === 'pre' ? props.graph.pre.get(props.nodeId) || [] : props.graph.post.get(props.nodeId) || []
  const edgeMap = useMemo(() => {
    const map = new Map<string, (typeof props.graph.edges)[number]>()
    for (const edge of props.graph.edges) map.set(`${edge.from}>${edge.to}`, edge)
    return map
  }, [props.graph])

  const label = props.direction === 'pre' ? '前置任务' : '后置任务'
  const empty = props.direction === 'pre' ? '没有前置任务（根任务）。' : '没有后置任务（末端任务）。'

  return (
    <section className="mt-section">
      <h3>
        {label} <span className="mt-section-count">{ids.length}</span>
      </h3>
      <div className="mt-rel-list">
        {ids.length
          ? ids.map((id) => {
              const target = props.graph.nodes.get(id)
              const status = props.statuses.get(id)
              const meta = STATUS_META[status ? displayStatus(status) : 'unknown']
              const from = props.direction === 'pre' ? id : props.nodeId
              const to = props.direction === 'pre' ? props.nodeId : id
              const edge = edgeMap.get(`${from}>${to}`)
              const progress = props.progress[id]
              return (
                <div className="mt-rel" key={id}>
                  <RelationPopover
                    id={id}
                    graph={props.graph}
                    statuses={props.statuses}
                    progress={props.progress}
                  >
                    <Button
                      className="mt-rel-main"
                      variant="minimal"
                      size="small"
                      fill
                      alignText="start"
                      onClick={() => props.onOpen(id)}
                      aria-label={`${target?.wikiId || id} ${target?.title || ''}，单击查看详情`}
                    >
                      <span className="mt-rel-dot" style={{ background: meta.color }} />
                      <span className="mt-rel-id">{target?.wikiId || id}</span>
                      <span className="mt-rel-title">{target?.title || '（任务数据缺失）'}</span>
                      {progress ? (
                        <span className="mt-rel-progress">
                          {progress.count}/{progress.required}
                        </span>
                      ) : null}
                    </Button>
                  </RelationPopover>
                  {edge?.source === 'supplement' ? (
                    <span className="mt-edge-tag mt-edge-tag-supplement">补全</span>
                  ) : null}
                </div>
              )
            })
          : <div className="mt-muted">{empty}</div>}
      </div>
    </section>
  )
}
