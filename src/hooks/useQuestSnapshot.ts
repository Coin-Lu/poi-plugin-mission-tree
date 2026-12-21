import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { QuestDataset, QuestSnapshot } from '../types.ts'
import { buildGraph } from '../core/graph.ts'
import {
  clearInferredObserved,
  mergeActiveQuests,
  pruneObserved,
  recordInferredCompletions,
  recordObservations,
} from '../core/status.ts'
import { loadObserved, saveObserved } from '../core/overrides.ts'
import { loadCachedSnapshot, saveCachedSnapshot } from '../core/snapshotCache.ts'

type ActiveQuests = Record<string, { detail?: Record<string, unknown> }> | undefined

export interface SnapshotHook {
  snapshot: QuestSnapshot | null
  observed: ReturnType<typeof loadObserved>
  cachedAt: number | null
  clearObserved: () => void
  clearInferredObserved: () => void
}

/**
 * Merge the reducer snapshot with POI's activeQuests and append observed
 * completions to local storage. All inference relies only on states that
 * actually appeared in the quest list; never guess without evidence.
 */
export function useQuestSnapshot(
  snapshot: QuestSnapshot | null,
  dataset: QuestDataset,
  activeQuests: ActiveQuests,
  pendingClaims?: Record<string, number>
): SnapshotHook {
  const [cache] = useState(() => loadCachedSnapshot())
  const base = snapshot ?? cache?.snapshot ?? null
  const effective = useMemo(
    () => mergeActiveQuests(base, activeQuests || {}, pendingClaims),
    [base, activeQuests, pendingClaims]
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
    const graph = buildGraph(dataset, effective)
    setObserved((current) => {
      const observedResult = recordObservations(before, effective, current, dataset)
      const inferredResult = recordInferredCompletions(graph, effective, observedResult.log)
      if (inferredResult.changed) return inferredResult.log
      return observedResult.changed ? observedResult.log : current
    })
  }, [effective, dataset])

  const clearObserved = useCallback(() => setObserved({}), [])
  const clearInferred = useCallback(
    () => setObserved((current) => clearInferredObserved(current)),
    []
  )

  return {
    snapshot: effective,
    observed,
    cachedAt,
    clearObserved,
    clearInferredObserved: clearInferred,
  }
}
