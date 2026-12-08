import type { QuestDataset, QuestGraph, QuestNodeData } from '../types.ts'
import { searchQuests } from './data.ts'

export type QuestSearchKind = 'none' | 'unique' | 'multiple'

export interface QuestSearchResult {
  kind: QuestSearchKind
  matches: QuestNodeData[]
}

/**
 * Resolve a search box value against the graph. A single match keeps the
 * existing "focus its prerequisite chain" behaviour; multiple matches are
 * returned for highlighting without changing the current graph view.
 */
export function resolveQuestSearch(
  dataset: QuestDataset,
  graph: QuestGraph,
  raw: string
): QuestSearchResult {
  const query = raw.trim().replace(/^#/, '')
  if (!query) return { kind: 'none', matches: [] }
  const matches = searchQuests(dataset, query, dataset.nodes.size)
    .map((match) => match.node)
    .filter((node) => graph.nodes.has(node.id))
  if (!matches.length) return { kind: 'none', matches: [] }
  return { kind: matches.length === 1 ? 'unique' : 'multiple', matches }
}
