import test from 'node:test'
import assert from 'node:assert/strict'
import { RESOURCE_REWARDS, rewardHelpLines } from '../src/core/rewardMeta.ts'

test('maps the four game resources to POI material icons', () => {
  assert.deepEqual(
    RESOURCE_REWARDS.map((item) => item.label),
    ['燃料', '弹药', '钢材', '铝土']
  )
  for (const item of RESOURCE_REWARDS) {
    assert.ok(item.icon.startsWith('data:image/png;base64,'))
  }
})

test('keeps reward provenance in the help text instead of the section body', () => {
  assert.deepEqual(rewardHelpLines('tsunkit', '2026-11-26T00:00:00Z', true), [
    '奖励来源：TsunKit',
    '数据日期：2026-11-26',
  ])
  assert.deepEqual(rewardHelpLines('static', undefined, true), ['奖励来源：本地任务数据'])
  assert.deepEqual(rewardHelpLines(null, undefined, true), ['TsunKit 未收录此任务的详细奖励。'])
  assert.deepEqual(rewardHelpLines(null, undefined, false), ['奖励来源：本地任务数据'])
})
