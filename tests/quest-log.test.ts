import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_QUEST_LOG_EVENTS,
  QUEST_LOG_STORAGE_KEY,
  clearQuestLogStorage,
  describeQuestLog,
  filterQuestLog,
  lastQuestLogEvent,
  loadQuestLog,
  recordInferredQuestLog,
  recordManualQuestCompletion,
  recordQuestLog,
  sanitizeQuestLog,
  saveQuestLog,
} from '../src/core/questLog.ts'
import { makeDataset, makeSnapshot, NOW } from './helpers.ts'

const DAY = 24 * 60 * 60 * 1000

function installStorage(initial: Record<string, string> = {}): Map<string, string> {
  const data = new Map(Object.entries(initial))
  const storage = {
    getItem(key: string): string | null {
      return data.has(key) ? (data.get(key) as string) : null
    },
    setItem(key: string, value: string): void {
      data.set(key, String(value))
    },
    removeItem(key: string): void {
      data.delete(key)
    },
    clear(): void {
      data.clear()
    },
    key(index: number): string | null {
      return [...data.keys()][index] ?? null
    },
    get length(): number {
      return data.size
    },
  }
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  })
  return data
}

test('initial snapshot records appearances only', () => {
  const dataset = makeDataset([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'single' },
  ])
  const snapshot = makeSnapshot({ '1': [1], '2': [3] }, 0, NOW)
  const first = recordQuestLog(null, snapshot, [], dataset, NOW)
  assert.equal(first.changed, true)
  assert.deepEqual(
    first.events.map((event) => [event.questId, event.kind, event.source]),
    [
      ['1', 'appeared', 'questlist'],
      ['2', 'appeared', 'questlist'],
    ]
  )
  assert.equal(first.events[0].at, NOW)
  const repeated = recordQuestLog(snapshot, snapshot, first.events, dataset, NOW + 1000)
  assert.equal(repeated.changed, false)
  assert.equal(repeated.events, first.events)
})

test('unchanged quest list does not create events when time advances', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'daily' }])
  const day1 = makeSnapshot({ '1': [1] }, 0, NOW)
  const first = recordQuestLog(null, day1, [], dataset, NOW)
  const day2 = makeSnapshot({ '1': [1] }, 0, NOW + DAY)
  const second = recordQuestLog(day1, day2, first.events, dataset, NOW + DAY)
  assert.equal(second.changed, false)
  assert.equal(second.events, first.events)
})

test('completion is recorded only from the reward claim action', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'single' }])
  const visible = makeSnapshot({ '1': [1] }, 0, NOW)
  const first = recordQuestLog(null, visible, [], dataset, NOW)
  const completedState = makeSnapshot({ '1': [3] }, 0, NOW + 1000)
  const second = recordQuestLog(visible, completedState, first.events, dataset, NOW + 1000)
  assert.equal(second.changed, false)

  const claimedAt = NOW + 2000
  const claimed = makeSnapshot({}, 0, NOW + 1000)
  claimed.clearedAt = { '1': claimedAt }
  const third = recordQuestLog(completedState, claimed, second.events, dataset, NOW + 2000)
  const tail = third.events.slice(second.events.length)
  assert.equal(tail.length, 1)
  assert.equal(tail[0].kind, 'completed')
  assert.equal(tail[0].source, 'claimed')
  assert.equal(tail[0].at, claimedAt)
})

test('claiming records completion without extra disappeared event', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'single' }])
  const previous = makeSnapshot({ '1': [3] }, 0, NOW)
  const first = recordQuestLog(null, previous, [], dataset, NOW)
  const claimedAt = NOW + 60_000
  const next = makeSnapshot({}, 0, NOW)
  next.clearedAt = { '1': claimedAt }
  const result = recordQuestLog(previous, next, first.events, dataset, NOW + 60_000)
  const tail = result.events.slice(first.events.length)
  assert.equal(tail.length, 1)
  assert.equal(tail[0].kind, 'completed')
  assert.equal(tail[0].source, 'claimed')
  assert.equal(result.events.filter((event) => event.kind === 'disappeared').length, 0)
})

