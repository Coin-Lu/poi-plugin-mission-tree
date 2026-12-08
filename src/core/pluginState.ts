import type { QuestSnapshot } from '../types.ts'

/** POI stores each plugin reducer under this key; see extensionSelectorFactory. */
const WRAPPED_KEY = '_'

/**
 * POI's reducer-factory wraps every plugin reducer with
 * `combineReducers({ _: reducer })`, so the plugin's own state lives at
 * `state.ext[packageName]._`, not `state.ext[packageName]`.
 *
 * Reading the outer object directly silently drops the questlist snapshot
 * (including every api_state=1 entry), which made the unlocked count always 0.
 * Accept the flat shape as well so reducer-only previews/tests keep working.
 */
export function selectPluginSnapshot(extensionState: unknown): QuestSnapshot | null {
  if (!extensionState || typeof extensionState !== 'object') return null
  const outer = extensionState as Record<string, unknown>
  const wrapped = outer[WRAPPED_KEY]
  const inner =
    wrapped && typeof wrapped === 'object' ? (wrapped as Record<string, unknown>) : outer
  const snapshot = inner.snapshot
  return snapshot && typeof snapshot === 'object' ? (snapshot as QuestSnapshot) : null
}
