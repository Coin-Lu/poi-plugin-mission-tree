import React, { useState } from 'react'
import type {
  TsunKitRewardCategory,
  TsunKitRewardItem,
  TsunKitRewards,
} from '../types.ts'
import { rewardIconUrl } from '../core/tsunkit.ts'
import { RESOURCE_REWARDS } from '../core/rewardMeta.ts'


const CATEGORY_LABELS: Record<TsunKitRewardCategory, string> = {
  inventory: '道具',
  equipment: '装备',
  ship: '舰船',
  furniture: '家具',
  feature: '功能',
  senka: '战果',
  unknown: '奖励',
}

function categoryLabel(category: TsunKitRewardCategory): string {
  return CATEGORY_LABELS[category] || CATEGORY_LABELS.unknown
}

function RewardIcon(props: { item: TsunKitRewardItem }): React.ReactElement {
  const [failed, setFailed] = useState(false)
  const src = rewardIconUrl(props.item)
  const fallback = categoryLabel(props.item.category).slice(0, 1)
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

function RewardItem(props: { item: TsunKitRewardItem }): React.ReactElement {
  const { item } = props
  const title = [categoryLabel(item.category), item.nameEn].filter(Boolean).join(' · ')
  return (
    <span className="mt-reward-item" title={title}>
      <RewardIcon item={item} />
      <span className="mt-reward-text">
        <span className="mt-reward-name">{item.name}</span>
        <span className="mt-reward-meta">
          {item.amount !== undefined ? `×${item.amount}` : ''}
          {item.stars ? ` ★${item.stars}` : ''}
        </span>
      </span>
    </span>
  )
}

export function RewardList(props: { rewards: TsunKitRewards }): React.ReactElement | null {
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
                    <RewardItem key={`${item.category}-${item.id ?? item.name}-${itemIndex}`} item={item} />
                  ))}
                </div>
              </div>
            ) : (
              <RewardItem key={`grant-${entry.item.category}-${entry.item.id ?? entry.item.name}-${index}`} item={entry.item} />
            )
          )}
        </div>
      ) : null}
    </div>
  )
}
