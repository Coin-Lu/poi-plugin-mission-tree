import type {
  Frequency,
  ObservedCompletion,
  ObservedLog,
  PoiActiveQuest,
  QuestDataset,
  QuestGraph,
  QuestListEntry,
  QuestSnapshot,
  QuestStatus,
  StatusContext,
  StatusInfo,
  StatusSummary,
} from '../types.ts'
import { isObservedFresh, isPeriodicFrequency, periodKey } from './period.ts'

export const STATUS_LABELS: Record<QuestStatus, string> = {
  completed: '已完成',
  unlocked: '已解锁',
  active: '进行中',
  locked: '未解锁',
  unknown: '未知',
}

export const STATUS_ORDER: QuestStatus[] = ['completed', 'unlocked', 'active', 'locked', 'unknown']

export function isKnownStatus(value: unknown): value is QuestStatus {
  return typeof value === 'string' && STATUS_ORDER.includes(value as QuestStatus)
}

/**
 * A quest remains accepted until its reward is claimed. Completed quests with
 * a pending reward therefore still count as in-progress for display and
 * filtering, while keeping their completed status for graph propagation.
 */
export function displayStatus(status: StatusInfo): QuestStatus {
  return status.status === 'completed' && status.rewardPending ? 'active' : status.status
}

export function isInProgress(status: StatusInfo): boolean {
  return displayStatus(status) === 'active'
}

function setIfAbsent(
  result: Map<string, StatusInfo>,
  id: string,
  info: StatusInfo
): void {
  if (!result.has(id)) result.set(id, info)
}

type PropagationSeedStatus = 'unlocked' | 'active'

interface PropagationSeed {
  id: string
  status: PropagationSeedStatus
}

function propagateUpstreamSameFrequency(
  graph: QuestGraph,
  result: Map<string, StatusInfo>,
  frequency: Frequency,
  seeds: PropagationSeed[]
): void {
  const visited = new Set<string>()
  const queue: Array<{ id: string; source: PropagationSeed }> = []

  for (const seed of seeds) {
    visited.add(seed.id)
    queue.push({ id: seed.id, source: seed })
  }

  for (let head = 0; head < queue.length; head += 1) {
    const { id, source } = queue[head]
    for (const pre of graph.pre.get(id) || []) {
      if (visited.has(pre)) continue
      visited.add(pre)
      const node = graph.nodes.get(pre)
      if (!node) continue
      if (node.frequency === frequency && !result.has(pre)) {
        result.set(pre, {
          status: 'completed',
          evidence: 'inferred',
          reason: `由后置任务 ${source.id} 的${STATUS_LABELS[source.status]}状态推断同周期前置已完成`,
          inferred: true,
        })
      }
      queue.push({ id: pre, source })
    }
  }
}

function propagateDownstreamSameFrequency(
  graph: QuestGraph,
  result: Map<string, StatusInfo>,
  frequency: Frequency,
  seeds: PropagationSeed[]
): void {
  const visited = new Set<string>()
  const queue: Array<{ id: string; source: PropagationSeed }> = []

  for (const seed of seeds) {
    visited.add(seed.id)
    queue.push({ id: seed.id, source: seed })
  }

  for (let head = 0; head < queue.length; head += 1) {
    const { id, source } = queue[head]
    for (const post of graph.post.get(id) || []) {
      if (visited.has(post)) continue
      visited.add(post)
      const node = graph.nodes.get(post)
      if (!node) continue
      if (node.frequency === frequency && !result.has(post)) {
        result.set(post, {
          status: 'locked',
          evidence: 'inferred',
          reason: `前置任务 ${source.id} 尚未完成（同周期推断）`,
          inferred: true,
        })
      }
      queue.push({ id: post, source })
    }
  }
}

