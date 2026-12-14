import type {
  Frequency,
  QuestCategory,
  QuestDataMeta,
  QuestDataset,
  QuestListEntry,
  QuestNodeData,
  QuestSnapshot,
  QuestStatus,
  RawQuestData,
} from '../types.ts'
import { categoryFromApi, inferCategory, normalizeCategory } from './category.ts'
import { validResetMonth } from './period.ts'

const FREQUENCIES: Frequency[] = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'single', 'other']
const STATUSES: QuestStatus[] = ['completed', 'unlocked', 'active', 'locked', 'unknown']

export function isFrequency(value: unknown): value is Frequency {
  return typeof value === 'string' && (FREQUENCIES as string[]).includes(value)
}

export function isStatus(value: unknown): value is QuestStatus {
  return typeof value === 'string' && (STATUSES as string[]).includes(value)
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map((item) => String(item)).filter(Boolean))]
}

function normalizeNode(raw: unknown): QuestNodeData | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const id = String(value.id ?? value.gameId ?? '').trim()
  if (!id) return null
  const gameId = Number(value.gameId ?? id)
  if (!Number.isFinite(gameId)) return null
  const frequency = isFrequency(value.frequency) ? value.frequency : 'other'
  const wikiId = String(value.wikiId ?? '')
  const category: QuestCategory = normalizeCategory(value.category) || inferCategory(wikiId)
  const source = value.source === 'kcanotify' || value.source === 'live' ? value.source : 'kcwiki'
  const confidence =
    value.confidence === 'low' || value.confidence === 'medium' || value.confidence === 'high'
      ? value.confidence
      : 'medium'
  const node: QuestNodeData = {
    id,
    gameId,
    wikiId,
    title: String(value.title ?? `任务 ${id}`),
    description: String(value.description ?? ''),
    frequency,
    category,
    prerequisites: asStringArray(value.prerequisites).filter((target) => target !== id),
    source,
    confidence,
  }
  if (value.memo) node.memo = String(value.memo)
  if (value.rewards) node.rewards = String(value.rewards)
  if (frequency === 'yearly') {
    const resetMonth = validResetMonth(value.resetMonth)
    if (resetMonth) node.resetMonth = resetMonth
  }
  if (value.dataWarning) node.dataWarning = String(value.dataWarning)
  if (value.prereqSource === 'tsunkit-supplement') node.prereqSource = 'tsunkit-supplement'
  if (Array.isArray(value.unresolvedPrerequisites)) {
    node.unresolvedPrerequisites = asStringArray(value.unresolvedPrerequisites)
  }
  if (value.altPrerequisites && typeof value.altPrerequisites === 'object') {
    const alt = value.altPrerequisites as Record<string, unknown>
    node.altPrerequisites = {
      source: 'tsunkit',
      modified: String(alt.modified ?? ''),
      ids: asStringArray(alt.ids),
      wikiIds: asStringArray(alt.wikiIds),
    }
  }
  return node
}

export function parseQuestData(raw: RawQuestData): QuestDataset {
  if (!raw || !Array.isArray(raw.nodes)) {
    throw new Error('任务数据格式无效：缺少 nodes 数组')
  }
  const nodes = new Map<string, QuestNodeData>()
  for (const item of raw.nodes) {
    const node = normalizeNode(item)
    if (!node) continue
    if (nodes.has(node.id)) continue
    nodes.set(node.id, node)
  }
  const meta: QuestDataMeta =
    raw.meta && typeof raw.meta === 'object'
      ? { ...raw.meta, schemaVersion: raw.schemaVersion ?? 1, generatedAt: raw.generatedAt ?? '' }
      : { schemaVersion: raw.schemaVersion ?? 1, generatedAt: raw.generatedAt ?? '' }
  return {
    nodes,
    quests: [...nodes.values()],
    meta,
    byteLength: JSON.stringify(raw).length,
  }
}

export function liveNodeFromEntry(id: string, entry: QuestListEntry): QuestNodeData {
  return {
    id,
    gameId: Number(id) || 0,
    wikiId: '',
    title: entry.title || `运行时任务 ${id}`,
    description: entry.detail || '',
    frequency: entry.resetMonth ? 'yearly' : 'other',
    ...(entry.resetMonth ? { resetMonth: entry.resetMonth } : {}),
    category: categoryFromApi(entry.category),
    prerequisites: [],
    source: 'live',
    confidence: 'low',
    dataWarning: '该任务不在本地静态数据中，前置关系未知。',
  }
}

/**
 * Add quests that exist in the current game response but not in the static
 * dataset. Existing static nodes are never overwritten.
 */
export function addRuntimeNodes(
  nodes: Map<string, QuestNodeData>,
  snapshot: QuestSnapshot | null | undefined
): Map<string, QuestNodeData> {
  if (!snapshot) return nodes
  let result: Map<string, QuestNodeData> | null = null
  for (const [id, entry] of Object.entries(snapshot.quests)) {
    if (nodes.has(id)) continue
    if (!result) result = new Map(nodes)
    result.set(id, liveNodeFromEntry(id, entry))
  }
  return result ?? nodes
}

export interface QuestMatch {
  node: QuestNodeData
  score: number
}

function matchScore(node: QuestNodeData, query: string): number {
  if (node.id === query) return 100
  if (node.wikiId.toLowerCase() === query) return 90
  if (node.title.toLowerCase() === query) return 80
  if (node.id.startsWith(query)) return 60
  if (node.wikiId.toLowerCase().startsWith(query)) return 55
  if (node.title.toLowerCase().includes(query)) return 40
  if (node.rewards?.toLowerCase().includes(query)) return 20
  if (node.description.toLowerCase().includes(query)) return 15
  return 0
}

export function rankQuestMatches(
  nodes: Iterable<QuestNodeData>,
  query: string,
  limit = 30
): QuestMatch[] {
  const text = query.trim().toLowerCase()
  if (!text) return []
  const matches: QuestMatch[] = []
  for (const node of nodes) {
    const score = matchScore(node, text)
    if (score > 0) matches.push({ node, score })
  }
  matches.sort((a, b) => b.score - a.score || a.node.gameId - b.node.gameId)
  return matches.slice(0, limit)
}

export function searchQuests(dataset: QuestDataset, query: string, limit = 30): QuestMatch[] {
  return rankQuestMatches(dataset.nodes.values(), query, limit)
}

export function findBestQuest(dataset: QuestDataset, query: string): QuestNodeData | null {
  return searchQuests(dataset, query, 1)[0]?.node ?? null
}

export const ALL_FREQUENCIES = FREQUENCIES
export const ALL_STATUSES = STATUSES
