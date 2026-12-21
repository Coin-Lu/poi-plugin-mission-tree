import test from 'node:test'
import assert from 'node:assert/strict'
import reducer, {
  initialState,
  QUESTLIST_ACTION,
  QUEST_CLEAR_ACTION,
  QUEST_START_ACTION,
  QUEST_STOP_ACTION,
} from '../src/reducer.ts'
import type { PluginState } from '../src/reducer.ts'

function pageAction(list: unknown[], page: number, total: number, at: number, tabId = 0) {
  return {
    type: QUESTLIST_ACTION,
    body: { api_list: list, api_exec_count: 1, api_count: total, api_disp_page: page },
    postBody: { api_tab_id: tabId, api_disp_page: page },
    at,
  }
}

function action(list: unknown[], tabId = 0, at = 1000, total = list.length) {
  return {
    type: QUESTLIST_ACTION,
    body: { api_list: list, api_exec_count: 3, api_count: total },
    postBody: { api_tab_id: tabId },
    at,
  }
}

test('unknown action and malformed body keep the same state reference', () => {
  assert.equal(reducer(undefined, { type: '@@INIT' }), initialState)
  const state: PluginState = { snapshot: null, pending: null }
  assert.equal(reducer(state, { type: QUESTLIST_ACTION }), state)
  assert.equal(reducer(state, { type: QUESTLIST_ACTION, body: {} }), state)
})

test('questlist response normalizes ids, state, progress and metadata', () => {
  const next = reducer(
    undefined,
    action(
      [
        { api_no: 101, api_state: 2, api_progress_flag: 1, api_title: 'A', api_detail: 'D', api_category: 1, api_type: 2 },
        { api_no: '102', api_state: 3, api_progress_flag: 9 },
        { api_no: '103', api_state: 1 },
        { api_no: '104', api_state: 4 },
        { api_no: '', api_state: 2 },
        { api_no: '105', api_state: 'x' },
      ],
      0,
      1234,
      3
    )
  )
  assert.ok(next.snapshot)
  assert.equal(next.snapshot?.tabId, 0)
  assert.equal(next.snapshot?.at, 1234)
  assert.equal(next.snapshot?.execCount, 3)
  assert.equal(next.snapshot?.total, 3)
  assert.equal(next.snapshot?.listComplete, true)
  assert.deepEqual(Object.keys(next.snapshot?.quests || {}).sort(), ['101', '102', '103'])
  assert.deepEqual(next.snapshot?.quests['101'], {
    state: 2,
    progress: 1,
    updatedAt: 1234,
    title: 'A',
    detail: 'D',
    category: 1,
    type: 2,
  })
  assert.equal(next.snapshot?.quests['102'].progress, 2)
  assert.deepEqual(next.snapshot?.responseIds, ['101', '102', '103'])
})

test('other tabs never replace the all-quests snapshot', () => {
  const first = reducer(undefined, action([{ api_no: '1', api_state: 2 }], 0, 1000))
  const second = reducer(first, action([{ api_no: '2', api_state: 1 }], 1, 2000))
  assert.equal(second, first)
  assert.deepEqual(Object.keys(second.snapshot?.quests || {}), ['1'])
  assert.equal(second.snapshot?.tabId, 0)
  assert.deepEqual(second.snapshot?.responseIds, ['1'])
})

test('responses without a tab id are ignored', () => {
  const next = reducer(undefined, {
    type: QUESTLIST_ACTION,
    body: { api_list: [{ api_no: '1', api_state: 1 }], api_count: 1 },
    at: 5,
  })
  assert.equal(next, initialState)
  assert.equal(next.snapshot, null)
  assert.equal(next.pending, null)
})

test('an incomplete list never becomes the snapshot', () => {
  const next = reducer(undefined, pageAction([{ api_no: '1', api_state: 2 }], 1, 3, 1000))
  assert.equal(next.snapshot, null)
  assert.equal(next.pending?.responseIds.length, 1)
  assert.equal(next.pending?.listComplete, false)
  // A complete list already seen is not overwritten by a partial response.
  const complete = reducer(
    undefined,
    pageAction([{ api_no: '1', api_state: 2 }, { api_no: '2', api_state: 1 }], 1, 2, 2000)
  )
  const partial = reducer(complete, pageAction([{ api_no: '1', api_state: 2 }], 1, 4, 3000))
  assert.equal(partial.snapshot, complete.snapshot)
  assert.equal(partial.pending?.responseIds.length, 1)
})

test('accepting a quest marks it active immediately and preserves metadata', () => {
  const first = reducer(undefined, action([{ api_no: '1', api_state: 1, api_title: 'A', api_detail: 'D' }], 0, 1000))
  const started = reducer(first, {
    type: QUEST_START_ACTION,
    postBody: { api_quest_id: '1' },
    at: 2000,
  })
  assert.equal(started.snapshot?.quests['1'].state, 2)
  assert.equal(started.snapshot?.quests['1'].progress, 0)
  assert.equal(started.snapshot?.quests['1'].updatedAt, 2000)
  assert.equal(started.snapshot?.quests['1'].title, 'A')
  assert.equal(started.snapshot?.quests['1'].detail, 'D')
})

