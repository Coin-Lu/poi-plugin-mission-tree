import type { QuestListEntry, QuestSnapshot } from './types.ts'

export const QUESTLIST_ACTION = '@@Response/kcsapi/api_get_member/questlist'
export const QUEST_START_ACTION = '@@Response/kcsapi/api_req_quest/start'
export const QUEST_STOP_ACTION = '@@Response/kcsapi/api_req_quest/stop'
export const QUEST_CLEAR_ACTION = '@@Response/kcsapi/api_req_quest/clearitemget'

export interface PluginState {
  snapshot: QuestSnapshot | null
}

export const initialState: PluginState = {
  snapshot: null,
}

interface QuestListAction {
  type: string
  body?: {
    api_list?: unknown[]
    api_exec_count?: number
    api_count?: number
    api_quest_id?: number | string
  }
  postBody?: {
    api_tab_id?: number | string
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
  return { id, entry }
}

function questIdOf(action: QuestListAction): string {
  return String(action.postBody?.api_quest_id ?? action.body?.api_quest_id ?? '').trim()
}

export function reducer(state: PluginState = initialState, action: QuestListAction): PluginState {
  if (!action) return state
  if (action.type === QUEST_START_ACTION) {
    const id = questIdOf(action)
    if (!id || !state.snapshot) return state
    const existing = state.snapshot.quests[id]
    const now = action.at ?? Date.now()
    return {
      snapshot: {
        ...state.snapshot,
        quests: {
          ...state.snapshot.quests,
          [id]: {
            ...(existing || {}),
            state: 2,
            progress: existing?.progress ?? 0,
            updatedAt: now,
          },
        },
      },
    }
  }
  if (action.type === QUEST_STOP_ACTION) {
    const id = questIdOf(action)
    if (!id || !state.snapshot || !state.snapshot.quests[id]) return state
    const now = action.at ?? Date.now()
    return {
      snapshot: {
        ...state.snapshot,
        quests: {
          ...state.snapshot.quests,
          [id]: {
            ...state.snapshot.quests[id],
            state: 1,
            progress: 0,
            updatedAt: now,
          },
        },
      },
    }
  }
  if (action.type === QUEST_CLEAR_ACTION) {
    const id = questIdOf(action)
    if (!id || !state.snapshot || !state.snapshot.quests[id]) return state
    // Claiming the reward removes the quest from POI's activeQuests, but the
    // plugin snapshot would otherwise keep it as state 3 until the next full
    // questlist response. Drop it immediately so the list/status update now.
    const quests = { ...state.snapshot.quests }
    delete quests[id]
    return {
      snapshot: {
        ...state.snapshot,
        quests,
        responseIds: state.snapshot.responseIds.filter((responseId) => responseId !== id),
      },
    }
  }
  if (action.type !== QUESTLIST_ACTION) return state
  const body = action.body
  if (!body || !Array.isArray(body.api_list)) return state
  const now = action.at ?? Date.now()
  const tabId =
    action.postBody?.api_tab_id === undefined ? null : Number(action.postBody.api_tab_id)
  // Tab 0 is the game's "all quests" tab, so its response is authoritative:
  // replacing the snapshot removes quests that disappeared after completion.
  // Other tabs are merged because they only cover one frequency/category.
  const quests: Record<string, QuestListEntry> = tabId === 0 ? {} : { ...(state.snapshot?.quests || {}) }
  const responseIds: string[] = []
  for (const raw of body.api_list) {
    const parsed = asEntry(raw, now)
    if (!parsed) continue
    quests[parsed.id] = parsed.entry
    responseIds.push(parsed.id)
  }
  const snapshot: QuestSnapshot = {
    tabId: Number.isFinite(tabId as number) ? (tabId as number) : null,
    at: now,
    quests,
    responseIds,
    execCount: body.api_exec_count === undefined ? null : Number(body.api_exec_count),
    total: body.api_count === undefined ? null : Number(body.api_count),
  }
  return { snapshot }
}

export default reducer
