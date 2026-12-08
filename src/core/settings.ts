import type { InferenceSettings } from '../types.ts'

export const SETTINGS_STORAGE_KEY = 'poi-plugin-mission-tree:settings:v1'

export function defaultSettings(): InferenceSettings {
  return { assumeAbsentCompleted: false }
}

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function sanitizeSettings(raw: unknown): InferenceSettings {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    assumeAbsentCompleted: value.assumeAbsentCompleted === true,
  }
}

export function loadSettings(): InferenceSettings {
  const raw = readStorage(SETTINGS_STORAGE_KEY)
  if (!raw) return defaultSettings()
  try {
    return sanitizeSettings(JSON.parse(raw))
  } catch {
    return defaultSettings()
  }
}

export function saveSettings(settings: InferenceSettings): boolean {
  return writeStorage(SETTINGS_STORAGE_KEY, JSON.stringify(sanitizeSettings(settings)))
}