test('same quest can be claimed again after reappearing in the list', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'daily' }])
  const firstSnapshot = makeSnapshot({ '1': [1] }, 0, NOW)
  const first = recordQuestLog(null, firstSnapshot, [], dataset, NOW)
  const claim1At = NOW + 1000
  const afterClaim1 = makeSnapshot({}, 0, NOW)
  afterClaim1.clearedAt = { '1': claim1At }
  const second = recordQuestLog(firstSnapshot, afterClaim1, first.events, dataset, NOW + 1000)
  const reappeared = makeSnapshot({ '1': [2] }, 0, NOW + 2000)
  const third = recordQuestLog(afterClaim1, reappeared, second.events, dataset, NOW + 2000)
  const claim2At = NOW + 3000
  const afterClaim2 = makeSnapshot({}, 0, NOW + 2000)
  afterClaim2.clearedAt = { '1': claim2At }
  const fourth = recordQuestLog(reappeared, afterClaim2, third.events, dataset, NOW + 3000)
  assert.equal(fourth.events.filter((event) => event.kind === 'completed').length, 2)
  assert.equal(fourth.events.filter((event) => event.kind === 'appeared').length, 2)
})

test('incomplete lists do not record disappearance', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'single' }])
  const previous = makeSnapshot({ '1': [2] }, 0, NOW)
  const first = recordQuestLog(null, previous, [], dataset, NOW)
  const incomplete = makeSnapshot({}, 0, NOW + 1000)
  incomplete.listComplete = false
  const next = recordQuestLog(previous, incomplete, first.events, dataset, NOW + 1000)
  assert.equal(next.changed, false)
})

test('complete list disappearance records list-absent without completion', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'single' }])
  const previous = makeSnapshot({ '1': [2] }, 0, NOW)
  const first = recordQuestLog(null, previous, [], dataset, NOW)
  const next = makeSnapshot({}, 0, NOW + 5000)
  const result = recordQuestLog(previous, next, first.events, dataset, NOW + 5000)
  const tail = result.events.slice(first.events.length)
  assert.deepEqual(
    tail.map((event) => [event.kind, event.source]),
    [['disappeared', 'list-absent']]
  )
  assert.equal(tail[0].at, NOW + 5000)
  assert.equal(result.events.filter((event) => event.kind === 'completed').length, 0)
})

test('disappearance and reappearance records list changes without period inference', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'daily' }])
  const firstSnapshot = makeSnapshot({ '1': [1] }, 0, NOW)
  const first = recordQuestLog(null, firstSnapshot, [], dataset, NOW)
  const gone = makeSnapshot({}, 0, NOW + DAY)
  const second = recordQuestLog(firstSnapshot, gone, first.events, dataset, NOW + DAY)
  const back = makeSnapshot({ '1': [2] }, 0, NOW + 2 * DAY)
  const third = recordQuestLog(gone, back, second.events, dataset, NOW + 2 * DAY)
  assert.deepEqual(
    third.events.map((event) => `${event.kind}:${event.source}`),
    [
      'appeared:questlist',
      'disappeared:list-absent',
      'appeared:questlist',
    ]
  )
})

test('initial restore keeps existing open appearance without duplicating', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'daily' }])
  const snapshot = makeSnapshot({ '1': [3] }, 0, NOW)
  const first = recordQuestLog(null, snapshot, [], dataset, NOW)
  const restored = recordQuestLog(null, snapshot, first.events, dataset, NOW + DAY)
  assert.equal(restored.changed, false)
  assert.equal(restored.events, first.events)
})

test('initial restore records a new appearance after a claimed completion', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'daily' }])
  const events = [
    {
      id: 'e1',
      questId: '1',
      kind: 'completed' as const,
      at: NOW,
      source: 'claimed' as const,
    },
  ]
  const snapshot = makeSnapshot({ '1': [1] }, 0, NOW + DAY)
  const restored = recordQuestLog(null, snapshot, events, dataset, NOW + DAY)
  assert.equal(restored.changed, true)
  assert.equal(restored.events.length, 2)
  assert.equal(restored.events[1].kind, 'appeared')
})

