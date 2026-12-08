import test from 'node:test'
import assert from 'node:assert/strict'
import { highlightParts } from '../src/core/highlight.ts'

test('highlighting is case-insensitive and keeps unmatched text', () => {
  assert.deepEqual(highlightParts('New 三川 Fleet', '三川'), [
    { text: 'New ', match: false },
    { text: '三川', match: true },
    { text: ' Fleet', match: false },
  ])
  assert.deepEqual(highlightParts('New Fleet', 'fleet'), [
    { text: 'New ', match: false },
    { text: 'Fleet', match: true },
  ])
})

test('highlighting handles repeated and empty queries', () => {
  assert.deepEqual(highlightParts('A1 A1', 'a1'), [
    { text: 'A1', match: true },
    { text: ' ', match: false },
    { text: 'A1', match: true },
  ])
  assert.deepEqual(highlightParts('任务 101', '  '), [{ text: '任务 101', match: false }])
  assert.deepEqual(highlightParts('任务 101', 'missing'), [
    { text: '任务 101', match: false },
  ])
})
