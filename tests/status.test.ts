import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clearInferredObserved,
  computeStatuses,
  displayStatus,
  isInProgress,
  mergeActiveQuests,
  pruneObserved,
  recordInferredCompletions,
  recordObservations,
  summarizeStatuses,
} from '../src/core/status.ts'
import { buildGraph } from '../src/core/graph.ts'
import type { ObservedLog } from '../src/types.ts'
import { makeDataset, makeGraph, makeSnapshot, NOW, type QuestSpec } from './helpers.ts'
import reducer, { QUEST_CLEAR_ACTION, QUESTLIST_ACTION } from '../src/reducer.ts'
import { periodKey, RESET_HOUR_JST } from '../src/core/period.ts'

const SPECS = [
  { id: '1' },
  { id: '2', pre: ['1'] },
  { id: '3', pre: ['2'] },
  { id: '4', pre: ['2'] },
  { id: '5' },
]

test('state 3 is completed and proves its prerequisite chain complete', () => {
  const { graph } = makeGraph(SPECS)
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '3': [3] }),
    now: NOW,
  })
  assert.equal(statuses.get('3')?.status, 'completed')
  assert.equal(statuses.get('3')?.rewardPending, true)
  assert.equal(statuses.get('3')?.evidence, 'direct')
  assert.equal(displayStatus(statuses.get('3')!), 'active')
  assert.equal(isInProgress(statuses.get('3')!), true)
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('2')?.evidence, 'inferred')
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('4')?.status, 'completed')
  assert.equal(statuses.get('4')?.evidence, 'inferred')
  assert.equal(statuses.get('5')?.status, 'unknown')
})

test('state 2 is active and its prerequisites are completed', () => {
  const { graph } = makeGraph(SPECS)
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '3': [2, 1] }),
    now: NOW,
  })
  assert.equal(statuses.get('3')?.status, 'active')
  assert.equal(statuses.get('3')?.reason.includes('进度档位 1/2'), true)
  assert.equal(statuses.get('2')?.status, 'completed')
})

test('an unlocked single quest completes only same-frequency ancestors', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'single' },
    { id: '3', frequency: 'single', pre: ['1', '2'] },
    { id: '4', frequency: 'single', pre: ['3'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '3': [1] }),
    now: NOW,
  })
  assert.equal(statuses.get('3')?.status, 'unlocked')
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('2')?.evidence, 'inferred')
  assert.equal(statuses.get('1')?.status, 'unknown')
  assert.equal(statuses.get('4')?.status, 'locked')
})

test('frequency-scoped propagation walks through other frequencies', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'daily', pre: ['1'] },
    { id: '3', frequency: 'single', pre: ['2'] },
    { id: '4', frequency: 'single', pre: ['3'] },
  ])
  // Without a current-period complete list, daily quest 2 stays unknown while
  // single ancestor 1 is still inferred completed through it.
  const withoutCompleteList = computeStatuses(graph, {
    snapshot: { ...makeSnapshot({ '4': [1] }), listComplete: false },
    now: NOW,
  })
  assert.equal(withoutCompleteList.get('4')?.status, 'unlocked')
  assert.equal(withoutCompleteList.get('3')?.status, 'completed')
  assert.equal(withoutCompleteList.get('1')?.status, 'completed')
  assert.equal(withoutCompleteList.get('2')?.status, 'unknown')
  assert.equal(withoutCompleteList.get('2')?.clearedEver, true)

  // With a complete list in today's daily period, Step 3 also infers 2 completed
  // because its direct prerequisite 1 is completed and 2 is absent from B.
  const withCompleteList = computeStatuses(graph, {
    snapshot: makeSnapshot({ '4': [1] }),
    now: NOW,
  })
  assert.equal(withCompleteList.get('2')?.status, 'completed')
  assert.equal(withCompleteList.get('2')?.evidence, 'inferred')
})

test('a completed single quest does not keep a periodic prerequisite fresh', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'weekly' },
    { id: '2', frequency: 'single', pre: ['1'] },
    { id: '3', frequency: 'weekly', pre: ['2'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '3': [1] }),
    now: NOW,
  })
  // The single quest was cleared once in the past; the game re-offers the
  // weekly quest without requiring this week's prerequisite again.
  assert.equal(statuses.get('3')?.status, 'unlocked')
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('1')?.status, 'unknown')
  assert.equal(statuses.get('1')?.clearedEver, true)
  assert.equal(statuses.get('1')?.reason.includes('本周期'), true)
})

test('a periodic ancestor keeps its period when the window covers it', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'monthly' },
    { id: '2', frequency: 'weekly', pre: ['1'] },
    { id: '3', frequency: 'weekly', pre: ['2'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '3': [1] }),
    now: NOW,
  })
  // The week that proves the middle quest sits inside the current month.
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('1')?.status, 'completed')
})

test('a week that straddles the month start cannot prove the month', () => {
  const now = Date.UTC(2026, 8, 1, 1, 0, 0) // 1 Sep 2026 10:00 JST, week began 31 Aug
  const { graph } = makeGraph([
    { id: '1', frequency: 'monthly' },
    { id: '2', frequency: 'weekly', pre: ['1'] },
    { id: '3', frequency: 'weekly', pre: ['2'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '3': [1] }, 0, now),
    now,
  })
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('1')?.status, 'unknown')
  assert.equal(statuses.get('1')?.clearedEver, true)
})

test('a daily prerequisite is stale behind a weekly proof', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'weekly', pre: ['1'] },
    { id: '3', frequency: 'weekly', pre: ['2'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '3': [1] }),
    now: NOW,
  })
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('1')?.status, 'unknown')
  assert.equal(statuses.get('1')?.clearedEver, true)
})

test('completion evidence wins when a node is also downstream of another seed', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'] },
    { id: '3', frequency: 'single', pre: ['2'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '1': [2], '3': [1] }),
    now: NOW,
  })
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('2')?.evidence, 'inferred')
})

test('an unlocked periodic quest propagates within its frequency', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'daily', pre: ['1'] },
    { id: '3', frequency: 'daily', pre: ['2'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '2': [1] }),
    now: NOW,
  })
  assert.equal(statuses.get('2')?.status, 'unlocked')
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('3')?.status, 'locked')
  assert.equal(statuses.get('3')?.reason.includes('同周期'), true)
})

