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
  type TimeRange,
  isObservedFresh,
  isPeriodicFrequency,
  isTimeInRange,
  periodKey,
  periodRange,
  periodStart,
  rangeContains,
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

const PERMANENT_RANGE: TimeRange = {
  start: Number.NEGATIVE_INFINITY,
  end: Number.POSITIVE_INFINITY,
}

const EVIDENCE_RANK: Record<StatusEvidence, number> = {
  manual: 5,
  direct: 4,
  observed: 3,
  inferred: 2,
  assumed: 1,
  unknown: 0,
}

export const MANUAL_STATUS_ORDER: QuestStatus[] = ['completed', 'locked', 'unknown']

export function isAllowedManualStatus(value: unknown): value is 'completed' | 'locked' | 'unknown' {
  return value === 'completed' || value === 'locked' || value === 'unknown'
}

interface UnlockRecord {
  range: TimeRange
  evidence: StatusEvidence
  inferred: boolean
  reason: string
  /** Reason string carried when propagating this record upward to prerequisites. */
  propagationReason: string
  /** Last known period key when the completion came from a direct/observed/manual record. */
  recordedPeriod?: string
}

interface ActiveListRecord {
  entry: QuestListEntry
  at: number
  expired: boolean
}

function normalizeManualMark(
  input: ManualStatusInput | undefined
): { status: 'completed' | 'locked' | 'unknown'; at: number | null } | null {
  if (!input) return null
  if (typeof input === 'string') {
    return isAllowedManualStatus(input) ? { status: input, at: null } : null
  }
  if (!isAllowedManualStatus(input.status)) return null
  const at = input.at
  return {
    status: input.status,
    at: typeof at === 'number' && Number.isFinite(at) ? at : null,
  }
}

/**
 * Choose the more recent / higher-priority unlock record when merging sets.
 * A range contained in the node's current period always wins over an expired
 * range; otherwise prefer the later range start, then the later observation
 * timestamp, then higher evidence priority.
 */
function shouldReplaceRecord(
  existing: UnlockRecord | undefined,
  candidate: UnlockRecord,
  currentRange: TimeRange
): boolean {
  if (!existing) return true
  const existingValid = rangeContains(currentRange, existing.range)
  const candidateValid = rangeContains(currentRange, candidate.range)
  if (candidateValid !== existingValid) return candidateValid
  if (candidate.range.start !== existing.range.start) {
    return candidate.range.start > existing.range.start
  }
  if (candidate.range.end !== existing.range.end) {
    return candidate.range.end > existing.range.end
  }
  return EVIDENCE_RANK[candidate.evidence] > EVIDENCE_RANK[existing.evidence]
}

function mergeUnlockRecord(
  map: Map<string, UnlockRecord>,
  id: string,
  candidate: UnlockRecord,
  currentRange: TimeRange
): boolean {
  const existing = map.get(id)
  if (!shouldReplaceRecord(existing, candidate, currentRange)) return false
  map.set(id, candidate)
  return true
}

