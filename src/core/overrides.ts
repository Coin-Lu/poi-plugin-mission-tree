import type {
  ManualStatusMark,
  ObservedLog,
  QuestDataset,
  QuestSnapshot,
  QuestStatus,
  StatusOverrides,
} from '../types.ts'
import { RESET_HOUR_JST, isTimeInRange, periodRange, validResetMonth } from './period.ts'
import { isAllowedManualStatus } from './status.ts'
import { readStorage, writeStorage } from './storage.ts'

export const STORAGE_KEYS = {
  overrides: 'poi-plugin-mission-tree:overrides:v1',
  observed: 'poi-plugin-mission-tree:observed:v1',
} as const

/** Keys used before the package rename; read once for migration. */
export const LEGACY_STORAGE_KEYS = {
  overrides: 'poi-plugin-quest-graph:overrides:v1',
  observed: 'poi-plugin-quest-graph:observed:v1',
} as const

/** Markers stop a migrated key from being overwritten by stale legacy data. */
export const MIGRATION_KEYS = {
  overrides: 'poi-plugin-mission-tree:migrated-overrides-from-quest-graph:v1',
  observed: 'poi-plugin-mission-tree:migrated-observed-from-quest-graph:v1',
} as const

export function emptyOverrides(): StatusOverrides {
  return { statuses: {} }
}

/**
 * Only manual status is persisted now. Older builds also stored edge/text
 * corrections and plain status strings in the same key; corrections are
 * ignored and plain strings are stamped with the load time, so a legacy mark
 * still covers the period it is loaded in and expires afterwards.
 */
export function sanitizeOverrides(raw: unknown, now: number = Date.now()): StatusOverrides {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const statuses: Record<string, ManualStatusMark> = {}
  const readMark = (input: unknown): ManualStatusMark | null => {
    if (typeof input === 'string') {
      return isAllowedManualStatus(input) ? { status: input, at: now } : null
    }
    if (!input || typeof input !== 'object') return null
    const item = input as Record<string, unknown>
    if (!isAllowedManualStatus(item.status)) return null
    const at = typeof item.at === 'number' && Number.isFinite(item.at) ? item.at : now
    return { status: item.status, at }
  }
  if (value.statuses && typeof value.statuses === 'object') {
    for (const [id, input] of Object.entries(value.statuses as Record<string, unknown>)) {
      const mark = readMark(input)
      if (mark) statuses[String(id)] = mark
    }
  }
  return { statuses }
}

/** Plain status map for components that only render the manual label. */
export function manualStatusMap(overrides: StatusOverrides): Record<string, QuestStatus> {
  const result: Record<string, QuestStatus> = {}
  for (const [id, mark] of Object.entries(overrides.statuses)) result[id] = mark.status
  return result
}

function parseOverrides(raw: string | null, now: number): StatusOverrides | null {
  if (!raw) return null
  try {
    return sanitizeOverrides(JSON.parse(raw), now)
  } catch {
    return null
  }
}

/**
 * Loads the current key. On the first run after the package rename, the
 * quest-graph key is imported once and becomes the source of truth. A marker
 * prevents that older snapshot from being re-imported on later runs.
 */
export function loadOverrides(now: number = Date.now()): StatusOverrides {
  if (readStorage(MIGRATION_KEYS.overrides) === '1') {
    return parseOverrides(readStorage(STORAGE_KEYS.overrides), now) ?? emptyOverrides()
  }

  const migrated = parseOverrides(readStorage(LEGACY_STORAGE_KEYS.overrides), now)
  if (migrated) {
    saveOverrides(migrated)
    writeStorage(MIGRATION_KEYS.overrides, '1')
    return migrated
  }

  const current =
    parseOverrides(readStorage(STORAGE_KEYS.overrides), now) ?? emptyOverrides()
  writeStorage(MIGRATION_KEYS.overrides, '1')
  return current
}

