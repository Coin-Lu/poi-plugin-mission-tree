import test from 'node:test'
import assert from 'node:assert/strict'
import { periodKey, periodStart } from '../src/core/period.ts'

const HOUR = 60 * 60 * 1000
// 2026-05-15 is a Friday. 02:00 JST is still the previous reset day.
const JST = Date.UTC(2026, 4, 15, 12, 0, 0) // 21:00 JST Friday
const BEFORE_RESET = Date.UTC(2026, 4, 14, 16, 30, 0) // 01:30 JST Friday

test('periodStart is the reset boundary of the period containing a moment', () => {
  // 21:00 JST Friday -> same day, Monday, month, quarter and year.
  assert.equal(periodKey('daily', JST), '2026-05-15')
  assert.equal(periodStart('daily', JST), Date.UTC(2026, 4, 14, 20, 0, 0)) // 05:00 JST
  assert.equal(periodStart('weekly', JST), Date.UTC(2026, 4, 10, 20, 0, 0)) // Monday 05:00 JST
  assert.equal(periodStart('monthly', JST), Date.UTC(2026, 3, 30, 20, 0, 0)) // 1st 05:00 JST
  assert.equal(periodStart('quarterly', JST), Date.UTC(2026, 2, 31, 20, 0, 0)) // 1 Apr 05:00 JST
  assert.equal(periodStart('yearly', JST), Date.UTC(2025, 11, 31, 20, 0, 0))
})

test('periodStart keeps 01:30 JST on the previous reset day', () => {
  assert.equal(periodKey('daily', BEFORE_RESET), '2026-05-14')
  assert.equal(periodStart('daily', BEFORE_RESET), Date.UTC(2026, 4, 13, 20, 0, 0))
  assert.equal(periodStart('weekly', BEFORE_RESET), Date.UTC(2026, 4, 10, 20, 0, 0))
})

test('periodStart follows the periodKey of the same moment', () => {
  const samples = [JST, BEFORE_RESET, JST + 3 * HOUR, JST + 30 * 24 * HOUR]
  for (const at of samples) {
    for (const frequency of ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'] as const) {
      const start = periodStart(frequency, at)
      assert.equal(periodKey(frequency, start), periodKey(frequency, at), `${frequency} ${at}`)
      // The start is inclusive: one minute earlier belongs to the previous period.
      assert.notEqual(periodKey(frequency, start - 60 * 1000), periodKey(frequency, at), `${frequency} ${at}`)
    }
  }
})

test('periodStart has no boundary for permanent quests', () => {
  assert.equal(periodStart('single', JST), Number.NEGATIVE_INFINITY)
  assert.equal(periodStart('other', JST), Number.NEGATIVE_INFINITY)
})