export function computeStatuses(graph: QuestGraph, context: StatusContext = {}): Map<string, StatusInfo> {
  const result = new Map<string, StatusInfo>()
  const manual = context.manual || {}
  const observed = context.observed || {}
  const snapshot = context.snapshot || null
  const now = context.now ?? Date.now()
  const queue: string[] = []
  const seedGroups = new Map<Frequency, PropagationSeed[]>()
  const preOf = (id: string): string[] => graph.pre.get(id) || []

  const addPropagationSeed = (id: string, status: PropagationSeedStatus): void => {
    const node = graph.nodes.get(id)
    if (!node) return
    const seeds = seedGroups.get(node.frequency) || []
    seeds.push({ id, status })
    seedGroups.set(node.frequency, seeds)
  }

  for (const node of graph.nodes.values()) {
    const id = node.id
    const manualStatus = manual[id]
    if (isKnownStatus(manualStatus)) {
      result.set(id, {
        status: manualStatus,
        evidence: 'manual',
        reason: '用户手动标记',
        inferred: false,
      })
      if (manualStatus === 'completed' || manualStatus === 'active' || manualStatus === 'unlocked') {
        queue.push(id)
      }
      if (manualStatus === 'unlocked' || manualStatus === 'active') {
        addPropagationSeed(id, manualStatus)
      }
      continue
    }

    const entry = snapshot?.quests[id]
    if (entry) {
      if (entry.state === 3) {
        result.set(id, {
          status: 'completed',
          evidence: 'direct',
          reason: '任务列表显示已完成，奖励尚未领取（仍视为进行中）',
          inferred: false,
          rewardPending: true,
        })
        queue.push(id)
        continue
      }
      if (entry.state === 2) {
        result.set(id, {
          status: 'active',
          evidence: 'direct',
          reason: `任务列表显示进行中（进度档位 ${entry.progress}/2）`,
          inferred: false,
        })
        queue.push(id)
        addPropagationSeed(id, 'active')
        continue
      }
      if (entry.state === 1) {
        result.set(id, {
          status: 'unlocked',
          evidence: 'direct',
          reason: '任务列表显示已出现但尚未接取',
          inferred: false,
        })
        addPropagationSeed(id, 'unlocked')
        continue
      }
    }

    const record = observed[id]
    if (record && isObservedFresh(node.frequency, record, now)) {
      result.set(id, {
        status: 'completed',
        evidence: 'observed',
        reason: `曾观察到该任务完成（${record.source === 'disappeared' ? '从任务列表消失' : '任务列表状态'}）`,
        inferred: true,
        period: record.period,
      })
      queue.push(id)
    }
  }

  // A marked unlocked/active quest gives a frequency-scoped hint: same-frequency
  // ancestors are complete. Grouping by frequency keeps this to one multi-source
  // traversal per frequency instead of walking the graph again for every seed.
  // Completion evidence is applied before locking so a node that is both an
  // ancestor of one seed and a descendant of another follows the stronger proof.
  for (const [frequency, seeds] of seedGroups) {
    propagateUpstreamSameFrequency(graph, result, frequency, seeds)
  }

  // An active/completed quest proves its prerequisites are complete, across
  // frequencies. Unlocked quests do not make this stronger claim.
  while (queue.length) {
    const id = queue.shift() as string
    const current = result.get(id)
    if (!current || (current.status !== 'completed' && current.status !== 'active')) continue
    for (const pre of preOf(id)) {
      if (result.has(pre)) continue
      result.set(pre, {
        status: 'completed',
        evidence: 'inferred',
        reason: `由后置任务 ${id} 的${STATUS_LABELS[displayStatus(current)]}状态推断`,
        inferred: true,
      })
      queue.push(pre)
    }
  }

  // Now the frequency-scoped forward half: same-frequency descendants of an
  // unlocked/active seed are locked, without overriding completed evidence.
  for (const [frequency, seeds] of seedGroups) {
    propagateDownstreamSameFrequency(graph, result, frequency, seeds)
  }

  // Locked propagates forward until stable: an unfinished prerequisite blocks
  // its successors regardless of node iteration order.
  let lockedChanged = true
  while (lockedChanged) {
    lockedChanged = false
    for (const node of graph.nodes.values()) {
      if (result.has(node.id)) continue
      const pres = preOf(node.id)
      const firstBlocker = pres.find((id) => {
        const info = result.get(id)
        if (!info) return false
        // A completed quest whose reward is still pending remains accepted,
        // so it must keep blocking its successors just like an active quest.
        const status = displayStatus(info)
        return status === 'active' || status === 'unlocked' || status === 'locked'
      })
      if (firstBlocker) {
        const blocker = result.get(firstBlocker)
        const reason =
          blocker?.status === 'completed' && blocker.rewardPending
            ? `前置任务 ${firstBlocker} 已完成但奖励尚未领取`
            : `前置任务 ${firstBlocker} 尚未完成`
        result.set(node.id, {
          status: 'locked',
          evidence: 'inferred',
          reason,
          inferred: true,
        })
        lockedChanged = true
      }
    }
  }

  // For a non-periodic quest, all prerequisites being complete is enough to
  // infer completion: there is no reset boundary that could invalidate the
  // previous completion. Periodic quests stay unknown because a completion in
  // an earlier cycle says nothing about the current cycle.
  //
  // Iterate to a fixed point so a completed single-quest chain propagates even
  // when graph iteration order is not topological.
  let inferredChanged = true
  while (inferredChanged) {
    inferredChanged = false
    for (const node of graph.nodes.values()) {
      if (result.has(node.id)) continue
      const pres = preOf(node.id)
      if (pres.length === 0) continue
      if (isPeriodicFrequency(node.frequency)) continue
      if (!pres.every((id) => result.get(id)?.status === 'completed')) continue
      result.set(node.id, {
        status: 'completed',
        evidence: 'inferred',
        reason: '全部前置任务已完成，推断该非周期任务已完成',
        inferred: true,
      })
      inferredChanged = true
    }
  }

  // Anything still without evidence is unknown, never a guessed completion.
  for (const node of graph.nodes.values()) {
    if (result.has(node.id)) continue
    const pres = preOf(node.id)
    if (pres.length === 0) {
      setIfAbsent(result, node.id, {
        status: 'unknown',
        evidence: 'unknown',
        reason: '没有前置任务，也没有任务列表状态，无法确定',
        inferred: true,
      })
    } else if (
      pres.every((id) => {
        const info = result.get(id)
        return info ? displayStatus(info) === 'completed' : false
      })
    ) {
      setIfAbsent(result, node.id, {
        status: 'unknown',
        evidence: 'unknown',
        reason: isPeriodicFrequency(node.frequency)
          ? '全部前置任务已完成，但周期任务的当前周期状态无法确认'
          : '全部前置任务已完成，但状态推断未能完成',
        inferred: true,
      })
    } else {
      setIfAbsent(result, node.id, {
        status: 'unknown',
        evidence: 'unknown',
        reason: '部分前置状态未知，无法判断是否解锁',
        inferred: true,
      })
    }
  }

  return result
}

