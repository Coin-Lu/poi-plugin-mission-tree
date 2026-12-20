import test from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyOverrides,
  manualStatusMap,
  resetOverridesForActiveQuests,
  restoreQuest,
  sanitizeOverrides,
  setManualStatus,
} from '../src/core/overrides.ts'
import { makeDataset, makeSnapshot } from './helpers.ts'

const NOW = Date.UTC(2026, 4, 15, 12, 0, 0)

test('manual status can be set, replaced and restored to automatic', () => {
  const base = emptyOverrides()
  assert.deepEqual(base, { statuses: {} })

  const completed = setManualStatus(base, '2', 'completed', NOW)
  assert.deepEqual(completed.statuses['2'], { status: 'completed', at: NOW })
  assert.equal(base.statuses['2'], undefined)

  const locked = setManualStatus(completed, '2', 'locked', NOW + 1000)
  assert.deepEqual(locked.statuses['2'], { status: 'locked', at: NOW + 1000 })

  // Disallowed manual statuses (unlocked / active) are ignored.
  assert.equal(setManualStatus(locked, '2', 'unlocked', NOW + 2000), locked)
  assert.equal(setManualStatus(locked, '2', 'active', NOW + 2000), locked)

  const automatic = setManualStatus(locked, '2', null)
  assert.equal(automatic.statuses['2'], undefined)

  const restored = restoreQuest(locked, '2')
  assert.equal(restored.statuses['2'], undefined)
})

test('restoreQuest only clears the selected quest', () => {
  const overrides = {
    statuses: { '1': { status: 'completed' as const, at: NOW }, '2': { status: 'locked' as const, at: NOW } },
  }
  assert.deepEqual(restoreQuest(overrides, '2'), {
    statuses: { '1': { status: 'completed', at: NOW } },
  })
})

test('manualStatusMap exposes plain statuses for rendering', () => {
  assert.deepEqual(
    manualStatusMap({
      statuses: { '1': { status: 'completed', at: NOW }, '2': { status: 'locked', at: null } },
    }),
    { '1': 'completed', '2': 'locked' }
  )
})

test('sanitizeOverrides keeps allowed statuses and drops unlocked/active and legacy fields', () => {
  const sanitized = sanitizeOverrides(
    {
      addedEdges: [['1', '2']],
      removedEdges: [['2', '3']],
      pendingEdges: [['1', '2']],
      texts: { '1': { title: '旧标题' } },
      statuses: {
        '1': 'completed',
        '2': 'nonsense',
        '3': 'active',
        '4': 'unlocked',
        '5': 'locked',
        '6': 'unknown',
      },
    },
    NOW
  )
  assert.deepEqual(sanitized, {
    statuses: {
      '1': { status: 'completed', at: NOW },
      '5': { status: 'locked', at: NOW },
      '6': { status: 'unknown', at: NOW },
    },
  })
})

test('sanitizeOverrides keeps mark timestamps and repairs missing ones', () => {
  const sanitized = sanitizeOverrides(
    {
      statuses: {
        '1': { status: 'completed', at: 1234 },
        '2': { status: 'locked' },
        '3': { status: 'unknown', at: 'soon' },
      },
    },
    NOW
  )
  assert.deepEqual(sanitized, {
    statuses: {
      '1': { status: 'completed', at: 1234 },
      '2': { status: 'locked', at: NOW },
      '3': { status: 'unknown', at: NOW },
    },
  })
})

test('sanitizeOverrides rejects malformed input', () => {
  assert.deepEqual(sanitizeOverrides(undefined, NOW), { statuses: {} })
  assert.deepEqual(sanitizeOverrides(null, NOW), { statuses: {} })
  assert.deepEqual(sanitizeOverrides({ statuses: null }, NOW), { statuses: {} })
  assert.deepEqual(sanitizeOverrides({ statuses: { '1': 3 } }, NOW), { statuses: {} })
})

test('resetOverridesForActiveQuests clears overrides for valid active/unlocked list entries only', () => {
  const dataset = makeDataset([
    { id: '1', frequency: 'single' },
    { id: '2', frequency: 'daily' },
    { id: '3', frequency: 'daily' },
    { id: '4', frequency: 'single' },
  ])
  const overrides = {
    statuses: {
      '1': { status: 'completed' as const, at: NOW },
      '2': { status: 'locked' as const, at: NOW },
      '3': { status: 'completed' as const, at: NOW },
      '4': { status: 'unknown' as const, at: NOW },
    },
  }
  const yesterday = NOW - 24 * 60 * 60 * 1000
  const snapshot = makeSnapshot({ '1': [1], '2': [2, 1], '3': [1] }, 0, NOW)
  // Mark quest 3 as expired (from yesterday, B''').
  snapshot.quests['3'].updatedAt = yesterday
  const reset = resetOverridesForActiveQuests(overrides, snapshot, dataset, NOW)
  assert.deepEqual(reset, {
    statuses: {
      '3': { status: 'completed', at: NOW },
      '4': { status: 'unknown', at: NOW },
    },
  })
  // No-op returns the original reference.
  assert.equal(resetOverridesForActiveQuests(reset, snapshot, dataset, NOW), reset)
})
