import type {
  ChainMode,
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
  scope: 'all',
  chainPre: true,
  chainPost: false,
  targetId: null,
  search: '',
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
  return [
    filter.scope,
    filter.targetId ?? '',
    filter.chainPre,
    filter.chainPost,
  ].join('\u0000')
}

/** Map the public chain presets used by detail/tracking entry points. */
export function chainSelection(
  mode: ChainMode
): Pick<FilterState, 'chainPre' | 'chainPost'> {
  return {
    chainPre: mode !== 'downstream',
    chainPost: mode !== 'upstream',
  }
}

/** Toggle one chain direction. Both directions may be active together. */
export function toggleChainDirection(
  filter: FilterState,
  direction: 'pre' | 'post'
): FilterState {
  if (filter.scope !== 'chain') {
    return {
      ...filter,
      scope: 'chain',
      chainPre: direction === 'pre',
      chainPost: direction === 'post',
    }
  }
  const chainPre = direction === 'pre' ? !filter.chainPre : filter.chainPre
  const chainPost = direction === 'post' ? !filter.chainPost : filter.chainPost
  if (!chainPre && !chainPost) {
    return { ...filter, scope: 'all', targetId: null, chainPre: false, chainPost: false }
  }
  return { ...filter, chainPre, chainPost }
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

export function matchesText(
  id: string,
  wikiId: string,
  title: string,
  description: string,
  query: string
): boolean {
  const text = query.trim().toLowerCase()
  if (!text) return true
  return (
    id.includes(text) ||
    wikiId.toLowerCase().includes(text) ||
    title.toLowerCase().includes(text) ||
    description.toLowerCase().includes(text)
  )
}

/** Apply the shared status/frequency/category/text filters to a candidate set. */
export function filterCandidates(
  graph: QuestGraph,
  statuses: Map<string, StatusInfo>,
  filter: FilterState,
  candidates: ReadonlySet<string>
): VisibleGraph {
  const ids = new Set<string>()
  const query = filter.search.trim()
  for (const id of candidates) {
    const node = graph.nodes.get(id)
    if (!node) continue
    const info = statuses.get(id)
    const status = info ? displayStatus(info) : 'unknown'
    if (!filter.statuses[status]) continue
    if (!filter.frequencies[node.frequency]) continue
    if (!filter.categories[node.category]) continue
    if (query && !matchesText(node.id, node.wikiId, node.title, node.description, query)) continue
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
  filter: FilterState
): VisibleGraph {
  let candidates: Set<string>
  if (filter.scope === 'chain' && filter.targetId && graph.nodes.has(filter.targetId)) {
    const target = filter.targetId
    candidates = new Set<string>([target])
    if (filter.chainPre) {
      for (const id of getAncestors(graph, target)) candidates.add(id)
    }
    if (filter.chainPost) {
      for (const id of getDescendants(graph, target)) candidates.add(id)
    }
  } else {
    candidates = new Set(graph.nodes.keys())
  }

  return filterCandidates(graph, statuses, filter, candidates)
}

export function presetAll(filter: FilterState): FilterState {
  return {
    ...filter,
    scope: 'all',
    targetId: null,
    search: '',
    statuses: { ...DEFAULT_FILTER.statuses },
    frequencies: { ...DEFAULT_FILTER.frequencies },
    categories: { ...DEFAULT_FILTER.categories },
  }
}

export function presetUnlocked(filter: FilterState): FilterState {
  return {
    ...filter,
    scope: 'all',
    targetId: null,
    statuses: { completed: false, unlocked: true, active: true, locked: false, unknown: false },
  }
}

export function presetIncomplete(filter: FilterState): FilterState {
  return {
    ...filter,
    scope: 'all',
    targetId: null,
    statuses: { completed: false, unlocked: true, active: true, locked: true, unknown: true },
  }
}

export function presetActive(filter: FilterState): FilterState {
  return {
    ...filter,
    scope: 'all',
    targetId: null,
    statuses: { completed: false, unlocked: false, active: true, locked: false, unknown: false },
  }
}
