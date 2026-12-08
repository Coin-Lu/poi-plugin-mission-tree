import test from 'node:test'
import assert from 'node:assert/strict'
import { selectPluginSnapshot } from '../src/core/pluginState.ts'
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
