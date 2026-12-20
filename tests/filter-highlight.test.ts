import test from 'node:test'
import assert from 'node:assert/strict'
import { computeStatuses } from '../src/core/status.ts'
import {
  ALL_CATEGORIES,
  ALL_FREQUENCIES,
  ALL_STATUSES,
  cloneDefaultFilter,
  filterGraph,
  filterMatchIds,
  hasNarrowingFilter,
  scopeGraph,
} from '../src/core/filter.ts'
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

test('hasNarrowingFilter ignores display options and reports each narrowing dimension', () => {
  const base = cloneDefaultFilter()
  assert.equal(hasNarrowingFilter(base), false)
  assert.equal(hasNarrowingFilter({ ...base, showEdges: false, showIds: true }), false)
  assert.equal(hasNarrowingFilter({ ...base, search: 'x' }), false)
  assert.equal(
    hasNarrowingFilter({
      ...base,
      statuses: { ...base.statuses, completed: false },
    }),
    true
  )
  assert.equal(
    hasNarrowingFilter({
      ...base,
      frequencies: { ...base.frequencies, daily: false },
    }),
    true
  )
  assert.equal(
    hasNarrowingFilter({
      ...base,
      categories: { ...base.categories, sortie: false },
    }),
    true
  )
  assert.equal(
    hasNarrowingFilter({
      ...base,
      reward: { key: 'x', category: 'equipment', id: 1, name: 'x' },
    }),
    true
  )
})

test('scopeGraph keeps every node regardless of narrowing filters', () => {
  const { graph, statuses } = fixture()
  const filter = cloneDefaultFilter()
  filter.statuses = {
    completed: false,
    unlocked: false,
    active: true,
    locked: false,
    unknown: false,
  }
  filter.categories.sortie = false
  const scoped = scopeGraph(graph, filter)
  assert.deepEqual([...scoped.ids].sort(), ['1', '2', '3', '4', '5'])
  // The legacy filterGraph still hides nodes for the task list and tracking.
  const narrow = filterGraph(graph, statuses, filter)
  assert.ok(narrow.ids.size < scoped.ids.size)
})

test('scopeGraph hides nodes outside the chain scope but matches ignore scope filtering', () => {
  const { graph, statuses } = fixture()
  const filter = cloneDefaultFilter()
  filter.scope = { kind: 'chain', targetId: '4', pre: true, post: false }
  filter.frequencies = {
    ...filter.frequencies,
    daily: false,
    weekly: false,
    monthly: false,
  }
  const scoped = scopeGraph(graph, filter)
  assert.deepEqual([...scoped.ids].sort(), ['1', '2', '3', '4'])
  const matches = filterMatchIds(graph, statuses, filter, scoped.ids)
  // Only the single-frequency node 1 matches; node 5 was never in the chain.
  assert.deepEqual([...matches].sort(), ['1'])
})

test('filterMatchIds reports nodes matching the active narrowing filters', () => {
  const { graph, statuses } = fixture()
  const filter = cloneDefaultFilter()
  filter.frequencies = {
    ...filter.frequencies,
    daily: false,
    weekly: false,
    monthly: false,
  }
  const candidates = new Set(graph.nodes.keys())
  const matches = filterMatchIds(graph, statuses, filter, candidates)
  assert.deepEqual([...matches].sort(), ['1', '5'])
})

