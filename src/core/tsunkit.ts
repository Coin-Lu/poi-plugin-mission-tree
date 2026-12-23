import type {
  QuestDataset,
  TsunKitImport,
  TsunKitQuest,
  TsunKitRewardCategory,
  TsunKitRewardEntry,
  TsunKitRewardItem,
  TsunKitRewards,
} from '../types.ts'
import { readStorage, removeStorage, writeStorage } from './storage.ts'

export const TSUNKIT_STORAGE_KEY = 'poi-plugin-mission-tree:tsunkit:v1'
export const TSUNKIT_MAX_FILE_BYTES = 2_000_000
export const TSUNKIT_ICON_BASE = 'https://tsunkit.net/api/assets/images'
export const TSUNKIT_JSON_URL = 'https://tsunkit.net/api/quests/quests/ja?modified=0'

const MAX_QUESTS = 5_000
const MAX_REWARD_ENTRIES = 100

const REWARD_CATEGORIES = new Set<TsunKitRewardCategory>([
  'inventory',
  'equipment',
  'ship',
  'furniture',
  'feature',
  'senka',
  'unknown',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map((item) => String(item).trim()).filter(Boolean))]
}

function asFiniteNumber(value: unknown): number | undefined {
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

function normalizeItem(value: unknown): TsunKitRewardItem | null {
  if (!isRecord(value)) return null
  const name = String(value.name ?? '').trim()
  if (!name) return null
  const rawCategory = String(value.category ?? '').trim().toLowerCase()
  const category = REWARD_CATEGORIES.has(rawCategory as TsunKitRewardCategory)
    ? (rawCategory as TsunKitRewardCategory)
    : 'unknown'
  const item: TsunKitRewardItem = { category, name }
  const id = asFiniteNumber(value.id)
  if (id !== undefined) item.id = id
  const nameEn = String(value.name_en ?? value.nameEn ?? '').trim()
  if (nameEn) item.nameEn = nameEn
  const amount = asFiniteNumber(value.amount)
  if (amount !== undefined) item.amount = Math.max(0, amount)
  if (value.stars === 'max') {
    item.stars = 'max'
  } else {
    const stars = asFiniteNumber(value.stars)
    if (stars !== undefined) item.stars = Math.max(0, stars)
  }
  const bonus = String(value.bonus ?? '').trim()
  if (bonus) item.bonus = bonus
  const note = String(value.note ?? '').trim()
  if (note) item.note = note
  return item
}

function normalizeResources(value: unknown): [number, number, number, number] | undefined {
  if (!Array.isArray(value) || value.length < 4) return undefined
  const resources = value.slice(0, 4).map((item) => Math.max(0, asFiniteNumber(item) ?? 0))
  if (resources.every((item) => item === 0)) return undefined
  return resources as [number, number, number, number]
}

function normalizeOther(value: unknown): TsunKitRewardEntry[] {
  if (!Array.isArray(value)) return []
  const result: TsunKitRewardEntry[] = []
  for (const entry of value.slice(0, MAX_REWARD_ENTRIES)) {
    if (!isRecord(entry)) continue
    if (entry.kind === 'choice' && Array.isArray(entry.items)) {
      const items = entry.items
        .slice(0, MAX_REWARD_ENTRIES)
        .map(normalizeItem)
        .filter((item): item is TsunKitRewardItem => item !== null)
      if (items.length) result.push({ kind: 'choice', items })
      continue
    }
    if (Array.isArray(entry.choices)) {
      const items = entry.choices
        .slice(0, MAX_REWARD_ENTRIES)
        .map(normalizeItem)
        .filter((item): item is TsunKitRewardItem => item !== null)
      if (items.length) result.push({ kind: 'choice', items })
      continue
    }
    if (entry.kind === 'grant' && isRecord(entry.item)) {
      const item = normalizeItem(entry.item)
      if (item) result.push({ kind: 'grant', item })
      continue
    }
    const item = normalizeItem(entry)
    if (item) result.push({ kind: 'grant', item })
  }
  return result
}

export function normalizeQuestRewards(value: unknown): TsunKitRewards | undefined {
  if (!isRecord(value)) return undefined
  const resources = normalizeResources(value.resources)
  const other = normalizeOther(value.other)
  if (!resources && !other.length) return undefined
  const rewards: TsunKitRewards = {}
  if (resources) rewards.resources = resources
  if (other.length) rewards.other = other
  return rewards
}

function normalizeQuest(value: unknown): TsunKitQuest | null {
  if (!isRecord(value)) return null
  const hasPrereqs = Array.isArray(value.prereqs)
  const rewards = normalizeQuestRewards(value.rewards)
  if (!hasPrereqs && !rewards) return null
  return {
    prereqs: hasPrereqs
      ? asStringArray(value.prereqs).filter((id) => /^\d+$/.test(id))
      : [],
    ...(rewards ? { rewards } : {}),
  }
}

function findQuestSource(raw: unknown): Record<string, unknown> | null {
  if (!isRecord(raw)) return null
  if (isRecord(raw.result) && isRecord(raw.result.quests)) return raw.result.quests
  if (isRecord(raw.quests)) return raw.quests
  if (Object.keys(raw).some((key) => /^\d+$/.test(key))) return raw
  return null
}

/**
 * Parse a TsunKit quest export. Both the API response
 * (`{ result: { modified, quests } }`) and a plain quest map are accepted.
 * Only reward and prerequisite fields are retained to keep localStorage small.
 */
export function parseTsunKitJson(text: string, fileName = 'tsunkit.json'): TsunKitImport {
  if (text.length > TSUNKIT_MAX_FILE_BYTES) {
    throw new Error('文件超过 2 MB，疑似不是精简后的 TsunKit 任务数据。')
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('无法解析 JSON，请确认文件是 TsunKit 导出的任务数据。')
  }
  const source = findQuestSource(raw)
  if (!source) {
    throw new Error('未找到任务数据；需要 TsunKit API 响应或 quests 映射。')
  }

  const quests: Record<string, TsunKitQuest> = {}
  let total = 0
  for (const [key, value] of Object.entries(source)) {
    if (!isRecord(value)) continue
    const id = String(value.game_id ?? key).trim()
    if (!/^\d+$/.test(id)) continue
    const quest = normalizeQuest(value)
    if (!quest) continue
    quests[id] = quest
    total += 1
    if (total > MAX_QUESTS) {
      throw new Error(`任务数量超过 ${MAX_QUESTS}，已拒绝导入。`)
    }
  }
  if (!total) {
    throw new Error('导入文件中没有可用的任务奖励或前置数据。')
  }

  const result = isRecord(raw) && isRecord(raw.result) ? raw.result : null
  const modifiedValue =
    result?.modified ?? (isRecord(raw) ? raw.modified ?? raw.retrieved : undefined)
  const modified = typeof modifiedValue === 'string' ? modifiedValue.trim() : ''

  return {
    schemaVersion: 1,
    modified: modified || null,
    importedAt: Date.now(),
    fileName,
    total,
    quests,
  }
}

export function getTsunKitQuest(data: TsunKitImport | null, id: string): TsunKitQuest | null {
  return data?.quests[id] || null
}

export function hasTsunKitRewards(quest: TsunKitQuest | null): boolean {
  return Boolean(quest?.rewards?.resources || quest?.rewards?.other?.length)
}

export function prerequisiteDiff(
  current: string[],
  tsunkit: string[]
): { added: string[]; removed: string[] } {
  const currentSet = new Set(current)
  const tsunkitSet = new Set(tsunkit)
  const sortIds = (a: string, b: string): number =>
    Number(a) - Number(b) || a.localeCompare(b)
  return {
    added: tsunkit.filter((id) => !currentSet.has(id)).sort(sortIds),
    removed: current.filter((id) => !tsunkitSet.has(id)).sort(sortIds),
  }
}

export function rewardIconUrl(item: TsunKitRewardItem): string | null {
  if (item.id === undefined) return null
  switch (item.category) {
    case 'inventory':
      return `${TSUNKIT_ICON_BASE}/useitems/${item.id}`
    case 'equipment':
      return `${TSUNKIT_ICON_BASE}/equips/${item.id}_25`
    case 'ship':
      return `${TSUNKIT_ICON_BASE}/shipicons/${item.id}_100`
    case 'furniture':
      return `${TSUNKIT_ICON_BASE}/furniture/${item.id}?scale=0.25`
    default:
      return null
  }
}

export function loadTsunKitImport(): TsunKitImport | null {
  const raw = readStorage(TSUNKIT_STORAGE_KEY)
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<TsunKitImport>
    if (value.schemaVersion !== 1 || !isRecord(value.quests)) return null
    return {
      schemaVersion: 1,
      modified: typeof value.modified === 'string' ? value.modified : null,
      importedAt: Number(value.importedAt) || 0,
      fileName: String(value.fileName || 'tsunkit.json'),
      total: Number(value.total) || Object.keys(value.quests).length,
      quests: value.quests as Record<string, TsunKitQuest>,
    }
  } catch {
    return null
  }
}