test('initial restore checks the last non-manual event for open presence', () => {
  const dataset = makeDataset([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'daily' },
    { id: '3', frequency: 'daily' },
  ])
  const events = [
    // Quest 1: only manual completion, never appeared before -> should record appeared.
    {
      id: 'e1',
      questId: '1',
      kind: 'completed' as const,
      at: NOW,
      source: 'manual' as const,
    },
    // Quest 2: appeared then manual completion -> still open, should not duplicate.
    {
      id: 'e2',
      questId: '2',
      kind: 'appeared' as const,
      at: NOW,
      source: 'questlist' as const,
    },
    {
      id: 'e3',
      questId: '2',
      kind: 'completed' as const,
      at: NOW + 1000,
      source: 'manual' as const,
    },
    // Quest 3: appeared, claimed, then manual completion -> closed, should record appeared.
    {
      id: 'e4',
      questId: '3',
      kind: 'appeared' as const,
      at: NOW,
      source: 'questlist' as const,
    },
    {
      id: 'e5',
      questId: '3',
      kind: 'completed' as const,
      at: NOW + 1000,
      source: 'claimed' as const,
    },
    {
      id: 'e6',
      questId: '3',
      kind: 'completed' as const,
      at: NOW + 2000,
      source: 'manual' as const,
    },
  ]
  const snapshot = makeSnapshot({ '1': [1], '2': [1], '3': [1] }, 0, NOW + DAY)
  const restored = recordQuestLog(null, snapshot, events, dataset, NOW + DAY)
  assert.equal(restored.changed, true)
  const added = restored.events.slice(events.length)
  assert.deepEqual(
    added.map((event) => [event.questId, event.kind]),
    [
      ['1', 'appeared'],
      ['3', 'appeared'],
    ]
  )
})

test('manual completions append their own source and can repeat', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'daily' }])
  const first = recordManualQuestCompletion([], '1', dataset, NOW)
  assert.equal(first.changed, true)
  assert.equal(first.events[0].kind, 'completed')
  assert.equal(first.events[0].source, 'manual')
  const second = recordManualQuestCompletion(first.events, '1', dataset, NOW + 1000)
  assert.equal(second.events.length, 2)
  assert.equal(second.events[1].source, 'manual')
  const unknown = recordManualQuestCompletion(second.events, 'missing', dataset, NOW + 2000)
  assert.equal(unknown.changed, true)
  assert.equal(unknown.events[2].questId, 'missing')
})

test('quests absent from static data still record events and keep snapshot title', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'daily' }])
  const snapshot = makeSnapshot({ '900': [1] }, 0, NOW)
  snapshot.quests['900'].title = '活动任务'
  const first = recordQuestLog(null, snapshot, [], dataset, NOW)
  assert.equal(first.events.length, 1)
  assert.equal(first.events[0].questId, '900')
  assert.equal(first.events[0].kind, 'appeared')
  assert.equal(first.events[0].title, '活动任务')
  assert.equal(filterQuestLog(first.events, dataset.nodes, { search: '活动' }).length, 1)

  const claimedAt = NOW + 1000
  const claimed = makeSnapshot({}, 0, NOW)
  claimed.clearedAt = { '900': claimedAt }
  const second = recordQuestLog(snapshot, claimed, first.events, dataset, claimedAt)
  assert.equal(second.events.length, 2)
  assert.equal(second.events[1].kind, 'completed')
  assert.equal(second.events[1].source, 'claimed')
  assert.equal(second.events[1].title, '活动任务')

  const vanished = makeSnapshot({}, 0, NOW + 2000)
  const third = recordQuestLog(snapshot, vanished, first.events, dataset, NOW + 2000)
  assert.equal(third.events.length, 2)
  assert.equal(third.events[1].kind, 'disappeared')
  assert.equal(third.events[1].source, 'list-absent')
  assert.equal(third.events[1].title, '活动任务')

  const manual = recordManualQuestCompletion(first.events, '900', dataset, NOW + 3000)
  assert.equal(manual.events.length, 2)
  assert.equal(manual.events[1].source, 'manual')
  assert.equal(manual.events[1].title, '活动任务')
})

