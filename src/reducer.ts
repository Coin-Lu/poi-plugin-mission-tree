import type { QuestListEntry, QuestSnapshot } from './types.ts'
import { yearlyResetMonth } from './core/period.ts'

export const QUESTLIST_ACTION = '@@Response/kcsapi/api_get_member/questlist'
export const QUEST_START_ACTION = '@@Response/kcsapi/api_req_quest/start'
export const QUEST_STOP_ACTION = '@@Response/kcsapi/api_req_quest/stop'
export const QUEST_CLEAR_ACTION = '@@Response/kcsapi/api_req_quest/clearitemget'

export interface PluginState {
  /**
   * Last snapshot that covered the whole all-quests tab. Partial responses
   * never become the state, so every snapshot is an authoritative list.
   */
  snapshot: QuestSnapshot | null
  /**
   * Pages of the current all-quests generation received so far. They are
   * promoted to `snapshot` only once they cover the whole list.
   */
  pending: QuestSnapshot | null
  /**
   * Rewards claimed via `clearitemget` before any all-quests snapshot arrived
   * in this session. Merged into the active/cached snapshot so claims made on
   * sub-tabs are never lost, and dropped once a new complete list arrives.
   */
  clearedAt?: Record<string, number>
}

export const initialState: PluginState = {
  snapshot: null,
  pending: null,
}

/** Apply a mutation to both the authoritative and the partially received list. */
function mapLists(
  state: PluginState,
  update: (snapshot: QuestSnapshot) => QuestSnapshot | null
): PluginState {
  const snapshot = state.snapshot ? update(state.snapshot) : null
  const pending = state.pending ? update(state.pending) : null
  if (snapshot === state.snapshot && pending === state.pending) return state
  return {
    ...state,
    snapshot: snapshot === null ? state.snapshot : snapshot,
    pending: pending === state.pending ? state.pending : pending,
  }
}

interface QuestListAction {
  type: string
  body?: {
    api_list?: unknown[]
    api_exec_count?: number
    api_count?: number
    api_disp_page?: number
    api_quest_id?: number | string
  }
  postBody?: {
    api_tab_id?: number | string
    api_disp_page?: number | string
    api_quest_id?: number | string
  }
  at?: number
}

function asEntry(raw: unknown, now: number): { id: string; entry: QuestListEntry } | null {
  if (!raw || typeof raw !== 'object') return null
  const quest = raw as Record<string, unknown>
  const id = String(quest.api_no ?? '').trim()
  const state = Number(quest.api_state)
  if (!id || (state !== 1 && state !== 2 && state !== 3)) return null
  const entry: QuestListEntry = {
    state: state as 1 | 2 | 3,
    progress: Math.max(0, Math.min(2, Number(quest.api_progress_flag) || 0)),
    updatedAt: now,
  }
  if (quest.api_title) entry.title = String(quest.api_title)
  if (quest.api_detail) entry.detail = String(quest.api_detail)
  if (quest.api_category !== undefined) entry.category = Number(quest.api_category)
  if (quest.api_type !== undefined) entry.type = Number(quest.api_type)
  const resetMonth = yearlyResetMonth(quest.api_label_type)
  if (resetMonth) entry.resetMonth = resetMonth
  return { id, entry }
}

function questIdOf(action: QuestListAction): string {
  return String(action.postBody?.api_quest_id ?? action.body?.api_quest_id ?? '').trim()
}