export function summarizeStatuses(statuses: Map<string, StatusInfo>): StatusSummary {
  const summary: StatusSummary = { completed: 0, unlocked: 0, active: 0, locked: 0, unknown: 0 }
  for (const info of statuses.values()) summary[displayStatus(info)] += 1
  return summary
}

export function mergeActiveQuests(
  snapshot: QuestSnapshot | null | undefined,
  activeQuests: Record<string, PoiActiveQuest> | null | undefined
): QuestSnapshot | null {
  const entries = activeQuests || {}
  if (!snapshot && Object.keys(entries).length === 0) return null
  const quests: Record<string, QuestListEntry> = { ...(snapshot?.quests || {}) }
  let at = snapshot?.at ?? null
  for (const [id, active] of Object.entries(entries)) {
    const state = Number(active?.detail?.api_state)
    if (state !== 2 && state !== 3) continue
    const existing = quests[id]
    if (existing && existing.state === 3 && state !== 3) continue
    const time = Number(active?.time) || at || Date.now()
    quests[id] = {
      state: state as 2 | 3,
      progress: Number(active?.detail?.api_progress_flag) || existing?.progress || 0,
      updatedAt: Math.max(existing?.updatedAt || 0, time),
      title: existing?.title,
      detail: existing?.detail,
      category: existing?.category,
      type: existing?.type,
    }
    at = at === null ? time : Math.max(at, time)
  }
  return {
    tabId: snapshot?.tabId ?? null,
    at,
    quests,
    responseIds: snapshot?.responseIds || [],
    execCount: snapshot?.execCount ?? null,
    total: snapshot?.total ?? null,
    listComplete: snapshot?.listComplete === true,
  }
}

export interface ObservationUpdate {
  log: ObservedLog
  changed: boolean
}

export function recordObservations(
  previous: QuestSnapshot | null | undefined,
  next: QuestSnapshot | null | undefined,
  current: ObservedLog,
  dataset: QuestDataset,
  now: number = Date.now()
): ObservationUpdate {
  if (!next) return { log: current, changed: false }
  const log: ObservedLog = { ...current }
  let changed = false

  const put = (id: string, at: number, source: ObservedCompletion['source']): void => {
    const node = dataset.nodes.get(id) || null
    if (!node) return
    const period = periodKey(node.frequency, at)
    const existing = log[id]
    if (existing && existing.period === period && existing.at >= at) return
    log[id] = { at, period, source }
    changed = true
  }

  for (const [id, entry] of Object.entries(next.quests)) {
    if (entry.state === 3) put(id, entry.updatedAt || next.at || now, 'questlist')
    if (entry.state === 1 && log[id]) {
      delete log[id]
      changed = true
    }
  }

  // Only compare two consecutive full-tab responses. A quest disappearing from
  // the complete list between such responses is evidence of completion for
  // daily/weekly/etc. quests, but never the sole basis for "locked".
  if (previous && previous.tabId === 0 && next.tabId === 0) {
    const nextIds = new Set(next.responseIds)
    const previousIds = new Set(previous.responseIds)
    for (const id of previousIds) {
      if (nextIds.has(id)) continue
      const before = previous.quests[id]
      if (!before || (before.state !== 2 && before.state !== 3)) continue
      const after = next.quests[id]
      if (after && after.state === 1) continue
      put(id, next.at || now, 'disappeared')
    }
  }

  return { log, changed }
}

export function pruneObserved(log: ObservedLog, dataset: QuestDataset, now: number = Date.now()): ObservedLog {
  const result: ObservedLog = {}
  let changed = false
  for (const [id, record] of Object.entries(log)) {
    const node = dataset.nodes.get(id)
    if (!node) {
      result[id] = record
      continue
    }
    if (isObservedFresh(node.frequency, record, now)) result[id] = record
    else changed = true
  }
  return changed ? result : log
}
