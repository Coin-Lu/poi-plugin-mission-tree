import React, { useState } from 'react'
import type {
  EquipmentTypeInfo,
  TsunKitRewardItem,
  TsunKitRewards,
  UseItemInfo,
} from '../types.ts'
import { rewardIconUrl } from '../core/tsunkit.ts'
import { RESOURCE_REWARDS, rewardCategoryLabel } from '../core/rewardMeta.ts'
import { equipmentName, equipmentNameEn } from '../core/equipTypes.ts'
import { useItemName, useItemNameEn } from '../core/useItems.ts'

export function RewardIcon(props: { item: Pick<TsunKitRewardItem, 'category' | 'id' | 'name'> }): React.ReactElement {
  const [failed, setFailed] = useState(false)
  const src = rewardIconUrl(props.item)
  const fallback = rewardCategoryLabel(props.item.category).slice(0, 1)
  if (!src || failed) {
    return (
      <span className="mt-reward-icon mt-reward-icon-fallback" aria-hidden="true">
        {fallback}
      </span>
    )
  }
  return (
    <img
      className="mt-reward-icon"
      src={src}
      alt=""
      width={26}
      height={26}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

function RewardItem(props: {
  item: TsunKitRewardItem
  equipTypes?: Readonly<Record<string, EquipmentTypeInfo>>
  useItems?: Readonly<Record<string, UseItemInfo>>
}): React.ReactElement {
  const { item } = props
  const equipInfo =
    item.category === 'equipment' && item.id !== undefined
      ? props.equipTypes?.[String(item.id)]
      : undefined
  const useItemInfo =
    item.category === 'inventory' && item.id !== undefined
      ? props.useItems?.[String(item.id)]
      : undefined
  const name =
    item.category === 'equipment'
      ? equipmentName(equipInfo, item.name)
      : item.category === 'inventory'
        ? useItemName(useItemInfo, item.name)
        : item.name
  const nameEn =
    item.category === 'equipment'
      ? equipmentNameEn(equipInfo, item.nameEn)
      : item.category === 'inventory'
        ? useItemNameEn(useItemInfo, item.nameEn)
        : item.nameEn
  const meta = [
    item.amount !== undefined ? `×${item.amount}` : '',
    item.stars !== undefined && item.stars !== 0
      ? item.stars === 'max'
        ? '★max'
        : `★${item.stars}`
      : '',
    item.bonus || '',
  ]
    .filter(Boolean)
    .join(' ')
  const title = [rewardCategoryLabel(item.category), nameEn, item.note]
    .filter(Boolean)
    .join(' · ')
  return (
    <span className="mt-reward-item" title={title}>
      <RewardIcon item={item} />
      <span className="mt-reward-text">
        <span className="mt-reward-name">{name}</span>
        <span className="mt-reward-meta">{meta}</span>
      </span>
    </span>
  )
}

export function RewardList(props: {
  rewards: TsunKitRewards
  equipTypes?: Readonly<Record<string, EquipmentTypeInfo>>
  useItems?: Readonly<Record<string, UseItemInfo>>
}): React.ReactElement | null {
  const { resources, other } = props.rewards
  const entries = other || []
  if (!resources && !entries.length) return null

  return (
    <div className="mt-rewards">
      {resources ? (
        <div className="mt-reward-resources" aria-label="资源奖励">
          {resources.map((amount, index) => {
            if (amount <= 0) return null
            const meta = RESOURCE_REWARDS[index]
            const label = `${meta.label} ${amount.toLocaleString('zh-CN')}`
            return (
              <span className="mt-reward-resource" key={meta.label} title={label} aria-label={label}>
                <img
                  className="mt-reward-resource-icon"
                  src={meta.icon}
                  alt=""
                  width={16}
                  height={16}
                />
                <strong>{amount.toLocaleString('zh-CN')}</strong>
              </span>
            )
          })}
        </div>
      ) : null}
      {entries.length ? (
        <div className="mt-reward-groups">
          {entries.map((entry, index) =>
            entry.kind === 'choice' ? (
              <div className="mt-reward-choice" key={`choice-${index}`}>
                <div className="mt-reward-choice-head">任选其一</div>
                <div className="mt-reward-choice-list">
                  {entry.items.map((item, itemIndex) => (
                    <RewardItem
                      key={`${item.category}-${item.id ?? item.name}-${itemIndex}`}
                      item={item}
                      equipTypes={props.equipTypes}
                      useItems={props.useItems}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <RewardItem
                key={`grant-${entry.item.category}-${entry.item.id ?? entry.item.name}-${index}`}
                item={entry.item}
                equipTypes={props.equipTypes}
                useItems={props.useItems}
              />
            )
          )}
        </div>
      ) : null}
    </div>
  )
}
