import type { FilterState, QuestGraph, StatusInfo, VisibleGraph } from '../types.ts'
import { displayStatus } from './status.ts'

/**
 * In a chain view, a long completed prefix should not define the initial
 * viewport. Return the visible IDs from the farthest non-completed ancestor
 * towards the target; completed nodes stay rendered (and dimmed) but outside
 * the initial fit bounds.
 */
export function chainFocusIds(
  graph: QuestGraph,
  statuses: Map<string, StatusInfo>,
  filter: FilterState,
  visible: VisibleGraph
): ReadonlySet<string> {
  if (
    filter.scope !== 'chain' ||
    !filter.targetId ||
    !filter.chainPre ||
    !graph.nodes.has(filter.targetId)
  ) {
    return visible.ids
  }

  const target = filter.targetId
  const distances = new Map<string, number>([[target, 0]])
  const queue = [target]
  for (let index = 0; index < queue.length; index += 1) {
    const id = queue[index]
    const distance = distances.get(id) ?? 0
    for (const prerequisite of graph.pre.get(id) ?? []) {
      if (distances.has(prerequisite)) continue
      distances.set(prerequisite, distance + 1)
      queue.push(prerequisite)
    }
  }

  let frontier = 0
  for (const [id, distance] of distances) {
    if (id === target) continue
    if ((statuses.get(id)?.status ?? 'unknown') !== 'completed') {
      frontier = Math.max(frontier, distance)
    }
  }

  const ids = new Set<string>()
  for (const id of visible.ids) {
    const distance = distances.get(id)
    // Descendants are not ancestors of the target; keep them in the fit.
    if (distance === undefined || distance <= frontier) ids.add(id)
  }
  return ids
}

/** Keep the nodes that still need attention when fitting a chain view. */
export function incompleteIds(
  ids: Iterable<string>,
  statuses: Map<string, StatusInfo>
): Set<string> {
  const result = new Set<string>()
  for (const id of ids) {
    const info = statuses.get(id)
    if (info && displayStatus(info) === 'completed') continue
    result.add(id)
  }
  return result
}
