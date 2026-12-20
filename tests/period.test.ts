import test from 'node:test'
import assert from 'node:assert/strict'
import {
  RESET_HOUR_JST,
  isObservedFresh,
  isTimeInRange,
  periodKey,
  periodRange,
  periodStart,
  rangeContains,
  yearlyResetMonth,
} from '../src/core/period.ts'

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

test('yearlyResetMonth extracts 1-12 from api_label_type 101-112', () => {
  assert.equal(yearlyResetMonth(101), 1)
  assert.equal(yearlyResetMonth(110), 10)
  assert.equal(yearlyResetMonth(112), 12)
  assert.equal(yearlyResetMonth(7), undefined)
  assert.equal(yearlyResetMonth(100), undefined)
  assert.equal(yearlyResetMonth(113), undefined)
})

test('yearly periodKey and periodStart respect custom resetMonth', () => {
  // October-reset quest: 2026-11-15 and 2027-02-15 share the 2026-M10 cycle.
  const nov2026 = Date.UTC(2026, 10, 15, 12, 0, 0)
  const feb2027 = Date.UTC(2027, 1, 15, 12, 0, 0)
  const oct2027Before = Date.UTC(2027, 8, 30, 19, 59, 0) // 2027-10-01 04:59 JST
  const oct2027After = Date.UTC(2027, 8, 30, 20, 0, 0) // 2027-10-01 05:00 JST

  assert.equal(periodKey('yearly', nov2026, RESET_HOUR_JST, 10), '2026-M10')
  assert.equal(periodKey('yearly', feb2027, RESET_HOUR_JST, 10), '2026-M10')
  assert.equal(periodKey('yearly', oct2027Before, RESET_HOUR_JST, 10), '2026-M10')
  assert.equal(periodKey('yearly', oct2027After, RESET_HOUR_JST, 10), '2027-M10')
  assert.equal(
    periodStart('yearly', feb2027, RESET_HOUR_JST, 10),
    Date.UTC(2026, 8, 30, 20, 0, 0)
  )
  assert.equal(
    isObservedFresh('yearly', { at: nov2026, period: '2026-M10', source: 'questlist', resetMonth: 10 }, feb2027),
    true
  )
  assert.equal(
    isObservedFresh('yearly', { at: nov2026, period: '2026-M10', source: 'questlist', resetMonth: 10 }, oct2027After),
    false
  )
})

test('periodRange and range helpers cover half-open periodic and infinite permanent ranges', () => {
  const daily = periodRange('daily', JST)
  assert.equal(daily.start, Date.UTC(2026, 4, 14, 20, 0, 0))
  assert.equal(daily.end, Date.UTC(2026, 4, 15, 20, 0, 0))
  assert.equal(isTimeInRange(daily.start, daily), true)
  assert.equal(isTimeInRange(JST, daily), true)
  assert.equal(isTimeInRange(daily.end, daily), false)
  assert.equal(isTimeInRange(null, daily), false)

  const permanent = periodRange('single', JST)
  assert.equal(permanent.start, Number.NEGATIVE_INFINITY)
  assert.equal(permanent.end, Number.POSITIVE_INFINITY)
  assert.equal(isTimeInRange(JST, permanent), true)
  assert.equal(isTimeInRange(null, permanent), false)
  assert.equal(rangeContains(permanent, permanent), true)
  assert.equal(rangeContains(daily, permanent), false)
  assert.equal(rangeContains(daily, { start: daily.start, end: JST }), true)
  assert.equal(rangeContains(daily, { start: daily.start - 1, end: JST }), false)
  assert.equal(rangeContains(daily, { start: daily.end, end: daily.end }), false)
})