export function computeStatuses(
  graph: QuestGraph,
  context: StatusContext = {}
): Map<string, StatusInfo> {
  const now = context.now ?? Date.now()
  const snapshot = context.snapshot ?? null
  const observed = context.observed || {}
  const manual = context.manual || {}
  const preOf = (id: string): string[] => graph.pre.get(id) || []
  const postOf = (id: string): string[] => graph.post.get(id) || []

  const resetMonthOf = (id: string): number | undefined =>
    validResetMonth(snapshot?.quests[id]?.resetMonth) ??
    validResetMonth(observed[id]?.resetMonth) ??
    validResetMonth(graph.nodes.get(id)?.resetMonth)

  const currentRangeCache = new Map<string, TimeRange>()
  const currentRangeOf = (node: QuestNodeData): TimeRange => {
    let range = currentRangeCache.get(node.id)
    if (!range) {
      range = periodRange(node.frequency, now, RESET_HOUR_JST, resetMonthOf(node.id))
      currentRangeCache.set(node.id, range)
    }
    return range
  }

  const unlockRangeFor = (node: QuestNodeData, at: number): TimeRange => {
    if (!isPeriodicFrequency(node.frequency)) return PERMANENT_RANGE
    return {
      start: periodStart(node.frequency, at, RESET_HOUR_JST, resetMonthOf(node.id)),
      end: at,
    }
  }

  const propagateUnlockRangeUp = (preNode: QuestNodeData, childRange: TimeRange): TimeRange => {
    if (!isPeriodicFrequency(preNode.frequency)) return PERMANENT_RANGE
    if (childRange.start === Number.NEGATIVE_INFINITY) {
      return { start: Number.NEGATIVE_INFINITY, end: childRange.end }
    }
    return {
      start: periodStart(preNode.frequency, childRange.start, RESET_HOUR_JST, resetMonthOf(preNode.id)),
      end: childRange.end,
    }
  }

  const hasDataGap = (node: QuestNodeData): boolean =>
    Boolean(node.unresolvedPrerequisites && node.unresolvedPrerequisites.length)

  const propagationReasonFor = (
    id: string,
    frequency: Frequency,
    status: QuestStatus
  ): string =>
    isPeriodicFrequency(frequency)
      ? `由后置任务 ${id} 的${STATUS_LABELS[status]}状态推断前置已完成`
      : `由后置任务 ${id} 的${STATUS_LABELS[status]}状态推断`

  // Build B (unlocked / active / reward-pending entries from snapshot),
  // B''' (expired entries in B), B_active (B - B'''), and B' (claimed since last full list).
  const clearedAt = snapshot?.clearedAt || {}
  const setB = new Map<string, ActiveListRecord>()
  const setBActive = new Map<string, ActiveListRecord>()
  const setBExpired = new Set<string>()
  const setBClaimed = new Map<string, number>()

  for (const node of graph.nodes.values()) {
    const id = node.id
    const entry = snapshot?.quests[id]
    if (entry && clearedAt[id] === undefined) {
      const at = entry.updatedAt || snapshot?.at || now
      const expired = !isTimeInRange(at, currentRangeOf(node))
      const record: ActiveListRecord = { entry, at, expired }
      setB.set(id, record)
      if (expired) setBExpired.add(id)
      else setBActive.set(id, record)
    }
    const claimed = clearedAt[id]
    if (claimed !== undefined && isTimeInRange(claimed, currentRangeOf(node))) {
      setBClaimed.set(id, claimed)
    }
  }

  // Build effective manual overrides (resetting any override contradicted by B - B'''),
  // B'' (manually locked), and A (known completed records) / A' (current-period A).
  const manualNonCompleted = new Map<string, 'locked' | 'unknown'>()
  const setBManualLocked = new Set<string>()
  const setA = new Map<string, UnlockRecord>()

  for (const node of graph.nodes.values()) {
    const id = node.id
    const curr = currentRangeOf(node)
    const resetMonth = resetMonthOf(id)

    // Appendix 1: active/unlocked questlist entries reset manual overrides.
    const mark = setBActive.has(id) ? null : normalizeManualMark(manual[id])
    if (mark) {
      if (mark.status === 'completed') {
        const at = mark.at ?? now
        mergeUnlockRecord(
          setA,
          id,
          {
            range: unlockRangeFor(node, at),
            evidence: 'manual',
            inferred: false,
            reason: '用户手动标记',
            propagationReason: propagationReasonFor(id, node.frequency, 'completed'),
            recordedPeriod: periodKey(node.frequency, at, RESET_HOUR_JST, resetMonth),
          },
          curr
        )
      } else {
        manualNonCompleted.set(id, mark.status)
        if (mark.status === 'locked') setBManualLocked.add(id)
      }
    }

    // Completed-but-unclaimed (state 3) stays in B_active and does not enter A
    // while still in the current period. An expired state 3 entry in B''' is a
    // historical completion record from an earlier period (A \ A').
    if (!setBActive.has(id)) {
      const expiredB = setB.get(id)
      if (expiredB && expiredB.expired && expiredB.entry.state === 3) {
        mergeUnlockRecord(
          setA,
          id,
          {
            range: unlockRangeFor(node, expiredB.at),
            evidence: 'direct',
            inferred: false,
            reason: '任务列表曾显示已完成',
            propagationReason: propagationReasonFor(id, node.frequency, 'completed'),
            recordedPeriod: periodKey(node.frequency, expiredB.at, RESET_HOUR_JST, resetMonth),
          },
          curr
        )
      }

      const claimed = clearedAt[id]
      if (claimed !== undefined) {
        mergeUnlockRecord(
          setA,
          id,
          {
            range: unlockRangeFor(node, claimed),
            evidence: 'observed',
            inferred: true,
            reason: '已领取该任务奖励',
            propagationReason: propagationReasonFor(id, node.frequency, 'completed'),
            recordedPeriod: periodKey(node.frequency, claimed, RESET_HOUR_JST, resetMonth),
          },
          curr
        )
      }

      const record = observed[id]
      if (record) {
        const reason =
          record.source === 'inferred'
            ? '曾通过图推断确认该任务已完成'
            : record.source === 'claimed'
              ? '已通过领奖接口确认该任务完成'
              : `曾观察到该任务完成（${record.source === 'disappeared' ? '从任务列表消失' : '任务列表状态'}）`
        mergeUnlockRecord(
          setA,
          id,
          {
            range: unlockRangeFor(node, record.at),
            evidence: record.source === 'inferred' ? 'inferred' : 'observed',
            inferred: true,
            reason,
            propagationReason: propagationReasonFor(id, node.frequency, 'completed'),
            recordedPeriod: record.period,
          },
          curr
        )
      }
    }
  }

  const setACurrent = new Map<string, UnlockRecord>()
  for (const [id, rec] of setA.entries()) {
    const node = graph.nodes.get(id)
    if (node && rangeContains(currentRangeOf(node), rec.range)) {
      setACurrent.set(id, rec)
    }
  }

  // Step 1: B -> E (direct prerequisites of all unlocked/active/reward-pending quests in B).
  const setE = new Map<string, UnlockRecord>()
  for (const [id, bRec] of setB.entries()) {
    const node = graph.nodes.get(id)
    if (!node) continue
    const bRange = unlockRangeFor(node, bRec.at)
    const status: QuestStatus =
      bRec.entry.state === 3 ? 'completed' : bRec.entry.state === 2 ? 'active' : 'unlocked'
    const reason = propagationReasonFor(id, node.frequency, status)
    for (const preId of preOf(id)) {
      const preNode = graph.nodes.get(preId)
      if (!preNode) continue
      mergeUnlockRecord(
        setE,
        preId,
        {
          range: propagateUnlockRangeUp(preNode, bRange),
          evidence: 'inferred',
          inferred: true,
          reason,
          propagationReason: reason,
        },
        currentRangeOf(preNode)
      )
    }
  }

  // Step 2: A ∪ E -> C (propagate upward to roots); T_2 = A ∪ C ∪ E; P_2 = valid subset of T_2.
  const setT2 = new Map<string, UnlockRecord>()
  const queueUp: string[] = []
  const enqueueUp = (id: string): void => {
    queueUp.push(id)
  }

  for (const [id, rec] of setA.entries()) {
    const node = graph.nodes.get(id)
    if (!node) continue
    if (mergeUnlockRecord(setT2, id, rec, currentRangeOf(node))) enqueueUp(id)
  }
  for (const [id, rec] of setE.entries()) {
    const node = graph.nodes.get(id)
    if (!node) continue
    if (mergeUnlockRecord(setT2, id, rec, currentRangeOf(node))) enqueueUp(id)
  }

  while (queueUp.length) {
    const current = queueUp.pop() as string
    const currentRec = setT2.get(current)
    if (!currentRec) continue
    for (const preId of preOf(current)) {
      const preNode = graph.nodes.get(preId)
      if (!preNode) continue
      const candidate: UnlockRecord = {
        range: propagateUnlockRangeUp(preNode, currentRec.range),
        evidence: 'inferred',
        inferred: true,
        reason: currentRec.propagationReason,
        propagationReason: currentRec.propagationReason,
      }
      if (mergeUnlockRecord(setT2, preId, candidate, currentRangeOf(preNode))) {
        enqueueUp(preId)
      }
    }
  }

  const setP2 = new Map<string, UnlockRecord>()
  for (const [id, rec] of setT2.entries()) {
    const node = graph.nodes.get(id)
    if (node && rangeContains(currentRangeOf(node), rec.range)) {
      setP2.set(id, rec)
    }
  }

  // Step 3: T_3 = P_2 ∪ A'; propagate forward to fixed point P_3.
  const setP3 = new Map<string, { evidence: StatusEvidence; inferred: boolean; reason: string }>()
  for (const [id, rec] of setP2.entries()) {
    setP3.set(id, { evidence: rec.evidence, inferred: rec.inferred, reason: rec.reason })
  }
  for (const [id, rec] of setACurrent.entries()) {
    const existing = setP3.get(id)
    if (!existing || EVIDENCE_RANK[rec.evidence] >= EVIDENCE_RANK[existing.evidence]) {
      setP3.set(id, { evidence: rec.evidence, inferred: rec.inferred, reason: rec.reason })
    }
  }

  const completeListAt =
    snapshot && snapshot.listComplete && snapshot.at !== null ? snapshot.at : null

  let p3Changed = true
  while (p3Changed) {
    p3Changed = false
    for (const node of graph.nodes.values()) {
      const id = node.id
      if (setP3.has(id)) continue
      if (setB.has(id)) continue
      if (manualNonCompleted.has(id)) continue
      const pres = preOf(id)
      if (pres.length === 0) continue
      if (hasDataGap(node)) continue
      if (!pres.every((preId) => setP3.has(preId))) continue
      if (pres.some((preId) => setBClaimed.has(preId))) continue
      if (!isTimeInRange(completeListAt, currentRangeOf(node))) continue
      setP3.set(id, {
        evidence: 'inferred',
        inferred: true,
        reason: isPeriodicFrequency(node.frequency)
          ? '全部前置任务已完成且未出现在完整任务列表中，推断已完成'
          : '全部前置任务已完成，推断该非周期任务已完成',
      })
      p3Changed = true
    }
  }

  // Step 4: T_4 = (B ∪ B' ∪ B'') - B''' -> downward closure D.
  // Shorter periods cannot lock longer periods (single quests have (-Infinity, +Infinity)).
  // Nodes in Q_4 = P_3 ∪ (B - B''') are exempt from D.
  const lockStart = new Map<string, number>()
  const lockBlockers = new Map<string, Set<string>>()
  const queueDown: Array<{ id: string; start: number }> = []

  const addDownSeed = (id: string): void => {
    if (setBExpired.has(id)) return
    const node = graph.nodes.get(id)
    if (!node) return
    queueDown.push({ id, start: currentRangeOf(node).start })
  }

  for (const id of setBActive.keys()) addDownSeed(id)
  for (const id of setBClaimed.keys()) addDownSeed(id)
  for (const id of setBManualLocked) addDownSeed(id)

  while (queueDown.length) {
    const { id: current, start: blockerStart } = queueDown.pop() as { id: string; start: number }
    for (const nextId of postOf(current)) {
      const nextNode = graph.nodes.get(nextId)
      if (!nextNode) continue
      if (setP3.has(nextId) || setBActive.has(nextId)) continue
      if (setBManualLocked.has(nextId)) continue
      if (blockerStart > currentRangeOf(nextNode).start) continue
      let blockers = lockBlockers.get(nextId)
      if (!blockers) {
        blockers = new Set<string>()
        lockBlockers.set(nextId, blockers)
      }
      blockers.add(current)
      const prevStart = lockStart.get(nextId)
      if (prevStart === undefined || blockerStart < prevStart) {
        lockStart.set(nextId, blockerStart)
        queueDown.push({ id: nextId, start: blockerStart })
      }
    }
  }

  // Step 5: D -> D'; direct successors of B' whose prerequisites are all completed
  // are removed from D' (they become unknown until the next complete questlist).
  const setDFinal = new Map<string, string[]>()
  for (const [id, blockers] of lockBlockers.entries()) {
    setDFinal.set(id, [...blockers])
  }
  const awaitingByClaim = new Map<string, string[]>()
  for (const claimedId of setBClaimed.keys()) {
    for (const nextId of postOf(claimedId)) {
      if (!setDFinal.has(nextId)) continue
      if (preOf(nextId).every((preId) => setP3.has(preId))) {
        setDFinal.delete(nextId)
        const list = awaitingByClaim.get(nextId) || []
        list.push(claimedId)
        awaitingByClaim.set(nextId, list)
      }
    }
  }

  // Final status resolution: Manual > Active questlist (B - B''') > Valid history (A') > Inferred.
  const result = new Map<string, StatusInfo>()
  const putResult = (node: QuestNodeData, info: StatusInfo): void => {
    const resetMonth = node.frequency === 'yearly' ? resetMonthOf(node.id) : undefined
    result.set(node.id, resetMonth ? { ...info, resetMonth } : info)
  }

  for (const node of graph.nodes.values()) {
    const id = node.id
    const currentKey = periodKey(node.frequency, now, RESET_HOUR_JST, resetMonthOf(id))
    const periodic = isPeriodicFrequency(node.frequency)
    const clearedEver = setT2.has(id)

    // 1. Manual status (non-completed, or current-period completed).
    const manualStatus = manualNonCompleted.get(id)
    if (manualStatus) {
      putResult(node, {
        status: manualStatus,
        evidence: 'manual',
        reason: '用户手动标记',
        inferred: false,
        ...(clearedEver ? { clearedEver: true } : {}),
      })
      continue
    }

    const aCurrent = setACurrent.get(id)
    if (aCurrent && aCurrent.evidence === 'manual') {
      putResult(node, {
        status: 'completed',
        evidence: 'manual',
        reason: aCurrent.reason,
        inferred: false,
        clearedEver: true,
        clearedPeriod: periodic ? currentKey : 'permanent',
      })
      continue
    }

    // 2. Active task list status (B - B''').
    const bActive = setBActive.get(id)
    if (bActive) {
      if (bActive.entry.state === 3) {
        putResult(node, {
          status: 'completed',
          evidence: 'direct',
          reason: '任务列表显示已完成，奖励尚未领取（仍视为进行中）',
          inferred: false,
          rewardPending: true,
          clearedEver: true,
          clearedPeriod: periodic ? currentKey : 'permanent',
        })
      } else {
        putResult(node, {
          status: bActive.entry.state === 2 ? 'active' : 'unlocked',
          evidence: 'direct',
          reason:
            bActive.entry.state === 2
              ? `任务列表显示进行中（进度档位 ${bActive.entry.progress}/2）`
              : '任务列表显示已出现但尚未接取',
          inferred: false,
          clearedEver,
        })
      }
      continue
    }

    // 3. Valid historical completion record (A').
    if (aCurrent) {
      putResult(node, {
        status: 'completed',
        evidence: aCurrent.evidence,
        reason: aCurrent.reason,
        inferred: aCurrent.inferred,
        clearedEver: true,
        clearedPeriod: periodic ? currentKey : 'permanent',
      })
      continue
    }

    // 4. Inferred status (P_3 completed, D' locked, T_2 \ P_2 expired, or unknown).
    const p3 = setP3.get(id)
    if (p3) {
      putResult(node, {
        status: 'completed',
        evidence: p3.evidence,
        reason: p3.reason,
        inferred: p3.inferred,
        clearedEver: true,
        clearedPeriod: periodic ? currentKey : 'permanent',
      })
      continue
    }

    const blockers = setDFinal.get(id)
    if (blockers && blockers.length) {
      const rewardPendingBlockers = blockers.filter(
        (blockerId) => setBActive.get(blockerId)?.entry.state === 3
      )
      const unfinishedBlockers = blockers.filter(
        (blockerId) => setBActive.get(blockerId)?.entry.state !== 3
      )
      const parts: string[] = []
      if (unfinishedBlockers.length) {
        const samePeriod =
          periodic &&
          unfinishedBlockers.every((blockerId) => graph.nodes.get(blockerId)?.frequency === node.frequency)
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
        ...(clearedEver ? { clearedEver: true } : {}),
      })
      continue
    }

    const t2 = setT2.get(id)
    if (t2) {
      putResult(node, {
        status: 'unknown',
        evidence: t2.evidence,
        reason: t2.recordedPeriod
          ? `曾在 ${t2.recordedPeriod} 周期完成，本周期（${currentKey}）未确认`
          : '由后置任务推断曾完成，本周期尚未确认',
        inferred: true,
        clearedEver: true,
      })
      continue
    }

    const pres = preOf(id)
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

    const awaiting =
      awaitingByClaim.get(id) || pres.filter((preId) => setBClaimed.has(preId) && setP3.has(preId))
    const unsatisfied = pres.filter((preId) => !setP3.has(preId))
    const staleOnly = unsatisfied.length > 0 && unsatisfied.every((preId) => setT2.has(preId))
    putResult(node, {
      status: 'unknown',
      evidence: 'unknown',
      reason: hasDataGap(node)
        ? '上游数据无法解析该任务的部分前置编号，无法确定'
        : unsatisfied.length === 0 && awaiting.length > 0
          ? `前置任务 ${awaiting.join('、')} 已领取奖励，等待下一次完整任务列表确认`
          : unsatisfied.length === 0
            ? '全部前置任务已完成，等待完整任务列表确认'
            : staleOnly
              ? '全部前置任务曾完成，但当前周期状态无法确认'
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
  activeQuests: Record<string, PoiActiveQuest> | null | undefined,
  pendingClaims?: Record<string, number> | null
): QuestSnapshot | null {
  const entries = activeQuests || {}
  const claims = pendingClaims || {}
  const hasClaims = Object.keys(claims).length > 0
  if (!snapshot && Object.keys(entries).length === 0 && !hasClaims) return null
  const quests: Record<string, QuestListEntry> = { ...(snapshot?.quests || {}) }
  const clearedAt: Record<string, number> = { ...(snapshot?.clearedAt || {}) }
  let responseIds = snapshot?.responseIds || []
  for (const [id, claimedAt] of Object.entries(claims)) {
    if (typeof claimedAt !== 'number' || !Number.isFinite(claimedAt)) continue
    if (clearedAt[id] === undefined || claimedAt > clearedAt[id]) {
      clearedAt[id] = claimedAt
    }
    if (quests[id] && quests[id].updatedAt <= claimedAt) {
      delete quests[id]
      if (responseIds.includes(id)) {
        responseIds = responseIds.filter((responseId) => responseId !== id)
      }
    }
  }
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
    responseIds,
    execCount: snapshot?.execCount ?? null,
    total: snapshot?.total ?? null,
    listComplete: snapshot?.listComplete === true,
    // The list is unchanged apart from the locally claimed rewards, so the
    // pending-claim markers must survive the merge.
    ...(Object.keys(clearedAt).length ? { clearedAt } : {}),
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
    const upgradesInferred = existing?.source === 'inferred' && source !== 'inferred'
    if (
      existing &&
      existing.period === period &&
      existing.resetMonth === resetMonth &&
      !upgradesInferred &&
      existing.at >= at
    ) {
      return
    }
    log[id] = { at, period, source, ...(resetMonth ? { resetMonth } : {}) }
    changed = true
  }

  // Only explicit reward claims (`api_req_quest/clearitemget` -> `clearedAt`)
  // are authoritative completion observations. Reward-pending entries (state 3)
  // and list disappearances are not recorded as direct completions.
  if (next.clearedAt) {
    for (const [id, claimedAt] of Object.entries(next.clearedAt)) {
      if (typeof claimedAt === 'number' && Number.isFinite(claimedAt)) {
        put(id, claimedAt, 'claimed')
      }
    }
  }

  for (const [id, entry] of Object.entries(next.quests)) {
    if ((entry.state === 1 || entry.state === 2) && log[id]) {
      const node = dataset.nodes.get(id)
      const at = entry.updatedAt || next.at || now
      const resetMonth = validResetMonth(entry.resetMonth) ?? validResetMonth(node?.resetMonth)
      const currentRange = node
        ? periodRange(node.frequency, now, RESET_HOUR_JST, resetMonth)
        : PERMANENT_RANGE
      if (isTimeInRange(at, currentRange)) {
        delete log[id]
        changed = true
      }
    }
  }

  return { log, changed }
}

/**
 * Persist inferred current-period completions (both permanent and periodic)
 * derived purely from live game state (`snapshot` + `observed`, excluding
 * manual overrides) into the observed log so they survive prerequisite resets
 * within their own validity period.
 */
export function recordInferredCompletions(
  graph: QuestGraph,
  snapshot: QuestSnapshot | null | undefined,
  current: ObservedLog,
  now: number = Date.now()
): ObservationUpdate {
  if (!snapshot) return { log: current, changed: false }
  const statuses = computeStatuses(graph, { snapshot, observed: current, now })
  let log: ObservedLog | null = null

  for (const [id, info] of statuses.entries()) {
    if (info.status !== 'completed' || info.rewardPending || info.evidence !== 'inferred') continue
    const node = graph.nodes.get(id)
    if (!node) continue
    const resetMonth =
      validResetMonth(info.resetMonth) ??
      validResetMonth(snapshot.quests[id]?.resetMonth) ??
      validResetMonth(node.resetMonth) ??
      validResetMonth(current[id]?.resetMonth)
    const currentRange = periodRange(node.frequency, now, RESET_HOUR_JST, resetMonth)
    const at =
      snapshot.listComplete && snapshot.at !== null && isTimeInRange(snapshot.at, currentRange)
        ? snapshot.at
        : now
    const period = periodKey(node.frequency, at, RESET_HOUR_JST, resetMonth)
    const existing = (log ?? current)[id]
    if (existing && existing.period === period && existing.resetMonth === resetMonth) continue
    if (!log) log = { ...current }
    log[id] = { at, period, source: 'inferred', ...(resetMonth ? { resetMonth } : {}) }
  }

  return log ? { log, changed: true } : { log: current, changed: false }
}

export function clearInferredObserved(log: ObservedLog): ObservedLog {
  const result: ObservedLog = {}
  let changed = false
  for (const [id, record] of Object.entries(log)) {
    if (record.source === 'inferred') {
      changed = true
      continue
    }
    result[id] = record
  }
  return changed ? result : log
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
