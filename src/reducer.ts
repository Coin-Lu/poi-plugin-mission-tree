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
    const responseIds = state.snapshot.responseIds.filter((responseId) => responseId !== id)
    return {
      snapshot: {
        ...state.snapshot,
        quests,
        responseIds,
        // The list no longer matches the server count, so absence of other
        // quests is not authoritative until the next full response arrives.
        listComplete:
          state.snapshot.listComplete &&
          state.snapshot.total !== null &&
          responseIds.length >= state.snapshot.total,
      },
    }
  }
  if (action.type !== QUESTLIST_ACTION) return state
  const body = action.body
  if (!body || !Array.isArray(body.api_list)) return state
  const now = action.at ?? Date.now()
  const tabId =
    action.postBody?.api_tab_id === undefined ? null : Number(action.postBody.api_tab_id)
  const page = Math.max(
    1,
    Number(action.postBody?.api_disp_page ?? body.api_disp_page ?? 1) || 1
  )
  const total = body.api_count === undefined ? null : Number(body.api_count)
  const previous = state.snapshot
  // Tab 0 is the game's "all quests" tab, so its responses describe the whole
  // list. The list is paged (api_count is the tab total), therefore page 1
  // starts a new generation and later pages of the same generation are merged
  // into it instead of replacing it. Other tabs only cover one
  // frequency/category and are merged into whatever we already know.
  const tabZero = tabId === 0
  const continuesGeneration =
    tabZero &&
    page > 1 &&
    previous?.tabId === 0 &&
    (total === null ? previous.total === null : previous.total === total)
  const replace = tabZero && !continuesGeneration
  const quests: Record<string, QuestListEntry> = replace ? {} : { ...(previous?.quests || {}) }
  const responseIds: string[] = replace
    ? []
    : tabZero
      ? [...new Set(previous?.responseIds || [])]
      : []
  for (const raw of body.api_list) {
    const parsed = asEntry(raw, now)
    if (!parsed) continue
    quests[parsed.id] = parsed.entry
    if (!responseIds.includes(parsed.id)) responseIds.push(parsed.id)
  }
  const snapshot: QuestSnapshot = {
    tabId: Number.isFinite(tabId as number) ? (tabId as number) : null,
    at: now,
    quests,
    responseIds,
    execCount: body.api_exec_count === undefined ? null : Number(body.api_exec_count),
    total,
    // Only the all-quests tab can prove that a quest is not being offered.
    listComplete: tabZero && total !== null && responseIds.length >= total,
  }
  return { snapshot }
}

export default reducer
