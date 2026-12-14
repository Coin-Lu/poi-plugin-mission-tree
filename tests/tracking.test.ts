import test from 'node:test'
import assert from 'node:assert/strict'
import { makeGraph } from './helpers.ts'
import {
  filterTrackedGraph,
  loadTrackedIds,
  nextSteps,
  sanitizeTrackedIds,
  saveTrackedIds,
  searchTrackingCandidates,
  summarizeTracking,
  toggleTracked,
  trackingChainIds,
  TRACKING_STORAGE_KEY,
} from '../src/core/tracking.ts'
import { cloneDefaultFilter } from '../src/core/filter.ts'
import type { QuestStatus, StatusInfo } from '../src/types.ts'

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

function fixture() {
  return makeGraph([
    { id: '1', wikiId: 'A1' },
    { id: '2', pre: ['1'], wikiId: 'A2' },
    { id: '3', pre: ['1'], wikiId: 'A3' },
    { id: '4', pre: ['2', '3'], wikiId: 'A4' },
    { id: '5', pre: ['4'], wikiId: 'A5' },
    { id: '6', wikiId: 'B1', rewards: '奖励:高速建造材×1' },
  ])
}

test('tracked IDs are sanitized, deduplicated and keep insertion order', () => {
  assert.deepEqual(sanitizeTrackedIds(['2', ' 2 ', '', '3', 7, null]), ['2', '3'])
  assert.deepEqual(sanitizeTrackedIds({ ids: ['1'] }), [])
  assert.deepEqual(toggleTracked(['1', '2'], '3'), ['1', '2', '3'])
  assert.deepEqual(toggleTracked(['1', '2', '3'], '2'), ['1', '3'])
})

test('tracking storage round-trips and ignores corrupt entries', () => {
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, String(value)),
    },
  })

  assert.equal(saveTrackedIds(['2', '2', '1']), true)
  assert.deepEqual(loadTrackedIds(), ['2', '1'])

  data.set(TRACKING_STORAGE_KEY, '{not json')
  assert.deepEqual(loadTrackedIds(), [])
})

test('tracking union only expands prerequisites and shares common nodes', () => {
  const { graph } = fixture()
  assert.deepEqual([...trackingChainIds(graph, ['4'])].sort(), ['1', '2', '3', '4'])
  assert.deepEqual([...trackingChainIds(graph, ['2', '3'])].sort(), ['1', '2', '3'])
  assert.deepEqual([...trackingChainIds(graph, ['5', '6'])].sort(), ['1', '2', '3', '4', '5', '6'])
  assert.deepEqual([...trackingChainIds(graph, ['missing'])], [])
})

test('tracking graph applies existing status filters to the merged union', () => {
  const { graph } = fixture()
  const statuses = makeStatuses({
    '1': 'completed',
    '2': 'active',
    '3': 'completed',
    '4': 'locked',
    '5': 'unknown',
    '6': 'unknown',
  })
  const filter = cloneDefaultFilter()
  filter.statuses.completed = false
  const visible = filterTrackedGraph(graph, statuses, new Set(trackingChainIds(graph, ['4'])), filter)
  assert.deepEqual([...visible.ids].sort(), ['2', '4'])
  assert.equal(visible.hidden, graph.nodes.size - 2)
})

test('next steps prefer the closest executable quests', () => {
  const { graph } = fixture()
  const statuses = makeStatuses({
    '1': 'completed',
    '2': 'active',
    '3': 'completed',
    '4': 'locked',
  })
  assert.deepEqual(nextSteps(graph, statuses, '4'), ['2'])
  assert.deepEqual(nextSteps(graph, statuses, '2'), ['2'])
  assert.deepEqual(nextSteps(graph, statuses, '5'), ['2'])
  assert.deepEqual(nextSteps(graph, statuses, '6'), ['6'])
})

test('next steps skip completed targets', () => {
  const { graph } = fixture()
  const statuses = makeStatuses({
    '1': 'completed',
    '2': 'completed',
    '3': 'completed',
    '4': 'completed',
  })
  assert.deepEqual(nextSteps(graph, statuses, '4'), [])
})

test('tracking summary counts targets and deduplicates next steps', () => {
  const { graph } = fixture()
  const statuses = makeStatuses({
    '1': 'completed',
    '2': 'active',
    '3': 'locked',
    '4': 'active',
  })
  const stats = summarizeTracking(graph, statuses, ['3', '4', '5'])
  assert.equal(stats.total, 3)
  assert.equal(stats.active, 1)
  assert.equal(stats.completed, 0)
  assert.deepEqual(stats.next, ['2'])
})

test('tracking search includes exact and partial matches', () => {
  const { graph } = fixture()
  assert.equal(searchTrackingCandidates(graph, 'A4')[0]?.node.id, '4')
  assert.equal(searchTrackingCandidates(graph, '任务 5')[0]?.node.id, '5')
  assert.equal(searchTrackingCandidates(graph, '高速建造材')[0]?.node.id, '6')
  assert.deepEqual(searchTrackingCandidates(graph, 'no-such-quest'), [])
  assert.deepEqual(searchTrackingCandidates(graph, ''), [])
})
