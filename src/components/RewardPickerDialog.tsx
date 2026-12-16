import React, { useMemo, useState } from 'react'
import { Button, Dialog, DialogBody, InputGroup, NonIdealState } from '@blueprintjs/core'
import type { RewardCatalogItem, RewardSelection } from '../types.ts'
import type { RewardCatalog } from '../core/rewardFilter.ts'
import {
  rewardCatalogItemLabel,
  rewardSelectionFromCatalogItem,
  searchRewardCatalog,
} from '../core/rewardFilter.ts'
import { RewardIcon } from './RewardList.tsx'
import { useScrollHints } from '../hooks/useScrollHints.ts'

interface RewardPickerDialogProps {
  catalog: RewardCatalog
  selectedKey?: string | null
  onSelect: (selection: RewardSelection) => void
  onClose: () => void
}

function itemTitle(item: RewardCatalogItem): string {
  const parts = [rewardCatalogItemLabel(item), item.name, item.nameEn]
  if (item.questIds.length) parts.push(`含此奖励的任务：${item.questIds.length}`)
  return parts.filter(Boolean).join(' · ')
}

export function RewardPickerDialog(props: RewardPickerDialogProps): React.ReactElement {
  const { catalog } = props
  const groupScroll = useScrollHints<HTMLElement>()
  const itemScroll = useScrollHints<HTMLDivElement>()
  const [query, setQuery] = useState('')
  const [activeGroupId, setActiveGroupId] = useState<string>(() => catalog.groups[0]?.id || '')
  const trimmed = query.trim()
  const activeGroup =
    catalog.groups.find((group) => group.id === activeGroupId) || catalog.groups[0]
  const items = useMemo(() => {
    if (trimmed) return searchRewardCatalog(catalog, trimmed)
    return activeGroup?.items || []
  }, [catalog, trimmed, activeGroup])

  return (
    <Dialog
      isOpen
      className="mt-modal mt-reward-dialog"
      title="选择奖励"
      onClose={props.onClose}
      canOutsideClickClose
      canEscapeKeyClose
    >
      <DialogBody className="mt-modal-body mt-reward-dialog-body">
        <div className="mt-reward-dialog-search">
          <InputGroup
            leftIcon="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="按奖励名称搜索，例如：开发资材、41cm、家具"
            aria-label="搜索奖励"
            autoFocus
            rightElement={
              query ? (
                <Button
                  variant="minimal"
                  size="small"
                  icon="cross"
                  aria-label="清空奖励搜索"
                  title="清空奖励搜索"
                  onClick={() => setQuery('')}
                />
              ) : undefined
            }
          />
        </div>

        {catalog.groups.length ? (
          <div className="mt-reward-dialog-layout">
            <nav
              ref={groupScroll.ref}
              className="mt-reward-dialog-groups mt-scroll-hints"
              aria-label="奖励分类"
              data-scroll-top={groupScroll.edges.top || undefined}
              data-scroll-bottom={groupScroll.edges.bottom || undefined}
            >
              {catalog.groups.map((group) => {
                const active = !trimmed && activeGroup?.id === group.id
                return (
                  <button
                    key={group.id}
                    type="button"
                    className={`mt-reward-group-btn${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => {
                      setQuery('')
                      setActiveGroupId(group.id)
                    }}
                    title={group.label}
                  >
                    <span className="mt-reward-group-name">{group.label}</span>
                    <span className="mt-reward-group-count">{group.items.length}</span>
                  </button>
                )
              })}
            </nav>

            <div className="mt-reward-dialog-main">
              <div className="mt-reward-dialog-head">
                <strong>{trimmed ? '搜索结果' : activeGroup?.label}</strong>
                <span>{items.length} 项</span>
              </div>
              {items.length ? (
                <div
                  ref={itemScroll.ref}
                  className="mt-reward-tag-grid mt-scroll-hints"
                  role="listbox"
                  aria-label="奖励列表"
                  data-scroll-top={itemScroll.edges.top || undefined}
                  data-scroll-bottom={itemScroll.edges.bottom || undefined}
                >
                  {items.map((item) => {
                    const selected = props.selectedKey === item.key
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`mt-reward-tag${selected ? ' is-selected' : ''}`}
                        title={itemTitle(item)}
                        onClick={() => props.onSelect(rewardSelectionFromCatalogItem(item))}
                      >
                        <RewardIcon item={item} />
                        <span className="mt-reward-tag-text">
                          <span className="mt-reward-tag-name">{item.name}</span>
                          <span className="mt-reward-tag-meta">
                            {rewardCatalogItemLabel(item)}
                            {item.questIds.length ? ` · ${item.questIds.length} 个任务` : ''}
                          </span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="mt-reward-dialog-empty">
                  <NonIdealState
                    icon="search"
                    title="没有匹配的奖励"
                    description={trimmed ? `未找到包含「${trimmed}」的奖励。` : '该分类下没有奖励。'}
                  />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-reward-dialog-empty">
            <NonIdealState
              icon="filter-remove"
              title="没有可筛选的奖励"
              description="当前导入的 TsunKit 数据中没有匹配任务的奖励。"
            />
          </div>
        )}
      </DialogBody>
    </Dialog>
  )
}
