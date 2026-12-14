import type { FilterState, QuestGraph, QuestNodeData, StatusInfo } from '../types.ts'
import { matchesText } from './filter.ts'
import { displayStatus } from './status.ts'

function listRank(status: StatusInfo): number {
  switch (displayStatus(status)) {
    case 'active':
      return 0
    case 'completed':
      return 1
    case 'unlocked':
      return 2
    case 'locked':
      return 3
    default:
      return 4
  }
}

/**
 * Build the main quest list from the full graph, applying the list filter.
 * The list filter starts with only in-progress statuses enabled so accepted
 * quests are shown first; users can enable other statuses in the filter panel.
 */
export function filterListQuests(
  graph: QuestGraph,
  statuses: Map<string, StatusInfo>,
  filter: FilterState,
  rewardQuestIds?: ReadonlySet<string> | null
): QuestNodeData[] {
  const query = filter.search.trim()
  const result: QuestNodeData[] = []
  for (const node of graph.nodes.values()) {
    const status = statuses.get(node.id)
    if (!status) continue
    if (!filter.statuses[displayStatus(status)]) continue
    if (!filter.frequencies[node.frequency]) continue
    if (!filter.categories[node.category]) continue
    if (filter.reward && (!rewardQuestIds || !rewardQuestIds.has(node.id))) continue
    if (
      query &&
      !matchesText(node.id, node.wikiId, node.title, node.description, query, node.rewards)
    ) {
      continue
    }
    result.push(node)
  }
  return result.sort((a, b) => {
    const statusA = statuses.get(a.id)
    const statusB = statuses.get(b.id)
    const rank = (statusA ? listRank(statusA) : 5) - (statusB ? listRank(statusB) : 5)
    if (rank !== 0) return rank
    return a.gameId - b.gameId || a.id.localeCompare(b.id)
  })
}