test('an active periodic quest locks same-frequency descendants', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'daily', pre: ['1'] },
    { id: '3', frequency: 'daily', pre: ['2'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '2': [2, 1] }),
    now: NOW,
  })
  assert.equal(statuses.get('2')?.status, 'active')
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('3')?.status, 'locked')
})

test('disallowed manual unlocked/active statuses are ignored', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'] },
  ])
  const statuses = computeStatuses(graph, {
    manual: { '2': 'unlocked' },
    now: NOW,
  })
  assert.equal(statuses.get('2')?.status, 'unknown')
  assert.equal(statuses.get('1')?.status, 'unknown')
})

test('unfinished prerequisite locks downstream tasks to a fixed point', () => {
  const { graph } = makeGraph(SPECS)
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '1': [1] }),
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'unlocked')
  assert.equal(statuses.get('2')?.status, 'locked')
  assert.equal(statuses.get('3')?.status, 'locked')
  assert.equal(statuses.get('4')?.status, 'locked')
  assert.equal(statuses.get('5')?.status, 'unknown')
  assert.equal(statuses.get('2')?.reason.includes('1'), true)
})

test('all prerequisites complete infers successors when a valid complete list is present', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'] },
    { id: '3', frequency: 'other', pre: ['1'] },
  ])
  // Without a complete list, Step 3 cannot confirm successors are absent.
  const withoutList = computeStatuses(graph, {
    manual: { '1': 'completed' },
    now: NOW,
  })
  assert.equal(withoutList.get('1')?.status, 'completed')
  assert.equal(withoutList.get('2')?.status, 'unknown')

  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({}),
    manual: { '1': 'completed' },
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('2')?.evidence, 'inferred')
  assert.equal(statuses.get('2')?.reason.includes('全部前置'), true)
  assert.equal(statuses.get('3')?.status, 'completed')
  assert.equal(statuses.get('3')?.evidence, 'inferred')
})

test('all prerequisites complete infers periodic successor only with a current-period complete list', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'daily', pre: ['1'] },
  ])
  const withoutList = computeStatuses(graph, {
    manual: { '1': 'completed' },
    now: NOW,
  })
  assert.equal(withoutList.get('1')?.status, 'completed')
  assert.equal(withoutList.get('2')?.status, 'unknown')

  const staleList = computeStatuses(graph, {
    snapshot: makeSnapshot({}, 0, NOW - 24 * 60 * 60 * 1000),
    manual: { '1': 'completed' },
    now: NOW,
  })
  assert.equal(staleList.get('2')?.status, 'unknown')

  const freshList = computeStatuses(graph, {
    snapshot: makeSnapshot({}),
    manual: { '1': 'completed' },
    now: NOW,
  })
  assert.equal(freshList.get('2')?.status, 'completed')
  assert.equal(freshList.get('2')?.evidence, 'inferred')
})

test('all-prerequisite completion cascades through a single-quest chain with a complete list', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'] },
    { id: '3', frequency: 'single', pre: ['2'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({}),
    manual: { '1': 'completed' },
    now: NOW,
  })
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('3')?.status, 'completed')
  assert.equal(statuses.get('3')?.reason.includes('全部前置'), true)
})

test('pending reward keeps blocking successors as in-progress', () => {
  const { graph } = makeGraph([{ id: '1' }, { id: '2', pre: ['1'] }])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '1': [3] }),
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('1')?.rewardPending, true)
  assert.equal(statuses.get('2')?.status, 'locked')
  assert.equal(statuses.get('2')?.reason.includes('奖励尚未领取'), true)
})

test('live unlocked/active questlist entries reset manual overrides', () => {
  const { graph } = makeGraph(SPECS)
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '2': [1] }),
    manual: { '2': 'completed' },
    now: NOW,
  })
  // Quest 2 is unlocked in the latest valid questlist, so the manual override
  // is reset and 2 locks its downstream successors 3 and 4.
  assert.equal(statuses.get('2')?.status, 'unlocked')
  assert.equal(statuses.get('2')?.evidence, 'direct')
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('4')?.status, 'locked')
})

test('fresh observed completion is used, expired periodic completion is not', () => {
  const dataset = makeDataset([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'single' },
  ])
  const graph = buildGraph(dataset)
  const log: ObservedLog = {
    '1': { at: NOW, period: '2026-05-15', source: 'questlist' },
    '2': { at: NOW, period: 'permanent', source: 'disappeared' },
  }
  const fresh = computeStatuses(graph, { observed: log, now: NOW })
  assert.equal(fresh.get('1')?.status, 'completed')
  assert.equal(fresh.get('1')?.evidence, 'observed')
  assert.equal(fresh.get('2')?.status, 'completed')

  const expired = computeStatuses(graph, { observed: log, now: NOW + 2 * 24 * 60 * 60 * 1000 })
  assert.equal(expired.get('1')?.status, 'unknown')
  assert.equal(expired.get('2')?.status, 'completed')
})

test('summarizeStatuses counts all statuses', () => {
  const { graph } = makeGraph(SPECS)
  const statuses = computeStatuses(graph, { snapshot: makeSnapshot({ '1': [3], '3': [1] }), now: NOW })
  const summary = summarizeStatuses(statuses)
  assert.equal(summary.completed + summary.unlocked + summary.active + summary.locked + summary.unknown, 5)
  assert.equal(summary.unlocked, 1)
})

test('mergeActiveQuests adds states 2/3 from POI activeQuests without downgrading completed', () => {
  const snapshot = makeSnapshot({ '1': [3], '2': [2] })
  const merged = mergeActiveQuests(snapshot, {
    '1': { detail: { api_state: 2, api_progress_flag: 1 }, time: NOW + 10 },
    '3': { detail: { api_state: 2, api_progress_flag: 2 }, time: NOW + 11 },
    '4': { detail: { api_state: 1 } },
  })
  assert.ok(merged)
  assert.equal(merged?.quests['1'].state, 3)
  assert.equal(merged?.quests['3'].state, 2)
  assert.equal(merged?.quests['3'].progress, 2)
  assert.equal(merged?.quests['4'], undefined)
})

