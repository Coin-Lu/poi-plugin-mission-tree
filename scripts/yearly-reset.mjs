const YEARLY_MONTH_PATTERNS = [
  /年常[^\d]*(\d{1,2})月/,
  /(\d{1,2})月年常/,
  /每年[^\d]*(\d{1,2})月/,
]

function parseYearlyMonth(text, patterns) {
  if (!text) return undefined
  const value = String(text)
  for (const pattern of patterns) {
    const match = value.match(pattern)
    if (!match) continue
    const month = Number(match[1])
    if (Number.isInteger(month) && month >= 1 && month <= 12) return month
  }
  return undefined
}

export function resolveYearlyResetMonth(memo, rewards) {
  const fromMemo = parseYearlyMonth(memo, YEARLY_MONTH_PATTERNS)
  const fromRewards = parseYearlyMonth(rewards, YEARLY_MONTH_PATTERNS)
  return {
    resetMonth: fromMemo ?? fromRewards,
    conflict: Boolean(fromMemo && fromRewards && fromMemo !== fromRewards),
    fromMemo,
    fromRewards,
  }
}
