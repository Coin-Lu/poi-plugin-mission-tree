import type {
  ObservedCompletion,
  ObservedLog,
  QuestDataset,
  QuestLogEvent,
  QuestLogEventKind,
  QuestLogEventSource,
  QuestNodeData,
  QuestSnapshot,
} from '../types.ts'
import { RESET_HOUR_JST, periodKey, validResetMonth } from './period.ts'
import { readStorage, removeStorage, writeStorage } from './storage.ts'

export const QUEST_LOG_STORAGE_KEY = 'poi-plugin-mission-tree:quest-log:v1'
export const QUEST_LOG_VERSION = 1
export const MAX_QUEST_LOG_EVENTS = 5000

const EVENT_KINDS: readonly QuestLogEventKind[] = ['appeared', 'completed', 'disappeared']
const EVENT_SOURCES: readonly QuestLogEventSource[] = [
  'questlist',
  'claimed',
  'manual',
  'list-absent',
  'inferred',
]

export interface QuestLogUpdate {
  events: QuestLogEvent[]
  changed: boolean
}

export interface QuestLogStats {
  total: number
  appeared: number
  completed: number
  disappeared: number
  manualCompleted: number
  questCount: number
  bytes: number
  oldestAt: number | null
  newestAt: number | null
  limit: number
}

export interface QuestLogFilterOptions {
  questId?: string
  kind?: QuestLogEventKind | 'all'
  search?: string
}

function isKind(value: unknown): value is QuestLogEventKind {
  return typeof value === 'string' && EVENT_KINDS.includes(value as QuestLogEventKind)
}

function isSource(value: unknown): value is QuestLogEventSource {
  return typeof value === 'string' && EVENT_SOURCES.includes(value as QuestLogEventSource)
}

function eventSequence(id: string): number {
  const match = /^e(\d+)$/.exec(id)
  if (!match) return 0
  const value = Number(match[1])
  return Number.isFinite(value) ? value : 0
}

function maxEventSequence(events: readonly QuestLogEvent[]): number {
  let max = 0
  for (const event of events) {
    const value = eventSequence(event.id)
    if (value > max) max = value
  }
  return max
}

function finiteTimestamp(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

type TitleSource = { title?: string }

function titleFor(
  node: QuestNodeData | undefined,
  ...sources: Array<TitleSource | undefined>
): string | undefined {
  for (const source of [node, ...sources]) {
    if (source && typeof source.title === 'string' && source.title.trim()) {
      return source.title.trim()
    }
  }
  return undefined
}

export function lastQuestLogEvent(
  events: readonly QuestLogEvent[],
  questId: string
): QuestLogEvent | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (events[index].questId === questId) return events[index]
  }
  return undefined
}

/**
 * Rebuild stored events from untrusted browser storage. Invalid events are
 * dropped instead of failing the whole log, so a damaged entry cannot break
 * the query dialog or crash the plugin on startup.
 */
export function sanitizeQuestLog(raw: unknown): QuestLogEvent[] {
  let items: unknown[] = []
  if (Array.isArray(raw)) {
    items = raw
  } else if (raw && typeof raw === 'object') {
    const value = raw as Record<string, unknown>
    if (value.version !== undefined && value.version !== QUEST_LOG_VERSION) return []
    if (Array.isArray(value.events)) items = value.events
  }
  const candidates: Array<Omit<QuestLogEvent, 'id'> & { id?: string }> = []
  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    const value = item as Record<string, unknown>
    const questId = typeof value.questId === 'string' ? value.questId.trim() : ''
    const at = finiteTimestamp(value.at)
    if (!questId || at === null) continue
    if (!isKind(value.kind) || !isSource(value.source)) continue
    const title =
      typeof value.title === 'string' && value.title.trim() ? value.title.trim() : undefined
    const id = typeof value.id === 'string' && value.id.trim() ? value.id.trim() : undefined
    candidates.push({
      ...(id ? { id } : {}),
      questId,
      kind: value.kind,
      at,
      source: value.source,
      ...(title ? { title } : {}),
    })
  }

  let sequence = 0
  for (const candidate of candidates) {
    if (candidate.id) sequence = Math.max(sequence, eventSequence(candidate.id))
  }
  const used = new Set<string>()
  const result: QuestLogEvent[] = []
  for (const candidate of candidates) {
    let id = candidate.id || ''
    if (!id || used.has(id)) {
      do {
        sequence += 1
        id = `e${sequence}`
      } while (used.has(id))
    }
    used.add(id)
    result.push({ ...candidate, id })
  }
  return result.length > MAX_QUEST_LOG_EVENTS
    ? result.slice(result.length - MAX_QUEST_LOG_EVENTS)
    : result
}

export function loadQuestLog(): QuestLogEvent[] {
  const raw = readStorage(QUEST_LOG_STORAGE_KEY)
  if (!raw) return []
  try {
    return sanitizeQuestLog(JSON.parse(raw))
  } catch {
    return []
  }
}

