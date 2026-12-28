import type { FilterScope } from '../types.ts'

export type ScopeViewTransition = 'none' | 'capture' | 'restore'

/** Decide how the graph view should react to a scope change. */
export function scopeViewTransition(
  previous: FilterScope['kind'],
  next: FilterScope['kind']
): ScopeViewTransition {
  if (previous === 'all' && next !== 'all') return 'capture'
  if (previous !== 'all' && next === 'all') return 'restore'
  return 'none'
}
