import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chainScope,
  cloneDefaultFilter,
  filterGraph,
  toggleChainDirection,
} from '../src/core/filter.ts'
import type { FilterState } from '../src/types.ts'
import { makeGraph } from './helpers.ts'

test('chain option presets map entry points to the right direction', () => {
  assert.deepEqual(chainScope('102', 'upstream'), {
    kind: 'chain',
    targetId: '102',
    pre: true,
    post: false,
  })
  assert.deepEqual(chainScope('102', 'downstream'), {
    kind: 'chain',
    targetId: '102',
    pre: false,
    post: true,
  })
  assert.deepEqual(chainScope('102', 'both'), {
    kind: 'chain',
    targetId: '102',
    pre: true,
    post: true,
  })
})

test('pre and post can be selected together', () => {
  let filter: FilterState = cloneDefaultFilter()
  assert.equal(toggleChainDirection(filter, 'pre'), null)

  filter = toggleChainDirection(filter, 'pre', '102') as FilterState
  assert.deepEqual(filter.scope, { kind: 'chain', targetId: '102', pre: true, post: false })

  filter = toggleChainDirection(filter, 'post', '102') as FilterState
  assert.deepEqual(filter.scope, { kind: 'chain', targetId: '102', pre: true, post: true })

  filter = toggleChainDirection(filter, 'pre', '102') as FilterState
  assert.deepEqual(filter.scope, { kind: 'chain', targetId: '102', pre: false, post: true })

  filter = toggleChainDirection(filter, 'post', '102') as FilterState
  assert.deepEqual(filter.scope, { kind: 'all' })
})

test('both directions traverse every level without direct-only mode', () => {
  const { graph } = makeGraph([
    { id: '1' },
    { id: '2', pre: ['1'] },
    { id: '3' },
    { id: '4', pre: ['2', '3'] },
    { id: '5', pre: ['4'] },
  ])
  const filter: FilterState = {
    ...cloneDefaultFilter(),
    scope: { kind: 'chain', targetId: '4', pre: true, post: false },
  }
  assert.deepEqual([...filterGraph(graph, new Map(), filter).ids].sort(), ['1', '2', '3', '4'])

  filter.scope = { kind: 'chain', targetId: '4', pre: false, post: true }
  assert.deepEqual([...filterGraph(graph, new Map(), filter).ids].sort(), ['4', '5'])

  filter.scope = { kind: 'chain', targetId: '4', pre: true, post: true }
  assert.deepEqual([...filterGraph(graph, new Map(), filter).ids].sort(), ['1', '2', '3', '4', '5'])
})
