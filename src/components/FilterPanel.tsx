import React, { useMemo, useState } from 'react'
import { Button, Icon } from '@blueprintjs/core'
import { ToggleGroup } from './ToggleGroup.tsx'
import type { FilterState, Frequency, QuestCategory, QuestStatus } from '../types.ts'
import {
  ALL_CATEGORIES,
  CATEGORY_META,
  categoryIcon,
} from '../core/category.ts'
import { ALL_FREQUENCIES, ALL_STATUSES, exclusiveSelection } from '../core/filter.ts'
import { FREQUENCY_META, STATUS_META } from '../core/statusMeta.ts'
import { equipCategoryLabel } from '../core/equipTypes.ts'
import {
  buildRewardCatalog,
  rewardFilterStatus,
} from '../core/rewardFilter.ts'
import { RewardIcon } from './RewardList.tsx'
import { RewardPickerDialog } from './RewardPickerDialog.tsx'
import { useQuestWorkspace } from './QuestWorkspace.tsx'

interface FilterPanelProps {
  filter: FilterState
  statusSummary: Record<QuestStatus, number>
  categoryCounts: Record<QuestCategory, number>
  showDisplayOptions: boolean
  onOpenData: () => void
  onUpdate: (patch: Partial<FilterState>) => void
  onReset: () => void
}

function allValues<K extends string>(keys: readonly K[], value: boolean): Record<K, boolean> {
  const result = {} as Record<K, boolean>
  for (const key of keys) result[key] = value
  return result
}

function BulkControls(props: {
  label: string
  allSelected: boolean
  noneSelected: boolean
  onAll: () => void
  onNone: () => void
}): React.ReactElement {
  return (
    <ToggleGroup
      ariaLabel={`${props.label}批量选择`}
      options={[
        {
          id: 'all',
          label: '全选',
          active: props.allSelected,
          title: `${props.label}：全选`,
          onClick: props.onAll,
        },
        {
          id: 'none',
          label: '全不选',
          active: props.noneSelected,
          title: `${props.label}：全不选`,
          onClick: props.onNone,
        },
      ]}
    />
  )
}

function GroupLabel(props: { label: string }): React.ReactElement {
  return <span className="mt-filter-label">{props.label}</span>
}

