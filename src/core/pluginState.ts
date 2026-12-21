import type { PoiActiveQuest, QuestSnapshot } from '../types.ts'

export interface PoiRootState {
  ext?: Record<string, unknown>
  info?: {
    basic?: unknown
    quests?: {
      activeQuests?: Record<string, PoiActiveQuest>
      records?: unknown
      activeNum?: number | string
      activeCapacity?: number | string
    }
  }
}

/** POI stores each plugin reducer under this key; see extensionSelectorFactory. */
const WRAPPED_KEY = '_'

/**
 * POI's reducer-factory wraps every plugin reducer with
 * `combineReducers({ _: reducer })`, so the plugin's own state lives at
 * `state.ext[packageName]._`, not `state.ext[packageName]`.
 *
 * Reading the outer object directly silently drops the questlist snapshot
 * (including every api_state=1 entry), which made the unlocked count always 0.
 * Accept the flat shape as well so reducer-only previews/tests keep working.
 */
function pluginStateObject(extensionState: unknown): Record<string, unknown> | null {
  if (!extensionState || typeof extensionState !== 'object') return null
  const outer = extensionState as Record<string, unknown>
  const wrapped = outer[WRAPPED_KEY]
  return wrapped && typeof wrapped === 'object' ? (wrapped as Record<string, unknown>) : outer
}

export function selectPluginSnapshot(extensionState: unknown): QuestSnapshot | null {
  const inner = pluginStateObject(extensionState)
  const snapshot = inner?.snapshot
  return snapshot && typeof snapshot === 'object' ? (snapshot as QuestSnapshot) : null
}

export function selectPendingClaims(
  extensionState: unknown
): Record<string, number> | undefined {
  const clearedAt = pluginStateObject(extensionState)?.clearedAt
  return clearedAt && typeof clearedAt === 'object'
    ? (clearedAt as Record<string, number>)
    : undefined
}

export interface PendingListProgress {
  /** Quests received so far for the all-quests tab generation. */
  received: number
  /** Quest count the tab reported; the list is complete at this many. */
  total: number
}

/**
 * Progress of the all-quests tab pages that have not covered the whole list
 * yet. Such pages are held back instead of becoming the snapshot, so the UI
 * can tell the user that paging through the tab is what unlocks an update.
 */
export function selectPendingListProgress(
  extensionState: unknown
): PendingListProgress | null {
  const pending = pluginStateObject(extensionState)?.pending
  if (!pending || typeof pending !== 'object') return null
  const value = pending as Record<string, unknown>
  const received = Array.isArray(value.responseIds) ? value.responseIds.length : 0
  const total = typeof value.total === 'number' ? value.total : null
  if (received === 0 || total === null || received >= total) return null
  return { received, total }
}

/**
 * Admiral level from POI's basic info (api_get_member/basic and api_port/port).
 * The plugin only uses it to pick a default for the aggressive inference switch.
 */
export function selectAdmiralLevel(basicState: unknown): number | null {
  if (!basicState || typeof basicState !== 'object') return null
  const value = Number((basicState as Record<string, unknown>).api_level)
  if (!Number.isFinite(value) || value <= 0) return null
  return Math.floor(value)
}

export function selectActiveQuests(
  state: PoiRootState | undefined
): Record<string, PoiActiveQuest> | undefined {
  const active = state?.info?.quests?.activeQuests
  return active && typeof active === 'object' ? active : undefined
}

export function selectQuestRecords(state: PoiRootState | undefined): unknown {
  return state?.info?.quests?.records
}

export function selectActiveQuestCount(state: PoiRootState | undefined): number | null {
  const value = Number(state?.info?.quests?.activeNum)
  return Number.isFinite(value) && value >= 0 ? value : null
}

export function selectActiveQuestCapacity(state: PoiRootState | undefined): number {
  return Number(state?.info?.quests?.activeCapacity) || 5
}
