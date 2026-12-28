import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGraph } from '../src/core/graph.ts'
import { computeStatuses } from '../src/core/status.ts'
import {
  ALL_FREQUENCIES,
  cloneDefaultFilter,
  filterFitKey,
  filterGraph,
  filterVisibilityKey,
  presetActive,
  presetAll,
  presetIncomplete,
  presetUnlocked,
} from '../src/core/filter.ts'
import { layoutGraph, layoutStats } from '../src/core/layout.ts'
import { makeGraph, makeSnapshot, NOW } from './helpers.ts'

const SPECS = [
  { id: '1', frequency: 'single' as const },
  { id: '2', pre: ['1'], frequency: 'daily' as const },
  { id: '3', pre: ['1'], frequency: 'weekly' as const },
  { id: '4', pre: ['2', '3'], frequency: 'monthly' as const },
  { id: '5', frequency: 'single' as const },
]

function fixture() {
  const { graph } = makeGraph(SPECS)
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '1': [3], '2': [2], '3': [1] }),
    now: NOW,
  })
  return { graph, statuses }
}

test('fit key changes only when the visible scope changes', () => {
  const base = cloneDefaultFilter()
  const key = filterFitKey(base)
  assert.equal(filterFitKey({ ...base, statuses: { ...base.statuses, completed: false } }), key)
  const chainKey = filterFitKey({
    ...base,
    scope: { kind: 'chain', targetId: '2', pre: true, post: false },
  })
  assert.notEqual(chainKey, key)
  const trackingKey = filterFitKey({
    ...base,
    scope: { kind: 'tracking' },
  })
  assert.notEqual(trackingKey, key)
  assert.notEqual(trackingKey, chainKey)
  assert.notEqual(
    filterFitKey({ ...base, scope: { kind: 'chain', targetId: '2', pre: false, post: true } }),
    chainKey
  )
})

test('all filter returns every node and every internal edge', () => {
  const { graph, statuses } = fixture()
  const visible = filterGraph(graph, statuses, presetAll(cloneDefaultFilter()))
  assert.equal(visible.ids.size, 5)
  assert.equal(visible.edges.length, graph.edges.length)
  assert.equal(visible.hidden, 0)
})

test('status filters combine with frequency filters', () => {
  const { graph, statuses } = fixture()
  const filter = cloneDefaultFilter()
  filter.statuses.completed = false
  filter.statuses.active = false
  filter.statuses.locked = false
  filter.frequencies.daily = false
  filter.frequencies.weekly = false
  filter.frequencies.monthly = false
  const visible = filterGraph(graph, statuses, filter)
  assert.deepEqual([...visible.ids].sort(), ['5'])
  assert.equal(visible.edges.length, 0)
})

test('presets select unlocked, incomplete and active nodes', () => {
  const { graph, statuses } = fixture()
  assert.equal(filterGraph(graph, statuses, presetUnlocked(cloneDefaultFilter())).ids.has('3'), true)
  const incomplete = filterGraph(graph, statuses, presetIncomplete(cloneDefaultFilter()))
  assert.equal(incomplete.ids.has('2'), true)
  assert.equal(incomplete.ids.has('3'), true)
  const active = filterGraph(graph, statuses, presetActive(cloneDefaultFilter()))
  assert.deepEqual([...active.ids], ['1', '2'])
})

test('chain scope keeps all upstream branches', () => {
  const { graph, statuses } = fixture()
  const filter = cloneDefaultFilter()
  filter.scope = { kind: 'chain', targetId: '4', pre: true, post: false }
  const visible = filterGraph(graph, statuses, filter)
  assert.deepEqual([...visible.ids].sort(), ['1', '2', '3', '4'])
})

test('downstream scope expands branches without duplicating nodes', () => {
  const { graph, statuses } = fixture()
  const filter = cloneDefaultFilter()
  filter.scope = { kind: 'chain', targetId: '1', pre: false, post: true }
  const visible = filterGraph(graph, statuses, filter)
  assert.deepEqual([...visible.ids].sort(), ['1', '2', '3', '4'])
  assert.equal(visible.ids.size, 4)
})

test('downstream chain excludes prerequisites while both keeps the whole chain', () => {
  const { graph, statuses } = fixture()
  const filter = cloneDefaultFilter()
  filter.scope = { kind: 'chain', targetId: '4', pre: false, post: true }
  assert.deepEqual([...filterGraph(graph, statuses, filter).ids].sort(), ['4'])

  filter.scope = { kind: 'chain', targetId: '4', pre: true, post: true }
  assert.deepEqual([...filterGraph(graph, statuses, filter).ids].sort(), ['1', '2', '3', '4'])
})

test('category filters can hide a whole quest type and are reset by presetAll', () => {
  const { graph } = makeGraph([
    { id: '1', wikiId: 'A1' },
    { id: '2', wikiId: 'B1', pre: ['1'] },
    { id: '3', wikiId: 'C1', pre: ['1'] },
  ])
  const statuses = computeStatuses(graph, { snapshot: makeSnapshot({}) })
  const filter = cloneDefaultFilter()
  filter.categories.sortie = false
  const visible = filterGraph(graph, statuses, filter)
  assert.deepEqual([...visible.ids].sort(), ['1', '3'])
  assert.equal(graph.nodes.get('2')?.category, 'sortie')

  filter.categories.exercise = false
  const reset = filterGraph(graph, statuses, presetAll(filter))
  assert.equal(reset.ids.size, 3)
})