export function reducer(state: PluginState = initialState, action: QuestListAction): PluginState {
  if (!action) return state
  if (action.type === QUEST_START_ACTION) {
    const id = questIdOf(action)
    if (!id) return state
    const now = action.at ?? Date.now()
    return mapLists(state, (snapshot) => {
      const existing = snapshot.quests[id]
      if (!existing) return snapshot
      return {
        ...snapshot,
        quests: {
          ...snapshot.quests,
          [id]: { ...existing, state: 2, progress: existing.progress ?? 0, updatedAt: now },
        },
      }
    })
  }
  if (action.type === QUEST_STOP_ACTION) {
    const id = questIdOf(action)
    if (!id) return state
    const now = action.at ?? Date.now()
    return mapLists(state, (snapshot) => {
      const existing = snapshot.quests[id]
      if (!existing) return snapshot
      return {
        ...snapshot,
        quests: {
          ...snapshot.quests,
          [id]: { ...existing, state: 1, progress: 0, updatedAt: now },
        },
      }
    })
  }
  if (action.type === QUEST_CLEAR_ACTION) {
    const id = questIdOf(action)
    if (!id) return state
    // Claiming the reward via `clearitemget` is the authoritative completion
    // signal. Record the claim even if the quest was not present in the last
    // all-quests snapshot (e.g. accepted and claimed from a sub-tab, or before
    // the first all-quests response arrived in this session).
    const claimedAt = action.at ?? Date.now()
    const applyClaim = (snapshot: QuestSnapshot): QuestSnapshot => {
      const quests = snapshot.quests[id] ? { ...snapshot.quests } : snapshot.quests
      if (snapshot.quests[id]) delete quests[id]
      return {
        ...snapshot,
        quests,
        responseIds: snapshot.responseIds.includes(id)
          ? snapshot.responseIds.filter((responseId) => responseId !== id)
          : snapshot.responseIds,
        clearedAt: { ...(snapshot.clearedAt || {}), [id]: claimedAt },
      }
    }
    const next = mapLists(state, applyClaim)
    if (next.snapshot) return next
    return {
      ...next,
      clearedAt: { ...(state.clearedAt || {}), [id]: claimedAt },
    }
  }
  if (action.type !== QUESTLIST_ACTION) return state
  const body = action.body
  if (!body || !Array.isArray(body.api_list)) return state
  const now = action.at ?? Date.now()
  const tabId =
    action.postBody?.api_tab_id === undefined ? null : Number(action.postBody.api_tab_id)
  // api_tab_id selects a frequency/category tab (0 = all quests, 1 = daily, …).
  // Only the all-quests tab describes the whole list, so any other tab must
  // never become the snapshot state.
  if (tabId !== 0) return state
  const page = Math.max(
    1,
    Number(action.postBody?.api_disp_page ?? body.api_disp_page ?? 1) || 1
  )
  const total = body.api_count === undefined ? null : Number(body.api_count)
  // The game normally sends the whole tab in one response and pages it on its
  // own; api_count lets us verify that. Should a response ever be shorter than
  // the tab total, page 1 starts a new generation and later pages of the same
  // generation are merged into it instead of being published on their own.
  const previous = state.pending
  const continuesGeneration =
    page > 1 &&
    previous?.tabId === 0 &&
    (total === null ? previous.total === null : previous.total === total)
  const base = continuesGeneration ? previous : null
  const quests: Record<string, QuestListEntry> = base ? { ...base.quests } : {}
  const responseIds: string[] = base ? [...base.responseIds] : []
  // `updatedAt` marks when an entry entered its current state, not when it was
  // last listed: a daily quest finished yesterday stays finished yesterday (and
  // therefore expires) even while the game keeps offering it as an unclaimed
  // reward.
  const known: Record<string, QuestListEntry> = {
    ...(state.snapshot?.quests || {}),
    ...(base?.quests || {}),
  }
  for (const raw of body.api_list) {
    const parsed = asEntry(raw, now)
    if (!parsed) continue
    const earlier = known[parsed.id]
    quests[parsed.id] =
      earlier && earlier.state === parsed.entry.state
        ? { ...parsed.entry, updatedAt: earlier.updatedAt }
        : parsed.entry
    if (!responseIds.includes(parsed.id)) responseIds.push(parsed.id)
  }
  const candidate: QuestSnapshot = {
    tabId: 0,
    at: now,
    quests,
    responseIds,
    execCount: body.api_exec_count === undefined ? null : Number(body.api_exec_count),
    total,
    listComplete: total !== null && responseIds.length >= total,
  }
  if (candidate.listComplete) return { snapshot: candidate, pending: null }
  if (total !== null) {
    // The response does not cover the tab (unexpected, or a paged response):
    // keep it aside and leave the previous complete snapshot authoritative.
    return { snapshot: state.snapshot, pending: candidate }
  }
  // Without api_count the response cannot be verified. Lists are normally sent
  // whole, so accept it as the current state but keep absence inference off.
  return { snapshot: candidate, pending: null }
}

export default reducer
