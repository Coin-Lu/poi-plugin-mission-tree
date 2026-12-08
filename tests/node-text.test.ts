import test from 'node:test'
import assert from 'node:assert/strict'
import { splitTitle, textWidth } from '../src/core/nodeText.ts'

test('short titles stay on one line', () => {
  assert.deepEqual(splitTitle('任务 1152'), ['任务 1152'])
})

test('titles that do not fit one line wrap before using an ellipsis', () => {
  const lines = splitTitle('这是一个刚好超过一行但不超过两行的中文任务标题')
  assert.equal(lines.length, 2)
  assert.equal(lines.some((line) => line.endsWith('…')), false)
  assert.equal(lines.every((line) => textWidth(line) <= 13.2), true)
})

test('overlong titles end the second line with an in-budget ellipsis', () => {
  const lines = splitTitle('[期间限定任务] 扬陆船队护卫任务追加描述追加描述追加描述')
  assert.equal(lines.length, 2)
  assert.equal(lines[1].endsWith('…'), true)
  assert.equal(textWidth(lines[1]) <= 13.2, true)
})

test('ASCII titles wrap with the narrower character budget', () => {
  const lines = splitTitle('abcdefghijklmnopqrstuvwxyz')
  assert.equal(lines.length, 2)
  assert.equal(lines.every((line) => textWidth(line) <= 13.2), true)
})