test('mergeActiveQuests keeps the moment a state began and the list time', () => {
  const snapshot = makeSnapshot({ '1': [3], '2': [2] }, 0, NOW)
  // POI re-lists both entries later (`time` is the response time, not the
  // moment the state started).
  const merged = mergeActiveQuests(snapshot, {
    '1': { detail: { api_state: 3, api_progress_flag: 2 }, time: NOW + 5000 },
    '2': { detail: { api_state: 2, api_progress_flag: 1 }, time: NOW + 5000 },
    '3': { detail: { api_state: 2 }, time: NOW + 5000 },
  })
  assert.equal(merged?.at, NOW)
  assert.equal(merged?.quests['1'].updatedAt, NOW)
  assert.equal(merged?.quests['2'].updatedAt, NOW)
  // A quest the list never showed adopts the moment POI learned about it.
  assert.equal(merged?.quests['3'].updatedAt, NOW + 5000)
})

test('a daily quest finished yesterday is not finished today', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'single', pre: ['1'] },
  ])
  const yesterday = NOW - 24 * 60 * 60 * 1000
  const snapshot = makeSnapshot({ '1': [3] }, 0, yesterday)
  const merged = mergeActiveQuests(snapshot, {
    '1': { detail: { api_state: 3 }, time: NOW },
  })
  const statuses = computeStatuses(graph, { snapshot: merged, now: NOW })
  assert.equal(merged?.at, yesterday)
  assert.equal(merged?.quests['1'].updatedAt, yesterday)
  assert.equal(statuses.get('1')?.status, 'unknown')
  assert.equal(statuses.get('1')?.clearedEver, true)
  assert.equal(displayStatus(statuses.get('1')!), 'unknown')
  assert.equal(statuses.get('1')?.rewardPending, undefined)
})

test('recordObservations records completions only from explicit clearitemget claims', () => {
  const dataset = makeDataset([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single' },
    { id: '619', frequency: 'daily' },
  ])
  // State 3 (reward pending) and list disappearance without a claim API do not
  // create completion records (including a daily quest vanishing after reset).
  const yesterday = NOW - 24 * 60 * 60 * 1000
  const beforeReset = makeSnapshot({ '1': [3], '2': [2], '619': [2] }, 0, yesterday)
  const afterReset = makeSnapshot({ '1': [3] }, 0, NOW)
  const noClaim = recordObservations(beforeReset, afterReset, {}, dataset, NOW)
  assert.equal(noClaim.changed, false)
  assert.equal(noClaim.log['1'], undefined)
  assert.equal(noClaim.log['2'], undefined)
  assert.equal(noClaim.log['619'], undefined)

  // Explicit reward claim (`clearedAt`) records the completion with source 'claimed'.
  const claimed = { ...makeSnapshot({}, 0, NOW), clearedAt: { '1': NOW + 1000 } }
  const recorded = recordObservations(afterReset, claimed, {}, dataset, NOW + 1000)
  assert.equal(recorded.changed, true)
  assert.equal(recorded.log['1']?.source, 'claimed')
  assert.equal(recorded.log['1']?.at, NOW + 1000)
})

test('mergeActiveQuests folds pre-snapshot pendingClaims onto cached or empty snapshots', () => {
  const cached = makeSnapshot({ '1': [3], '2': [2] }, 0, NOW)
  const merged = mergeActiveQuests(cached, {}, { '1': NOW + 500, '9': NOW + 600 })
  assert.ok(merged)
  assert.equal(merged?.quests['1'], undefined)
  assert.deepEqual(merged?.clearedAt, { '1': NOW + 500, '9': NOW + 600 })

  const withoutSnapshot = mergeActiveQuests(null, {}, { '9': NOW + 600 })
  assert.ok(withoutSnapshot)
  assert.deepEqual(withoutSnapshot?.clearedAt, { '9': NOW + 600 })
})

test('state 1 clears an old observed completion', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'daily' }])
  const log: ObservedLog = { '1': { at: NOW, period: '2026-05-15', source: 'questlist' } }
  const result = recordObservations(null, makeSnapshot({ '1': [1] }, 0, NOW + 1000), log, dataset, NOW + 1000)
  assert.equal(result.changed, true)
  assert.equal(result.log['1'], undefined)
})

test('pruneObserved removes expired periodic records but keeps permanent and unknown ids', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'daily' }, { id: '2', frequency: 'single' }])
  const log: ObservedLog = {
    '1': { at: NOW, period: '2026-05-15', source: 'questlist' },
    '2': { at: NOW, period: 'permanent', source: 'questlist' },
    '999': { at: NOW, period: 'permanent', source: 'questlist' },
  }
  const pruned = pruneObserved(log, dataset, NOW + 2 * 24 * 60 * 60 * 1000)
  assert.equal(pruned['1'], undefined)
  assert.ok(pruned['2'])
  assert.ok(pruned['999'])
})

test('a completion from an earlier cycle is remembered but not shown as current', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'daily', pre: ['1'] },
  ])
  const yesterday = NOW - 24 * 60 * 60 * 1000
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '1': [3] }, 0, yesterday),
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'unknown')
  assert.equal(statuses.get('1')?.clearedEver, true)
  assert.equal(statuses.get('1')?.clearedPeriod, undefined)
  assert.equal(statuses.get('1')?.reason.includes('本周期'), true)
})

test('an expired periodic completion keeps clearedEver but blocks inference', () => {
  const dataset = makeDataset([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'single', pre: ['1'] },
  ])
  const graph = buildGraph(dataset)
  const statuses = computeStatuses(graph, {
    observed: { '1': { at: NOW - 2 * 24 * 60 * 60 * 1000, period: '2026-05-13', source: 'questlist' } },
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'unknown')
  assert.equal(statuses.get('1')?.clearedEver, true)
  // The prerequisite reset boundary is unknown for this cycle, so the
  // successor stays unknown instead of being guessed as completed.
  assert.equal(statuses.get('2')?.status, 'unknown')
  assert.equal(statuses.get('2')?.reason.includes('当前周期'), true)
})

