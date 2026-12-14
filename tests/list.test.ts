import test from 'node:test'
import assert from 'node:assert/strict'
import { filterListQuests } from '../src/core/list.ts'
import { cloneListFilter } from '../src/core/filter.ts'
import type { StatusInfo } from '../src/types.ts'
import { makeGraph } from './helpers.ts'

function status(value: StatusInfo['status'], evidence: StatusInfo['evidence'], extra: Partial<StatusInfo> = {}): StatusInfo {
  return { status: value, evidence, reason: '', inferred: false, ...extra }
}

function fixture() {
  const { graph } = makeGraph([
    { id: '1', wikiId: 'A1', frequency: 'single' },
    { id: '2', wikiId: 'B1', frequency: 'daily' },
    { id: '3', wikiId: 'C1', frequency: 'weekly' },
    { id: '4', wikiId: 'D1', frequency: 'monthly' },
    { id: '5', wikiId: 'E1', frequency: 'single' },
    { id: '6', wikiId: 'F1', frequency: 'single' },
    { id: '7', wikiId: 'G1', frequency: 'single' },
    { id: '8', wikiId: 'A2', frequency: 'single' },
  ])
  const statuses = new Map<string, StatusInfo>([
    ['1', status('unlocked', 'direct')],
    ['2', status('active', 'direct')],
    ['3', status('completed', 'direct', { rewardPending: true })],
    ['4', status('completed', 'observed')],
    ['5', status('completed', 'inferred')],
    ['6', status('completed', 'manual')],
    ['7', status('locked', 'inferred')],
    ['8', status('active', 'manual')],
  ])
  return { graph, statuses }
}

test('list defaults to in-progress quests including pending rewards', () => {
  const { graph, statuses } = fixture()
  const filter = cloneListFilter()
  assert.deepEqual(filter.statuses, {
    completed: false,
    unlocked: false,
    active: true,
    locked: false,
    unknown: false,
  })
  assert.deepEqual(
    filterListQuests(graph, statuses, filter).map((node) => node.id),
    ['2', '3', '8']
  )
})

test('list filter can reveal completed, unlocked and locked quests', () => {
  const { graph, statuses } = fixture()
  const filter = cloneListFilter()

  filter.statuses.completed = true
  assert.deepEqual(
    filterListQuests(graph, statuses, filter).map((node) => node.id),
    ['2', '3', '8', '4', '5', '6']
  )

  filter.statuses.active = false
  assert.deepEqual(
    filterListQuests(graph, statuses, filter).map((node) => node.id),
    ['4', '5', '6']
  )

  filter.statuses.completed = false
  filter.statuses.unlocked = true
  filter.statuses.locked = true
  assert.deepEqual(
    filterListQuests(graph, statuses, filter).map((node) => node.id),
    ['1', '7']
  )
})

test('list applies frequency, category and text filters', () => {
  const { graph, statuses } = fixture()
  const filter = cloneListFilter()

  filter.frequencies.daily = false
  assert.deepEqual(
    filterListQuests(graph, statuses, filter).map((node) => node.id),
    ['3', '8']
  )

  filter.frequencies.daily = true
  filter.categories.exercise = false
  assert.deepEqual(
    filterListQuests(graph, statuses, filter).map((node) => node.id),
    ['2', '8']
  )

  filter.categories.exercise = true
  filter.search = 'B1'
  assert.deepEqual(
    filterListQuests(graph, statuses, filter).map((node) => node.id),
    ['2']
  )

  const rewardFixture = makeGraph([
    { id: '1', wikiId: 'A1', rewards: '奖励:高速建造材×1' },
    { id: '2', wikiId: 'B1', rewards: '奖励:开发资材×1' },
  ])
  const rewardStatuses = new Map<string, StatusInfo>([
    ['1', status('active', 'direct')],
    ['2', status('active', 'direct')],
  ])
  const rewardFilter = cloneListFilter()
  rewardFilter.search = '高速建造材'
  assert.deepEqual(
    filterListQuests(rewardFixture.graph, rewardStatuses, rewardFilter).map((node) => node.id),
    ['1']
  )
})