test('abandoning a quest returns it to unlocked immediately', () => {
  const first = reducer(undefined, action([{ api_no: '1', api_state: 2, api_progress_flag: 2 }], 0, 1000))
  const stopped = reducer(first, {
    type: QUEST_STOP_ACTION,
    postBody: { api_quest_id: '1' },
    at: 2000,
  })
  assert.equal(stopped.snapshot?.quests['1'].state, 1)
  assert.equal(stopped.snapshot?.quests['1'].progress, 0)
  assert.equal(stopped.snapshot?.quests['1'].updatedAt, 2000)
})

test('start/stop without a snapshot or known quest keep the state reference', () => {
  assert.equal(
    reducer(initialState, { type: QUEST_START_ACTION, postBody: { api_quest_id: '1' } }),
    initialState
  )
  const first = reducer(undefined, action([{ api_no: '1', api_state: 2 }], 0, 1000))
  assert.equal(
    reducer(first, { type: QUEST_STOP_ACTION, postBody: { api_quest_id: '9' } }),
    first
  )
})

test('claiming a reward removes the quest from the snapshot immediately', () => {
  const first = reducer(
    undefined,
    action([{ api_no: '1', api_state: 2 }, { api_no: '2', api_state: 3 }], 0, 1000)
  )
  const cleared = reducer(first, {
    type: QUEST_CLEAR_ACTION,
    postBody: { api_quest_id: '2' },
    at: 2000,
  })
  assert.deepEqual(Object.keys(cleared.snapshot?.quests || {}), ['1'])
  assert.deepEqual(cleared.snapshot?.responseIds, ['1'])
  assert.equal(cleared.snapshot?.quests['2'], undefined)
  // The claim is remembered with its own time; the list generation time stays.
  assert.deepEqual(cleared.snapshot?.clearedAt, { '2': 2000 })
  assert.equal(cleared.snapshot?.at, 1000)
})

test('a fresh complete list drops the pending claim marker', () => {
  const first = reducer(undefined, action([{ api_no: '1', api_state: 2 }, { api_no: '2', api_state: 3 }], 0, 1000))
  const cleared = reducer(first, {
    type: QUEST_CLEAR_ACTION,
    postBody: { api_quest_id: '2' },
    at: 2000,
  })
  assert.deepEqual(cleared.snapshot?.clearedAt, { '2': 2000 })
  const refreshed = reducer(cleared, action([{ api_no: '1', api_state: 2 }, { api_no: '3', api_state: 1 }], 0, 3000))
  assert.equal(refreshed.snapshot?.clearedAt, undefined)
  assert.equal(refreshed.snapshot?.at, 3000)
})

test('an incomplete response leaves the pending claim marker in place', () => {
  const first = reducer(undefined, action([{ api_no: '1', api_state: 2 }, { api_no: '2', api_state: 3 }], 0, 1000))
  const cleared = reducer(first, {
    type: QUEST_CLEAR_ACTION,
    postBody: { api_quest_id: '2' },
    at: 2000,
  })
  const partial = reducer(cleared, pageAction([{ api_no: '1', api_state: 2 }], 1, 3, 3000))
  assert.equal(partial.snapshot?.at, 1000)
  assert.deepEqual(partial.snapshot?.clearedAt, { '2': 2000 })
  assert.ok(partial.pending)
  assert.equal(partial.pending?.clearedAt, undefined)
})

test('clearing a quest not in snapshot records clearedAt, and empty id is a no-op', () => {
  const first = reducer(undefined, action([{ api_no: '1', api_state: 2 }], 0, 1000))
  const claimed = reducer(first, {
    type: QUEST_CLEAR_ACTION,
    postBody: { api_quest_id: '9' },
    at: 2000,
  })
  assert.deepEqual(claimed.snapshot?.clearedAt, { '9': 2000 })
  assert.equal(
    reducer(first, { type: QUEST_CLEAR_ACTION, postBody: { api_quest_id: '' } }),
    first
  )

  // Claims arriving before any all-quests snapshot are preserved on state.clearedAt
  // and cleared once a complete all-quests snapshot arrives.
  const preSnapshot = reducer(initialState, {
    type: QUEST_CLEAR_ACTION,
    postBody: { api_quest_id: '619' },
    at: 3000,
  })
  assert.equal(preSnapshot.snapshot, null)
  assert.deepEqual(preSnapshot.clearedAt, { '619': 3000 })
  const synced = reducer(preSnapshot, action([{ api_no: '1', api_state: 1 }], 0, 4000))
  assert.equal(synced.clearedAt, undefined)
})

