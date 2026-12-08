export interface QuestProgressGoal {
  key: string
  description: string
  count: number
  required: number
}

export interface QuestProgress {
  count: number
  required: number
  percent: number
  goals: QuestProgressGoal[]
}

function validCount(value: unknown): number | null {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : null
}

function validRequired(value: unknown): number | null {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : null
}

function readGoal(key: string, value: unknown): QuestProgressGoal | null {
  if (!value || typeof value !== 'object') return null
  const goal = value as Record<string, unknown>
  const count = validCount(goal.count)
  const required = validRequired(goal.required)
  if (count == null || required == null) return null
  return {
    key,
    description: typeof goal.description === 'string' ? goal.description : key,
    count: Math.min(count, required),
    required,
  }
}

function buildProgress(count: number, required: number, goals: QuestProgressGoal[]): QuestProgress {
  return {
    count,
    required,
    percent: Math.min(100, Math.max(0, Math.round((count / required) * 100))),
    goals,
  }
}

function summariseRecord(record: Record<string, unknown>): QuestProgress | null {
  const goals: QuestProgressGoal[] = []
  for (const [key, value] of Object.entries(record)) {
    if (key === 'id' || key === 'count' || key === 'required' || key === 'description') continue
    const goal = readGoal(key, value)
    if (goal) goals.push(goal)
  }

  if (goals.length) {
    const count = goals.reduce((total, goal) => total + goal.count, 0)
    const required = goals.reduce((total, goal) => total + goal.required, 0)
    return buildProgress(count, required, goals)
  }

  const count = validCount(record.count)
  const required = validRequired(record.required)
  if (count == null || required == null) return null
  return buildProgress(Math.min(count, required), required, [])
}

/**
 * POI's quest records are updated by its own progress tracking, which reacts to
 * battle/mission/etc responses before the next questlist refresh. Surface those
 * counters, including each tracked subgoal, so cards do not look stale.
 */
export function summarizeQuestRecords(records: unknown): Record<string, QuestProgress> {
  if (!records || typeof records !== 'object') return {}
  const result: Record<string, QuestProgress> = {}
  for (const [id, record] of Object.entries(records as Record<string, unknown>)) {
    if (!record || typeof record !== 'object') continue
    const progress = summariseRecord(record as Record<string, unknown>)
    if (progress) result[id] = progress
  }
  return result
}
