import test from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyOverrides,
  manualStatusMap,
  restoreQuest,
  sanitizeOverrides,
  setManualStatus,
} from '../src/core/overrides.ts'

const NOW = 1_700_000_000_000

test('manual status can be set, replaced and restored to automatic', () => {
  const base = emptyOverrides()
  assert.deepEqual(base, { statuses: {} })

  const completed = setManualStatus(base, '2', 'completed', NOW)
  assert.deepEqual(completed.statuses['2'], { status: 'completed', at: NOW })
  assert.equal(base.statuses['2'], undefined)

  const active = setManualStatus(completed, '2', 'active', NOW + 1000)
  assert.deepEqual(active.statuses['2'], { status: 'active', at: NOW + 1000 })

  const automatic = setManualStatus(active, '2', null)
  assert.equal(automatic.statuses['2'], undefined)

  const restored = restoreQuest(active, '2')
  assert.equal(restored.statuses['2'], undefined)
})

test('restoreQuest only clears the selected quest', () => {
  const overrides = {
    statuses: { '1': { status: 'completed' as const, at: NOW }, '2': { status: 'active' as const, at: NOW } },
  }
  assert.deepEqual(restoreQuest(overrides, '2'), {
    statuses: { '1': { status: 'completed', at: NOW } },
  })
})

test('manualStatusMap exposes plain statuses for rendering', () => {
  assert.deepEqual(
    manualStatusMap({
      statuses: { '1': { status: 'completed', at: NOW }, '2': { status: 'active', at: null } },
    }),
    { '1': 'completed', '2': 'active' }
  )
})

test('sanitizeOverrides keeps valid statuses and ignores legacy correction fields', () => {
  const sanitized = sanitizeOverrides(
    {
      addedEdges: [['1', '2']],
      removedEdges: [['2', '3']],
      pendingEdges: [['1', '2']],
      texts: { '1': { title: '旧标题' } },
      statuses: { '1': 'completed', '2': 'nonsense', '3': 'active' },
    },
    NOW
  )
  assert.deepEqual(sanitized, {
    statuses: {
      '1': { status: 'completed', at: NOW },
      '3': { status: 'active', at: NOW },
    },
  })
})

test('sanitizeOverrides keeps mark timestamps and repairs missing ones', () => {
  const sanitized = sanitizeOverrides(
    {
      statuses: {
        '1': { status: 'completed', at: 1234 },
        '2': { status: 'active' },
        '3': { status: 'active', at: 'soon' },
      },
    },
    NOW
  )
  assert.deepEqual(sanitized, {
    statuses: {
      '1': { status: 'completed', at: 1234 },
      '2': { status: 'active', at: NOW },
      '3': { status: 'active', at: NOW },
    },
  })
})

test('sanitizeOverrides rejects malformed input', () => {
  assert.deepEqual(sanitizeOverrides(undefined, NOW), { statuses: {} })
  assert.deepEqual(sanitizeOverrides(null, NOW), { statuses: {} })
  assert.deepEqual(sanitizeOverrides({ statuses: null }, NOW), { statuses: {} })
  assert.deepEqual(sanitizeOverrides({ statuses: { '1': 3 } }, NOW), { statuses: {} })
})
