import test from 'node:test'
import assert from 'node:assert/strict'
import {
  selectAdmiralLevel,
  selectPendingListProgress,
  selectPluginSnapshot,
} from '../src/core/pluginState.ts'
import reducer, { QUESTLIST_ACTION } from '../src/reducer.ts'
import { makeSnapshot } from './helpers.ts'

test('reads the snapshot from POI wrapped extension state', () => {
  const snapshot = makeSnapshot({ '1': [1], '2': [3] })
  assert.equal(selectPluginSnapshot({ _: { snapshot } }), snapshot)
})

test('also reads a flat plugin state', () => {
  const snapshot = makeSnapshot({ '1': [1] })
  assert.equal(selectPluginSnapshot({ snapshot }), snapshot)
})

test('returns null for missing or malformed extension state', () => {
  assert.equal(selectPluginSnapshot(undefined), null)
  assert.equal(selectPluginSnapshot(null), null)
  assert.equal(selectPluginSnapshot({}), null)
  assert.equal(selectPluginSnapshot({ _: {} }), null)
  assert.equal(selectPluginSnapshot({ _: null }), null)
  assert.equal(selectPluginSnapshot({ snapshot: 'nope' }), null)
})

test('unlocked questlist entries survive the POI reducer wrapper', () => {
  const state = reducer(undefined, {
    type: QUESTLIST_ACTION,
    body: {
      api_list: [
        { api_no: '101', api_state: 1 },
        { api_no: '102', api_state: 2 },
      ],
      api_exec_count: 1,
      api_count: 2,
    },
    postBody: { api_tab_id: 0 },
    at: 1000,
  })
  const snapshot = selectPluginSnapshot({ _: state })
  assert.equal(snapshot?.quests['101']?.state, 1)
  assert.equal(snapshot?.quests['102']?.state, 2)
})

test('pending list progress reports pages that do not cover the whole tab', () => {
  const partial = reducer(undefined, {
    type: QUESTLIST_ACTION,
    body: {
      api_list: [
        { api_no: '101', api_state: 2 },
        { api_no: '102', api_state: 1 },
      ],
      api_exec_count: 1,
      api_count: 5,
    },
    postBody: { api_tab_id: 0, api_disp_page: 1 },
    at: 1000,
  })
  assert.equal(selectPluginSnapshot({ _: partial }), null)
  assert.deepEqual(selectPendingListProgress({ _: partial }), { received: 2, total: 5 })

  const complete = reducer(undefined, {
    type: QUESTLIST_ACTION,
    body: {
      api_list: [
        { api_no: '101', api_state: 2 },
        { api_no: '102', api_state: 1 },
      ],
      api_exec_count: 1,
      api_count: 2,
    },
    postBody: { api_tab_id: 0, api_disp_page: 1 },
    at: 2000,
  })
  assert.ok(selectPluginSnapshot({ _: complete }))
  assert.equal(selectPendingListProgress({ _: complete }), null)
  assert.equal(selectPendingListProgress(undefined), null)
  assert.equal(selectPendingListProgress({ _: { pending: null } }), null)
})

test('admiral level comes from POI basic info and is validated', () => {
  assert.equal(selectAdmiralLevel({ api_level: 105 }), 105)
  assert.equal(selectAdmiralLevel({ api_level: '120' }), 120)
  assert.equal(selectAdmiralLevel({ api_level: 0 }), null)
  assert.equal(selectAdmiralLevel({ api_level: 'x' }), null)
  assert.equal(selectAdmiralLevel(undefined), null)
  assert.equal(selectAdmiralLevel({}), null)
})
