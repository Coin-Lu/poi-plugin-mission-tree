import type { Frequency, ObservedCompletion } from '../types.ts'

export const JST_OFFSET_MINUTES = 9 * 60
export const RESET_HOUR_JST = 5

const DAY_MS = 24 * 60 * 60 * 1000

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function validResetMonth(month: unknown): number | undefined {
  return typeof month === 'number' && Number.isInteger(month) && month >= 1 && month <= 12
    ? month
    : undefined
}

/**
 * Extract the yearly quest reset month (1-12) from `api_label_type`
 * (101-112 = January-December). Returns undefined for other label types.
 */
export function yearlyResetMonth(labelType: unknown): number | undefined {
  const value = Number(labelType)
  if (!Number.isInteger(value) || value < 101 || value > 112) return undefined
  return value - 100
}

/**
 * Kancolle resets daily at 05:00 JST. Shift the timestamp so that the reset
 * boundary becomes 00:00 UTC, then use UTC fields for stable date arithmetic.
 */
function shiftedDate(at: number, resetHour = RESET_HOUR_JST): Date {
  return new Date(at + JST_OFFSET_MINUTES * 60 * 1000 - resetHour * 60 * 60 * 1000)
}

export function periodKey(
  frequency: Frequency,
  at: number = Date.now(),
  resetHour = RESET_HOUR_JST,
  resetMonth?: number
): string {
  if (frequency === 'single' || frequency === 'other') return 'permanent'
  const date = shiftedDate(at, resetHour)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + 1
  const day = date.getUTCDate()
  if (frequency === 'daily') return `${year}-${pad(month)}-${pad(day)}`
  if (frequency === 'weekly') {
    // Monday 00:00 in the shifted calendar.
    const weekDay = (date.getUTCDay() + 6) % 7
    const monday = new Date(date.getTime() - weekDay * DAY_MS)
    return `${monday.getUTCFullYear()}-${pad(monday.getUTCMonth() + 1)}-${pad(monday.getUTCDate())}`
  }
  if (frequency === 'monthly') return `${year}-${pad(month)}`
  if (frequency === 'quarterly') return `${year}-Q${Math.floor((month - 1) / 3) + 1}`
  if (frequency === 'yearly') {
    const targetMonth = validResetMonth(resetMonth)
    if (!targetMonth || targetMonth === 1) return `${year}`
    const periodYear = month >= targetMonth ? year : year - 1
    return `${periodYear}-M${pad(targetMonth)}`
  }
  return 'permanent'
}

/** Periodic quests reset on a schedule; single/other quests do not. */
export function isPeriodicFrequency(frequency: Frequency): boolean {
  return frequency !== 'single' && frequency !== 'other'
}

/**
 * Start of the period that contains `at`, in the shifted calendar used by
 * periodKey. Single/other quests have no reset boundary, so they return
 * -Infinity: no period can be proven to contain a moment in the past.
 */
export function periodStart(
  frequency: Frequency,
  at: number = Date.now(),
  resetHour = RESET_HOUR_JST,
  resetMonth?: number
): number {
  if (!isPeriodicFrequency(frequency)) return Number.NEGATIVE_INFINITY
  const shift = JST_OFFSET_MINUTES * 60 * 1000 - resetHour * 60 * 60 * 1000
  const date = shiftedDate(at, resetHour)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  let start: number
  if (frequency === 'daily') {
    start = Date.UTC(year, month, date.getUTCDate())
  } else if (frequency === 'weekly') {
    // Monday, matching the week key of periodKey.
    const weekDay = (date.getUTCDay() + 6) % 7
    start = Date.UTC(year, month, date.getUTCDate() - weekDay)
  } else if (frequency === 'monthly') {
    start = Date.UTC(year, month, 1)
  } else if (frequency === 'quarterly') {
    start = Date.UTC(year, Math.floor(month / 3) * 3, 1)
  } else {
    const targetMonth = validResetMonth(resetMonth) ?? 1
    const periodYear = month + 1 >= targetMonth ? year : year - 1
    start = Date.UTC(periodYear, targetMonth - 1, 1)
  }
  return start - shift
}

export function isObservedFresh(
  frequency: Frequency,
  observed: ObservedCompletion | undefined,
  now: number = Date.now(),
  resetMonth?: number
): boolean {
  if (!observed) return false
  if (frequency === 'single' || frequency === 'other') return true
  const month = validResetMonth(resetMonth) ?? validResetMonth(observed.resetMonth)
  return observed.period === periodKey(frequency, now, RESET_HOUR_JST, month)
}

export function periodLabel(frequency: Frequency): string {
  switch (frequency) {
    case 'daily':
      return '日常'
    case 'weekly':
      return '周常'
    case 'monthly':
      return '月常'
    case 'quarterly':
      return '季常'
    case 'yearly':
      return '年常'
    case 'single':
      return '单次'
    default:
      return '其他'
  }
}

export function resetDescription(frequency: Frequency): string {
  if (frequency === 'single' || frequency === 'other') return '永久有效'
  return '日本时间 05:00 重置'
}
