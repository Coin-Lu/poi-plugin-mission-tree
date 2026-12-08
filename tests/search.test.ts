import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveQuestSearch } from '../src/core/search.ts'
import { makeGraph } from './helpers.ts'

const { dataset, graph } = makeGraph([
  { id: '101', wikiId: 'A1', title: '初次的编成' },
  { id: '102', wikiId: 'A2', title: '驱逐队编成' },
  { id: '103', wikiId: 'B1', title: '初次的出击' },
])

test('unique search resolves one quest', () => {
  const result = resolveQuestSearch(dataset, graph, '#A2')
  assert.equal(result.kind, 'unique')
  assert.deepEqual(result.matches.map((node) => node.id), ['102'])
})

test('multiple search returns every match without dropping any', () => {
  const result = resolveQuestSearch(dataset, graph, '初次')
  assert.equal(result.kind, 'multiple')
  assert.deepEqual(result.matches.map((node) => node.id), ['101', '103'])
})

test('unknown and empty searches return no matches', () => {
  assert.equal(resolveQuestSearch(dataset, graph, '不存在').kind, 'none')
  assert.equal(resolveQuestSearch(dataset, graph, '   ').kind, 'none')
  assert.deepEqual(resolveQuestSearch(dataset, graph, '').matches, [])
})

test('runtime nodes not present in the graph are filtered out', () => {
  const result = resolveQuestSearch(dataset, graph, 'A1')
  assert.equal(result.kind, 'unique')
  assert.equal(result.matches[0]?.id, '101')
})
