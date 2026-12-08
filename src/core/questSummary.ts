import type { QuestNodeData } from '../types.ts'

/** A short requirement summary for hover cards. */
export function requirementText(node: QuestNodeData): string {
  return node.memo || node.description || '暂无任务要求说明。'
}

/**
 * Rewards in the bundled data often start with a "奖励:" label. The tooltip
 * already has its own label, so strip one leading label without touching the
 * actual reward list.
 */
export function rewardSummary(rewards?: string): string | null {
  if (!rewards) return null
  const stripped = rewards.replace(/^[➣\s]*(?:选择)?奖励\s*[:：]\s*/, '').trim()
  return stripped || rewards
}
