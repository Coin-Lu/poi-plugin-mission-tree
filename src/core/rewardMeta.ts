import type { TsunKitRewardCategory } from '../types.ts'
import { MATERIAL_ICON_DATA } from './materialIcons.ts'

export interface ResourceRewardMeta {
  label: string
  icon: string
}

/** POI ships the four game resource icons under this path. */
export const RESOURCE_REWARDS: ResourceRewardMeta[] = [
  { label: '燃料', icon: MATERIAL_ICON_DATA.fuel },
  { label: '弹药', icon: MATERIAL_ICON_DATA.ammo },
  { label: '钢材', icon: MATERIAL_ICON_DATA.steel },
  { label: '铝土', icon: MATERIAL_ICON_DATA.bauxite },
]

export const TSUNKIT_REWARD_CATEGORY_LABELS: Readonly<Record<TsunKitRewardCategory, string>> = {
  inventory: '道具',
  equipment: '装备',
  ship: '舰船',
  furniture: '家具',
  feature: '功能',
  senka: '战果',
  unknown: '其他奖励',
}

export function rewardCategoryLabel(category: TsunKitRewardCategory): string {
  return TSUNKIT_REWARD_CATEGORY_LABELS[category] || TSUNKIT_REWARD_CATEGORY_LABELS.unknown
}

export type DetailedRewardSource = 'tsunkit' | 'static' | null

export function rewardHelpLines(
  source: DetailedRewardSource,
  modified: string | null | undefined,
  hasTsunKit: boolean
): string[] {
  const date = modified ? [`数据日期：${modified.slice(0, 10)}`] : []
  if (source === 'tsunkit') return ['奖励来源：TsunKit', ...date]
  if (source === 'static') return ['奖励来源：本地任务数据']
  if (hasTsunKit) return ['TsunKit 未收录此任务的详细奖励。', ...date]
  return ['奖励来源：本地任务数据']
}