test('single quests still require a periodic prerequisite in the current cycle', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'single', pre: ['1'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({}),
    observed: { '1': { at: NOW, period: '2026-05-15', source: 'questlist' } },
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('2')?.status, 'completed')
})

test('a visible weekly quest proves a daily prerequisite only on its reset day', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'weekly', pre: ['1'] },
  ])
  // Friday: the weekly quest could have unlocked on Monday, so today's daily
  // period is not proven even though the weekly quest is still offered.
  const friday = computeStatuses(graph, {
    snapshot: makeSnapshot({ '2': [1] }),
    now: NOW,
  })
  assert.equal(friday.get('2')?.status, 'unlocked')
  assert.equal(friday.get('1')?.status, 'unknown')
  assert.equal(friday.get('1')?.clearedEver, true)
  assert.equal(friday.get('1')?.reason.includes('本周期'), true)

  // Monday: the whole weekly window lies inside today's daily period.
  const monday = Date.UTC(2026, 4, 11, 3, 0, 0)
  const onMonday = computeStatuses(graph, {
    snapshot: makeSnapshot({ '2': [1] }, 0, monday),
    now: monday,
  })
  assert.equal(onMonday.get('1')?.status, 'completed')
  assert.equal(onMonday.get('1')?.clearedPeriod, periodKey('daily', monday, RESET_HOUR_JST))
})

test('a visible quarterly quest does not prove a daily prerequisite for the current cycle', () => {
  // Fq5 (678) stays offered for the whole quarter once unlocked, so its daily
  // prerequisite Bd2 (216) is not proven to be done today.
  const { graph } = makeGraph([
    { id: '216', frequency: 'daily' },
    { id: '678', frequency: 'quarterly', pre: ['216'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '678': [1] }),
    now: NOW,
  })
  assert.equal(statuses.get('678')?.status, 'unlocked')
  assert.equal(statuses.get('216')?.status, 'unknown')
  assert.equal(statuses.get('216')?.clearedEver, true)
})

test('a visible daily quest proves coarser prerequisites in the current cycle', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'weekly' },
    { id: '2', frequency: 'monthly' },
    { id: '3', frequency: 'daily', pre: ['1', '2'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '3': [1] }),
    now: NOW,
  })
  assert.equal(statuses.get('3')?.status, 'unlocked')
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('2')?.status, 'completed')
})

test('a single quest does not prove its prerequisite in the current cycle', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'single', pre: ['1'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '2': [1] }),
    now: NOW,
  })
  assert.equal(statuses.get('2')?.status, 'unlocked')
  assert.equal(statuses.get('1')?.status, 'unknown')
  assert.equal(statuses.get('1')?.clearedEver, true)
})

test('a periodic completion expires once the period rolls over', () => {
  const graph = buildGraph(makeDataset([
    { id: '1', frequency: 'weekly' },
    { id: '2', frequency: 'single' },
  ]))
  const monday = Date.UTC(2026, 4, 11, 12, 0, 0)
  const before = computeStatuses(graph, {
    observed: { '1': { at: monday, period: '2026-05-11', source: 'questlist' } },
    now: monday,
  })
  assert.equal(before.get('1')?.status, 'completed')
  const after = computeStatuses(graph, {
    observed: { '1': { at: monday, period: '2026-05-11', source: 'questlist' } },
    now: monday + 7 * 24 * 60 * 60 * 1000,
  })
  assert.equal(after.get('1')?.status, 'unknown')
  assert.equal(after.get('1')?.clearedEver, true)
})

test('unresolved prerequisite codes block completion inference', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'], unresolved: ['Cs1'] },
    { id: '3', frequency: 'single', pre: ['2'] },
  ])
  const statuses = computeStatuses(graph, { manual: { '1': 'completed' }, now: NOW })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('2')?.status, 'unknown')
  assert.equal(statuses.get('2')?.reason.includes('无法解析'), true)
  assert.equal(statuses.get('3')?.status, 'unknown')
})

test('a quest whose only prerequisites are unresolved stays unknown', () => {
  const { graph } = makeGraph([{ id: '867', frequency: 'single', unresolved: ['2611Cw3'] }])
  const statuses = computeStatuses(graph, { snapshot: makeSnapshot({}), now: NOW })
  assert.equal(statuses.get('867')?.status, 'unknown')
  assert.equal(statuses.get('867')?.reason.includes('无法解析'), true)
})

test('a manual completion of a periodic quest expires with its period', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'single', pre: ['1'] },
  ])
  const marked = computeStatuses(graph, {
    snapshot: makeSnapshot({}),
    manual: { '1': { status: 'completed', at: NOW } },
    now: NOW,
  })
  assert.equal(marked.get('1')?.status, 'completed')
  assert.equal(marked.get('2')?.status, 'completed')

  const later = computeStatuses(graph, {
    snapshot: makeSnapshot({}, 0, NOW + 24 * 60 * 60 * 1000),
    manual: { '1': { status: 'completed', at: NOW } },
    now: NOW + 24 * 60 * 60 * 1000,
  })
  assert.equal(later.get('1')?.status, 'unknown')
  assert.equal(later.get('1')?.clearedEver, true)
  assert.equal(later.get('1')?.evidence, 'manual')
  assert.equal(later.get('2')?.status, 'unknown')
})

test('a manual completion without a timestamp applies to the current period', () => {
  const { graph } = makeGraph([{ id: '1', frequency: 'daily' }])
  const statuses = computeStatuses(graph, { manual: { '1': 'completed' }, now: NOW })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('1')?.clearedPeriod, '2026-05-15')
})

const ASSUME = { assumeAbsentCompleted: true }

test('a missing quest is never assumed to be completed by default', () => {
  const { graph } = makeGraph([{ id: '1' }, { id: '2', pre: ['1'] }])
  const statuses = computeStatuses(graph, { snapshot: makeSnapshot({}), now: NOW })
  assert.equal(statuses.get('1')?.status, 'unknown')
  assert.equal(statuses.get('2')?.status, 'unknown')
})

