import type {
  RewardCatalogGroup,
  RewardCatalogItem,
  RewardSelection,
  TsunKitImport,
  TsunKitRewardCategory,
  TsunKitRewardItem,
  TsunKitRewards,
  EquipmentTypeInfo,
  UseItemInfo,
} from '../types.ts'
import {
  equipCategoryLabel,
  equipmentCategoryId,
  equipmentName,
  equipmentNameEn,
} from './equipTypes.ts'
import { useItemName, useItemNameEn } from './useItems.ts'
import { rewardCategoryLabel } from './rewardMeta.ts'

export interface RewardCatalog {
  groups: RewardCatalogGroup[]
  items: RewardCatalogItem[]
  byKey: Map<string, RewardCatalogItem>
}

export interface RewardFilterStatus {
  available: boolean
  reason?: string
}

const CATEGORY_ORDER: TsunKitRewardCategory[] = [
  'inventory',
  'furniture',
  'ship',
  'feature',
  'senka',
  'unknown',
]

function normalizeName(value: string): string {
  return value.trim().toLowerCase()
}

export function rewardItemKey(item: Pick<TsunKitRewardItem, 'category' | 'id' | 'name'>): string {
  if (item.id !== undefined) return `${item.category}:${item.id}`
  return `${item.category}:name:${normalizeName(item.name)}`
}

function equipInfoFor(
  item: Pick<TsunKitRewardItem, 'category' | 'id'>,
  equipTypes: Readonly<Record<string, EquipmentTypeInfo>>
): EquipmentTypeInfo | undefined {
  if (item.category !== 'equipment' || item.id === undefined) return undefined
  return equipTypes[String(item.id)]
}

function useItemInfoFor(
  item: Pick<TsunKitRewardItem, 'category' | 'id'>,
  useItems: Readonly<Record<string, UseItemInfo>> | undefined
): UseItemInfo | undefined {
  if (item.category !== 'inventory' || item.id === undefined || !useItems) return undefined
  return useItems[String(item.id)]
}

function rewardItemName(
  item: Pick<TsunKitRewardItem, 'category' | 'id' | 'name'>,
  equipTypes: Readonly<Record<string, EquipmentTypeInfo>>,
  useItems?: Readonly<Record<string, UseItemInfo>>
): string {
  if (item.category === 'equipment') return equipmentName(equipInfoFor(item, equipTypes), item.name)
  if (item.category === 'inventory') return useItemName(useItemInfoFor(item, useItems), item.name)
  return item.name
}

function rewardItemNameEn(
  item: Pick<TsunKitRewardItem, 'category' | 'id' | 'name' | 'nameEn'>,
  equipTypes: Readonly<Record<string, EquipmentTypeInfo>>,
  useItems?: Readonly<Record<string, UseItemInfo>>
): string | undefined {
  const fallback = item.nameEn?.trim()
  if (item.category === 'equipment') {
    return equipmentNameEn(equipInfoFor(item, equipTypes), fallback)
  }
  if (item.category === 'inventory') {
    return useItemNameEn(useItemInfoFor(item, useItems), fallback)
  }
  return fallback
}

function rewardItemEquipCategory(
  item: Pick<TsunKitRewardItem, 'category' | 'id'>,
  equipTypes: Readonly<Record<string, EquipmentTypeInfo>>
): number | undefined {
  if (item.category !== 'equipment') return undefined
  const itemId = item.id ?? 0
  return equipmentCategoryId(equipInfoFor(item, equipTypes), itemId)
}

export function rewardSelectionFromItem(
  item: Pick<TsunKitRewardItem, 'category' | 'id' | 'name'>,
  equipTypes: Readonly<Record<string, EquipmentTypeInfo>>,
  useItems?: Readonly<Record<string, UseItemInfo>>
): RewardSelection {
  const equipCategoryId = rewardItemEquipCategory(item, equipTypes)
  return {
    key: rewardItemKey(item),
    category: item.category,
    ...(item.id !== undefined ? { id: item.id } : {}),
    name: rewardItemName(item, equipTypes, useItems),
    ...(equipCategoryId !== undefined ? { equipCategoryId } : {}),
  }
}

