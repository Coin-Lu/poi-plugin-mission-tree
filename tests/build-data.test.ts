import test from 'node:test'
import assert from 'node:assert/strict'
// @ts-expect-error yearly-reset is a plain Node ESM helper without declarations
import { resolveYearlyResetMonth } from '../scripts/yearly-reset.mjs'

test('resolveYearlyResetMonth parses month before 年常 in memo', () => {
  assert.deepEqual(
    resolveYearlyResetMonth(
      '9月年常 比睿+雾岛+1CL+2DD+1自由舰 演习S胜4回',
      '奖励:以下奖励三选一： 35.6cm连装炮×4 新型火炮兵装资材×1 开发资材×10'
    ),
    {
      resetMonth: 9,
      conflict: false,
      fromMemo: 9,
      fromRewards: undefined,
    }
  )
})

test('resolveYearlyResetMonth keeps existing patterns and conflict detection', () => {
  assert.deepEqual(resolveYearlyResetMonth('年常 10月 任务', '每年10月'), {
    resetMonth: 10,
    conflict: false,
    fromMemo: 10,
    fromRewards: 10,
  })
  const conflict = resolveYearlyResetMonth('年常 9月', '每年10月')
  assert.equal(conflict.resetMonth, 9)
  assert.equal(conflict.conflict, true)
  assert.equal(conflict.fromMemo, 9)
  assert.equal(conflict.fromRewards, 10)
})
