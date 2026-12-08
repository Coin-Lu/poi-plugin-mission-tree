import test from 'node:test'
import assert from 'node:assert/strict'
import { arrowMarkerId, edgeRelation, relatedNodeRelations } from '../src/core/edgeRelation.ts'

test('edges are unrelated without a selection', () => {
  assert.equal(edgeRelation('1', '2', null), 'none')
})

test('an edge ending at the selected node is incoming', () => {
  assert.equal(edgeRelation('1', '2', '2'), 'incoming')
})

test('an edge starting at the selected node is outgoing', () => {
  assert.equal(edgeRelation('1', '2', '1'), 'outgoing')
})

test('edges not touching the selected node stay unrelated', () => {
  assert.equal(edgeRelation('1', '2', '3'), 'none')
})

test('arrow markers switch to the relation-specific variant', () => {
  assert.equal(arrowMarkerId('data', 'none'), 'mt-arrow-data')
  assert.equal(arrowMarkerId('data', 'incoming'), 'mt-arrow-data-incoming')
  assert.equal(arrowMarkerId('supplement', 'outgoing'), 'mt-arrow-supplement-outgoing')
})


test('related node relations mark direct predecessors and successors', () => {
  const relations = relatedNodeRelations(
    [
      { from: '1', to: '3' },
      { from: '2', to: '3' },
      { from: '3', to: '4' },
      { from: '5', to: '6' },
    ],
    '3'
  )
  assert.deepEqual(
    [...relations.entries()].sort(),
    [
      ['1', 'incoming'],
      ['2', 'incoming'],
      ['4', 'outgoing'],
    ]
  )
})

test('related node relations are empty without a selected node', () => {
  assert.equal(relatedNodeRelations([{ from: '1', to: '2' }], null).size, 0)
})

test('related node relations ignore edges that only touch via self loops', () => {
  const relations = relatedNodeRelations([{ from: '1', to: '1' }], '1')
  assert.equal(relations.size, 0)
})
