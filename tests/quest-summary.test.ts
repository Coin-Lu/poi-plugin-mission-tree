import test from 'node:test'
import assert from 'node:assert/strict'
import { requirementText, rewardSummary } from '../src/core/questSummary.ts'
import type { QuestNodeData } from '../src/types.ts'

const node = {
  id: '1',
  gameId: 1,
  wikiId: 'A1',
  title: 'test',
  description: '任务描述',
  frequency: 'single',
  category: 'sortie',
  prerequisites: [],
  source: 'kcwiki',
  confidence: 'high',
} as QuestNodeData

test('requirementText prefers the compact memo', () => {
  assert.equal(requirementText({ ...node, memo: '任务要求' }), '任务要求')
  assert.equal(requirementText(node), '任务描述')
})

test('rewardSummary strips one leading label', () => {
  assert.equal(rewardSummary('奖励: 高速修复材×8'), '高速修复材×8')
  assert.equal(rewardSummary('➣选择奖励: 开发资材×6'), '开发资材×6')
  assert.equal(rewardSummary('高速修复材×8'), '高速修复材×8')
  assert.equal(rewardSummary(undefined), null)
})
