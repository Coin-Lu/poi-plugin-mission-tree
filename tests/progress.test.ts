import assert from 'node:assert/strict'
import test from 'node:test'
import { summarizeQuestRecords } from '../src/core/progress.ts'

test('summarizes subgoals with descriptions and percent', () => {
  const progress = summarizeQuestRecords({
    '302': {
      id: 302,
      practice_win: { count: 12, required: 20, description: '演習勝利' },
      practice_win_s: { count: 1, required: 5, description: '演習勝利 S' },
      count: 13,
      required: 25,
    },
  })['302']
  assert.equal(progress?.count, 13)
  assert.equal(progress?.required, 25)
  assert.equal(progress?.percent, 52)
  assert.deepEqual(progress?.goals.map((goal) => goal.description), ['演習勝利', '演習勝利 S'])
})

test('falls back to aggregate counters when there are no subgoals', () => {
  const progress = summarizeQuestRecords({ '1': { id: '1', count: 3, required: 4 } })['1']
  assert.equal(progress?.count, 3)
  assert.equal(progress?.required, 4)
  assert.equal(progress?.percent, 75)
  assert.deepEqual(progress?.goals, [])
})

test('ignores invalid records and clamps count to required', () => {
  const progress = summarizeQuestRecords({
    a: { id: 'a', count: 9, required: 4 },
    b: { id: 'b', count: 1, required: 0 },
    c: null,
  })
  assert.equal(progress.a?.count, 4)
  assert.equal(progress.a?.percent, 100)
  assert.equal(progress.b, undefined)
  assert.equal(progress.c, undefined)
})

test('returns an empty map for missing records', () => {
  assert.deepEqual(summarizeQuestRecords(null), {})
  assert.deepEqual(summarizeQuestRecords([]), {})
})