test('root quests without prerequisites stay unknown even with a complete list', () => {
  const { graph } = makeGraph([{ id: '1' }, { id: '2', pre: ['1'] }, { id: '3', pre: ['2'] }])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({}),
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'unknown')
  assert.equal(statuses.get('2')?.status, 'unknown')
  assert.equal(statuses.get('3')?.status, 'unknown')
})

test('Step 3 infers periodic successors in the current cycle when prerequisites are valid', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'weekly', pre: ['1'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({}),
    observed: { '1': { at: NOW, period: '2026-05-15', source: 'questlist' } },
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('1')?.clearedPeriod, '2026-05-15')
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('2')?.evidence, 'inferred')
})

test('absence inference ignores a complete list from an earlier cycle', () => {
  const { graph } = makeGraph([{ id: '1', frequency: 'daily' }])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({}, 0, NOW - 24 * 60 * 60 * 1000),
    settings: ASSUME,
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'unknown')
})

test('a periodic prerequisite without this-cycle evidence keeps the successor unknown', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'weekly', pre: ['1'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({}),
    observed: { '1': { at: NOW - 24 * 60 * 60 * 1000, period: '2026-05-14', source: 'questlist' } },
    settings: ASSUME,
    now: NOW,
  })
  // The stale daily completion is not current-cycle evidence, so the opt-in
  // rule for the weekly quest cannot apply.
  assert.equal(statuses.get('2')?.status, 'unknown')
})

test('data gaps block absence inference', () => {
  const { graph } = makeGraph([{ id: '1', unresolved: ['Cs1'] }])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({}),
    settings: ASSUME,
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'unknown')
})

test('expired periodic active/unlocked snapshot entries do not stay active or unlocked', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'daily', pre: ['1'] },
    { id: '3', frequency: 'daily', pre: ['2'] },
    { id: '4', frequency: 'weekly', pre: ['1'] },
  ])
  // NOW is 2026-05-15 (Friday); yesterday is 2026-05-14 (Thursday, same week).
  const yesterday = NOW - 24 * 60 * 60 * 1000
  const snapshot = makeSnapshot({ '2': [1], '3': [2, 1], '4': [2, 1] }, 0, yesterday)
  const merged = mergeActiveQuests(snapshot, {})
  const statuses = computeStatuses(graph, { snapshot: merged, now: NOW })

  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('2')?.status, 'unknown')
  assert.equal(statuses.get('2')?.clearedEver, true)
  assert.equal(statuses.get('3')?.status, 'unknown')
  assert.equal(statuses.get('4')?.status, 'active')
})

test('runtime api_label_type resetMonth keeps yearly quest fresh across Jan 1 and expires on its reset month', () => {
  const dataset = makeDataset([{ id: '345', frequency: 'yearly' }])
  const graph = buildGraph(dataset)
  const nov2026 = Date.UTC(2026, 10, 15, 12, 0, 0)
  const jan2027 = Date.UTC(2027, 0, 15, 12, 0, 0)
  const oct2027 = Date.UTC(2027, 9, 1, 12, 0, 0)

  const beforeClaim = mergeActiveQuests(makeSnapshot({ '345': [2] }, 0, nov2026), {
    '345': { detail: { api_state: 3, api_label_type: 110 }, time: nov2026 },
  })
  const afterClaim = {
    ...makeSnapshot({}, 0, nov2026),
    clearedAt: { '345': nov2026 + 1000 },
  }
  const recorded = recordObservations(beforeClaim, afterClaim, {}, dataset, nov2026 + 1000)
  assert.equal(recorded.log['345']?.resetMonth, 10)
  assert.equal(recorded.log['345']?.period, '2026-M10')
  assert.equal(recorded.log['345']?.source, 'claimed')

  const stillFresh = computeStatuses(graph, { observed: recorded.log, now: jan2027 })
  assert.equal(stillFresh.get('345')?.status, 'completed')
  assert.equal(stillFresh.get('345')?.resetMonth, 10)

  const expired = computeStatuses(graph, { observed: recorded.log, now: oct2027 })
  assert.equal(expired.get('345')?.status, 'unknown')
  assert.equal(expired.get('345')?.clearedEver, true)
  assert.equal(Object.keys(pruneObserved(recorded.log, dataset, oct2027)).length, 0)
})

test('locked reason lists all blocking prerequisites including mixed rewardPending and transitive locks', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single' },
    { id: '3', frequency: 'single', pre: ['1'] },
    { id: '4', frequency: 'single', pre: ['2', '3'] },
    { id: '5', frequency: 'single' },
    { id: '6', frequency: 'single', pre: ['2', '5'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '1': [2], '2': [1], '5': [3] }),
    now: NOW,
  })
  assert.equal(statuses.get('3')?.status, 'locked')
  assert.equal(statuses.get('4')?.status, 'locked')
  assert.equal(statuses.get('4')?.reason, '前置任务 2、3 尚未完成')
  assert.equal(statuses.get('6')?.status, 'locked')
  assert.equal(statuses.get('6')?.reason, '前置任务 2 尚未完成；前置任务 5 已完成但奖励尚未领取')
})

function claimFirstQuest(specs: QuestSpec[], claimAt = NOW + 5000) {
  const { dataset, graph } = makeGraph(specs)
  const before = makeSnapshot({ '1': [3] })
  const claimed = reducer(
    { snapshot: before, pending: null },
    { type: QUEST_CLEAR_ACTION, postBody: { api_quest_id: '1' }, at: claimAt }
  )
  const observed = recordObservations(before, claimed.snapshot, {}, dataset, claimAt)
  return { graph, before, claimed, observed, claimAt }
}

test('the claim moment unlocks direct successors to unknown while keeping 2-hop successors locked', () => {
  const { graph, claimed, observed, claimAt } = claimFirstQuest([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'] },
    { id: '3', frequency: 'single', pre: ['2'] },
  ])
  // The disappearance is stamped with the claim time, not the older list time.
  assert.equal(observed.log['1']?.at, claimAt)
  const statuses = computeStatuses(graph, {
    snapshot: claimed.snapshot,
    observed: observed.log,
    now: claimAt,
  })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('2')?.status, 'unknown')
  assert.equal(statuses.get('2')?.reason.includes('等待下一次完整任务列表'), true)
  // Step 4 locks 2 and 3 from B', and Step 5 removes only direct successor 2,
  // so 3 remains locked until 2 is actually completed.
  assert.equal(statuses.get('3')?.status, 'locked')
})

