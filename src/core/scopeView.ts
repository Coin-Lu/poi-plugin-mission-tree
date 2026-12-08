import type { FilterState } from '../types.ts'

export type ScopeViewTransition = 'none' | 'capture' | 'restore'

/** Decide how the graph view should react to a scope change. */
export function scopeViewTransition(
  previous: FilterState['scope'],
  next: FilterState['scope']
): ScopeViewTransition {
  if (previous === 'all' && next === 'chain') return 'capture'
  if (previous === 'chain' && next === 'all') return 'restore'
  return 'none'
}
