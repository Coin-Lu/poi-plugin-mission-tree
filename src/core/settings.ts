import type { InferenceSettings } from '../types.ts'

export const SETTINGS_STORAGE_KEY = 'poi-plugin-mission-tree:settings:v1'

/**
 * Admirals at this level have unlocked nearly all quest chains, so a quest the
 * game does not offer is very likely finished instead of still gated.
 */
export const AGGRESSIVE_INFERENCE_LEVEL = 100

export function defaultSettings(): InferenceSettings {
  return { assumeAbsentCompleted: null }
}

/** True when the user has not overridden the level-based recommendation. */
export function usesAutomaticInference(settings: InferenceSettings): boolean {
  return typeof settings.assumeAbsentCompleted !== 'boolean'
}

/**
 * Effective value of the aggressive inference switch. Without a known admiral
 * level the recommendation is off, so a fresh profile never guesses.
 */
export function resolveAssumeAbsentCompleted(
  settings: InferenceSettings,
  admiralLevel: number | null
): boolean {
  const explicit = settings.assumeAbsentCompleted
  if (typeof explicit === 'boolean') return explicit
  return admiralLevel !== null && admiralLevel >= AGGRESSIVE_INFERENCE_LEVEL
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
  const flag = value.assumeAbsentCompleted
  return {
    assumeAbsentCompleted: typeof flag === 'boolean' ? flag : null,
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