test('a pending claim also suspends aggressive absence inference', () => {
  const { graph, claimed, observed, claimAt } = claimFirstQuest([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'daily', pre: ['1'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: claimed.snapshot,
    observed: observed.log,
    now: claimAt,
    settings: { assumeAbsentCompleted: true },
  })
  // The stale list predates the claim, so its absence proves nothing yet.
  assert.equal(statuses.get('2')?.status, 'unknown')
  assert.equal(statuses.get('2')?.reason.includes('等待下一次完整任务列表'), true)
})

test('the next complete list clears the marker and unlocks the successor', () => {
  const { graph, claimed, observed, claimAt } = claimFirstQuest([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'] },
    { id: '3', frequency: 'single', pre: ['2'] },
  ])
  const next = reducer(claimed, {
    type: QUESTLIST_ACTION,
    body: { api_list: [{ api_no: '2', api_state: 1 }], api_count: 1 },
    postBody: { api_tab_id: 0, api_disp_page: 1 },
    at: claimAt + 60_000,
  })
  assert.equal(next.snapshot?.clearedAt, undefined)
  const statuses = computeStatuses(graph, {
    snapshot: next.snapshot,
    observed: observed.log,
    now: claimAt + 60_000,
  })
  assert.equal(statuses.get('2')?.status, 'unlocked')
  assert.equal(statuses.get('3')?.status, 'locked')
})

test('the pending claim marker survives the active-quest merge and cache round trip', () => {
  const { graph, claimed, observed, claimAt } = claimFirstQuest([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'] },
  ])
  const merged = mergeActiveQuests(claimed.snapshot, {})
  assert.deepEqual(merged?.clearedAt, claimed.snapshot?.clearedAt)
  const statuses = computeStatuses(graph, {
    snapshot: merged,
    observed: observed.log,
    now: claimAt,
  })
  assert.equal(statuses.get('2')?.status, 'unknown')
})

test('chains unrelated to the claimed quest keep inferring', () => {
  const { graph, claimed, observed, claimAt } = claimFirstQuest([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'] },
    { id: '8', frequency: 'single' },
    { id: '9', frequency: 'single', pre: ['8'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: claimed.snapshot,
    observed: observed.log,
    now: claimAt,
    manual: { '8': 'completed' },
  })
  assert.equal(statuses.get('2')?.status, 'unknown')
  assert.equal(statuses.get('9')?.status, 'completed')
})

test('a periodic completion does not carry a finer prerequisite into the current cycle', () => {
  // 216 (daily) -> 311 (monthly, observed completed today) -> 280 (monthly, unlocked)
  const { graph } = makeGraph([
    { id: '216', frequency: 'daily' },
    { id: '280', frequency: 'monthly', pre: ['311'] },
    { id: '311', frequency: 'monthly', pre: ['216'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '280': [1] }),
    observed: {
      '311': { at: NOW, period: periodKey('monthly', NOW, RESET_HOUR_JST), source: 'questlist' },
    },
    now: NOW,
  })
  assert.equal(statuses.get('311')?.status, 'completed')
  assert.equal(statuses.get('280')?.status, 'unlocked')
  // Cm1 could have been accepted any day this month, so Bd2 is not today's.
  assert.equal(statuses.get('216')?.status, 'unknown')
  assert.equal(statuses.get('216')?.clearedEver, true)
  assert.equal(statuses.get('216')?.reason.includes('本周期'), true)

  // State 3 (reward pending) is also a completion, not availability.
  const rewardPending = computeStatuses(graph, {
    snapshot: makeSnapshot({ '311': [3], '280': [1] }),
    now: NOW,
  })
  assert.equal(rewardPending.get('216')?.status, 'unknown')
})

test('a completed periodic quest only proves a coarser prerequisite in the current cycle', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'monthly', pre: ['1'] },
  ])
  const statuses = computeStatuses(graph, {
    observed: {
      '2': { at: NOW, period: periodKey('monthly', NOW, RESET_HOUR_JST), source: 'questlist' },
    },
    now: NOW,
  })
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('1')?.status, 'unknown')
  assert.equal(statuses.get('1')?.clearedEver, true)
})

test('a monthly completion on the first day of the month still proves a daily prerequisite', () => {
  const firstDay = Date.UTC(2026, 5, 1, 3, 0, 0)
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'monthly', pre: ['1'] },
  ])
  const statuses = computeStatuses(graph, {
    observed: {
      '2': {
        at: firstDay,
        period: periodKey('monthly', firstDay, RESET_HOUR_JST),
        source: 'questlist',
      },
    },
    now: firstDay,
  })
  // On day one the whole monthly window lies inside today's daily period.
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('1')?.clearedPeriod, periodKey('daily', firstDay, RESET_HOUR_JST))
})

test('a weekly completion proves a daily prerequisite only on the weekly reset day', () => {
  const monday = Date.UTC(2026, 4, 11, 3, 0, 0)
  const tuesday = monday + 24 * 60 * 60 * 1000
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'weekly', pre: ['1'] },
  ])
  const onMonday = computeStatuses(graph, {
    observed: {
      '2': { at: monday, period: periodKey('weekly', monday, RESET_HOUR_JST), source: 'questlist' },
    },
    now: monday,
  })
  assert.equal(onMonday.get('1')?.status, 'completed')
  const onTuesday = computeStatuses(graph, {
    observed: {
      '2': { at: tuesday, period: periodKey('weekly', tuesday, RESET_HOUR_JST), source: 'questlist' },
    },
    now: tuesday,
  })
  assert.equal(onTuesday.get('1')?.status, 'unknown')
})

test('a daily completion still proves coarser prerequisites in the current cycle', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'weekly' },
    { id: '2', frequency: 'monthly' },
    { id: '3', frequency: 'daily', pre: ['1', '2'] },
  ])
  const statuses = computeStatuses(graph, {
    observed: {
      '3': { at: NOW, period: periodKey('daily', NOW, RESET_HOUR_JST), source: 'questlist' },
    },
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('3')?.status, 'completed')
})

