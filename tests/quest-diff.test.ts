import test from 'node:test'
import assert from 'node:assert/strict'
import { questDifferenceData } from '../src/core/questDiff.ts'
import type { QuestNodeData, TsunKitQuest } from '../src/types.ts'

const baseNode = {
  prerequisites: ['100'],
  dataWarning: undefined,
  unresolvedPrerequisites: undefined,
} as Pick<QuestNodeData, 'prerequisites' | 'dataWarning' | 'unresolvedPrerequisites'>

test('returns null when the quest has no data differences', () => {
  assert.equal(questDifferenceData(baseNode), null)
})

test('collects data warnings and unresolved prerequisites', () => {
  const data = questDifferenceData({
    ...baseNode,
    dataWarning: '使用了备用前置关系',
    unresolvedPrerequisites: ['Cs1'],
  })
  assert.deepEqual(data?.warnings, [
    '使用了备用前置关系',
    '未解析的前置编号：Cs1。这些前置不会生成假节点，也不会被猜测。',
  ])
  assert.equal(data?.prereq, null)
})

test('uses imported TsunKit prerequisites to build the difference', () => {
  const live: TsunKitQuest = { prereqs: ['200'] }
  const data = questDifferenceData(baseNode, live)
  assert.deepEqual(data?.prereq, {
    sourceLabel: 'TsunKit 前置差异',
    added: ['200'],
    removed: ['100'],
  })
})

test('does not invent prerequisite differences without an import', () => {
  assert.equal(questDifferenceData(baseNode), null)
})
