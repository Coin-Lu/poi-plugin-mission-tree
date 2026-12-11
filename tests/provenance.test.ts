import test from 'node:test'
import assert from 'node:assert/strict'
import { provenanceLines } from '../src/core/provenance.ts'

test('provenance help reports the quest source and confidence', () => {
  assert.deepEqual(provenanceLines({ source: 'kcwiki', confidence: 'high' }), [
    '任务来源：kcwiki 静态数据',
    '可信度：高',
  ])
  assert.deepEqual(provenanceLines({ source: 'live', confidence: 'low' }), [
    '任务来源：游戏实时数据',
    '可信度：低',
  ])
})

test('provenance help includes yearly reset month or unknown', () => {
  assert.deepEqual(
    provenanceLines({ source: 'kcwiki', confidence: 'high', frequency: 'yearly' }),
    ['任务来源：kcwiki 静态数据', '可信度：高', '刷新月份：未知']
  )
  assert.deepEqual(
    provenanceLines({ source: 'kcwiki', confidence: 'high', frequency: 'yearly' }, 10),
    ['任务来源：kcwiki 静态数据', '可信度：高', '刷新月份：10月']
  )
})
