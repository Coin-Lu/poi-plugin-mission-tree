import type {
  EdgeSource,
  GraphEdge,
  GraphWarning,
  QuestDataset,
  QuestGraph,
  QuestNodeData,
  QuestSnapshot,
} from '../types.ts'
import { addRuntimeNodes } from './data.ts'

export function edgeKey(from: string, to: string): string {
  return `${from}>${to}`
}

function hashString(value: string): string {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function uniqueWarnings(warnings: GraphWarning[]): GraphWarning[] {
  const seen = new Set<string>()
  const result: GraphWarning[] = []
  for (const warning of warnings) {
    const key = `${warning.type}:${warning.message}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(warning)
  }
  return result
}

export function detectCycles(nodes: Iterable<string>, post: Map<string, string[]>): string[][] {
  const color = new Map<string, number>()
  const cycles: string[][] = []
  const stack: string[] = []
  const visit = (node: string): void => {
    color.set(node, 1)
    stack.push(node)
    for (const next of post.get(node) || []) {
      if (color.get(next) === 1) {
        const start = stack.indexOf(next)
        if (start >= 0) cycles.push([...stack.slice(start), next])
      } else if (!color.get(next)) {
        visit(next)
      }
    }
    stack.pop()
    color.set(node, 2)
  }
  for (const node of nodes) {
    if (!color.get(node)) visit(node)
  }
  return cycles
}

export function topoOrder(graph: QuestGraph): string[] {
  const indegree = new Map<string, number>()
  for (const id of graph.nodes.keys()) indegree.set(id, 0)
  for (const edge of graph.edges) indegree.set(edge.to, (indegree.get(edge.to) || 0) + 1)
  const queue = [...graph.nodes.keys()].filter((id) => (indegree.get(id) || 0) === 0)
  queue.sort((a, b) => Number(a) - Number(b))
  const order: string[] = []
  while (queue.length) {
    const id = queue.shift() as string
    order.push(id)
    for (const next of graph.post.get(id) || []) {
      const remaining = (indegree.get(next) || 1) - 1
      indegree.set(next, remaining)
      if (remaining === 0) {
        queue.push(next)
        queue.sort((a, b) => Number(a) - Number(b))
      }
    }
  }
  if (order.length < graph.nodes.size) {
    // Defensive fallback for a corrupted/cyclic graph: keep every node once.
    const seen = new Set(order)
    for (const id of [...graph.nodes.keys()].sort((a, b) => Number(a) - Number(b))) {
      if (!seen.has(id)) order.push(id)
    }
  }
  return order
}

export function getAncestors(graph: QuestGraph, id: string, directOnly = false): Set<string> {
  return walk(graph.pre, id, directOnly)
}

export function getDescendants(graph: QuestGraph, id: string, directOnly = false): Set<string> {
  return walk(graph.post, id, directOnly)
}

function walk(adjacency: Map<string, string[]>, start: string, directOnly: boolean): Set<string> {
  const result = new Set<string>()
  const queue = [...(adjacency.get(start) || [])]
  while (queue.length) {
    const id = queue.shift() as string
    if (result.has(id) || id === start) continue
    result.add(id)
    if (!directOnly) queue.push(...(adjacency.get(id) || []))
  }
  return result
}

export function hasPath(graph: QuestGraph, from: string, to: string): boolean {
  if (from === to) return true
  const seen = new Set<string>([from])
  const queue = [from]
  while (queue.length) {
    const id = queue.shift() as string
    for (const next of graph.post.get(id) || []) {
      if (next === to) return true
      if (!seen.has(next)) {
        seen.add(next)
        queue.push(next)
      }
    }
  }
  return false
}

export type EdgeValidation =
  | { ok: true }
  | { ok: false; code: 'unknown' | 'self' | 'duplicate' | 'cycle'; reason: string }

export function validateEdge(graph: QuestGraph, from: string, to: string): EdgeValidation {
  if (!graph.nodes.has(from) || !graph.nodes.has(to)) {
    return { ok: false, code: 'unknown', reason: '起点或终点任务不存在' }
  }
  if (from === to) return { ok: false, code: 'self', reason: '任务不能依赖自身' }
  if (graph.edges.some((edge) => edge.from === from && edge.to === to)) {
    return { ok: false, code: 'duplicate', reason: '这条依赖关系已存在' }
  }
  if (hasPath(graph, to, from)) {
    return { ok: false, code: 'cycle', reason: '添加后会形成循环依赖' }
  }
  return { ok: true }
}

export function buildGraph(
  dataset: QuestDataset,
  snapshot?: QuestSnapshot | null
): QuestGraph {
  const nodes = addRuntimeNodes(new Map(dataset.nodes), snapshot)
  const warnings: GraphWarning[] = [...(dataset.meta.warnings || [])]
  const edgeMap = new Map<string, GraphEdge>()

  const addEdge = (from: string, to: string, source: EdgeSource): void => {
    if (from === to) return
    if (!nodes.has(from) || !nodes.has(to)) {
      warnings.push({
        type: 'missing-edge',
        questIds: [from, to],
        message: `依赖 ${from} → ${to} 的任务不在数据中，已忽略。`,
      })
      return
    }
    const key = edgeKey(from, to)
    if (edgeMap.has(key)) return
    edgeMap.set(key, { from, to, source })
  }

  for (const node of nodes.values()) {
    const source: EdgeSource = node.prereqSource === 'tsunkit-supplement' ? 'supplement' : 'data'
    for (const from of node.prerequisites) {
      addEdge(from, node.id, source)
    }
  }

  const edges = [...edgeMap.values()].sort((a, b) => {
    const fromDiff = Number(a.from) - Number(b.from)
    if (fromDiff !== 0) return fromDiff
    return Number(a.to) - Number(b.to)
  })

  const pre = new Map<string, string[]>()
  const post = new Map<string, string[]>()
  for (const id of nodes.keys()) {
    pre.set(id, [])
    post.set(id, [])
  }
  for (const edge of edges) {
    pre.get(edge.to)?.push(edge.from)
    post.get(edge.from)?.push(edge.to)
  }
  for (const list of pre.values()) list.sort((a, b) => Number(a) - Number(b))
  for (const list of post.values()) list.sort((a, b) => Number(a) - Number(b))

  const cycles = detectCycles(nodes.keys(), post)
  if (cycles.length) {
    warnings.push({
      type: 'cycle',
      questIds: [...new Set(cycles.flat())],
      // Status inference still runs: it converges through its own evidence
      // bounds, but a cycle can make prerequisites unprovable. Layout falls back
      // to a degraded ordering. Do not claim propagation stops here.
      message: `检测到 ${cycles.length} 条循环依赖，布局使用降级顺序，状态推断可能不完整。`,
    })
  }

  const signature = hashString(
    `${[...nodes.keys()].sort((a, b) => Number(a) - Number(b)).join(',')}|${edges
      .map((edge) => `${edge.from}>${edge.to}`)
      .join(',')}`
  )

  return {
    nodes,
    edges,
    pre,
    post,
    cycles,
    warnings: uniqueWarnings(warnings),
    signature,
  }
}

export function staticEdgeKeys(graph: QuestGraph): Set<string> {
  const keys = new Set<string>()
  for (const node of graph.nodes.values()) {
    for (const from of node.prerequisites) keys.add(edgeKey(from, node.id))
  }
  return keys
}

export function nodeDegree(graph: QuestGraph, id: string): { pre: number; post: number } {
  return { pre: (graph.pre.get(id) || []).length, post: (graph.post.get(id) || []).length }
}

export function findNode(graph: QuestGraph, idOrWiki: string): QuestNodeData | null {
  const query = idOrWiki.trim()
  if (!query) return null
  const byId = graph.nodes.get(query)
  if (byId) return byId
  const lower = query.toLowerCase()
  for (const node of graph.nodes.values()) {
    if (node.wikiId.toLowerCase() === lower) return node
  }
  return null
}
