import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LEGACY_STORAGE_KEYS,
  MIGRATION_KEYS,
  STORAGE_KEYS,
  loadObserved,
  loadOverrides,
} from '../src/core/overrides.ts'

function installStorage(initial: Record<string, string> = {}): Map<string, string> {
  const data = new Map(Object.entries(initial))
  const storage = {
    getItem(key: string): string | null {
      return data.has(key) ? (data.get(key) as string) : null
    },
    setItem(key: string, value: string): void {
      data.set(key, String(value))
    },
    removeItem(key: string): void {
      data.delete(key)
    },
    clear(): void {
      data.clear()
    },
    key(index: number): string | null {
      return [...data.keys()][index] ?? null
    },
    get length(): number {
      return data.size
    },
  }
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  })
  return data
}

test('manual statuses migrate from the quest-graph key and win over stale data', () => {
  const data = installStorage({
    [LEGACY_STORAGE_KEYS.overrides]: JSON.stringify({
      version: 1,
      statuses: { '101': 'completed' },
      addedEdges: [['101', '102']],
    }),
    [STORAGE_KEYS.overrides]: JSON.stringify({
      version: 2,
      statuses: { '101': 'locked' },
    }),
  })
  assert.deepEqual(loadOverrides(5000), {
    statuses: { '101': { status: 'completed', at: 5000 } },
  })
  assert.equal(data.get(MIGRATION_KEYS.overrides), '1')
  assert.deepEqual(JSON.parse(data.get(STORAGE_KEYS.overrides) as string).statuses, {
    '101': { status: 'completed', at: 5000 },
  })
})

test('the current key wins after the migration marker is set', () => {
  installStorage({
    [MIGRATION_KEYS.overrides]: '1',
    [LEGACY_STORAGE_KEYS.overrides]: JSON.stringify({ statuses: { '101': 'completed' } }),
    [STORAGE_KEYS.overrides]: JSON.stringify({ version: 2, statuses: { '101': 'locked' } }),
  })
  assert.deepEqual(loadOverrides(6000), {
    statuses: { '101': { status: 'locked', at: 6000 } },
  })
})

test('a corrupt quest-graph entry falls back to the current key', () => {
  const data = installStorage({
    [LEGACY_STORAGE_KEYS.overrides]: '{not json',
    [STORAGE_KEYS.overrides]: JSON.stringify({ version: 2, statuses: { '101': 'locked' } }),
  })
  assert.deepEqual(loadOverrides(7000), {
    statuses: { '101': { status: 'locked', at: 7000 } },
  })
  assert.equal(data.get(MIGRATION_KEYS.overrides), '1')
})

test('observed completions migrate from the quest-graph key', () => {
  const data = installStorage({
    [LEGACY_STORAGE_KEYS.observed]: JSON.stringify({
      '101': { at: 1000, period: 'permanent', source: 'questlist' },
    }),
    [STORAGE_KEYS.observed]: JSON.stringify({
      '101': { at: 2000, period: 'permanent', source: 'manual' },
    }),
  })
  assert.deepEqual(loadObserved(), {
    '101': { at: 1000, period: 'permanent', source: 'questlist' },
  })
  assert.equal(data.get(MIGRATION_KEYS.observed), '1')
  assert.deepEqual(JSON.parse(data.get(STORAGE_KEYS.observed) as string), {
    '101': { at: 1000, period: 'permanent', source: 'questlist' },
  })
})

test('observed data uses the current key after migration', () => {
  installStorage({
    [MIGRATION_KEYS.observed]: '1',
    [LEGACY_STORAGE_KEYS.observed]: JSON.stringify({
      '101': { at: 1000, period: 'permanent', source: 'questlist' },
    }),
    [STORAGE_KEYS.observed]: JSON.stringify({
      '101': { at: 2000, period: 'permanent', source: 'manual' },
    }),
  })
  assert.deepEqual(loadObserved(), {
    '101': { at: 2000, period: 'permanent', source: 'manual' },
  })
})

test('observed loader preserves inferred source records', () => {
  installStorage({
    [MIGRATION_KEYS.observed]: '1',
    [STORAGE_KEYS.observed]: JSON.stringify({
      '156': { at: 3000, period: 'permanent', source: 'inferred' },
      '311': { at: 3000, period: '2026-05', source: 'inferred' },
    }),
  })
  assert.deepEqual(loadObserved(), {
    '156': { at: 3000, period: 'permanent', source: 'inferred' },
    '311': { at: 3000, period: '2026-05', source: 'inferred' },
  })
})
