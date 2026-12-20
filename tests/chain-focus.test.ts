import test from 'node:test'
import assert from 'node:assert/strict'
import { makeGraph } from './helpers.ts'
import { chainFocusIds, incompleteIds } from '../src/core/chainFocus.ts'
import { cloneDefaultFilter, filterGraph } from '../src/core/filter.ts'
import type { FilterState, QuestStatus, StatusInfo } from '../src/types.ts'

function makeStatuses(entries: Record<string, QuestStatus>): Map<string, StatusInfo> {
  return new Map(
    Object.entries(entries).map(([id, status]) => [
      id,
      {
        status,
        evidence: status === 'completed' ? 'direct' : 'unknown',
        reason: 'test',
        inferred: false,
      },
    ])
  )
}

function chainFilter(
  targetId: string,
  patch: Partial<{ pre: boolean; post: boolean }> = {}
): FilterState {
  return {
    ...cloneDefaultFilter(),
    scope: { kind: 'chain', targetId, pre: patch.pre ?? true, post: patch.post ?? false },
  }
}

test('stops upward traversal at the first unlocked prerequisite', () => {
  const { graph } = makeGraph([
    { id: '1', pre: [] },
    { id: '2', pre: ['1'] },
    { id: '3', pre: ['2'] },
    { id: '4', pre: ['3'] },
  ])
  const statuses = makeStatuses({ '1': 'completed', '2': 'completed', '3': 'unlocked', '4': 'unknown' })
  const filter = chainFilter('4')
  const visible = filterGraph(graph, statuses, filter)
  const focus = chainFocusIds(graph, statuses, filter, visible)
  assert.deepEqual([...visible.ids].sort(), ['1', '2', '3', '4'])
  assert.deepEqual([...focus].sort(), ['3', '4'])
})

test('stops at a completed prerequisite instead of pulling in an earlier unlocked node', () => {
  const { graph } = makeGraph([
    { id: '1', pre: [] },
    { id: '2', pre: ['1'] },
    { id: '3', pre: ['2'] },
    { id: '4', pre: ['3'] },
  ])
  const statuses = makeStatuses({ '1': 'completed', '2': 'unlocked', '3': 'completed', '4': 'unknown' })
  const filter = chainFilter('4')
  const visible = filterGraph(graph, statuses, filter)
  const focus = chainFocusIds(graph, statuses, filter, visible)
  assert.deepEqual([...focus].sort(), ['3', '4'])
})

test('includes the first completed prerequisite in the focus', () => {
  const { graph } = makeGraph([
    { id: '1', pre: [] },
    { id: '2', pre: ['1'] },
    { id: '3', pre: ['2'] },
  ])
  const statuses = makeStatuses({ '1': 'completed', '2': 'completed', '3': 'unknown' })
  const filter = chainFilter('3')
  const visible = filterGraph(graph, statuses, filter)
  const focus = chainFocusIds(graph, statuses, filter, visible)
  assert.deepEqual([...focus].sort(), ['2', '3'])
})

test('stops immediately when the target is unlocked and keeps descendants', () => {
  const { graph } = makeGraph([
    { id: '1', pre: [] },
    { id: '2', pre: ['1'] },
    { id: '3', pre: ['2'] },
    { id: '4', pre: ['3'] },
  ])
  const statuses = makeStatuses({ '1': 'completed', '2': 'unknown', '3': 'unlocked', '4': 'unknown' })
  const filter = chainFilter('3', { post: true })
  const visible = filterGraph(graph, statuses, filter)
  const focus = chainFocusIds(graph, statuses, filter, visible)
  assert.deepEqual([...focus].sort(), ['3', '4'])
})

test('continues through locked and unknown prerequisites and stops at an active node', () => {
  const { graph } = makeGraph([
    { id: '1', pre: [] },
    { id: '2', pre: ['1'] },
    { id: '3', pre: ['2'] },
    { id: '4', pre: ['3'] },
  ])
  const statuses = makeStatuses({ '1': 'unknown', '2': 'locked', '3': 'active', '4': 'unknown' })
  const filter = chainFilter('4')
  const visible = filterGraph(graph, statuses, filter)
  const focus = chainFocusIds(graph, statuses, filter, visible)
  assert.deepEqual([...focus].sort(), ['3', '4'])
})

test('does not trim downstream chains', () => {
  const { graph } = makeGraph([
    { id: '1', pre: [] },
    { id: '2', pre: ['1'] },
    { id: '3', pre: ['2'] },
  ])
  const statuses = makeStatuses({ '1': 'completed', '2': 'unknown', '3': 'unknown' })
  const downstream = chainFilter('1', { pre: false, post: true })
  const downstreamVisible = filterGraph(graph, statuses, downstream)
  assert.equal(chainFocusIds(graph, statuses, downstream, downstreamVisible), downstreamVisible.ids)
})

test('incompleteIds removes completed nodes from the fit focus', () => {
  const statuses = makeStatuses({
    '1': 'completed',
    '2': 'unlocked',
    '3': 'active',
    '4': 'completed',
  })
  assert.deepEqual([...incompleteIds(['1', '2', '3', '4'], statuses)], ['2', '3'])
})