test('text search matches id, wiki id, title and rewards', () => {
  const { graph, statuses } = fixture()
  const filter = cloneDefaultFilter()
  filter.search = '任务 2'
  const byTitle = filterGraph(graph, statuses, filter)
  assert.deepEqual([...byTitle.ids], ['2'])

  filter.search = 'W3'
  const byWiki = filterGraph(graph, statuses, filter)
  assert.deepEqual([...byWiki.ids], ['3'])

})

test('text search matches static reward content', () => {
  const { graph } = makeGraph([
    { id: '1', wikiId: 'A1', rewards: '奖励:开发资材×1' },
    { id: '2', wikiId: 'B1', rewards: '奖励:高速建造材×1' },
  ])
  const statuses = computeStatuses(graph, { snapshot: makeSnapshot({}) })
  const filter = cloneDefaultFilter()
  filter.search = '开发资材'
  const visible = filterGraph(graph, statuses, filter)
  assert.deepEqual([...visible.ids], ['1'])
})

test('hiding an endpoint removes its edge, avoiding dangling connections', () => {
  const { graph, statuses } = fixture()
  const filter = cloneDefaultFilter()
  filter.statuses.locked = false
  filter.statuses.unknown = false
  const visible = filterGraph(graph, statuses, filter)
  for (const edge of visible.edges) {
    assert.equal(visible.ids.has(edge.from), true)
    assert.equal(visible.ids.has(edge.to), true)
  }
})

test('layout is layered upstream to downstream and has no node overlap', () => {
  const { graph } = makeGraph(SPECS)
  const layout = layoutGraph(graph)
  assert.equal(layout.nodes.size, 5)
  assert.equal(layout.layers.length, 3)
  assert.equal(layout.nodes.get('1')?.layer, 0)
  assert.ok((layout.nodes.get('2')?.layer ?? 0) > 0)
  assert.ok((layout.nodes.get('4')?.layer ?? 0) > (layout.nodes.get('2')?.layer ?? 0))
  const boxes = [...layout.nodes.values()]
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i]
      const b = boxes[j]
      const overlap =
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
      assert.equal(overlap, false, `${a.id} overlaps ${b.id}`)
    }
  }
  assert.equal(layoutStats(layout).layers, 3)
})

test('layoutGraph can compact a visible chain slice', () => {
  const { graph } = makeGraph(SPECS)
  const full = layoutGraph(graph)
  const slice = layoutGraph(graph, new Set(['2', '4']))
  assert.deepEqual([...slice.nodes.keys()].sort(), ['2', '4'])
  assert.deepEqual(slice.edges.map((edge) => [edge.from, edge.to]), [['2', '4']])
  assert.equal(slice.nodes.get('4')?.layer, 1)
  assert.ok(layoutStats(slice).width < layoutStats(full).width)
})

test('layout signature is stable and layout handles cycles defensively', () => {
  const { graph } = makeGraph(SPECS)
  const first = layoutGraph(graph)
  const second = layoutGraph(graph)
  assert.equal(first.signature, second.signature)
  assert.deepEqual(
    [...first.nodes.values()].map((node) => [node.id, node.x, node.y]),
    [...second.nodes.values()].map((node) => [node.id, node.x, node.y])
  )

  const cyclic = makeGraph([
    { id: '1', pre: ['3'] },
    { id: '2', pre: ['1'] },
    { id: '3', pre: ['2'] },
  ]).graph
  const layout = layoutGraph(cyclic)
  assert.equal(layout.nodes.size, 3)
})

test('visibility key ignores display-only options but tracks filters', () => {
  const base = cloneDefaultFilter()
  assert.equal(
    filterVisibilityKey({ ...base, showEdges: false, showIds: true, showMissing: false }),
    filterVisibilityKey(base)
  )
  assert.notEqual(filterVisibilityKey({ ...base, statuses: { ...base.statuses, locked: false } }), filterVisibilityKey(base))
  assert.notEqual(filterVisibilityKey({ ...base, search: '任务' }), filterVisibilityKey(base))
  // The same set of enabled flags yields the same key regardless of insertion order.
  const reordered = { ...base, frequencies: Object.fromEntries(Object.entries(base.frequencies).reverse()) as typeof base.frequencies }
  assert.equal(filterVisibilityKey(reordered), filterVisibilityKey(base))
})

test('edge bounds are precomputed from the polyline', () => {
  const { graph } = makeGraph(SPECS)
  const layout = layoutGraph(graph)
  assert.ok(layout.edges.length > 0)
  for (const edge of layout.edges) {
    const xs = edge.points.map(([x]) => x)
    const ys = edge.points.map(([, y]) => y)
    assert.deepEqual(edge.bounds, {
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs),
      maxY: Math.max(...ys),
    })
  }
})
