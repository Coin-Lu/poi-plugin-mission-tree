import test from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyOverrides,
  restoreQuest,
  sanitizeOverrides,
  setManualStatus,
} from '../src/core/overrides.ts'

test('manual status can be set, replaced and restored to automatic', () => {
  const base = emptyOverrides()
  assert.deepEqual(base, { statuses: {} })

  const completed = setManualStatus(base, '2', 'completed')
  assert.equal(completed.statuses['2'], 'completed')
  assert.equal(base.statuses['2'], undefined)

  const active = setManualStatus(completed, '2', 'active')
  assert.equal(active.statuses['2'], 'active')

  const automatic = setManualStatus(active, '2', null)
  assert.equal(automatic.statuses['2'], undefined)

  const restored = restoreQuest(active, '2')
  assert.equal(restored.statuses['2'], undefined)
})

test('restoreQuest only clears the selected quest', () => {
  const overrides = {
    statuses: { '1': 'completed' as const, '2': 'active' as const },
  }
  assert.deepEqual(restoreQuest(overrides, '2'), { statuses: { '1': 'completed' } })
})

test('sanitizeOverrides keeps valid statuses and ignores legacy correction fields', () => {
  const sanitized = sanitizeOverrides({
    addedEdges: [['1', '2']],
    removedEdges: [['2', '3']],
    pendingEdges: [['1', '2']],
    texts: { '1': { title: '旧标题' } },
    statuses: { '1': 'completed', '2': 'nonsense', '3': 'active' },
  })
  assert.deepEqual(sanitized, { statuses: { '1': 'completed', '3': 'active' } })
})

test('sanitizeOverrides rejects malformed input', () => {
  assert.deepEqual(sanitizeOverrides(undefined), { statuses: {} })
  assert.deepEqual(sanitizeOverrides(null), { statuses: {} })
  assert.deepEqual(sanitizeOverrides({ statuses: null }), { statuses: {} })
  assert.deepEqual(sanitizeOverrides({ statuses: { '1': 3 } }), { statuses: {} })
})
