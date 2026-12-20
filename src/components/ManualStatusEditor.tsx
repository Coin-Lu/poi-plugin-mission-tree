import React from 'react'
import { Button } from '@blueprintjs/core'
import { ToggleGroup } from './ToggleGroup.tsx'
import type { QuestStatus } from '../types.ts'
import { STATUS_META } from '../core/statusMeta.ts'
import { MANUAL_STATUS_ORDER } from '../core/status.ts'

export const STATUS_ORDER: QuestStatus[] = MANUAL_STATUS_ORDER

interface ManualStatusEditorProps {
  nodeId: string
  manualStatus?: QuestStatus
  onSetStatus: (id: string, status: QuestStatus | null) => void
  onRestore: (id: string) => void
}

export function ManualStatusEditor(props: ManualStatusEditorProps): React.ReactElement {
  const { nodeId, manualStatus, onSetStatus, onRestore } = props
  return (
    <section className="mt-section">
      <div className="mt-section-head">
        <h3>手动状态修正</h3>
        <Button
          size="small"
          onClick={() => onRestore(nodeId)}
          disabled={!manualStatus}
          title="恢复为自动判定"
          text="自动"
        />
      </div>
      <ToggleGroup
        ariaLabel="手动状态"
        className="mt-status-segmented"
        options={STATUS_ORDER.map((value) => ({
          id: value,
          active: manualStatus === value,
          onClick: () => onSetStatus(nodeId, manualStatus === value ? null : value),
          label: (
            <>
              <span className="mt-filter-seg-dot" style={{ background: STATUS_META[value].color }} />
              {STATUS_META[value].label}
            </>
          ),
        }))}
      />
      <div className="mt-muted mt-small">
        手动状态优先于自动判定，并保存在本机；不会修改游戏或 POI 数据。
        当最新任务列表显示该任务为已解锁或进行中时，将自动重置手动覆盖；周期任务的“已完成”只在标记时的周期内有效。
      </div>
    </section>
  )
}
