import test from 'node:test'
import assert from 'node:assert/strict'
import { scopeViewTransition } from '../src/core/scopeView.ts'

test('leaving the full graph captures the current view', () => {
  assert.equal(scopeViewTransition('all', 'chain'), 'capture')
  assert.equal(scopeViewTransition('all', 'tracking'), 'capture')
})

test('returning to the full graph restores the saved view', () => {
  assert.equal(scopeViewTransition('chain', 'all'), 'restore')
  assert.equal(scopeViewTransition('tracking', 'all'), 'restore')
})

test('other scope changes keep the normal fit behavior', () => {
  assert.equal(scopeViewTransition('all', 'all'), 'none')
  assert.equal(scopeViewTransition('chain', 'chain'), 'none')
  assert.equal(scopeViewTransition('tracking', 'tracking'), 'none')
  assert.equal(scopeViewTransition('tracking', 'chain'), 'none')
  assert.equal(scopeViewTransition('chain', 'tracking'), 'none')
})
