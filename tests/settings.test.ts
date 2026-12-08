import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SETTINGS_STORAGE_KEY,
  defaultSettings,
  loadSettings,
  sanitizeSettings,
  saveSettings,
} from '../src/core/settings.ts'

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

test('absence inference is off by default', () => {
  installStorage()
  assert.deepEqual(defaultSettings(), { assumeAbsentCompleted: false })
  assert.deepEqual(loadSettings(), { assumeAbsentCompleted: false })
})

test('settings round-trip and only accept booleans', () => {
  const data = installStorage()
  assert.equal(saveSettings({ assumeAbsentCompleted: true }), true)
  assert.deepEqual(loadSettings(), { assumeAbsentCompleted: true })
  assert.ok(data.has(SETTINGS_STORAGE_KEY))
  assert.deepEqual(sanitizeSettings({ assumeAbsentCompleted: 'yes' }), {
    assumeAbsentCompleted: false,
  })
  assert.deepEqual(sanitizeSettings(null), { assumeAbsentCompleted: false })
})

test('corrupt settings fall back to the defaults', () => {
  installStorage({ [SETTINGS_STORAGE_KEY]: '{broken' })
  assert.deepEqual(loadSettings(), { assumeAbsentCompleted: false })
})
