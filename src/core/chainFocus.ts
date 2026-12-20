import type { FilterState, QuestGraph, StatusInfo, VisibleGraph } from '../types.ts'
import { displayStatus } from './status.ts'

/**
 * In a chain view, a long completed prefix should not define the initial
 * viewport. Walk upward from the target and stop at the first node whose
 * prerequisites are already satisfied (unlocked, active, or completed): the
 * chain behind it no longer needs to be pulled into the fit. Nodes past such
 * a stop stay rendered for context.
 */
export function chainFocusIds(
  graph: QuestGraph,
  statuses: Map<string, StatusInfo>,
  filter: FilterState,
  visible: VisibleGraph
): ReadonlySet<string> {
  if (
    filter.scope.kind !== 'chain' ||
    !filter.scope.pre ||
    !graph.nodes.has(filter.scope.targetId)
  ) {
    return visible.ids
  }

  const target = filter.scope.targetId
  const ancestors = new Set<string>([target])
  const ancestorQueue = [target]
  for (let index = 0; index < ancestorQueue.length; index += 1) {
    const id = ancestorQueue[index]
    for (const prerequisite of graph.pre.get(id) ?? []) {
      if (ancestors.has(prerequisite)) continue
      ancestors.add(prerequisite)
      ancestorQueue.push(prerequisite)
    }
  }

  const focus = new Set<string>([target])
  const queue = [target]
  for (let index = 0; index < queue.length; index += 1) {
    const id = queue[index]
    const status = statuses.get(id)?.status ?? 'unknown'
    if (status === 'unlocked' || status === 'active' || status === 'completed') continue
    for (const prerequisite of graph.pre.get(id) ?? []) {
      if (focus.has(prerequisite)) continue
      focus.add(prerequisite)
      queue.push(prerequisite)
    }
  }

  const ids = new Set<string>()
  for (const id of visible.ids) {
    // Descendants are not ancestors of the target; keep them in the fit.
    if (focus.has(id) || !ancestors.has(id)) ids.add(id)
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
    if (displayStatus(statuses.get(id)) === 'completed') continue
    result.add(id)
  }
  return result
}
