import test from 'node:test'
import assert from 'node:assert/strict'
import { questDifferenceData } from '../src/core/questDiff.ts'
import type { QuestNodeData, TsunKitQuest } from '../src/types.ts'

const baseNode = {
  prerequisites: ['100'],
  dataWarning: undefined,
  unresolvedPrerequisites: undefined,
  altPrerequisites: undefined,
} as Pick<
  QuestNodeData,
  'prerequisites' | 'dataWarning' | 'unresolvedPrerequisites' | 'altPrerequisites'
>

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

test('uses live TsunKit prerequisites when an import is present', () => {
  const live: TsunKitQuest = { prereqs: ['100', '200'] }
  const data = questDifferenceData(
    {
      ...baseNode,
      altPrerequisites: {
        source: 'tsunkit',
        modified: '2026-11-26',
        ids: ['300'],
        wikiIds: ['A30'],
      },
    },
    live
  )
  assert.deepEqual(data?.prereq, {
    sourceLabel: 'TsunKit 前置差异',
    added: ['200'],
    removed: [],
  })
})

test('falls back to static audit differences when TsunKit is not imported', () => {
  const data = questDifferenceData({
    ...baseNode,
    altPrerequisites: {
      source: 'tsunkit',
      modified: '2026-11-26',
      ids: ['200', '300'],
      wikiIds: ['A20', 'A30'],
    },
  })
  assert.deepEqual(data?.prereq, {
    sourceLabel: '其他数据源记录了不同前置（tsunkit，2026-11-26）',
    added: ['200', '300'],
    removed: ['100'],
  })
})
