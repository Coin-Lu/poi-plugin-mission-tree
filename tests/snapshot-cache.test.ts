import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SNAPSHOT_CACHE_KEY,
  clearCachedSnapshot,
  loadCachedSnapshot,
  saveCachedSnapshot,
} from '../src/core/snapshotCache.ts'
import type { QuestSnapshot } from '../src/types.ts'

function installStorage(initial: Record<string, string> = {}): Map<string, string> {
  const data = new Map(Object.entries(initial))
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, String(value)),
      removeItem: (key: string) => data.delete(key),
      clear: () => data.clear(),
      key: (index: number) => [...data.keys()][index] ?? null,
      get length() {
        return data.size
      },
    },
  })
  return data
}

function snapshot(): QuestSnapshot {
  return {
    tabId: 0,
    at: 1000,
    quests: {
      '101': { state: 3, progress: 2, updatedAt: 1000, title: 'A1' },
      '102': { state: 2, progress: 1, updatedAt: 1000 },
    },
    responseIds: ['101', '102'],
    execCount: 1,
    total: 2,
    listComplete: true,
  }
}

test('a live snapshot is saved and restored', () => {
  const data = installStorage()
  assert.equal(saveCachedSnapshot(snapshot(), 5000), true)
  assert.deepEqual(loadCachedSnapshot(5000), { snapshot: snapshot(), savedAt: 5000 })
  assert.ok(data.has(SNAPSHOT_CACHE_KEY))
})

test('cache stays valid until a new quest list response replaces it', () => {
  installStorage()
  saveCachedSnapshot(snapshot(), 1000)
  const loaded = loadCachedSnapshot(1000 + 365 * 24 * 60 * 60 * 1000)
  assert.ok(loaded)
  assert.equal(loaded.savedAt, 1000)
})

test('invalid versions, JSON and future timestamps are ignored', () => {
  installStorage({ [SNAPSHOT_CACHE_KEY]: '{broken' })
  assert.equal(loadCachedSnapshot(10_000), null)
  installStorage({ [SNAPSHOT_CACHE_KEY]: JSON.stringify({ version: 99, savedAt: 1000 }) })
  assert.equal(loadCachedSnapshot(10_000), null)
  installStorage({
    [SNAPSHOT_CACHE_KEY]: JSON.stringify({ version: 1, savedAt: 400_000, snapshot: snapshot() }),
  })
  assert.equal(loadCachedSnapshot(10_000), null)
})

test('corrupt quest entries are dropped without losing valid entries', () => {
  installStorage({
    [SNAPSHOT_CACHE_KEY]: JSON.stringify({
      version: 1,
      savedAt: 5000,
      snapshot: {
        ...snapshot(),
        quests: {
          '101': { state: 3, progress: 2, updatedAt: 1000 },
          bad: { state: 9, progress: 0, updatedAt: 1000 },
          broken: { state: 1, progress: 0 },
        },
      },
    }),
  })
  const loaded = loadCachedSnapshot(5000)
  assert.ok(loaded)
  assert.deepEqual(Object.keys(loaded.snapshot.quests), ['101'])
})

test('only complete snapshots are cached', () => {
  installStorage()
  assert.equal(saveCachedSnapshot({ ...snapshot(), listComplete: false }, 5000), false)
  assert.equal(loadCachedSnapshot(5000), null)
  saveCachedSnapshot(snapshot(), 5000)
  const stored = JSON.parse(
    (globalThis as unknown as { localStorage: { getItem: (key: string) => string | null } })
      .localStorage.getItem(SNAPSHOT_CACHE_KEY) as string
  )
  stored.snapshot.listComplete = false
  ;(globalThis as unknown as { localStorage: { setItem: (key: string, value: string) => void } })
    .localStorage.setItem(SNAPSHOT_CACHE_KEY, JSON.stringify(stored))
  assert.equal(loadCachedSnapshot(5000), null)
})

test('empty snapshots are not cached and clear removes the entry', () => {
  const data = installStorage()
  assert.equal(
    saveCachedSnapshot({ ...snapshot(), quests: {}, responseIds: [] }, 5000),
    false
  )
  saveCachedSnapshot(snapshot(), 5000)
  clearCachedSnapshot()
  assert.equal(data.has(SNAPSHOT_CACHE_KEY), false)
})

test('pending claim markers survive the cache round trip', () => {
  installStorage()
  const withClaim = {
    ...snapshot(),
    clearedAt: { '101': 2000, bogus: 'x', '': 5 } as unknown as Record<string, number>,
  }
  assert.equal(saveCachedSnapshot(withClaim, 5000), true)
  const loaded = loadCachedSnapshot(5000)
  assert.ok(loaded)
  assert.deepEqual(loaded.snapshot.clearedAt, { '101': 2000 })
})

test('cached snapshots without claim markers still load', () => {
  installStorage()
  saveCachedSnapshot(snapshot(), 5000)
  const loaded = loadCachedSnapshot(5000)
  assert.ok(loaded)
  assert.equal(loaded.snapshot.clearedAt, undefined)
})