function pruneQuestLog(events: QuestLogEvent[]): QuestLogEvent[] {
  if (events.length <= MAX_QUEST_LOG_EVENTS) return events
  return events.slice(events.length - MAX_QUEST_LOG_EVENTS)
}

export function saveQuestLog(events: QuestLogEvent[]): boolean {
  return writeStorage(
    QUEST_LOG_STORAGE_KEY,
    JSON.stringify({ version: QUEST_LOG_VERSION, events: pruneQuestLog(events) })
  )
}

export function clearQuestLogStorage(): void {
  removeStorage(QUEST_LOG_STORAGE_KEY)
}

function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).length
  let bytes = 0
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code < 0x80) bytes += 1
    else if (code < 0x800) bytes += 2
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4
      index += 1
    } else bytes += 3
  }
  return bytes
}

export function describeQuestLog(
  events: readonly QuestLogEvent[],
  limit: number = MAX_QUEST_LOG_EVENTS
): QuestLogStats {
  let appeared = 0
  let completed = 0
  let disappeared = 0
  let manualCompleted = 0
  let oldestAt: number | null = null
  let newestAt: number | null = null
  const quests = new Set<string>()
  for (const event of events) {
    quests.add(event.questId)
    if (event.kind === 'appeared') appeared += 1
    else if (event.kind === 'completed') {
      completed += 1
      if (event.source === 'manual') manualCompleted += 1
    } else {
      disappeared += 1
    }
    if (oldestAt === null || event.at < oldestAt) oldestAt = event.at
    if (newestAt === null || event.at > newestAt) newestAt = event.at
  }
  const serialized = JSON.stringify({ version: QUEST_LOG_VERSION, events })
  return {
    total: events.length,
    appeared,
    completed,
    disappeared,
    manualCompleted,
    questCount: quests.size,
    bytes: utf8ByteLength(serialized),
    oldestAt,
    newestAt,
    limit,
  }
}

export function filterQuestLog(
  events: readonly QuestLogEvent[],
  nodes: ReadonlyMap<string, QuestNodeData>,
  options: QuestLogFilterOptions = {}
): QuestLogEvent[] {
  const query = (options.search || '').trim().toLowerCase()
  return events
    .filter((event) => {
      if (options.questId && event.questId !== options.questId) return false
      if (options.kind && options.kind !== 'all' && event.kind !== options.kind) return false
      if (!query) return true
      const node = nodes.get(event.questId)
      const haystack = [event.questId, event.title, node?.wikiId, node?.title]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(query)
    })
    .sort(
      (left, right) =>
        right.at - left.at ||
        eventSequence(right.id) - eventSequence(left.id) ||
        right.id.localeCompare(left.id)
    )
}

/**
 * Record appearance, completion and disappearance events from list changes.
 * Presence is derived only from quest list membership; no periodic inference
 * is performed. Completion comes from reward claims or manual marks.
 */
