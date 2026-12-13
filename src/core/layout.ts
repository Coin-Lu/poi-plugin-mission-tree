import type { EdgeBounds, GraphLayout, LayoutEdge, LayoutNode, QuestGraph } from '../types.ts'
import { topoOrder } from './graph.ts'

export const NODE_WIDTH = 196
export const NODE_HEIGHT = 68
export const H_GAP = 42
export const V_GAP = 104
export const PADDING = 70

function byNumericId(a: string, b: string): number {
  return Number(a) - Number(b) || a.localeCompare(b)
}

/** Bounds of a polyline, so the viewport filter does not rescan every point. */
function polylineBounds(points: Array<[number, number]>): EdgeBounds {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return { minX, minY, maxX, maxY }
}

function buildLayers(
  graph: QuestGraph,
  visibleIds?: ReadonlySet<string>
): { layers: string[][]; rank: Map<string, number> } {
  const order = topoOrder(graph)
  const ids = [...graph.nodes.keys()].filter((id) => !visibleIds || visibleIds.has(id))
  const rank = new Map<string, number>()
  for (const id of ids) rank.set(id, 0)
  for (const id of order) {
    if (!rank.has(id)) continue
    const current = rank.get(id) || 0
    for (const next of graph.post.get(id) || []) {
      if (!rank.has(next)) continue
      rank.set(next, Math.max(rank.get(next) || 0, current + 1))
    }
  }
  let maxRank = 0
  for (const value of rank.values()) maxRank = Math.max(maxRank, value)
  const layers: string[][] = Array.from({ length: maxRank + 1 }, () => [])
  for (const id of ids) {
    const layer = Math.min(rank.get(id) || 0, maxRank)
    layers[layer].push(id)
  }
  for (const layer of layers) layer.sort(byNumericId)
  return { layers, rank }
}

function orderLayers(graph: QuestGraph, layers: string[][]): string[][] {
  const result = layers.map((layer) => [...layer])
  const index = new Map<string, number>()
  const refreshIndex = (): void => {
    for (const layer of result) {
      layer.forEach((id, position) => index.set(id, position))
    }
  }
  refreshIndex()

  for (let iteration = 0; iteration < 4; iteration += 1) {
    // Downward pass: order by predecessors.
    for (let layerIndex = 1; layerIndex < result.length; layerIndex += 1) {
      const layer = result[layerIndex]
      const scores = new Map<string, number>()
      for (const id of layer) {
        const pres = graph.pre.get(id) || []
        const values = pres.map((pre) => index.get(pre)).filter((value): value is number => value !== undefined)
        scores.set(id, values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : index.get(id) || 0)
      }
      layer.sort((a, b) => (scores.get(a) || 0) - (scores.get(b) || 0) || byNumericId(a, b))
      layer.forEach((id, position) => index.set(id, position))
    }
    // Upward pass: order by successors.
    for (let layerIndex = result.length - 2; layerIndex >= 0; layerIndex -= 1) {
      const layer = result[layerIndex]
      const scores = new Map<string, number>()
      for (const id of layer) {
        const posts = graph.post.get(id) || []
        const values = posts.map((post) => index.get(post)).filter((value): value is number => value !== undefined)
        scores.set(id, values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : index.get(id) || 0)
      }
      layer.sort((a, b) => (scores.get(a) || 0) - (scores.get(b) || 0) || byNumericId(a, b))
      layer.forEach((id, position) => index.set(id, position))
    }
  }
  return result
}

export function layoutGraph(
  graph: QuestGraph,
  visibleIds?: ReadonlySet<string>
): GraphLayout {
  const { layers } = buildLayers(graph, visibleIds)
  const ordered = orderLayers(graph, layers)
  const maxLayerWidth = Math.max(
    0,
    ...ordered.map((layer) => layer.length * NODE_WIDTH + Math.max(0, layer.length - 1) * H_GAP)
  )
  const nodes = new Map<string, LayoutNode>()
  ordered.forEach((layer, layerIndex) => {
    const width = layer.length * NODE_WIDTH + Math.max(0, layer.length - 1) * H_GAP
    const startX = (maxLayerWidth - width) / 2
    layer.forEach((id, position) => {
      nodes.set(id, {
        id,
        layer: layerIndex,
        order: position,
        x: startX + position * (NODE_WIDTH + H_GAP) + NODE_WIDTH / 2,
        y: layerIndex * (NODE_HEIGHT + V_GAP) + NODE_HEIGHT / 2,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      })
    })
  })

  const edges: LayoutEdge[] = []
  for (const edge of graph.edges) {
    const from = nodes.get(edge.from)
    const to = nodes.get(edge.to)
    if (!from || !to) continue
    const startX = from.x
    const startY = from.y + NODE_HEIGHT / 2
    const endX = to.x
    const endY = to.y - NODE_HEIGHT / 2
    let points: Array<[number, number]>
    if (Math.abs(startX - endX) < 0.5 || endY <= startY) {
      points = [
        [startX, startY],
        [endX, endY],
      ]
    } else {
      const midY = (startY + endY) / 2
      points = [
        [startX, startY],
        [startX, midY],
        [endX, midY],
        [endX, endY],
      ]
    }
    edges.push({ from: edge.from, to: edge.to, points, bounds: polylineBounds(points) })
  }

  return {
    nodes,
    edges,
    layers: ordered,
    width: maxLayerWidth + PADDING * 2,
    height: ordered.length * (NODE_HEIGHT + V_GAP) - V_GAP + PADDING * 2,
    signature: visibleIds ? `${graph.signature}:${visibleIds.size}` : graph.signature,
  }
}

export function layoutStats(layout: GraphLayout): { layers: number; maxLayer: number; width: number; height: number } {
  return {
    layers: layout.layers.length,
    maxLayer: layout.layers.reduce((max, layer) => Math.max(max, layer.length), 0),
    width: Math.round(layout.width),
    height: Math.round(layout.height),
  }
}