test('tab 0 response replaces stale entries, other tabs merge', () => {
  const first = reducer(undefined, action([{ api_no: '1', api_state: 2 }, { api_no: '2', api_state: 2 }], 0, 1000))
  const second = reducer(first, action([{ api_no: '1', api_state: 2 }], 0, 2000))
  assert.deepEqual(Object.keys(second.snapshot?.quests || {}), ['1'])
  assert.equal(second.snapshot?.quests['2'], undefined)
})

test('a response shorter than api_count is held back until it is covered', () => {
  const first = reducer(undefined, pageAction([{ api_no: '1', api_state: 2 }], 1, 3, 1000))
  assert.equal(first.snapshot, null)
  assert.equal(first.pending?.listComplete, false)
  const second = reducer(first, pageAction([{ api_no: '2', api_state: 1 }], 2, 3, 2000))
  assert.equal(second.snapshot, null)
  assert.deepEqual(Object.keys(second.pending?.quests || {}).sort(), ['1', '2'])
  const third = reducer(second, pageAction([{ api_no: '3', api_state: 1 }], 3, 3, 3000))
  assert.equal(third.pending, null)
  assert.deepEqual([...(third.snapshot?.responseIds || [])].sort(), ['1', '2', '3'])
  assert.equal(third.snapshot?.listComplete, true)
  assert.equal(third.snapshot?.at, 3000)
})

test('a new first page replaces the pending generation', () => {
  const first = reducer(undefined, pageAction([{ api_no: '1', api_state: 2 }], 1, 3, 1000))
  const second = reducer(first, pageAction([{ api_no: '2', api_state: 1 }], 2, 3, 2000))
  const refreshed = reducer(second, pageAction([{ api_no: '1', api_state: 2 }], 1, 1, 3000))
  assert.deepEqual(Object.keys(refreshed.snapshot?.quests || {}), ['1'])
  assert.deepEqual(refreshed.snapshot?.responseIds, ['1'])
  assert.equal(refreshed.snapshot?.listComplete, true)
})

test('only the all-quests tab can be complete', () => {
  const otherTab = reducer(undefined, pageAction([{ api_no: '1', api_state: 2 }], 1, 1, 1000, 1))
  assert.equal(otherTab, initialState)
  const unknownTab = reducer(undefined, {
    type: QUESTLIST_ACTION,
    body: { api_list: [{ api_no: '1', api_state: 1 }] },
    at: 5,
  })
  assert.equal(unknownTab, initialState)
})

test('claiming a reward keeps the snapshot authoritative', () => {
  const state = reducer(
    undefined,
    pageAction([{ api_no: '1', api_state: 2 }, { api_no: '2', api_state: 3 }], 1, 2, 1000)
  )
  assert.equal(state.snapshot?.listComplete, true)
  const cleared = reducer(state, {
    type: QUEST_CLEAR_ACTION,
    postBody: { api_quest_id: '2' },
    at: 2000,
  })
  assert.equal(cleared.snapshot?.listComplete, true)
  assert.deepEqual(cleared.snapshot?.responseIds, ['1'])
  assert.deepEqual(Object.keys(cleared.snapshot?.quests || {}), ['1'])
  assert.deepEqual(cleared.snapshot?.clearedAt, { '2': 2000 })
})

test('a list without api_count is accepted but not marked complete', () => {
  const next = reducer(undefined, {
    type: QUESTLIST_ACTION,
    body: { api_list: [{ api_no: '1', api_state: 2 }], api_exec_count: 1 },
    postBody: { api_tab_id: 0 },
    at: 1000,
  })
  assert.ok(next.snapshot)
  assert.deepEqual(next.snapshot?.responseIds, ['1'])
  assert.equal(next.snapshot?.listComplete, false)
  assert.equal(next.snapshot?.total, null)
  assert.equal(next.pending, null)
})

test('a repeated state keeps the moment it began', () => {
  const first = reducer(undefined, action([{ api_no: '1', api_state: 3 }], 0, 1000))
  assert.equal(first.snapshot?.quests['1'].updatedAt, 1000)
  // The game keeps listing the finished quest until its reward is claimed.
  const second = reducer(first, action([{ api_no: '1', api_state: 3 }], 0, 5000))
  assert.equal(second.snapshot?.quests['1'].updatedAt, 1000)
  assert.equal(second.snapshot?.at, 5000)
  // A real transition, on the other hand, happens now.
  const changed = reducer(second, action([{ api_no: '1', api_state: 2 }], 0, 6000))
  assert.equal(changed.snapshot?.quests['1'].updatedAt, 6000)
})

test('extracts yearly resetMonth from api_label_type', () => {
  const state = reducer(
    undefined,
    action(
      [
        { api_no: '345', api_state: 2, api_label_type: 110 },
        { api_no: '211', api_state: 1, api_label_type: 1 },
      ],
      0,
      1000
    )
  )
  assert.equal(state.snapshot?.quests['345'].resetMonth, 10)
  assert.equal(state.snapshot?.quests['211'].resetMonth, undefined)
})