export function saveTsunKitImport(data: TsunKitImport): boolean {
  return writeStorage(TSUNKIT_STORAGE_KEY, JSON.stringify(data))
}

export function clearTsunKitImport(): void {
  removeStorage(TSUNKIT_STORAGE_KEY)
}

export function countMatchedTsunKitQuests(data: TsunKitImport | null, ids: Iterable<string>): number {
  if (!data) return 0
  let count = 0
  for (const id of ids) if (data.quests[id]) count += 1
  return count
}

/**
 * Combine structured rewards bundled in the static dataset with an optional
 * user-imported TsunKit snapshot. Imported rewards override bundled rewards per
 * quest; imported prerequisites stay paired with the imported quest so
 * provenance diffs keep working.
 */
export function buildRewardSource(
  dataset: QuestDataset | null | undefined,
  imported: TsunKitImport | null
): TsunKitImport | null {
  const quests: Record<string, TsunKitQuest> = {}
  let total = 0
  if (dataset) {
    for (const node of dataset.quests) {
      const importedQuest = imported?.quests[node.id]
      const rewards = importedQuest?.rewards ?? node.rewardDetails
      if (!rewards && !importedQuest) continue
      quests[node.id] = {
        prereqs: importedQuest?.prereqs ?? node.prerequisites,
        ...(rewards ? { rewards } : {}),
      }
      total += 1
    }
  }
  if (imported) {
    for (const [id, quest] of Object.entries(imported.quests)) {
      if (quests[id]) continue
      quests[id] = quest
      total += 1
    }
  }
  if (!total) return null
  return {
    schemaVersion: 1,
    modified: imported?.modified ?? dataset?.meta.generatedAt ?? null,
    importedAt: imported?.importedAt ?? 0,
    fileName: imported ? imported.fileName : 'quests.json',
    total,
    quests,
  }
}