test('log statistics summarize counts, bytes and time range', () => {
  const dataset = makeDataset([
    { id: '1', frequency: 'daily' },
    { id: '2', frequency: 'single' },
  ])
  const snapshot = makeSnapshot({ '1': [1], '2': [3] }, 0, NOW)
  const first = recordQuestLog(null, snapshot, [], dataset, NOW)
  const claimedAt = NOW + 1000
  const claimed = makeSnapshot({ '1': [1] }, 0, NOW)
  claimed.clearedAt = { '2': claimedAt }
  const second = recordQuestLog(snapshot, claimed, first.events, dataset, claimedAt)
  const manual = recordManualQuestCompletion(second.events, '1', dataset, NOW + 2000)
  const stats = describeQuestLog(manual.events)
  assert.equal(stats.total, 4)
  assert.equal(stats.appeared, 2)
  assert.equal(stats.completed, 2)
  assert.equal(stats.disappeared, 0)
  assert.equal(stats.manualCompleted, 1)
  assert.equal(stats.questCount, 2)
  assert.ok(stats.bytes > 0)
  assert.equal(stats.oldestAt, NOW)
  assert.equal(stats.newestAt, NOW + 2000)
  assert.equal(stats.limit, MAX_QUEST_LOG_EVENTS)
})

test('filterQuestLog matches quest metadata, kind and sorts newest first', () => {
  const dataset = makeDataset([
    { id: '1', frequency: 'daily', title: '每日演习', wikiId: 'A1' },
    { id: '2', frequency: 'single', title: '出击任务', wikiId: 'A2' },
  ])
  const snapshot = makeSnapshot({ '1': [1], '2': [3] }, 0, NOW)
  const first = recordQuestLog(null, snapshot, [], dataset, NOW)
  const claimedAt = NOW + 1000
  const claimed = makeSnapshot({ '1': [1] }, 0, NOW)
  claimed.clearedAt = { '2': claimedAt }
  const second = recordQuestLog(snapshot, claimed, first.events, dataset, claimedAt)
  assert.equal(filterQuestLog(second.events, dataset.nodes).length, 3)
  assert.equal(filterQuestLog(second.events, dataset.nodes, { questId: '2' }).length, 2)
  assert.equal(filterQuestLog(second.events, dataset.nodes, { kind: 'appeared' }).length, 2)
  assert.equal(filterQuestLog(second.events, dataset.nodes, { kind: 'completed' }).length, 1)
  assert.equal(filterQuestLog(second.events, dataset.nodes, { search: 'A1' }).length, 1)
  assert.equal(filterQuestLog(second.events, dataset.nodes, { search: '出击' }).length, 2)
  const sorted = filterQuestLog(second.events, dataset.nodes)
  assert.equal(sorted[0].kind, 'completed')
  assert.ok(sorted[0].at >= sorted[sorted.length - 1].at)
})

test('filterQuestLog breaks timestamp ties by numeric event sequence', () => {
  const dataset = makeDataset([{ id: '1', frequency: 'daily' }])
  const events = [
    { id: 'e2', questId: '1', kind: 'appeared' as const, at: NOW, source: 'questlist' as const },
    { id: 'e10', questId: '1', kind: 'appeared' as const, at: NOW, source: 'questlist' as const },
    { id: 'e9', questId: '1', kind: 'appeared' as const, at: NOW, source: 'questlist' as const },
  ]
  const sorted = filterQuestLog(events, dataset.nodes)
  assert.deepEqual(
    sorted.map((event) => event.id),
    ['e10', 'e9', 'e2']
  )
})

test('log storage round-trips, sanitizes corrupt entries and clears', () => {
  const data = installStorage()
  const event = {
    id: 'e1',
    questId: '1',
    kind: 'appeared' as const,
    at: NOW,
    source: 'questlist' as const,
    title: '未收录任务',
  }
  assert.equal(saveQuestLog([event]), true)
  assert.deepEqual(loadQuestLog(), [event])
  assert.ok(data.get(QUEST_LOG_STORAGE_KEY))
  clearQuestLogStorage()
  assert.equal(data.has(QUEST_LOG_STORAGE_KEY), false)
  assert.deepEqual(loadQuestLog(), [])

  installStorage({ [QUEST_LOG_STORAGE_KEY]: '{not json' })
  assert.deepEqual(loadQuestLog(), [])

  const sanitized = sanitizeQuestLog({
    version: 1,
    events: [
      event,
      { ...event, id: 'e1', at: NOW + 1 },
      { ...event, id: '', questId: '' },
      { ...event, id: 'bad', kind: 'nope' },
      { ...event, id: 'bad-source', source: 'bogus' },
    ],
  })
  assert.equal(sanitized.length, 2)
  assert.notEqual(sanitized[0].id, sanitized[1].id)

  const old = Array.from({ length: MAX_QUEST_LOG_EVENTS + 5 }, (_, index) => ({
    ...event,
    id: `e${index + 1}`,
    at: NOW + index,
  }))
  assert.equal(sanitizeQuestLog({ version: 1, events: old }).length, MAX_QUEST_LOG_EVENTS)
  assert.equal(sanitizeQuestLog({ version: 2, events: [event] }).length, 0)
})

