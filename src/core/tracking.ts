import type {
  FilterState,
  QuestGraph,
  QuestNodeData,
  StatusInfo,
  VisibleGraph,
} from '../types.ts'
import { filterCandidates } from './filter.ts'
import { getAncestors } from './graph.ts'
import { displayStatus } from './status.ts'

export const TRACKING_STORAGE_KEY = 'poi-plugin-mission-tree:tracking:v1'

/** Keep only non-empty, unique string IDs while preserving insertion order. */
export function sanitizeTrackedIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of raw) {
    if (typeof value !== 'string') continue
    const id = value.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    result.push(id)
  }
  return result
}

export function toggleTracked(ids: readonly string[], id: string): string[] {
  const current = sanitizeTrackedIds(ids)
  const index = current.indexOf(id)
  if (index === -1) return [...current, id]
  return [...current.slice(0, index), ...current.slice(index + 1)]
}

function parseTracking(raw: string | null): string[] | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw)
    if (Array.isArray(value)) return sanitizeTrackedIds(value)
    if (value && typeof value === 'object' && Array.isArray(value.ids)) {
      return sanitizeTrackedIds(value.ids)
    }
    return null
  } catch {
    return null
  }
}

export function loadTrackedIds(): string[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(TRACKING_STORAGE_KEY)
    return parseTracking(raw) ?? []
  } catch {
    return []
  }
}

export function saveTrackedIds(ids: readonly string[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    localStorage.setItem(
      TRACKING_STORAGE_KEY,
      JSON.stringify({ version: 1, ids: sanitizeTrackedIds(ids) })
    )
    return true
  } catch {
    return false
  }
}

/**
 * Union of every tracked target and all of its prerequisites. Shared
 * prerequisites appear once because the result is a Set.
 */
export function trackingChainIds(
  graph: QuestGraph,
  ids: readonly string[]
): Set<string> {
  const result = new Set<string>()
  for (const id of sanitizeTrackedIds(ids)) {
    if (!graph.nodes.has(id)) continue
    result.add(id)
    for (const ancestor of getAncestors(graph, id)) result.add(ancestor)
  }
  return result
}

export function filterTrackedGraph(
  graph: QuestGraph,
  statuses: Map<string, StatusInfo>,
  ids: readonly string[],
  filter: FilterState
): VisibleGraph {
  return filterCandidates(graph, statuses, filter, trackingChainIds(graph, ids))
}

function displayedStatus(
  statuses: Map<string, StatusInfo>,
  id: string
): ReturnType<typeof displayStatus> {
  const info = statuses.get(id)
  return info ? displayStatus(info) : 'unknown'
}

/** A quest can be worked on when it is not done and every prerequisite is done. */
function isExecutable(
  graph: QuestGraph,
  statuses: Map<string, StatusInfo>,
  id: string
): boolean {
  const status = displayedStatus(statuses, id)
  if (status === 'completed' || status === 'locked') return false
  return (graph.pre.get(id) || []).every(
    (prerequisite) => displayedStatus(statuses, prerequisite) === 'completed'
  )
}

/**
 * The next actionable quests for a tracked target. If the target itself is
 * already executable, it is the next step; otherwise walk its unfinished
 * prerequisites and return the closest executable frontier.
 */
export function nextSteps(
  graph: QuestGraph,
  statuses: Map<string, StatusInfo>,
  id: string,
  limit = 4
): string[] {
  if (!graph.nodes.has(id)) return []
  if (displayedStatus(statuses, id) === 'completed') return []
  if (isExecutable(graph, statuses, id)) return [id]

  const result: string[] = []
  const seen = new Set<string>([id])
  const queue = [id]
  for (let head = 0; head < queue.length && result.length < limit; head += 1) {
    for (const prerequisite of graph.pre.get(queue[head]) || []) {
      if (seen.has(prerequisite)) continue
      seen.add(prerequisite)
      const status = displayedStatus(statuses, prerequisite)
      if (status === 'completed') continue
      if (isExecutable(graph, statuses, prerequisite)) {
        result.push(prerequisite)
        if (result.length >= limit) break
      } else {
        queue.push(prerequisite)
      }
    }
  }
  return result
}

export interface TrackingStats {
  total: number
  active: number
  completed: number
  pending: number
  /** Closest executable quests across all tracked targets. */
  next: string[]
}

export function summarizeTracking(
  graph: QuestGraph,
  statuses: Map<string, StatusInfo>,
  ids: readonly string[]
): TrackingStats {
  const tracked = sanitizeTrackedIds(ids).filter((id) => graph.nodes.has(id))
  let active = 0
  let completed = 0
  const next: string[] = []
  const seenNext = new Set<string>()
  for (const id of tracked) {
    const status = statuses.get(id)
    const displayed = status ? displayStatus(status) : 'unknown'
    if (displayed === 'active') active += 1
    if (displayed === 'completed') completed += 1
    for (const prerequisite of nextSteps(graph, statuses, id, 8)) {
      if (seenNext.has(prerequisite)) continue
      seenNext.add(prerequisite)
      next.push(prerequisite)
      if (next.length >= 8) break
    }
    if (next.length >= 8) break
  }
  return {
    total: tracked.length,
    active,
    completed,
    pending: tracked.length - completed,
    next,
  }
}

export interface TrackingCandidate {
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
  if (node.description.toLowerCase().includes(query)) return 15
  return 0
}

/** Search helper for the tracking view's add box. Includes runtime nodes. */
export function searchTrackingCandidates(
  graph: QuestGraph,
  query: string,
  limit = 8
): TrackingCandidate[] {
  const text = query.trim().replace(/^#/, '').toLowerCase()
  if (!text) return []
  const matches: TrackingCandidate[] = []
  for (const node of graph.nodes.values()) {
    const score = matchScore(node, text)
    if (score > 0) matches.push({ node, score })
  }
  matches.sort((a, b) => b.score - a.score || a.node.gameId - b.node.gameId)
  return matches.slice(0, limit)
}
