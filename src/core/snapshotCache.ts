import type { QuestListEntry, QuestSnapshot } from '../types.ts'
import { readStorage, removeStorage, writeStorage } from './storage.ts'

export const SNAPSHOT_CACHE_KEY = 'poi-plugin-mission-tree:snapshot:v1'
export const SNAPSHOT_CACHE_VERSION = 1

export interface CachedSnapshot {
  snapshot: QuestSnapshot
  savedAt: number
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * Rebuild a snapshot from untrusted browser storage. Invalid quests are
 * dropped rather than failing the whole cache, so a damaged entry can never
 * crash the plugin on startup.
 */
export function sanitizeSnapshot(raw: unknown): QuestSnapshot | null {
  if (!isObject(raw)) return null
  const quests: Record<string, QuestListEntry> = {}
  if (isObject(raw.quests)) {
    for (const [rawId, rawEntry] of Object.entries(raw.quests)) {
      if (!isObject(rawEntry)) continue
      const id = rawId.trim()
      const state = Number(rawEntry.state)
      const progress = Number(rawEntry.progress)
      const updatedAt = finiteNumber(rawEntry.updatedAt)
      if (!id || (state !== 1 && state !== 2 && state !== 3) || updatedAt === null) continue
      const entry: QuestListEntry = {
        state: state as 1 | 2 | 3,
        progress: Number.isFinite(progress) ? Math.max(0, Math.min(2, progress)) : 0,
        updatedAt,
      }
      if (typeof rawEntry.title === 'string') entry.title = rawEntry.title
      if (typeof rawEntry.detail === 'string') entry.detail = rawEntry.detail
      if (typeof rawEntry.category === 'number') entry.category = rawEntry.category
      if (typeof rawEntry.type === 'number') entry.type = rawEntry.type
      if (
        typeof rawEntry.resetMonth === 'number' &&
        Number.isInteger(rawEntry.resetMonth) &&
        rawEntry.resetMonth >= 1 &&
        rawEntry.resetMonth <= 12
      ) {
        entry.resetMonth = rawEntry.resetMonth
      }
      quests[id] = entry
    }
  }
  if (!Object.keys(quests).length) return null
  const responseIds = Array.isArray(raw.responseIds)
    ? raw.responseIds.filter((id): id is string => typeof id === 'string')
    : []
  // Claims made after this list was generated must survive the cache round
  // trip, otherwise a reload would let them feed successor inference again
  // before the next complete list arrives.
  const clearedAt: Record<string, number> = {}
  if (isObject(raw.clearedAt)) {
    for (const [rawId, rawAt] of Object.entries(raw.clearedAt)) {
      const id = rawId.trim()
      const at = finiteNumber(rawAt)
      if (id && at !== null) clearedAt[id] = at
    }
  }
  return {
    tabId: finiteNumber(raw.tabId),
    at: finiteNumber(raw.at),
    quests,
    responseIds,
    execCount: finiteNumber(raw.execCount),
    total: finiteNumber(raw.total),
    // Older caches have no flag; absence must be proven before it is trusted.
    listComplete: raw.listComplete === true,
    ...(Object.keys(clearedAt).length ? { clearedAt } : {}),
  }
}

/** Load the last live snapshot, ignoring corrupt or future entries. */
export function loadCachedSnapshot(now: number = Date.now()): CachedSnapshot | null {
  const raw = readStorage(SNAPSHOT_CACHE_KEY)
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as unknown
    if (!isObject(value) || value.version !== SNAPSHOT_CACHE_VERSION) return null
    const savedAt = finiteNumber(value.savedAt)
    if (savedAt === null || savedAt > now + 5 * 60 * 1000) return null
    const snapshot = sanitizeSnapshot(value.snapshot)
    // Only a snapshot that covered the whole list is worth restoring: every
    // inference in the plugin assumes the snapshot is authoritative.
    if (!snapshot || !snapshot.listComplete) return null
    return { snapshot, savedAt }
  } catch {
    return null
  }
}

/** Persist the latest live snapshot. Never throws if storage is unavailable. */
export function saveCachedSnapshot(snapshot: QuestSnapshot, now: number = Date.now()): boolean {
  const sanitized = sanitizeSnapshot(snapshot)
  if (!sanitized || !sanitized.listComplete) return false
  return writeStorage(
    SNAPSHOT_CACHE_KEY,
    JSON.stringify({ version: SNAPSHOT_CACHE_VERSION, savedAt: now, snapshot: sanitized })
  )
}

export function clearCachedSnapshot(): void {
  removeStorage(SNAPSHOT_CACHE_KEY)
}
