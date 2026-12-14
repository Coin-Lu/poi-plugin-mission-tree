import { parseQuestData } from '../src/core/data.ts'
import { inferCategory } from '../src/core/category.ts'
import { buildGraph } from '../src/core/graph.ts'
import type {
  Frequency,
  QuestCategory,
  QuestDataset,
  QuestGraph,
  QuestListEntry,
  QuestSnapshot,
} from '../src/types.ts'

export const NOW = Date.UTC(2026, 4, 15, 12, 0, 0)

export interface QuestSpec {
  id: string
  pre?: string[]
  title?: string
  frequency?: Frequency
  wikiId?: string
  category?: QuestCategory
  rewards?: string
  supplement?: boolean
  unresolved?: string[]
}

export function makeDataset(specs: QuestSpec[]): QuestDataset {
  return parseQuestData({
    schemaVersion: 1,
    generatedAt: new Date(NOW).toISOString(),
    nodes: specs.map((spec) => ({
      id: spec.id,
      gameId: Number(spec.id),
      wikiId: spec.wikiId || `W${spec.id}`,
      title: spec.title || `任务 ${spec.id}`,
      description: `描述 ${spec.id}`,
      rewards: spec.rewards ?? '资源',
      frequency: spec.frequency || 'single',
      category: spec.category || inferCategory(spec.wikiId || `W${spec.id}`),
      prerequisites: spec.pre || [],
      source: 'kcwiki' as const,
      confidence: 'high' as const,
      ...(spec.supplement ? { prereqSource: 'tsunkit-supplement' as const } : {}),
      ...(spec.unresolved ? { unresolvedPrerequisites: spec.unresolved } : {}),
    })),
    meta: {
      schemaVersion: 1,
      generatedAt: new Date(NOW).toISOString(),
      counts: { nodes: specs.length },
    },
  })
}

export function makeSnapshot(
  entries: Record<string, [1 | 2 | 3, number?]>,
  tabId: number | null = 0,
  at: number = NOW
): QuestSnapshot {
  const quests: Record<string, QuestListEntry> = {}
  const responseIds: string[] = []
  for (const [id, value] of Object.entries(entries)) {
    quests[id] = { state: value[0], progress: value[1] ?? 0, updatedAt: at }
    responseIds.push(id)
  }
  return {
    tabId,
    at,
    quests,
    responseIds,
    execCount: Object.values(entries).filter(([state]) => state === 2).length,
    total: responseIds.length,
    listComplete: tabId === 0,
  }
}

export function makeGraph(
  specs: QuestSpec[],
  snapshot: QuestSnapshot | null = null
): { dataset: QuestDataset; graph: QuestGraph } {
  const dataset = makeDataset(specs)
  return { dataset, graph: buildGraph(dataset, snapshot) }
}
