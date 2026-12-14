import type {
  Frequency,
  ManualStatusInput,
  ObservedCompletion,
  ObservedLog,
  PoiActiveQuest,
  QuestDataset,
  QuestGraph,
  QuestListEntry,
  QuestNodeData,
  QuestSnapshot,
  QuestStatus,
  StatusContext,
  StatusEvidence,
  StatusInfo,
  StatusSummary,
} from '../types.ts'
import {
  RESET_HOUR_JST,
  isObservedFresh,
  isPeriodicFrequency,
  periodKey,
  periodStart,
  validResetMonth,
  yearlyResetMonth,
} from './period.ts'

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
export function displayStatus(status?: StatusInfo | null): QuestStatus {
  if (!status) return 'unknown'
  return status.status === 'completed' && status.rewardPending ? 'active' : status.status
}

export function isInProgress(status: StatusInfo): boolean {
  return displayStatus(status) === 'active'
}

type SeedClass = 'periodic' | 'permanent'

interface NodeFacts {
  ever: boolean
  periods: Set<string>
  evidence?: StatusEvidence
  reason?: string
  inferred?: boolean
  /** Direct or manual states that are not completions (active/unlocked/locked). */
  status?: QuestStatus
  rewardPending?: boolean
}

interface SatisfiedSeed {
  id: string
  seedClass: SeedClass
  refAt: number
  reason: string
}

function normalizeManualMark(
  input: ManualStatusInput | undefined
): { status: QuestStatus; at: number | null } | null {
  if (!input) return null
  if (typeof input === 'string') return isKnownStatus(input) ? { status: input, at: null } : null
  if (!isKnownStatus(input.status)) return null
  const at = input.at
  return {
    status: input.status,
    at: typeof at === 'number' && Number.isFinite(at) ? at : null,
  }
}

function seedClassOf(frequency: Frequency): SeedClass {
  return isPeriodicFrequency(frequency) ? 'periodic' : 'permanent'
}