test('the completion reason names the seed that proved the current period', () => {
  // 3 (monthly unlocked) reaches 1 through a monthly step and cannot prove
  // today's daily period; 4 (daily unlocked) does, and owns the reason.
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'monthly', pre: ['1'] },
    { id: '3', frequency: 'monthly', pre: ['2'] },
    { id: '4', frequency: 'daily', pre: ['1'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '3': [1], '4': [1] }),
    now: NOW,
  })
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('1')?.reason, '由后置任务 4 的已解锁状态推断前置已完成')
})

test('a stale periodic quest is locked by an unfinished prerequisite of the same cycle', () => {
  // Bd1(201, daily) active today; Bd2(216, daily) was inferred cleared earlier
  // this quarter from Fq5(678, quarterly) being unlocked. Today's Bd2 cannot be
  // completed before today's Bd1, so it is locked rather than unknown, while
  // monthly successor 311 is NOT locked by shorter daily period.
  const { graph } = makeGraph([
    { id: '201', frequency: 'daily' },
    { id: '216', frequency: 'daily', pre: ['201'] },
    { id: '209', frequency: 'single' },
    { id: '678', frequency: 'quarterly', pre: ['216', '209'] },
    { id: '311', frequency: 'monthly', pre: ['216'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '201': [2, 0], '678': [1] }),
    now: NOW,
  })
  assert.equal(statuses.get('201')?.status, 'active')
  assert.equal(statuses.get('216')?.status, 'locked')
  assert.equal(statuses.get('216')?.clearedEver, true)
  assert.equal(statuses.get('216')?.reason, '前置任务 201 尚未完成（同周期推断）')
  assert.equal(statuses.get('311')?.status, 'unknown')
})

test('a daily prerequisite active today does not lock a stale coarser periodic quest', () => {
  // The monthly quest may have been cleared earlier this month while today's
  // daily prerequisite was done on that earlier day.
  const { graph } = makeGraph([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'monthly', pre: ['1'] },
  ])
  const lastMonth = NOW - 40 * 24 * 60 * 60 * 1000
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '1': [2, 0] }),
    observed: {
      '2': { at: lastMonth, period: periodKey('monthly', lastMonth, RESET_HOUR_JST), source: 'questlist' },
    },
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'active')
  assert.equal(statuses.get('2')?.status, 'unknown')
  assert.equal(statuses.get('2')?.clearedEver, true)
})

test('shorter period does not lock longer or single quests, while single locks transitively through daily', () => {
  const { graph } = makeGraph([
    { id: '204', frequency: 'single' },
    { id: '201', frequency: 'daily', pre: ['204'] },
    { id: '156', frequency: 'single', pre: ['201'] },
    { id: '311', frequency: 'monthly', pre: ['201'] },
  ])
  // When only daily 201 is unlocked today, single 156 and monthly 311 stay unknown.
  const onlyDaily = computeStatuses(graph, {
    snapshot: makeSnapshot({ '201': [1] }),
    now: NOW,
  })
  assert.equal(onlyDaily.get('204')?.status, 'completed')
  assert.equal(onlyDaily.get('201')?.status, 'unlocked')
  assert.equal(onlyDaily.get('156')?.status, 'unknown')
  assert.equal(onlyDaily.get('311')?.status, 'unknown')

  // When upstream single 204 is unfinished, its infinite period propagates
  // through daily 201 and locks both 201, 156, and 311.
  const singleBlocked = computeStatuses(graph, {
    snapshot: makeSnapshot({ '204': [1] }),
    now: NOW,
  })
  assert.equal(singleBlocked.get('204')?.status, 'unlocked')
  assert.equal(singleBlocked.get('201')?.status, 'locked')
  assert.equal(singleBlocked.get('156')?.status, 'locked')
  assert.equal(singleBlocked.get('311')?.status, 'locked')
})

test('manual locked (B\'\') blocks Step 3 and locks downstream quests in Step 4', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'] },
    { id: '3', frequency: 'single', pre: ['2'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({}),
    manual: { '1': 'completed', '2': 'locked' },
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('2')?.status, 'locked')
  assert.equal(statuses.get('2')?.evidence, 'manual')
  assert.equal(statuses.get('3')?.status, 'locked')
  assert.equal(statuses.get('3')?.evidence, 'inferred')
})

test('Step 5 keeps a direct successor of B\' locked when another prerequisite is unfinished', () => {
  const { graph, claimed, observed, claimAt } = claimFirstQuest([
    { id: '1', frequency: 'single' },
    { id: '9', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1', '9'] },
  ])
  const snapshotWithOther = {
    ...claimed.snapshot!,
    quests: {
      ...claimed.snapshot!.quests,
      '9': { state: 1 as const, progress: 0, updatedAt: NOW },
    },
  }
  const statuses = computeStatuses(graph, {
    snapshot: snapshotWithOther,
    observed: observed.log,
    now: claimAt,
  })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('9')?.status, 'unlocked')
  assert.equal(statuses.get('2')?.status, 'locked')
})

test('state 3 reward-pending quest stays in B and does not trigger Step 3 even if observed', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'] },
  ])
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '1': [3] }),
    observed: { '1': { at: NOW, period: 'permanent', source: 'questlist' } },
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('1')?.rewardPending, true)
  assert.equal(statuses.get('2')?.status, 'locked')
})

test('expired snapshot entry (B\'\'\') does not reset manual override or lock downstream', () => {
  const { graph } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'daily', pre: ['1'] },
    { id: '3', frequency: 'daily', pre: ['2'] },
  ])
  const yesterday = NOW - 24 * 60 * 60 * 1000
  const statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '2': [1] }, 0, yesterday),
    manual: { '2': { status: 'completed', at: NOW } },
    now: NOW,
  })
  assert.equal(statuses.get('1')?.status, 'completed')
  assert.equal(statuses.get('2')?.status, 'completed')
  assert.equal(statuses.get('2')?.evidence, 'manual')
  assert.equal(statuses.get('3')?.status, 'unknown')
})

