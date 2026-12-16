import type { QuestNodeData, TsunKitQuest } from '../types.ts'
import { prerequisiteDiff } from './tsunkit.ts'

export interface QuestPrereqDifference {
  sourceLabel: string
  added: string[]
  removed: string[]
}

export interface QuestDifferenceData {
  warnings: string[]
  prereq: QuestPrereqDifference | null
}

/**
 * Collect the data discrepancies shown behind the title warning marker.
 * Live TsunKit prereqs replace the static audit snippet when an import exists.
 */
export function questDifferenceData(
  node: Pick<
    QuestNodeData,
    'prerequisites' | 'dataWarning' | 'unresolvedPrerequisites' | 'altPrerequisites'
  >,
  tsunkitQuest?: TsunKitQuest | null
): QuestDifferenceData | null {
  const warnings: string[] = []
  if (node.dataWarning) warnings.push(node.dataWarning)
  if (node.unresolvedPrerequisites?.length) {
    warnings.push(
      `未解析的前置编号：${node.unresolvedPrerequisites.join('、')}。这些前置不会生成假节点，也不会被猜测。`
    )
  }

  let prereq: QuestPrereqDifference | null = null
  if (tsunkitQuest) {
    const diff = prerequisiteDiff(node.prerequisites, tsunkitQuest.prereqs)
    if (diff.added.length || diff.removed.length) {
      prereq = { sourceLabel: 'TsunKit 前置差异', ...diff }
    }
  } else if (node.altPrerequisites) {
    const diff = prerequisiteDiff(node.prerequisites, node.altPrerequisites.ids)
    if (diff.added.length || diff.removed.length) {
      prereq = {
        sourceLabel: `其他数据源记录了不同前置（${node.altPrerequisites.source}，${node.altPrerequisites.modified}）`,
        ...diff,
      }
    }
  }

  if (!warnings.length && !prereq) return null
  return { warnings, prereq }
}
