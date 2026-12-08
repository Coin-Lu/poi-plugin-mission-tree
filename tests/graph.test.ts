import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGraph } from '../src/core/graph.ts'
import {
  detectCycles,
  edgeKey,
  findNode,
  getAncestors,
  getDescendants,
  hasPath,
  nodeDegree,
  staticEdgeKeys,
  topoOrder,
  validateEdge,
} from '../src/core/graph.ts'
import { makeDataset, makeGraph, makeSnapshot, NOW } from './helpers.ts'

const SPECS = [
  { id: '1' },
  { id: '2', pre: ['1'] },
  { id: '3', pre: ['1', '2'] },
  { id: '4', pre: ['2'] },
  { id: '5', pre: ['3', '4'] },
]

test('buildGraph creates directed prerequisite edges and adjacency', () => {
  const { graph } = makeGraph(SPECS)
  assert.equal(graph.nodes.size, 5)
  assert.equal(graph.edges.length, 6)
  assert.deepEqual(graph.pre.get('3'), ['1', '2'])
  assert.deepEqual(graph.post.get('2'), ['3', '4'])
  assert.deepEqual(graph.pre.get('1'), [])
  assert.equal(graph.cycles.length, 0)
  assert.deepEqual(nodeDegree(graph, '2'), { pre: 1, post: 2 })
  for (const edge of graph.edges) {
    assert.ok(graph.nodes.has(edge.from))
    assert.ok(graph.nodes.has(edge.to))
    assert.equal(edgeKey(edge.from, edge.to), `${edge.from}>${edge.to}`)
  }
})

test('topological order respects every edge and handles branches/merges', () => {
  const { graph } = makeGraph(SPECS)
  const order = topoOrder(graph)
  assert.equal(order.length, 5)
  const index = new Map(order.map((id, i) => [id, i]))
  for (const edge of graph.edges) {
    assert.ok((index.get(edge.from) ?? -1) < (index.get(edge.to) ?? -1), `${edge.from} before ${edge.to}`)
  }
})

test('ancestors and descendants preserve branches, merges and depth limits', () => {
  const { graph } = makeGraph(SPECS)
  assert.deepEqual([...getAncestors(graph, '5')].sort(), ['1', '2', '3', '4'])
  assert.deepEqual([...getAncestors(graph, '5', true)].sort(), ['3', '4'])
  assert.deepEqual([...getDescendants(graph, '1')].sort(), ['2', '3', '4', '5'])
  assert.deepEqual([...getDescendants(graph, '1', true)].sort(), ['2', '3'])
  assert.equal(hasPath(graph, '1', '5'), true)
  assert.equal(hasPath(graph, '5', '1'), false)
})

test('cycle detection reports and buildGraph warns without crashing', () => {
  const { graph } = makeGraph([
    { id: '1', pre: ['3'] },
    { id: '2', pre: ['1'] },
    { id: '3', pre: ['2'] },
    { id: '4' },
  ])
  assert.equal(graph.cycles.length > 0, true)
  assert.equal(graph.cycles[0].length >= 3, true)
  assert.ok(graph.warnings.some((warning) => warning.type === 'cycle'))
  assert.equal(topoOrder(graph).length, 4)
  assert.equal(detectCycles(['1', '2', '3'], graph.post).length > 0, true)
})

test('missing prerequisite is a warning, not a fabricated node or edge', () => {
  const { graph } = makeGraph([{ id: '1' }, { id: '2', pre: ['999'] }])
  assert.equal(graph.nodes.has('999'), false)
  assert.equal(graph.edges.some((edge) => edge.to === '2'), false)
  const warning = graph.warnings.find((item) => item.type === 'missing-edge')
  assert.ok(warning)
  assert.deepEqual(warning?.questIds, ['999', '2'])
})

test('runtime quest nodes from the game list are added without changing static data', () => {
  const dataset = makeDataset([{ id: '1' }])
  const snapshot = makeSnapshot({ '900': [2, 1] }, 0, NOW)
  const graph = buildGraph(dataset, snapshot)
  assert.equal(graph.nodes.has('900'), true)
  assert.equal(dataset.nodes.has('900'), false)
  assert.equal(graph.nodes.get('900')?.source, 'live')
  assert.equal(graph.nodes.get('900')?.frequency, 'other')
})

test('supplement edges are tagged separately', () => {
  const { graph } = makeGraph([{ id: '1' }, { id: '2', pre: ['1'], supplement: true }])
  assert.equal(graph.edges[0].source, 'supplement')
  assert.equal(staticEdgeKeys(graph).has('1>2'), true)
})

test('validateEdge rejects unknown, self, duplicate and cycle edges', () => {
  const { graph } = makeGraph(SPECS)
  assert.equal(validateEdge(graph, '999', '1').ok, false)
  assert.equal(validateEdge(graph, '1', '1').ok, false)
  assert.equal(validateEdge(graph, '1', '2').ok, false)
  const cycle = validateEdge(graph, '5', '1')
  assert.equal(cycle.ok, false)
  if (!cycle.ok) assert.equal(cycle.code, 'cycle')
})

test('findNode resolves numeric id or wiki code', () => {
  const { graph } = makeGraph(SPECS)
  assert.equal(findNode(graph, '2')?.id, '2')
  assert.equal(findNode(graph, 'W2')?.id, '2')
  assert.equal(findNode(graph, 'nope'), null)
})

test('signature is stable for identical graphs and changes with topology', () => {
  const a = makeGraph(SPECS).graph
  const b = buildGraph(makeDataset(SPECS), makeSnapshot({}, 0, NOW))
  const c = makeGraph([...SPECS, { id: '6' }]).graph
  assert.equal(a.signature, b.signature)
  assert.notEqual(a.signature, c.signature)
})