test('recordInferredQuestLog records newly inferred completions and deduplicates per period', () => {
  const dataset = makeDataset([
    { id: '156', frequency: 'single' },
    { id: '311', frequency: 'monthly' },
    { id: '201', frequency: 'daily' },
  ])
  const observed1 = {
    '156': { at: NOW, period: 'permanent', source: 'inferred' as const },
    '311': { at: NOW, period: '2026-05', source: 'inferred' as const },
    '201': { at: NOW, period: '2026-05-15', source: 'disappeared' as const },
  }
  const first = recordInferredQuestLog({}, observed1, [], dataset)
  assert.equal(first.changed, true)
  assert.deepEqual(
    first.events.map((event) => [event.questId, event.kind, event.source, event.at]),
    [
      ['156', 'completed', 'inferred', NOW],
      ['311', 'completed', 'inferred', NOW],
    ]
  )

  // Same observed map or same period produces no duplicates.
  const same = recordInferredQuestLog(observed1, observed1, first.events, dataset)
  assert.equal(same.changed, false)
  const samePeriodReloaded = recordInferredQuestLog({}, observed1, first.events, dataset)
  assert.equal(samePeriodReloaded.changed, false)

  // Next month records a new inferred completion for monthly 311, not for permanent 156.
  const nextMonth = Date.UTC(2026, 5, 2, 12, 0, 0)
  const observed2 = {
    '156': { at: nextMonth, period: 'permanent', source: 'inferred' as const },
    '311': { at: nextMonth, period: '2026-06', source: 'inferred' as const },
  }
  const second = recordInferredQuestLog(observed1, observed2, first.events, dataset)
  assert.equal(second.changed, true)
  const tail = second.events.slice(first.events.length)
  assert.deepEqual(
    tail.map((event) => [event.questId, event.kind, event.source, event.at]),
    [['311', 'completed', 'inferred', nextMonth]]
  )

  // Sanitizer preserves inferred source events.
  const sanitized = sanitizeQuestLog({ version: 1, events: second.events })
  assert.equal(sanitized.length, second.events.length)
  assert.equal(sanitized[0].source, 'inferred')
})

test('all log events preserve original quest title even if static data later removes the quest', () => {
  const dataset = makeDataset([
    { id: '866', frequency: 'single', title: '秋刀鱼限定任务' },
    { id: '867', frequency: 'single', title: '秋刀鱼演习任务' },
  ])
  const snapshot = makeSnapshot({ '866': [1] }, 0, NOW)
  const appeared = recordQuestLog(null, snapshot, [], dataset, NOW)
  assert.equal(appeared.events[0].title, '秋刀鱼限定任务')

  const claimedAt = NOW + 1000
  const claimed = { ...makeSnapshot({}, 0, NOW), clearedAt: { '866': claimedAt } }
  const afterClaim = recordQuestLog(snapshot, claimed, appeared.events, dataset, claimedAt)
  assert.equal(afterClaim.events[1].title, '秋刀鱼限定任务')

  const vanished = recordQuestLog(snapshot, makeSnapshot({}, 0, NOW + 2000), appeared.events, dataset, NOW + 2000)
  assert.equal(vanished.events[1].title, '秋刀鱼限定任务')

  const manual = recordManualQuestCompletion([], '866', dataset, NOW + 3000)
  assert.equal(manual.events[0].title, '秋刀鱼限定任务')

  const inferred = recordInferredQuestLog(
    {},
    { '867': { at: NOW + 4000, period: 'permanent', source: 'inferred' } },
    [],
    dataset
  )
  assert.equal(inferred.events[0].title, '秋刀鱼演习任务')

  // After the time-limited quests are removed from static data, search still matches saved titles.
  const emptyNodes = new Map()
  assert.equal(filterQuestLog(afterClaim.events, emptyNodes, { search: '秋刀鱼限定' }).length, 2)
  assert.equal(filterQuestLog(inferred.events, emptyNodes, { search: '秋刀鱼演习' }).length, 1)
})