export function recordQuestLog(
  previous: QuestSnapshot | null | undefined,
  next: QuestSnapshot | null | undefined,
  current: readonly QuestLogEvent[],
  dataset: QuestDataset,
  now: number = Date.now()
): QuestLogUpdate {
  if (!next) return { events: current as QuestLogEvent[], changed: false }
  const events = current.slice()
  let changed = false
  let sequence = maxEventSequence(events)
  const lastByQuest = new Map<string, QuestLogEvent>()
  const lastListEventByQuest = new Map<string, QuestLogEvent>()
  for (const event of events) {
    lastByQuest.set(event.questId, event)
    if (event.source !== 'manual' && event.source !== 'inferred') {
      lastListEventByQuest.set(event.questId, event)
    }
  }

  const emit = (
    questId: string,
    kind: QuestLogEventKind,
    at: number,
    source: QuestLogEventSource,
    title?: string
  ): QuestLogEvent => {
    const event: QuestLogEvent = {
      id: `e${sequence + 1}`,
      questId,
      kind,
      at,
      source,
      ...(title ? { title } : {}),
    }
    sequence += 1
    events.push(event)
    lastByQuest.set(questId, event)
    if (source !== 'manual' && source !== 'inferred') {
      lastListEventByQuest.set(questId, event)
    }
    changed = true
    return event
  }

  const hasPrevious = previous !== null && previous !== undefined
  const prevComplete = Boolean(previous && previous.listComplete && previous.tabId === 0)
  const nextComplete = Boolean(next.listComplete && next.tabId === 0)
  const observeAt = next.at ?? now

  if (!hasPrevious) {
    // Seed currently listed quests without duplicating an existing appearance
    // restored from storage. Manual completions are independent of list
    // presence, so check the last non-manual event.
    for (const id of Object.keys(next.quests)) {
      const node = dataset.nodes.get(id)
      const entry = next.quests[id]
      const last = lastByQuest.get(id)
      const lastList = lastListEventByQuest.get(id)
      if (lastList?.kind !== 'appeared') {
        emit(id, 'appeared', observeAt, 'questlist', titleFor(node, entry, last))
      }
    }
  } else {
    const prevIds = Object.keys(previous?.quests || {})
    const nextIds = Object.keys(next.quests)
    const allIds = new Set<string>([...prevIds, ...nextIds])
    for (const id of allIds) {
      const node = dataset.nodes.get(id)
      const prevEntry = previous?.quests[id]
      const nextEntry = next.quests[id]
      const prevVisible = Boolean(prevEntry)
      const nextVisible = Boolean(nextEntry)
      const last = lastByQuest.get(id)

      if (!prevVisible && nextVisible && nextEntry) {
        emit(
          id,
          'appeared',
          observeAt,
          'questlist',
          titleFor(node, nextEntry, last)
        )
      } else if (prevVisible && !nextVisible && prevEntry) {
        // A partial list cannot prove that a quest is absent.
        if (!prevComplete || !nextComplete) continue
        const clearedAt = finiteTimestamp(next.clearedAt?.[id])
        if (clearedAt !== null) {
          emit(
            id,
            'completed',
            clearedAt,
            'claimed',
            titleFor(node, prevEntry, last)
          )
        } else {
          emit(
            id,
            'disappeared',
            observeAt,
            'list-absent',
            titleFor(node, prevEntry, last)
          )
        }
      }
    }
  }

  // Record explicit reward claims (`clearitemget`) even when the quest was not
  // previously visible in the all-quests snapshot (e.g. claimed on a sub-tab).
  if (next.clearedAt) {
    for (const [id, rawAt] of Object.entries(next.clearedAt)) {
      const clearedAt = finiteTimestamp(rawAt)
      if (clearedAt === null) continue
      const alreadyLogged = events.some(
        (event) =>
          event.questId === id &&
          event.kind === 'completed' &&
          event.source === 'claimed' &&
          event.at === clearedAt
      )
      if (alreadyLogged) continue
      const node = dataset.nodes.get(id)
      const prevEntry = previous?.quests[id]
      const last = lastByQuest.get(id)
      emit(id, 'completed', clearedAt, 'claimed', titleFor(node, prevEntry, last))
    }
  }

  return {
    events: changed ? pruneQuestLog(events) : (current as QuestLogEvent[]),
    changed,
  }
}

/** Record a user-marked completion as its own event, independent of list changes. */
export function recordManualQuestCompletion(
  current: readonly QuestLogEvent[],
  questId: string,
  dataset: QuestDataset,
  at: number = Date.now()
): QuestLogUpdate {
  const events = current.slice()
  const node = dataset.nodes.get(questId)
  const last = lastQuestLogEvent(events, questId)
  const title = titleFor(node, last)
  const event: QuestLogEvent = {
    id: `e${maxEventSequence(events) + 1}`,
    questId,
    kind: 'completed',
    at,
    source: 'manual',
    ...(title ? { title } : {}),
  }
  events.push(event)
  return { events: pruneQuestLog(events), changed: true }
}

/**
 * Record newly inferred completions from `nextObserved` relative to
 * `previousObserved` into the quest log, deduplicating against existing
 * completion events within the same quest period.
 */
export function recordInferredQuestLog(
  previousObserved: ObservedLog | null | undefined,
  nextObserved: ObservedLog | null | undefined,
  current: readonly QuestLogEvent[],
  dataset: QuestDataset
): QuestLogUpdate {
  if (!nextObserved) return { events: current as QuestLogEvent[], changed: false }
  const prev = previousObserved || {}
  const added: Array<{ questId: string; record: ObservedCompletion }> = []
  for (const [questId, record] of Object.entries(nextObserved)) {
    if (record.source !== 'inferred') continue
    const earlier = prev[questId]
    if (earlier && earlier.source === 'inferred' && earlier.period === record.period) continue
    added.push({ questId, record })
  }
  if (!added.length) return { events: current as QuestLogEvent[], changed: false }

  const events = current.slice()
  let sequence = maxEventSequence(events)
  let changed = false

  for (const { questId, record } of added) {
    const node = dataset.nodes.get(questId)
    const resetMonth = validResetMonth(record.resetMonth) ?? validResetMonth(node?.resetMonth)
    const alreadyLoggedInPeriod = events.some((event) => {
      if (event.questId !== questId || event.kind !== 'completed') return false
      if (!node || record.period === 'permanent') return true
      return periodKey(node.frequency, event.at, RESET_HOUR_JST, resetMonth) === record.period
    })
    if (alreadyLoggedInPeriod) continue
    const last = lastQuestLogEvent(events, questId)
    const title = titleFor(node, last)
    sequence += 1
    events.push({
      id: `e${sequence}`,
      questId,
      kind: 'completed',
      at: record.at,
      source: 'inferred',
      ...(title ? { title } : {}),
    })
    changed = true
  }

  return {
    events: changed ? pruneQuestLog(events) : (current as QuestLogEvent[]),
    changed,
  }
}
