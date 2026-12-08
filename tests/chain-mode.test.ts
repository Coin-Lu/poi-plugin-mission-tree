import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chainSelection,
  cloneDefaultFilter,
  filterGraph,
  toggleChainDirection,
} from '../src/core/filter.ts'
import type { FilterState } from '../src/types.ts'
import { makeGraph } from './helpers.ts'

test('chain option presets map entry points to the right direction', () => {
  assert.deepEqual(chainSelection('upstream'), {
    chainPre: true,
    chainPost: false,
  })
  assert.deepEqual(chainSelection('downstream'), {
    chainPre: false,
    chainPost: true,
  })
  assert.deepEqual(chainSelection('both'), {
    chainPre: true,
    chainPost: true,
  })
})

test('pre and post can be selected together', () => {
  let filter: FilterState = {
    ...cloneDefaultFilter(),
    scope: 'all',
    targetId: '102',
  }
  filter = toggleChainDirection(filter, 'pre')
  assert.deepEqual([filter.scope, filter.chainPre, filter.chainPost], ['chain', true, false])
  filter = toggleChainDirection(filter, 'post')
  assert.deepEqual([filter.scope, filter.chainPre, filter.chainPost], ['chain', true, true])
  filter = toggleChainDirection(filter, 'pre')
  assert.deepEqual([filter.scope, filter.chainPre, filter.chainPost], ['chain', false, true])
  filter = toggleChainDirection(filter, 'post')
  assert.equal(filter.scope, 'all')
  assert.equal(filter.targetId, null)
})

test('both directions traverse every level without direct-only mode', () => {
  const { graph } = makeGraph([
    { id: '1' },
    { id: '2', pre: ['1'] },
    { id: '3' },
    { id: '4', pre: ['2', '3'] },
    { id: '5', pre: ['4'] },
  ])
  const filter = {
    ...cloneDefaultFilter(),
    scope: 'chain' as const,
    targetId: '4',
    chainPre: true,
    chainPost: false,
  }
  assert.deepEqual([...filterGraph(graph, new Map(), filter).ids].sort(), ['1', '2', '3', '4'])

  filter.chainPre = false
  filter.chainPost = true
  assert.deepEqual([...filterGraph(graph, new Map(), filter).ids].sort(), ['4', '5'])

  filter.chainPre = true
  assert.deepEqual([...filterGraph(graph, new Map(), filter).ids].sort(), ['1', '2', '3', '4', '5'])
})
