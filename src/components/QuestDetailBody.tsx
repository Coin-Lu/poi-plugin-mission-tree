import React, { useState } from 'react'
import { Button } from '@blueprintjs/core'
import type { QuestNodeData } from '../types.ts'
import type { QuestProgress } from '../core/progress.ts'
import { getTsunKitQuest } from '../core/tsunkit.ts'
import { ManualStatusEditor } from './ManualStatusEditor.tsx'
import { RewardList } from './RewardList.tsx'
import { QuestRelationSection } from './QuestRelations.tsx'
import { rewardHelpLines } from '../core/rewardMeta.ts'
import { HelpTip } from './HelpTip.tsx'
import { useQuestWorkspace } from './QuestWorkspace.tsx'
import { HighlightText } from './HighlightText.tsx'
import { QuestLogDialog } from './QuestLogDialog.tsx'

export interface QuestDetailBodyProps {
  node: QuestNodeData
  progress?: QuestProgress
  searchQuery?: string
  onOpen: (id: string) => void
}

/**
 * One detail body for the expanded list card and the graph drawer. Keeping a
 * single section order and markup prevents the two views from drifting again.
 */
export function QuestDetailBody(props: QuestDetailBodyProps): React.ReactElement {
  const { node, progress } = props
  const {
    graph,
    statuses,
    manualStatuses,
    progressByQuest,
    tsunkit,
    equipTypes,
    useItems,
    questLogEvents,
    onSetStatus,
    onRestore,
  } = useQuestWorkspace()
  const [logOpen, setLogOpen] = useState(false)
  const manualStatus = manualStatuses[node.id]
  const tsunkitQuest = getTsunKitQuest(tsunkit, node.id)
  const importedRewards = tsunkitQuest?.rewards
  const rewardDetails = importedRewards ?? node.rewardDetails
  const rewardSource = importedRewards ? 'tsunkit' : node.rewardDetails ? 'static' : null

  return (
    <div className="mt-quest-detail-body">
      {progress ? (
        <section className="mt-section">
          <h3>任务进度</h3>
          <div className="mt-details-progress-head">
            <span>
              {progress.count} / {progress.required}
            </span>
            <span>{progress.percent}%</span>
          </div>
          <div className="mt-details-progress-track">
            <span style={{ width: `${progress.percent}%` }} />
          </div>
          {progress.goals.length ? (
            <ul className="mt-progress-goals">
              {progress.goals.map((goal) => (
                <li key={goal.key}>
                  <span className="mt-progress-goal-name">{goal.description}</span>
                  <span className="mt-progress-goal-value">
                    {goal.count} / {goal.required}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {node.memo ? (
        <section className="mt-section">
          <h3>任务信息</h3>
          <div className="mt-detail-plain-text">{node.memo}</div>
        </section>
      ) : null}

      <section className="mt-section">
        <div className="mt-section-head mt-reward-head">
          <h3>奖励</h3>
          <HelpTip
            label="奖励数据说明"
            lines={rewardHelpLines(rewardSource, tsunkit?.modified, Boolean(tsunkit))}
          />
        </div>
        {rewardDetails ? (
          <RewardList rewards={rewardDetails} equipTypes={equipTypes} useItems={useItems} />
        ) : (
          <div className="mt-detail-plain-text">
            {node.rewards ? (
              <HighlightText text={node.rewards} query={props.searchQuery} />
            ) : (
              '奖励数据缺失。'
            )}
          </div>
        )}
      </section>

      <QuestRelationSection
        nodeId={node.id}
        direction="pre"
        graph={graph}
        statuses={statuses}
        progress={progressByQuest}
        onOpen={props.onOpen}
      />
      <QuestRelationSection
        nodeId={node.id}
        direction="post"
        graph={graph}
        statuses={statuses}
        progress={progressByQuest}
        onOpen={props.onOpen}
      />

      <ManualStatusEditor
        nodeId={node.id}
        manualStatus={manualStatus}
        onSetStatus={onSetStatus}
        onRestore={onRestore}
      />

      <section className="mt-section mt-quest-log-section">
        <Button
          size="small"
          variant="outlined"
          text="查看任务日志"
          onClick={() => setLogOpen(true)}
        />
      </section>

      {logOpen ? (
        <QuestLogDialog
          events={questLogEvents}
          nodes={graph.nodes}
          questId={node.id}
          onClose={() => setLogOpen(false)}
        />
      ) : null}
    </div>
  )
}
