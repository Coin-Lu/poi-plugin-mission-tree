import type { QuestNodeData, QuestSource } from '../types.ts'
import { validResetMonth } from './period.ts'

export const QUEST_SOURCE_LABELS: Record<QuestSource, string> = {
  kcwiki: 'kcwiki 静态数据',
  kcanotify: 'Kcanotify 补充数据',
  live: '游戏实时数据',
}

export const CONFIDENCE_LABELS: Record<QuestNodeData['confidence'], string> = {
  high: '高',
  medium: '中',
  low: '低',
}

/** Metadata shown behind the subtitle help icon instead of always-on tags. */
export function provenanceLines(
  node: Pick<QuestNodeData, 'source' | 'confidence'> &
    Partial<Pick<QuestNodeData, 'frequency' | 'resetMonth'>>,
  resetMonth?: number
): string[] {
  const lines = [
    `任务来源：${QUEST_SOURCE_LABELS[node.source]}`,
    `可信度：${CONFIDENCE_LABELS[node.confidence]}`,
  ]
  if (node.frequency === 'yearly') {
    const month = validResetMonth(resetMonth) ?? validResetMonth(node.resetMonth)
    lines.push(`刷新月份：${month ? `${month}月` : '未知'}`)
  }
  return lines
}
