import { useCallback, useEffect, useRef, useState } from 'react'
import type { ObservedLog, QuestDataset, QuestLogEvent, QuestSnapshot } from '../types.ts'
import {
  clearQuestLogStorage,
  loadQuestLog,
  recordInferredQuestLog,
  recordManualQuestCompletion,
  recordQuestLog,
  saveQuestLog,
} from '../core/questLog.ts'

export interface QuestLogHook {
  events: QuestLogEvent[]
  addManualCompletion: (questId: string, at?: number) => void
  clearQuestLog: () => void
}

/**
 * Append appearance/completion/disappearance events as snapshots arrive and
 * persist the history separately from the inference-focused ObservedLog.
 */
export function useQuestLog(
  snapshot: QuestSnapshot | null,
  dataset: QuestDataset,
  observed?: ObservedLog
): QuestLogHook {
  const [events, setEvents] = useState<QuestLogEvent[]>(() => loadQuestLog())
  const previous = useRef<QuestSnapshot | null>(null)
  const previousObserved = useRef<ObservedLog | undefined>(observed)

  useEffect(() => {
    if (events.length) saveQuestLog(events)
    else clearQuestLogStorage()
  }, [events])

  useEffect(() => {
    if (!snapshot) return
    if (previous.current === snapshot) return
    const before = previous.current
    previous.current = snapshot
    setEvents((current) => {
      const result = recordQuestLog(before, snapshot, current, dataset)
      return result.changed ? result.events : current
    })
  }, [snapshot, dataset])

  useEffect(() => {
    if (!observed || previousObserved.current === observed) return
    const before = previousObserved.current
    previousObserved.current = observed
    setEvents((current) => {
      const result = recordInferredQuestLog(before, observed, current, dataset)
      return result.changed ? result.events : current
    })
  }, [observed, dataset])

  const addManualCompletion = useCallback(
    (questId: string, at: number = Date.now()) => {
      setEvents((current) => {
        const result = recordManualQuestCompletion(current, questId, dataset, at)
        return result.changed ? result.events : current
      })
    },
    [dataset]
  )

  const clearQuestLog = useCallback(() => {
    clearQuestLogStorage()
    // Keep `previous.current` intact so only changes occurring after the clear
    // are recorded, instead of re-seeding currently visible quests or dropping
    // a subsequent claim.
    setEvents([])
  }, [])

  return { events, addManualCompletion, clearQuestLog }
}
