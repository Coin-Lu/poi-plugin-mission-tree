import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ALL_CATEGORIES,
  ALL_FREQUENCIES,
  ALL_STATUSES,
  exclusiveSelection,
} from '../src/core/filter.ts'

test('exclusiveSelection enables exactly one entry', () => {
  const statuses = exclusiveSelection(ALL_STATUSES, 'active')
  assert.deepEqual(
    ALL_STATUSES.filter((status) => statuses[status]),
    ['active']
  )
  const frequencies = exclusiveSelection(ALL_FREQUENCIES, 'weekly')
  assert.deepEqual(
    ALL_FREQUENCIES.filter((frequency) => frequencies[frequency]),
    ['weekly']
  )
  const categories = exclusiveSelection(ALL_CATEGORIES, 'sortie')
  assert.deepEqual(
    ALL_CATEGORIES.filter((category) => categories[category]),
    ['sortie']
  )
})