test('recordInferredCompletions persists single and periodic inferred completions across prerequisite resets', () => {
  const { dataset, graph } = makeGraph([
    { id: '201', frequency: 'daily' },
    { id: '156', frequency: 'single', pre: ['201'] },
    { id: '311', frequency: 'monthly', pre: ['201'] },
  ])
  // Day 1 (May 15): daily 201 is completed, complete list has neither 156 nor 311.
  const day1Observed: ObservedLog = {
    '201': { at: NOW, period: periodKey('daily', NOW, RESET_HOUR_JST), source: 'disappeared' },
  }
  const day1Snapshot = makeSnapshot({}, 0, NOW)
  const persisted = recordInferredCompletions(graph, day1Snapshot, day1Observed, NOW)
  assert.equal(persisted.changed, true)
  assert.equal(persisted.log['156']?.source, 'inferred')
  assert.equal(persisted.log['156']?.period, 'permanent')
  assert.equal(persisted.log['311']?.source, 'inferred')
  assert.equal(persisted.log['311']?.period, '2026-05')
  // Direct observation for 201 is never downgraded to inferred.
  assert.equal(persisted.log['201']?.source, 'disappeared')
  // Running again on the same snapshot is idempotent.
  assert.equal(recordInferredCompletions(graph, day1Snapshot, persisted.log, NOW).changed, false)

  // Day 2 (May 16): daily 201 resets and reappears in B; 156 (single) and
  // 311 (monthly, still May) both stay completed from the persisted log.
  const day2 = NOW + 24 * 60 * 60 * 1000
  const prunedDay2 = pruneObserved(persisted.log, dataset, day2)
  const day2Statuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '201': [1] }, 0, day2),
    observed: prunedDay2,
    now: day2,
  })
  assert.equal(day2Statuses.get('201')?.status, 'unlocked')
  assert.equal(day2Statuses.get('156')?.status, 'completed')
  assert.equal(day2Statuses.get('156')?.evidence, 'inferred')
  assert.equal(day2Statuses.get('156')?.reason.includes('图推断'), true)
  assert.equal(day2Statuses.get('311')?.status, 'completed')
  assert.equal(day2Statuses.get('311')?.evidence, 'inferred')
  assert.equal(day2Statuses.get('311')?.clearedPeriod, '2026-05')

  // Next month (June 2): monthly 311 expires, while single 156 stays completed.
  const nextMonth = Date.UTC(2026, 5, 2, 12, 0, 0)
  const prunedNextMonth = pruneObserved(persisted.log, dataset, nextMonth)
  assert.equal(prunedNextMonth['311'], undefined)
  assert.equal(prunedNextMonth['156']?.period, 'permanent')
  const nextMonthStatuses = computeStatuses(graph, {
    snapshot: makeSnapshot({ '201': [1] }, 0, nextMonth),
    observed: prunedNextMonth,
    now: nextMonth,
  })
  assert.equal(nextMonthStatuses.get('156')?.status, 'completed')
  assert.equal(nextMonthStatuses.get('311')?.status, 'unknown')
})

test('recordObservations clears inferred log when quest appears active or unlocked and upgrades on direct completion', () => {
  const { dataset } = makeGraph([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'monthly' },
  ])
  const log: ObservedLog = {
    '1': { at: NOW, period: 'permanent', source: 'inferred' },
    '2': { at: NOW, period: '2026-05', source: 'inferred' },
  }
  const activeResult = recordObservations(null, makeSnapshot({ '1': [2, 1] }, 0, NOW + 1000), log, dataset, NOW + 1000)
  assert.equal(activeResult.changed, true)
  assert.equal(activeResult.log['1'], undefined)
  assert.equal(activeResult.log['2']?.source, 'inferred')

  const upgraded = recordObservations(
    null,
    { ...makeSnapshot({}, 0, NOW), clearedAt: { '2': NOW } },
    activeResult.log,
    dataset,
    NOW
  )
  assert.equal(upgraded.changed, true)
  assert.equal(upgraded.log['2']?.source, 'claimed')

  // An expired state 1 entry from an earlier cycle does not clear a current-period record.
  const { dataset: dailyDataset } = makeGraph([{ id: '10', frequency: 'daily' }])
  const todayLog: ObservedLog = {
    '10': { at: NOW, period: periodKey('daily', NOW, RESET_HOUR_JST), source: 'inferred' },
  }
  const yesterday = NOW - 24 * 60 * 60 * 1000
  const staleResult = recordObservations(null, makeSnapshot({ '10': [1] }, 0, yesterday), todayLog, dailyDataset, NOW)
  assert.equal(staleResult.changed, false)
  assert.equal(staleResult.log['10']?.source, 'inferred')
})

test('recordInferredCompletions does not persist reward-pending quests or direct successors of B\'', () => {
  const { graph, claimed, observed, claimAt } = claimFirstQuest([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'single', pre: ['1'] },
  ])
  const result = recordInferredCompletions(graph, claimed.snapshot, observed.log, claimAt)
  assert.equal(result.log['2'], undefined)

  const pendingResult = recordInferredCompletions(graph, makeSnapshot({ '1': [3] }, 0, NOW), {}, NOW)
  assert.equal(pendingResult.changed, false)
  assert.equal(pendingResult.log['1'], undefined)
})

test('clearInferredObserved removes only inferred entries and keeps direct observations', () => {
  const log: ObservedLog = {
    '1': { at: NOW, period: 'permanent', source: 'questlist' },
    '2': { at: NOW, period: '2026-05-15', source: 'disappeared' },
    '3': { at: NOW, period: 'permanent', source: 'inferred' },
    '4': { at: NOW, period: '2026-05', source: 'inferred' },
  }
  const cleared = clearInferredObserved(log)
  assert.deepEqual(Object.keys(cleared).sort(), ['1', '2'])
  assert.equal(cleared['1']?.source, 'questlist')
  assert.equal(cleared['2']?.source, 'disappeared')
  // No-op returns the same reference.
  assert.equal(clearInferredObserved(cleared), cleared)
})