export function rewardSelectionFromCatalogItem(item: RewardCatalogItem): RewardSelection {
  return {
    key: item.key,
    category: item.category,
    ...(item.id !== undefined ? { id: item.id } : {}),
    name: item.name,
    ...(item.equipCategoryId !== undefined ? { equipCategoryId: item.equipCategoryId } : {}),
  }
}

const RESOURCE_USEITEM_IDS = new Set([31, 32, 33, 34])
const RESOURCE_NAMES = new Set(['燃料', '弾薬', '弹药', '鋼材', '钢材', 'ボーキサイト', '铝土', '鋁土', '铝土矿'])

/** Fuel, ammo, steel and bauxite are resources, not selectable reward items. */
function isResourceRewardItem(item: Pick<TsunKitRewardItem, 'category' | 'id' | 'name'>): boolean {
  if (item.category === 'equipment' || item.category === 'ship') return false
  if (item.id !== undefined && RESOURCE_USEITEM_IDS.has(item.id)) return true
  return RESOURCE_NAMES.has(item.name.trim())
}

function eachRewardItem(
  rewards: TsunKitRewards | undefined,
  callback: (item: TsunKitRewardItem) => void
): void {
  for (const entry of rewards?.other || []) {
    if (entry.kind === 'choice') {
      for (const item of entry.items) callback(item)
    } else {
      callback(entry.item)
    }
  }
}

export function objectHasReward(
  rewards: TsunKitRewards | undefined,
  selection: RewardSelection
): boolean {
  let matched = false
  eachRewardItem(rewards, (item) => {
    if (!matched && rewardItemKey(item) === selection.key) matched = true
  })
  return matched
}

export function matchingRewardQuestIds(
  tsunkit: TsunKitImport | null,
  selection: RewardSelection | null,
  knownQuestIds?: Iterable<string>
): Set<string> {
  const result = new Set<string>()
  if (!tsunkit || !selection) return result
  const known = knownQuestIds ? new Set(knownQuestIds) : null
  for (const [id, quest] of Object.entries(tsunkit.quests)) {
    if (known && !known.has(id)) continue
    if (objectHasReward(quest.rewards, selection)) result.add(id)
  }
  return result
}

interface GroupDraft {
  id: string
  label: string
  kind: RewardCatalogGroup['kind']
  sort: number
  items: Map<
    string,
    {
      item: RewardCatalogItem
      questIds: Set<string>
    }
  >
}

function sortCatalogItems(a: RewardCatalogItem, b: RewardCatalogItem): number {
  if (a.id !== undefined && b.id !== undefined && a.id !== b.id) return a.id - b.id
  if (a.id !== undefined && b.id === undefined) return -1
  if (a.id === undefined && b.id !== undefined) return 1
  return a.name.localeCompare(b.name, 'zh-CN')
}

/**
 * Build the reward picker catalog from the user's imported TsunKit data.
 * Equipment rewards are grouped by the game's simplified equipment filter
 * categories; other rewards are grouped by their TsunKit reward category.
 */