export function saveOverrides(overrides: StatusOverrides): boolean {
  return writeStorage(
    STORAGE_KEYS.overrides,
    JSON.stringify({ version: 3, statuses: overrides.statuses })
  )
}

function parseObserved(raw: string): ObservedLog | null {
  try {
    const value = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const result: ObservedLog = {}
    for (const [id, record] of Object.entries(value as Record<string, unknown>)) {
      if (!record || typeof record !== 'object') continue
      const item = record as Record<string, unknown>
      if (typeof item.at !== 'number' || typeof item.period !== 'string') continue
      const resetMonth =
        typeof item.resetMonth === 'number' &&
        Number.isInteger(item.resetMonth) &&
        item.resetMonth >= 1 &&
        item.resetMonth <= 12
          ? item.resetMonth
          : undefined
      result[id] = {
        at: item.at,
        period: item.period,
        source:
          item.source === 'claimed' ||
          item.source === 'disappeared' ||
          item.source === 'manual' ||
          item.source === 'questlist' ||
          item.source === 'inferred'
            ? item.source
            : 'questlist',
        ...(resetMonth ? { resetMonth } : {}),
      }
    }
    return result
  } catch {
    return null
  }
}

export function loadObserved(): ObservedLog {
  if (readStorage(MIGRATION_KEYS.observed) === '1') {
    return parseObserved(readStorage(STORAGE_KEYS.observed) ?? '') ?? {}
  }

  const legacyRaw = readStorage(LEGACY_STORAGE_KEYS.observed)
  const migrated = legacyRaw ? parseObserved(legacyRaw) : null
  if (migrated) {
    saveObserved(migrated)
    writeStorage(MIGRATION_KEYS.observed, '1')
    return migrated
  }

  const current = parseObserved(readStorage(STORAGE_KEYS.observed) ?? '') ?? {}
  writeStorage(MIGRATION_KEYS.observed, '1')
  return current
}

export function saveObserved(observed: ObservedLog): boolean {
  return writeStorage(STORAGE_KEYS.observed, JSON.stringify(observed))
}

export function setManualStatus(
  overrides: StatusOverrides,
  id: string,
  status: QuestStatus | null,
  at: number = Date.now()
): StatusOverrides {
  if (status !== null && !isAllowedManualStatus(status)) return overrides
  const statuses = { ...overrides.statuses }
  if (status) statuses[id] = { status, at }
  else delete statuses[id]
  return { statuses }
}

export function restoreQuest(overrides: StatusOverrides, id: string): StatusOverrides {
  const statuses = { ...overrides.statuses }
  delete statuses[id]
  return { statuses }
}

/**
 * Drop manual overrides for quests that appear as unlocked/active in the
 * latest valid task list (`B - B'''`), so server state always resets stale
 * manual marks.
 */
export function resetOverridesForActiveQuests(
  overrides: StatusOverrides,
  snapshot: QuestSnapshot | null | undefined,
  dataset: QuestDataset,
  now: number = Date.now()
): StatusOverrides {
  if (!snapshot) return overrides
  const existingIds = Object.keys(overrides.statuses)
  if (!existingIds.length) return overrides
  let nextStatuses: Record<string, ManualStatusMark> | null = null
  for (const id of existingIds) {
    const entry = snapshot.quests[id]
    if (!entry || snapshot.clearedAt?.[id] !== undefined) continue
    const node = dataset.nodes.get(id)
    const at = entry.updatedAt || snapshot.at || now
    const resetMonth = validResetMonth(entry.resetMonth) ?? validResetMonth(node?.resetMonth)
    const currentRange = node
      ? periodRange(node.frequency, now, RESET_HOUR_JST, resetMonth)
      : { start: Number.NEGATIVE_INFINITY, end: Number.POSITIVE_INFINITY }
    if (!isTimeInRange(at, currentRange)) continue
    if (!nextStatuses) nextStatuses = { ...overrides.statuses }
    delete nextStatuses[id]
  }
  return nextStatuses ? { statuses: nextStatuses } : overrides
}
