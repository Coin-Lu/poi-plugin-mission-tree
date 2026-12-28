import type {
  ChainMode,
  FilterScope,
  FilterState,
  Frequency,
  QuestCategory,
  QuestGraph,
  QuestStatus,
  StatusInfo,
  VisibleGraph,
} from '../types.ts'
import { ALL_CATEGORIES } from './category.ts'
import { getAncestors, getDescendants } from './graph.ts'
import { displayStatus } from './status.ts'

export const DEFAULT_FILTER: FilterState = {
  scope: { kind: 'all' },
  search: '',
  reward: null,
  statuses: {
    completed: true,
    unlocked: true,
    active: true,
    locked: true,
    unknown: true,
  },
  frequencies: {
    daily: true,
    weekly: true,
    monthly: true,
    quarterly: true,
    yearly: true,
    single: true,
    other: true,
  },
  categories: {
    composition: true,
    sortie: true,
    exercise: true,
    expedition: true,
    supply: true,
    arsenal: true,
    modernization: true,
    unknown: true,
  },
  showEdges: true,
  showIds: false,
  showMissing: true,
}

export const ALL_FREQUENCIES: Frequency[] = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'single', 'other']
export const ALL_STATUSES: QuestStatus[] = ['completed', 'unlocked', 'active', 'locked', 'unknown']
export { ALL_CATEGORIES }
export type { QuestCategory }

export function filterFitKey(filter: FilterState): string {
  if (filter.scope.kind === 'all') return 'all'
  if (filter.scope.kind === 'tracking') return 'tracking'
  return ['chain', filter.scope.targetId, filter.scope.pre, filter.scope.post].join('\u0000')
}

/**
 * Key of the filter inputs that change which quests can be visible. Display
 * options (edges, ids, warnings) are excluded so toggling them does not move
 * the viewport; the chain scope is tracked by `filterFitKey` instead.
 */
export function filterVisibilityKey(filter: FilterState): string {
  const enabled = (record: Record<string, boolean>): string =>
    Object.entries(record)
      .filter(([, value]) => value)
      .map(([key]) => key)
      .sort()
      .join(',')
  return [
    enabled(filter.statuses),
    enabled(filter.frequencies),
    enabled(filter.categories),
    filter.search.trim(),
    filter.reward?.key || '',
  ].join('\u0000')
}

/** Build the public chain scope used by detail/tracking entry points. */
export function chainScope(targetId: string, mode: ChainMode): FilterScope {
  return {
    kind: 'chain',
    targetId,
    pre: mode !== 'downstream',
    post: mode !== 'upstream',
  }
}

/** Toggle one chain direction. Returns null when entering chain mode without a target. */
export function toggleChainDirection(
  filter: FilterState,
  direction: 'pre' | 'post',
  fallbackTargetId?: string | null
): FilterState | null {
  if (filter.scope.kind !== 'chain') {
    if (!fallbackTargetId) return null
    return {
      ...filter,
      scope: {
        kind: 'chain',
        targetId: fallbackTargetId,
        pre: direction === 'pre',
        post: direction === 'post',
      },
    }
  }
  const pre = direction === 'pre' ? !filter.scope.pre : filter.scope.pre
  const post = direction === 'post' ? !filter.scope.post : filter.scope.post
  if (!pre && !post) {
    return { ...filter, scope: { kind: 'all' } }
  }
  return {
    ...filter,
    scope: { kind: 'chain', targetId: filter.scope.targetId, pre, post },
  }
}

export function cloneDefaultFilter(): FilterState {
  return {
    ...DEFAULT_FILTER,
    statuses: { ...DEFAULT_FILTER.statuses },
    frequencies: { ...DEFAULT_FILTER.frequencies },
    categories: { ...DEFAULT_FILTER.categories },
  }
}

/** Main-list default: only quests that are still in progress. */
export function cloneListFilter(): FilterState {
  return {
    ...cloneDefaultFilter(),
    statuses: {
      completed: false,
      unlocked: false,
      active: true,
      locked: false,
      unknown: false,
    },
  }
}

/** Build a selection where only `value` is enabled. */
export function exclusiveSelection<K extends string>(
  keys: readonly K[],
  value: K
): Record<K, boolean> {
  const result = {} as Record<K, boolean>
  for (const key of keys) result[key] = value === key
  return result
}

/** IDs that belong to the current scope, before any narrowing filter. */
export function scopeCandidateIds(graph: QuestGraph, filter: FilterState): Set<string> {
  if (filter.scope.kind === 'chain' && graph.nodes.has(filter.scope.targetId)) {
    const target = filter.scope.targetId
    const candidates = new Set<string>([target])
    if (filter.scope.pre) {
      for (const id of getAncestors(graph, target)) candidates.add(id)
    }
    if (filter.scope.post) {
      for (const id of getDescendants(graph, target)) candidates.add(id)
    }
    return candidates
  }
  return new Set(graph.nodes.keys())
}