export function buildRewardCatalog(
  tsunkit: TsunKitImport | null,
  equipTypes: Readonly<Record<string, EquipmentTypeInfo>>,
  knownQuestIds?: Iterable<string>,
  useItems?: Readonly<Record<string, UseItemInfo>>
): RewardCatalog {
  const groups = new Map<string, GroupDraft>()
  if (!tsunkit) return { groups: [], items: [], byKey: new Map() }
  const known = knownQuestIds ? new Set(knownQuestIds) : null
  const categoryIndex = new Map(CATEGORY_ORDER.map((category, index) => [category, index]))

  for (const [questId, quest] of Object.entries(tsunkit.quests)) {
    if (known && !known.has(questId)) continue
    eachRewardItem(quest.rewards, (rawItem) => {
      if (isResourceRewardItem(rawItem)) return
      const rawName = rawItem.name.trim()
      if (!rawName) return
      const key = rewardItemKey(rawItem)
      const name = rewardItemName(rawItem, equipTypes, useItems)
      const nameEn = rewardItemNameEn(rawItem, equipTypes, useItems)
      const equipCategoryId = rewardItemEquipCategory(rawItem, equipTypes)
      let groupId: string
      let label: string
      let kind: RewardCatalogGroup['kind']
      let sort: number
      if (rawItem.category === 'equipment') {
        const categoryId = equipCategoryId ?? 14
        groupId = `equipment:${categoryId}`
        label = equipCategoryLabel(categoryId)
        kind = 'equipmentCategory'
        sort = 1000 + categoryId
      } else {
        groupId = `category:${rawItem.category}`
        label = rewardCategoryLabel(rawItem.category)
        kind = 'rewardCategory'
        sort = 10000 + (categoryIndex.get(rawItem.category) ?? CATEGORY_ORDER.length)
      }

      let group = groups.get(groupId)
      if (!group) {
        group = { id: groupId, label, kind, sort, items: new Map() }
        groups.set(groupId, group)
      }
      let draft = group.items.get(key)
      if (!draft) {
        const item: RewardCatalogItem = {
          key,
          category: rawItem.category,
          ...(rawItem.id !== undefined ? { id: rawItem.id } : {}),
          name,
          ...(nameEn ? { nameEn } : {}),
          ...(equipCategoryId !== undefined ? { equipCategoryId } : {}),
          questIds: [],
        }
        draft = { item, questIds: new Set() }
        group.items.set(key, draft)
      } else {
        if (!draft.item.nameEn && nameEn) draft.item.nameEn = nameEn
      }
      draft.questIds.add(questId)
    })
  }

  const catalogGroups: RewardCatalogGroup[] = [...groups.values()]
    .sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label, 'zh-CN'))
    .map((group) => {
      const items = [...group.items.values()]
        .map((draft) => ({
          ...draft.item,
          questIds: [...draft.questIds].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b)),
        }))
        .sort(sortCatalogItems)
      return { id: group.id, label: group.label, kind: group.kind, items }
    })
    .filter((group) => group.items.length > 0)

  const allItems = catalogGroups.flatMap((group) => group.items)
  const byKey = new Map<string, RewardCatalogItem>()
  for (const item of allItems) byKey.set(item.key, item)
  return { groups: catalogGroups, items: allItems, byKey }
}

export function searchRewardCatalog(
  catalog: RewardCatalog,
  rawQuery: string,
  limit = 300
): RewardCatalogItem[] {
  const query = normalizeName(rawQuery)
  if (!query) return []
  return catalog.items
    .filter((item) => {
      return (
        normalizeName(item.name).includes(query) ||
        Boolean(item.nameEn && normalizeName(item.nameEn).includes(query))
      )
    })
    .slice(0, limit)
}

export function rewardFilterStatus(
  tsunkit: TsunKitImport | null,
  catalog: RewardCatalog
): RewardFilterStatus {
  if (!tsunkit) {
    return {
      available: false,
      reason: '未导入 TsunKit 详细奖励数据，奖励筛选不可用；当前仅能按静态奖励文本搜索。',
    }
  }
  if (!catalog.items.length) {
    return {
      available: false,
      reason: '已导入的 TsunKit 数据中没有匹配当前任务的奖励，无法按奖励筛选。',
    }
  }
  return { available: true }
}

export function rewardCatalogItemLabel(item: Pick<RewardCatalogItem, 'category' | 'equipCategoryId'>): string {
  if (item.category === 'equipment') return equipCategoryLabel(item.equipCategoryId)
  return rewardCategoryLabel(item.category)
}