export function computeStatuses(
  graph: QuestGraph,
  context: StatusContext = {}
): Map<string, StatusInfo> {
  const now = context.now ?? Date.now()
  const snapshot = context.snapshot ?? null
  const observed = context.observed || {}
  const manual = context.manual || {}
  const facts = new Map<string, NodeFacts>()
  const seeds: SatisfiedSeed[] = []
  const preOf = (id: string): string[] => graph.pre.get(id) || []

  const ensure = (id: string): NodeFacts => {
    let item = facts.get(id)
    if (!item) {
      item = { ever: false, periods: new Set<string>() }
      facts.set(id, item)
    }
    return item
  }

  const resetMonthOf = (id: string): number | undefined =>
    validResetMonth(snapshot?.quests[id]?.resetMonth) ??
    validResetMonth(observed[id]?.resetMonth) ??
    validResetMonth(graph.nodes.get(id)?.resetMonth)

  const isFresh = (node: QuestNodeData, item: NodeFacts | undefined): boolean =>
    Boolean(item && item.periods.has(periodKey(node.frequency, now, RESET_HOUR_JST, resetMonthOf(node.id))))

  // A prerequisite is satisfied only with current-cycle evidence when it is
  // periodic: a completion in an earlier cycle says nothing about this one.
  const isSatisfied = (node: QuestNodeData, item: NodeFacts | undefined): boolean =>
    Boolean(item && item.ever) && (!isPeriodicFrequency(node.frequency) || isFresh(node, item))

  // Prerequisite codes the static data could not resolve are a data gap, not a
  // satisfied condition: never guess completion for or through such a quest.
  const hasDataGap = (node: QuestNodeData): boolean =>
    Boolean(node.unresolvedPrerequisites && node.unresolvedPrerequisites.length)

  const addSeed = (
    id: string,
    frequency: Frequency,
    refAt: number,
    status: QuestStatus
  ): void => {
    const seeded = seedClassOf(frequency)
    seeds.push({
      id,
      seedClass: seeded,
      refAt,
      reason:
        seeded === 'periodic'
          ? `由后置任务 ${id} 的${STATUS_LABELS[status]}状态推断前置已完成`
          : `由后置任务 ${id} 的${STATUS_LABELS[status]}状态推断`,
    })
  }

  // Pass 1: evidence from the game response, the observation log or the user.
  for (const node of graph.nodes.values()) {
    const id = node.id
    const mark = normalizeManualMark(manual[id])
    if (mark) {
      const item = ensure(id)
      item.evidence = 'manual'
      item.inferred = false
      item.reason = '用户手动标记'
      if (mark.status === 'completed') {
        item.ever = true
        // A manual completion only covers the period it was marked in, so it
        // expires for periodic quests once that period is over.
        item.periods.add(periodKey(node.frequency, mark.at ?? now, RESET_HOUR_JST, resetMonthOf(id)))
        addSeed(id, node.frequency, mark.at ?? now, 'completed')
      } else {
        item.status = mark.status
        if (mark.status === 'unlocked' || mark.status === 'active') {
          addSeed(id, node.frequency, mark.at ?? now, mark.status)
        }
      }
      continue
    }

    const entry = snapshot?.quests[id]
    if (entry) {
      const at = entry.updatedAt || snapshot?.at || now
      const resetMonth = resetMonthOf(id)
      const inPeriod =
        !isPeriodicFrequency(node.frequency) ||
        periodKey(node.frequency, at, RESET_HOUR_JST, resetMonth) ===
          periodKey(node.frequency, now, RESET_HOUR_JST, resetMonth)
      if (entry.state === 3) {
        const item = ensure(id)
        item.ever = true
        item.periods.add(periodKey(node.frequency, at, RESET_HOUR_JST, resetMonth))
        item.evidence = 'direct'
        item.inferred = false
        item.rewardPending = true
        item.reason = '任务列表显示已完成，奖励尚未领取（仍视为进行中）'
        addSeed(id, node.frequency, at, 'completed')
        continue
      }
      const status: QuestStatus = entry.state === 2 ? 'active' : 'unlocked'
      // A periodic quest from an earlier period has reset and is no longer
      // active or unlocked now, though seeing it then still proves its
      // prerequisites were satisfied at `at`.
      addSeed(id, node.frequency, at, status)
      if (inPeriod) {
        const item = ensure(id)
        item.status = status
        item.evidence = 'direct'
        item.inferred = false
        item.reason =
          entry.state === 2
            ? `任务列表显示进行中（进度档位 ${entry.progress}/2）`
            : '任务列表显示已出现但尚未接取'
        continue
      }
    }

    const record = observed[id]
    if (record) {
      const item = ensure(id)
      item.ever = true
      item.periods.add(record.period)
      item.evidence = 'observed'
      item.inferred = true
      item.reason = `曾观察到该任务完成（${record.source === 'disappeared' ? '从任务列表消失' : '任务列表状态'}）`
      addSeed(id, node.frequency, record.at, 'completed')
    }
  }

  // Pass 2: a quest the game offered (or that was cleared) proves that its
  // prerequisites' clear flags were true when it became available (or was
  // accepted), which for a periodic quest can be any time inside its period,
  // not necessarily at `refAt`: a periodic quest stays offered after unlock
  // and accepted quests are completed later. The bound therefore starts at
  // the seed's own period start. Going further up, all we know is that the
  // moment we just crossed (the prerequisite's clearing) is no earlier than
  // the start of the period we crossed: an ancestor's period can only be
  // proven to host that moment when the period starts no later than this
  // bound. A permanent node erases the bound, so everything above it is only
  // known to be cleared at some point in the past (a weekly quest behind a
  // completed single quest is not necessarily cleared this week).
  const NO_BOUND = Number.NEGATIVE_INFINITY
  for (const seed of seeds) {
    const seedNode = graph.nodes.get(seed.id)
    const seedBound =
      seed.seedClass === 'periodic' && seedNode
        ? periodStart(seedNode.frequency, seed.refAt, RESET_HOUR_JST, resetMonthOf(seed.id))
        : seed.seedClass === 'periodic'
          ? Number.POSITIVE_INFINITY
          : NO_BOUND
    const bounds = new Map<string, number>([[seed.id, seedBound]])
    const queue: string[] = [seed.id]
    while (queue.length) {
      const current = queue.pop() as string
      const bound = bounds.get(current) ?? NO_BOUND
      for (const pre of preOf(current)) {
        const preNode = graph.nodes.get(pre)
        if (!preNode) continue
        const item = ensure(pre)
        const preResetMonth = resetMonthOf(pre)
        const periodic = isPeriodicFrequency(preNode.frequency)
        const start = periodic ? periodStart(preNode.frequency, seed.refAt, RESET_HOUR_JST, preResetMonth) : NO_BOUND
        const fresh = periodic && start <= bound
        if (!item.ever) {
          item.ever = true
          if (!item.evidence) {
            item.evidence = 'inferred'
            item.inferred = true
            item.reason = seed.reason
          }
        }
        if (fresh) {
          const key = periodKey(preNode.frequency, seed.refAt, RESET_HOUR_JST, preResetMonth)
          // The reason should point at the seed that actually placed the
          // prerequisite in its current period, not whichever seed merely
          // proved it was cleared at some point in the past.
          const currentKey = periodKey(preNode.frequency, now, RESET_HOUR_JST, preResetMonth)
          if (key === currentKey && !item.periods.has(key) && item.evidence === 'inferred') {
            item.reason = seed.reason
          }
          item.periods.add(key)
        }
        const nextBound = fresh ? start : NO_BOUND
        const known = bounds.get(pre)
        if (known !== undefined && known >= nextBound) continue
        bounds.set(pre, nextBound)
        queue.push(pre)
      }
    }
  }

  // Pass 3: locked, to a fixed point. An unfinished prerequisite keeps its
  // successors out of reach regardless of node iteration order.
  const currentPeriodStart = (node: QuestNodeData): number =>
    isPeriodicFrequency(node.frequency)
      ? periodStart(node.frequency, now, RESET_HOUR_JST, resetMonthOf(node.id))
      : Number.NEGATIVE_INFINITY
  const lockedBy = new Map<string, string[]>()
  const statusOf = (id: string): QuestStatus | undefined => {
    const item = facts.get(id)
    if (item?.status) return item.status
    if (lockedBy.has(id)) return 'locked'
    if (!item?.ever) return undefined
    const node = graph.nodes.get(id)
    if (!node) return undefined
    if (!isPeriodicFrequency(node.frequency)) return 'completed'
    return isFresh(node, item) ? 'completed' : 'unknown'
  }

  let lockedChanged = true
  while (lockedChanged) {
    lockedChanged = false
    for (const node of graph.nodes.values()) {
      const item = facts.get(node.id)
      if (item?.status) continue
      const periodic = isPeriodicFrequency(node.frequency)
      // A quest with a permanent or current-cycle completion stays completed,
      // but a stale periodic completion (cleared in an earlier cycle) can still
      // be locked for the current cycle when a prerequisite rules it out.
      const stalePeriodic = Boolean(item?.ever && periodic && !isFresh(node, item))
      if (item?.ever && !stalePeriodic) continue
      const nodeStart = periodic ? currentPeriodStart(node) : Number.NEGATIVE_INFINITY
      const blockers = preOf(node.id).filter((id) => {
        const status = statusOf(id)
        const blocking =
          status === 'active' ||
          status === 'unlocked' ||
          status === 'locked' ||
          (status === 'completed' && Boolean(facts.get(id)?.rewardPending))
        if (!blocking) return false
        // For a stale periodic completion, an unfinished prerequisite only
        // rules out this cycle when its current period covers this quest's
        // current period: a daily quest active today says nothing about a
        // monthly quest that could have been cleared earlier this month.
        if (stalePeriodic) {
          const preNode = graph.nodes.get(id)
          if (!preNode || currentPeriodStart(preNode) > nodeStart) return false
        }
        return true
      })
      if (!blockers.length) continue
      const existing = lockedBy.get(node.id)
      if (existing && existing.length === blockers.length) continue
      lockedBy.set(node.id, blockers)
      lockedChanged = true
    }
  }

  // Absence is only evidence when the snapshot really covers the whole
  // all-quests tab, and the riskier direction is opt-in.
  const settings = context.settings || {}
  const clearedAt = snapshot?.clearedAt || {}
  const listKnown = Boolean(snapshot && snapshot.listComplete && snapshot.at !== null)
  const canAssumeAbsence = listKnown && settings.assumeAbsentCompleted === true
  const isAbsent = (node: QuestNodeData): boolean =>
    canAssumeAbsence && !(snapshot as QuestSnapshot).quests[node.id]
  // A periodic conclusion is only valid inside the period of the snapshot it
  // was read from; an older complete list says nothing about this cycle.
  const snapshotInPeriod = (node: QuestNodeData): boolean => {
    const resetMonth = resetMonthOf(node.id)
    return (
      !isPeriodicFrequency(node.frequency) ||
      periodKey(node.frequency, (snapshot as QuestSnapshot).at as number, RESET_HOUR_JST, resetMonth) ===
        periodKey(node.frequency, now, RESET_HOUR_JST, resetMonth)
    )
  }

  // Pass 4: all prerequisites being satisfied proves completion for a
  // non-periodic quest: there is no reset boundary that could invalidate it.
  // Periodic quests and quests without known prerequisites would simply be
  // visible while unfinished, so they need the opt-in absence proof instead.
  let inferredChanged = true
  while (inferredChanged) {
    inferredChanged = false
    for (const node of graph.nodes.values()) {
      const existing = facts.get(node.id)
      if (existing?.ever || existing?.status || lockedBy.has(node.id)) continue
      if (hasDataGap(node)) continue
      const pres = preOf(node.id)
      const satisfied = pres.every((id) => {
        const preNode = graph.nodes.get(id)
        return preNode ? isSatisfied(preNode, facts.get(id)) : false
      })
      if (!satisfied) continue
      // A prerequisite claimed after this list was generated is known to be
      // complete, but the list predates the claim: it cannot describe the
      // successors the claim just unlocked. They stay unproven until a newer
      // complete list replaces the snapshot, instead of jumping from locked
      // to completed the moment a reward is claimed.
      if (pres.some((id) => clearedAt[id] !== undefined)) continue
      const requiresAbsence = isPeriodicFrequency(node.frequency) || pres.length === 0
      if (requiresAbsence && !(isAbsent(node) && snapshotInPeriod(node))) continue
      const item = ensure(node.id)
      item.ever = true
      item.periods.add(periodKey(node.frequency, now, RESET_HOUR_JST, resetMonthOf(node.id)))
      // Absence-based conclusions are assumptions, not proofs: the complete
      // list cannot rule out an unlock gate that is not a quest prerequisite.
      item.evidence = requiresAbsence ? 'assumed' : 'inferred'
      item.inferred = true
      item.reason = requiresAbsence
        ? '未出现在完整任务列表中且前置已满足，推断已完成'
        : '全部前置任务已完成，推断该非周期任务已完成'
      inferredChanged = true
    }
  }

  // Pass 5: derive the display status; anything still without evidence is
  // unknown, never a guessed completion.
  const result = new Map<string, StatusInfo>()
  const putResult = (node: QuestNodeData, info: StatusInfo): void => {
    const resetMonth = node.frequency === 'yearly' ? resetMonthOf(node.id) : undefined
    result.set(node.id, resetMonth ? { ...info, resetMonth } : info)
  }
  for (const node of graph.nodes.values()) {
    const item = facts.get(node.id)
    const currentKey = periodKey(node.frequency, now, RESET_HOUR_JST, resetMonthOf(node.id))
    if (item?.status) {
      putResult(node, {
        status: item.status,
        evidence: item.evidence || 'direct',
        reason: item.reason || '',
        inferred: item.inferred ?? false,
        clearedEver: item.ever,
      })
      continue
    }
    const blockers = lockedBy.get(node.id)
    if (blockers) {
      const rewardPendingBlockers = blockers.filter((id) => Boolean(facts.get(id)?.rewardPending))
      const unfinishedBlockers = blockers.filter((id) => !facts.get(id)?.rewardPending)
      const parts: string[] = []
      if (unfinishedBlockers.length) {
        const samePeriod =
          isPeriodicFrequency(node.frequency) &&
          unfinishedBlockers.every((id) => graph.nodes.get(id)?.frequency === node.frequency)
        parts.push(
          `前置任务 ${unfinishedBlockers.join('、')} 尚未完成${samePeriod ? '（同周期推断）' : ''}`
        )
      }
      if (rewardPendingBlockers.length) {
        parts.push(`前置任务 ${rewardPendingBlockers.join('、')} 已完成但奖励尚未领取`)
      }
      putResult(node, {
        status: 'locked',
        evidence: 'inferred',
        reason: parts.join('；'),
        inferred: true,
        ...(item?.ever ? { clearedEver: true } : {}),
      })
      continue
    }
    if (item?.ever) {
      const fresh = isFresh(node, item)
      if (fresh || !isPeriodicFrequency(node.frequency)) {
        putResult(node, {
          status: 'completed',
          evidence: item.evidence || 'inferred',
          reason: item.reason || '推断已完成',
          inferred: item.inferred ?? true,
          clearedEver: true,
          clearedPeriod: fresh ? currentKey : 'permanent',
          ...(item.rewardPending ? { rewardPending: true } : {}),
        })
      } else {
        const periods = [...item.periods]
        putResult(node, {
          status: 'unknown',
          evidence: item.evidence || 'observed',
          reason: periods.length
            ? `曾在 ${periods[periods.length - 1]} 周期完成，本周期（${currentKey}）未确认`
            : '由后置任务推断曾完成，本周期尚未确认',
          inferred: true,
          clearedEver: true,
        })
      }
      continue
    }
    const pres = preOf(node.id)
    if (pres.length === 0) {
      putResult(node, {
        status: 'unknown',
        evidence: 'unknown',
        reason: hasDataGap(node)
          ? '上游数据无法解析该任务的前置编号，无法确定'
          : '没有前置任务，也没有任务列表状态，无法确定',
        inferred: true,
      })
      continue
    }
    const unsatisfied = pres.filter((id) => {
      const preNode = graph.nodes.get(id)
      return preNode ? !isSatisfied(preNode, facts.get(id)) : true
    })
    const staleOnly = unsatisfied.every((id) => Boolean(facts.get(id)?.ever))
    const awaitingList = pres.filter(
      (id) => clearedAt[id] !== undefined && !unsatisfied.includes(id)
    )
    putResult(node, {
      status: 'unknown',
      evidence: 'unknown',
      reason: hasDataGap(node)
        ? '上游数据无法解析该任务的部分前置编号，无法确定'
        : unsatisfied.length === 0 && awaitingList.length > 0
          ? `前置任务 ${awaitingList.join('、')} 已领取奖励，等待下一次完整任务列表确认`
          : unsatisfied.length === 0
            ? '全部前置任务已完成，但周期任务的当前周期状态无法确认'
            : staleOnly
              ? '全部前置任务已完成，但当前周期状态无法确认'
              : '部分前置状态未知，无法判断是否解锁',
      inferred: true,
    })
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
  // POI stamps `time: Date.now()` on every response that lists an accepted
  // quest, so it says when the quest was last seen, not when its state began.
  // Only a state change may move `updatedAt`, otherwise a daily quest finished
  // yesterday would look finished today after the reset. For the same reason
  // the moment of the last full list (`at`) must not move either.
  const at = snapshot?.at ?? null
  for (const [id, active] of Object.entries(entries)) {
    const state = Number(active?.detail?.api_state)
    if (state !== 2 && state !== 3) continue
    const existing = quests[id]
    if (existing && existing.state === 3 && state !== 3) continue
    const time = Number(active?.time) || at || Date.now()
    const resetMonth = yearlyResetMonth(active?.detail?.api_label_type) ?? existing?.resetMonth
    quests[id] = {
      state: state as 2 | 3,
      progress: Number(active?.detail?.api_progress_flag) || existing?.progress || 0,
      updatedAt:
        existing && existing.state === state ? existing.updatedAt : Math.max(existing?.updatedAt || 0, time),
      title: existing?.title,
      detail: existing?.detail,
      category: existing?.category,
      type: existing?.type,
      ...(resetMonth ? { resetMonth } : {}),
    }
  }
  return {
    tabId: snapshot?.tabId ?? null,
    at,
    quests,
    responseIds: snapshot?.responseIds || [],
    execCount: snapshot?.execCount ?? null,
    total: snapshot?.total ?? null,
    listComplete: snapshot?.listComplete === true,
    // The list is unchanged apart from the locally claimed rewards, so the
    // pending-claim markers must survive the merge.
    ...(snapshot?.clearedAt ? { clearedAt: snapshot.clearedAt } : {}),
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
    const resetMonth =
      validResetMonth(next.quests[id]?.resetMonth) ??
      validResetMonth(previous?.quests[id]?.resetMonth) ??
      validResetMonth(node.resetMonth) ??
      validResetMonth(current[id]?.resetMonth)
    const period = periodKey(node.frequency, at, RESET_HOUR_JST, resetMonth)
    const existing = log[id]
    if (existing && existing.period === period && existing.at >= at && existing.resetMonth === resetMonth) return
    log[id] = { at, period, source, ...(resetMonth ? { resetMonth } : {}) }
    changed = true
  }

  for (const [id, entry] of Object.entries(next.quests)) {
    if (entry.state === 3) put(id, entry.updatedAt || next.at || now, 'questlist')
    if (entry.state === 1 && log[id]) {
      delete log[id]
      changed = true
    }
  }

  // Only compare two consecutive complete all-quests responses. A quest
  // disappearing from the complete list between such responses is evidence of
  // completion for daily/weekly/etc. quests, but never the sole basis for
  // "locked". A partial list would make quests on other pages look finished.
  if (previous && next && previous.listComplete && next.listComplete && previous.tabId === 0 && next.tabId === 0) {
    const nextIds = new Set(next.responseIds)
    const previousIds = new Set(previous.responseIds)
    for (const id of previousIds) {
      if (nextIds.has(id)) continue
      const before = previous.quests[id]
      if (!before || (before.state !== 2 && before.state !== 3)) continue
      const after = next.quests[id]
      if (after && after.state === 1) continue
      // A claim drops the quest from the snapshot before the server sends a
      // new list; stamp the observation with the claim time, not the stale
      // generation time of the list it disappeared from.
      put(id, next.clearedAt?.[id] ?? next.at ?? now, 'disappeared')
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
    if (isObservedFresh(node.frequency, record, now, node.resetMonth)) result[id] = record
    else changed = true
  }
  return changed ? result : log
}
