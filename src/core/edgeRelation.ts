import type { EdgeSource } from '../types.ts'

export type EdgeRelation = 'none' | 'incoming' | 'outgoing'

/**
 * Classify an edge relative to the selected node. Edges point from a
 * prerequisite to its successor, so an incoming edge ends at the selected
 * node and an outgoing edge starts there.
 */
export function edgeRelation(
  from: string,
  to: string,
  selectedId: string | null
): EdgeRelation {
  if (!selectedId) return 'none'
  if (to === selectedId) return 'incoming'
  if (from === selectedId) return 'outgoing'
  return 'none'
}

export function arrowMarkerId(source: EdgeSource, relation: EdgeRelation): string {
  return relation === 'none'
    ? `mt-arrow-${source}`
    : `mt-arrow-${source}-${relation}`
}

export type RelatedNodeRelation = 'incoming' | 'outgoing'

/**
 * Find the direct predecessors and successors of the selected node.
 * Incoming means the neighbor is a prerequisite; outgoing means it is a successor.
 */
export function relatedNodeRelations(
  edges: ReadonlyArray<{ from: string; to: string }>,
  selectedId: string | null
): Map<string, RelatedNodeRelation> {
  const result = new Map<string, RelatedNodeRelation>()
  if (!selectedId) return result
  for (const edge of edges) {
    if (edge.to === selectedId && edge.from !== selectedId) {
      result.set(edge.from, 'incoming')
    } else if (edge.from === selectedId && edge.to !== selectedId) {
      result.set(edge.to, 'outgoing')
    }
  }
  return result
}