/**
 * Graph-view visibility: only the chain scope hides nodes. Status, frequency,
 * category and reward filters highlight their matches instead of hiding the
 * rest of the graph.
 */
export function scopeGraph(graph: QuestGraph, filter: FilterState): VisibleGraph {
  const ids = scopeCandidateIds(graph, filter)
  const edges = filter.showEdges
    ? graph.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to))
    : []
  return {
    ids,
    edges,
    total: graph.nodes.size,
    hidden: graph.nodes.size - ids.size,
  }
}

/** Whether any narrowing filter (excluding search) is active. */
export function hasNarrowingFilter(filter: FilterState): boolean {
  return (
    ALL_STATUSES.some((status) => !filter.statuses[status]) ||
    ALL_FREQUENCIES.some((frequency) => !filter.frequencies[frequency]) ||
    ALL_CATEGORIES.some((category) => !filter.categories[category]) ||
    filter.reward !== null
  )
}

/** IDs that pass the narrowing filters, used to highlight graph nodes. */
export function filterMatchIds(
  graph: QuestGraph,
  statuses: Map<string, StatusInfo>,
  filter: FilterState,
  candidates: ReadonlySet<string>,
  rewardQuestIds?: ReadonlySet<string> | null
): Set<string> {
  return filterCandidates(graph, statuses, filter, candidates, rewardQuestIds).ids
}

export function matchesText(
  id: string,
  wikiId: string,
  title: string,
  description: string,
  query: string,
  rewards?: string
): boolean {
  const text = query.trim().toLowerCase()
  if (!text) return true
  return (
    id.includes(text) ||
    wikiId.toLowerCase().includes(text) ||
    title.toLowerCase().includes(text) ||
    description.toLowerCase().includes(text) ||
    Boolean(rewards?.toLowerCase().includes(text))
  )
}

/** Apply the shared status/frequency/category/text filters to a candidate set. */
export function filterCandidates(
  graph: QuestGraph,
  statuses: Map<string, StatusInfo>,
  filter: FilterState,
  candidates: ReadonlySet<string>,
  rewardQuestIds?: ReadonlySet<string> | null
): VisibleGraph {
  const ids = new Set<string>()
  const query = filter.search.trim()
  for (const id of candidates) {
    const node = graph.nodes.get(id)
    if (!node) continue
    const status = displayStatus(statuses.get(id))
    if (!filter.statuses[status]) continue
    if (!filter.frequencies[node.frequency]) continue
    if (!filter.categories[node.category]) continue
    if (filter.reward && (!rewardQuestIds || !rewardQuestIds.has(id))) continue
    if (
      query &&
      !matchesText(node.id, node.wikiId, node.title, node.description, query, node.rewards)
    ) {
      continue
    }
    ids.add(id)
  }

  const edges = filter.showEdges
    ? graph.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to))
    : []

  return {
    ids,
    edges,
    total: graph.nodes.size,
    hidden: graph.nodes.size - ids.size,
  }
}

export function filterGraph(
  graph: QuestGraph,
  statuses: Map<string, StatusInfo>,
  filter: FilterState,
  rewardQuestIds?: ReadonlySet<string> | null
): VisibleGraph {
  const candidates = scopeCandidateIds(graph, filter)
  return filterCandidates(graph, statuses, filter, candidates, rewardQuestIds)
}

export function presetAll(filter: FilterState): FilterState {
  return {
    ...filter,
    scope: { kind: 'all' },
    search: '',
    reward: null,
    statuses: { ...DEFAULT_FILTER.statuses },
    frequencies: { ...DEFAULT_FILTER.frequencies },
    categories: { ...DEFAULT_FILTER.categories },
  }
}

export function presetUnlocked(filter: FilterState): FilterState {
  return {
    ...filter,
    scope: { kind: 'all' },
    statuses: { completed: false, unlocked: true, active: true, locked: false, unknown: false },
  }
}

export function presetIncomplete(filter: FilterState): FilterState {
  return {
    ...filter,
    scope: { kind: 'all' },
    statuses: { completed: false, unlocked: true, active: true, locked: true, unknown: true },
  }
}

export function presetActive(filter: FilterState): FilterState {
  return {
    ...filter,
    scope: { kind: 'all' },
    statuses: { completed: false, unlocked: false, active: true, locked: false, unknown: false },
  }
}