export function FilterPanel(props: FilterPanelProps): React.ReactElement {
  const {
    filter,
    statusSummary,
    categoryCounts,
    showDisplayOptions,
    onUpdate,
    onReset,
  } = props
  const { graph, rewardSource, equipTypes, useItems } = useQuestWorkspace()
  const [rewardPickerOpen, setRewardPickerOpen] = useState(false)
  const rewardCatalog = useMemo(
    () => buildRewardCatalog(rewardSource, equipTypes, graph.nodes.keys(), useItems),
    [rewardSource, equipTypes, graph, useItems]
  )
  const rewardStatus = useMemo(
    () => rewardFilterStatus(rewardSource, rewardCatalog),
    [rewardSource, rewardCatalog]
  )
  const selectedReward = filter.reward

  const toggleStatus = (status: QuestStatus): void => {
    onUpdate({ statuses: { ...filter.statuses, [status]: !filter.statuses[status] } })
  }
  const toggleFrequency = (frequency: Frequency): void => {
    onUpdate({ frequencies: { ...filter.frequencies, [frequency]: !filter.frequencies[frequency] } })
  }
  const toggleCategory = (category: QuestCategory): void => {
    onUpdate({ categories: { ...filter.categories, [category]: !filter.categories[category] } })
  }
  const onlyStatus = (status: QuestStatus): void => {
    onUpdate({ statuses: exclusiveSelection(ALL_STATUSES, status) })
  }
  const onlyFrequency = (frequency: Frequency): void => {
    onUpdate({ frequencies: exclusiveSelection(ALL_FREQUENCIES, frequency) })
  }
  const onlyCategory = (category: QuestCategory): void => {
    onUpdate({ categories: exclusiveSelection(ALL_CATEGORIES, category) })
  }
  const setAllStatuses = (value: boolean): void => {
    onUpdate({ statuses: allValues(ALL_STATUSES, value) })
  }
  const setAllFrequencies = (value: boolean): void => {
    onUpdate({ frequencies: allValues(ALL_FREQUENCIES, value) })
  }
  const setAllCategories = (value: boolean): void => {
    onUpdate({ categories: allValues(ALL_CATEGORIES, value) })
  }

  const allStatuses = ALL_STATUSES.every((status) => filter.statuses[status])
  const noStatuses = ALL_STATUSES.every((status) => !filter.statuses[status])
  const allFrequencies = ALL_FREQUENCIES.every((frequency) => filter.frequencies[frequency])
  const noFrequencies = ALL_FREQUENCIES.every((frequency) => !filter.frequencies[frequency])
  const allCategories = ALL_CATEGORIES.every((category) => filter.categories[category])
  const noCategories = ALL_CATEGORIES.every((category) => !filter.categories[category])
  const visibleCategories = ALL_CATEGORIES.filter(
    (category) => category !== 'unknown' || (categoryCounts[category] || 0) > 0
  )

  return (
    <div className="mt-filter-panel" id="mt-filter-panel" role="region" aria-label="筛选条件">
      <div className="mt-filter-group mt-reward-filter-group">
        <GroupLabel label="奖励" />
        {rewardStatus.available ? (
          <div className="mt-reward-select-wrap">
            <button
              type="button"
              className="mt-reward-select-trigger"
              onClick={() => setRewardPickerOpen(true)}
              title={selectedReward ? '更换奖励筛选' : '点击选择奖励'}
              aria-haspopup="dialog"
            >
              <Icon icon="search" size={12} className="mt-reward-select-icon" />
              {selectedReward ? (
                <span className="mt-reward-select-value">
                  <span className="mt-reward-select-thumb">
                    <RewardIcon item={selectedReward} />
                  </span>
                  <span className="mt-reward-select-name">{selectedReward.name}</span>
                  {selectedReward.category === 'equipment' ? (
                    <span className="mt-reward-select-type">
                      {equipCategoryLabel(selectedReward.equipCategoryId)}
                    </span>
                  ) : null}
                </span>
              ) : (
                <span className="mt-reward-select-placeholder">点击选择奖励…</span>
              )}
            </button>
            {selectedReward ? (
              <Button
                className="mt-reward-select-clear"
                variant="minimal"
                size="small"
                icon="cross"
                aria-label="移除已选奖励"
                title="移除已选奖励"
                onClick={() => onUpdate({ reward: null })}
              />
            ) : null}
          </div>
        ) : (
          <div className="mt-reward-unavailable">
            <span className="mt-reward-warning">{rewardStatus.reason}</span>
            <Button
              variant="outlined"
              size="small"
              onClick={props.onOpenData}
              text="打开数据来源"
            />
          </div>
        )}
      </div>

      <div className="mt-filter-group">
        <GroupLabel label="状态" />
        <BulkControls
          label="状态"
          allSelected={allStatuses}
          noneSelected={noStatuses}
          onAll={() => setAllStatuses(true)}
          onNone={() => setAllStatuses(false)}
        />
        <ToggleGroup
          ariaLabel="按状态筛选"
          options={ALL_STATUSES.map((status) => {
            const meta = STATUS_META[status]
            return {
              id: status,
              active: filter.statuses[status],
              title: `${meta.description}（右键仅选此项）`,
              onClick: () => toggleStatus(status),
              onExclusive: () => onlyStatus(status),
              label: (
                <>
                  <span className="mt-filter-seg-dot" style={{ background: meta.color }} />
                  {meta.label}
                  <span className="mt-filter-seg-count">{statusSummary[status]}</span>
                </>
              ),
            }
          })}
        />
      </div>

      <div className="mt-filter-group">
        <GroupLabel label="周期" />
        <BulkControls
          label="周期"
          allSelected={allFrequencies}
          noneSelected={noFrequencies}
          onAll={() => setAllFrequencies(true)}
          onNone={() => setAllFrequencies(false)}
        />
        <ToggleGroup
          ariaLabel="按周期筛选"
          options={ALL_FREQUENCIES.map((frequency) => ({
            id: frequency,
            active: filter.frequencies[frequency],
            title: `${FREQUENCY_META[frequency].label}（右键仅选此项）`,
            onClick: () => toggleFrequency(frequency),
            onExclusive: () => onlyFrequency(frequency),
            label: FREQUENCY_META[frequency].short,
          }))}
        />
      </div>

      <div className="mt-filter-group">
        <GroupLabel label="任务类型" />
        <BulkControls
          label="任务类型"
          allSelected={allCategories}
          noneSelected={noCategories}
          onAll={() => setAllCategories(true)}
          onNone={() => setAllCategories(false)}
        />
        <ToggleGroup
          ariaLabel="按任务类型筛选"
          options={visibleCategories.map((category) => {
            const meta = CATEGORY_META[category]
            const icon = categoryIcon(category)
            return {
              id: category,
              active: filter.categories[category],
              title: `${meta.label}（${categoryCounts[category] || 0}）（右键仅选此项）`,
              onClick: () => toggleCategory(category),
              onExclusive: () => onlyCategory(category),
              label: (
                <>
                  {icon ? (
                    <img className="mt-filter-seg-icon" src={icon} alt="" width={14} height={14} />
                  ) : category !== 'unknown' ? (
                    <span className="mt-filter-seg-symbol" style={{ color: meta.color }}>
                      {meta.symbol}
                    </span>
                  ) : null}
                  {meta.label}
                  <span className="mt-filter-seg-count">{categoryCounts[category] || 0}</span>
                </>
              ),
            }
          })}
        />
      </div>

      {showDisplayOptions ? (
        <div className="mt-filter-group">
          <GroupLabel label="显示" />
          <ToggleGroup
            ariaLabel="显示选项"
            options={(
              [
                ['showEdges', '依赖连线'],
                ['showIds', '任务编号'],
                ['showMissing', '数据缺口'],
              ] as const
            ).map(([key, label]) => {
              const on = filter[key]
              const patch: Partial<FilterState> =
                key === 'showEdges'
                  ? { showEdges: !on }
                  : key === 'showIds'
                    ? { showIds: !on }
                    : { showMissing: !on }
              return {
                id: key,
                active: on,
                label,
                onClick: () => onUpdate(patch),
              }
            })}
          />
        </div>
      ) : null}

      <div className="mt-filter-footer">
        <Button variant="outlined" size="small" onClick={onReset} text="重置筛选" />
      </div>

      {rewardPickerOpen && rewardStatus.available ? (
        <RewardPickerDialog
          catalog={rewardCatalog}
          selectedKey={selectedReward?.key || null}
          onSelect={(selection) => {
            onUpdate({ reward: selection })
            setRewardPickerOpen(false)
          }}
          onClose={() => setRewardPickerOpen(false)}
        />
      ) : null}
    </div>
  )
}
