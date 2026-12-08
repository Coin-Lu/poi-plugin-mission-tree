import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { QuestDataset, QuestSnapshot } from '../types.ts'
import { mergeActiveQuests, pruneObserved, recordObservations } from '../core/status.ts'
import { loadObserved, saveObserved } from '../core/overrides.ts'
import { loadCachedSnapshot, saveCachedSnapshot } from '../core/snapshotCache.ts'

type ActiveQuests = Record<string, { detail?: Record<string, unknown> }> | undefined

export interface SnapshotHook {
  snapshot: QuestSnapshot | null
  observed: ReturnType<typeof loadObserved>
  cachedAt: number | null
  clearObserved: () => void
}

/**
 * Merge the reducer snapshot with POI's activeQuests and append observed
 * completions to local storage. All inference relies only on states that
 * actually appeared in the quest list; never guess without evidence.
 */
export function useQuestSnapshot(
  snapshot: QuestSnapshot | null,
  dataset: QuestDataset,
  activeQuests: ActiveQuests
): SnapshotHook {
  const [cache] = useState(() => loadCachedSnapshot())
  const base = snapshot ?? cache?.snapshot ?? null
  const effective = useMemo(
    () => mergeActiveQuests(base, activeQuests || {}),
    [base, activeQuests]
  )
  const cachedAt = snapshot ? null : cache?.savedAt ?? null
  const [observed, setObserved] = useState(() => pruneObserved(loadObserved(), dataset))
  const previous = useRef<QuestSnapshot | null>(null)

  useEffect(() => {
    if (snapshot) saveCachedSnapshot(snapshot)
  }, [snapshot])

  useEffect(() => {
    saveObserved(observed)
  }, [observed])

  useEffect(() => {
    if (!effective) return
    if (previous.current === effective) return
    const before = previous.current
    previous.current = effective
    setObserved((current) => {
      const result = recordObservations(before, effective, current, dataset)
      return result.changed ? result.log : current
    })
  }, [effective, dataset])

  const clearObserved = useCallback(() => setObserved({}), [])

  return { snapshot: effective, observed, cachedAt, clearObserved }
}
