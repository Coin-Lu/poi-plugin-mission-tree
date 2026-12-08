import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AGGRESSIVE_INFERENCE_LEVEL,
  SETTINGS_STORAGE_KEY,
  defaultSettings,
  loadSettings,
  resolveAssumeAbsentCompleted,
  sanitizeSettings,
  saveSettings,
  usesAutomaticInference,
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

test('a fresh profile follows the admiral level instead of a fixed value', () => {
  installStorage()
  assert.deepEqual(defaultSettings(), { assumeAbsentCompleted: null })
  assert.deepEqual(loadSettings(), { assumeAbsentCompleted: null })
  assert.equal(usesAutomaticInference(loadSettings()), true)
})

test('the recommendation turns on from the configured admiral level', () => {
  const automatic = { assumeAbsentCompleted: null }
  assert.equal(resolveAssumeAbsentCompleted(automatic, null), false)
  assert.equal(resolveAssumeAbsentCompleted(automatic, AGGRESSIVE_INFERENCE_LEVEL - 1), false)
  assert.equal(resolveAssumeAbsentCompleted(automatic, AGGRESSIVE_INFERENCE_LEVEL), true)
  assert.equal(resolveAssumeAbsentCompleted(automatic, 120), true)
})

test('an explicit choice wins over the admiral level', () => {
  assert.equal(resolveAssumeAbsentCompleted({ assumeAbsentCompleted: false }, 120), false)
  assert.equal(resolveAssumeAbsentCompleted({ assumeAbsentCompleted: true }, 1), true)
  assert.equal(usesAutomaticInference({ assumeAbsentCompleted: false }), false)
})

test('settings round-trip and keep the automatic state', () => {
  const data = installStorage()
  assert.equal(saveSettings({ assumeAbsentCompleted: true }), true)
  assert.deepEqual(loadSettings(), { assumeAbsentCompleted: true })
  saveSettings({ assumeAbsentCompleted: false })
  assert.deepEqual(loadSettings(), { assumeAbsentCompleted: false })
  saveSettings({ assumeAbsentCompleted: null })
  assert.deepEqual(loadSettings(), { assumeAbsentCompleted: null })
  assert.ok(data.has(SETTINGS_STORAGE_KEY))
  assert.deepEqual(sanitizeSettings({ assumeAbsentCompleted: 'yes' }), {
    assumeAbsentCompleted: null,
  })
  assert.deepEqual(sanitizeSettings(null), { assumeAbsentCompleted: null })
  // Saves from the first release stored a boolean; they stay explicit.
  assert.deepEqual(sanitizeSettings({ assumeAbsentCompleted: false }), {
    assumeAbsentCompleted: false,
  })
})

test('corrupt settings fall back to the defaults', () => {
  installStorage({ [SETTINGS_STORAGE_KEY]: '{broken' })
  assert.deepEqual(loadSettings(), { assumeAbsentCompleted: null })
})
