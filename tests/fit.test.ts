import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clampViewScale,
  computeCenterTransform,
  computeFitTransform,
  MAX_VIEW_SCALE,
  MIN_VIEW_SCALE,
} from '../src/core/fit.ts'

const BOUNDS = { minX: 0, minY: 0, maxX: 1000, maxY: 500 }
const VIEWPORT = { width: 1000, height: 600 }

test('fit uses the whole viewport when no sidebar is open', () => {
  const transform = computeFitTransform(BOUNDS, VIEWPORT)
  const center = transform.x + ((BOUNDS.minX + BOUNDS.maxX) / 2) * transform.scale
  const centerY = transform.y + ((BOUNDS.minY + BOUNDS.maxY) / 2) * transform.scale
  assert.equal(center, VIEWPORT.width / 2)
  assert.equal(centerY, VIEWPORT.height / 2)
  assert.equal(transform.scale, 0.936)
})

test('fit centers the chain in the space left of the details sidebar', () => {
  const inset = 320
  const transform = computeFitTransform(BOUNDS, VIEWPORT, { insetRight: inset })
  const available = VIEWPORT.width - inset
  const center = transform.x + ((BOUNDS.minX + BOUNDS.maxX) / 2) * transform.scale
  const rightEdge = transform.x + BOUNDS.maxX * transform.scale
  assert.equal(center, available / 2)
  assert.ok(rightEdge <= available)
  assert.ok(transform.scale < 0.936)
})

test('fit scales up small graphs but caps the zoom level', () => {
  const transform = computeFitTransform(
    { minX: 0, minY: 0, maxX: 100, maxY: 50 },
    VIEWPORT
  )
  assert.equal(transform.scale, 1.1)
  assert.equal(transform.x, 445)
  assert.equal(transform.y, 272.5)
})

test('fit clamps extreme zoom levels', () => {
  assert.equal(clampViewScale(0.01), MIN_VIEW_SCALE)
  assert.equal(clampViewScale(10), MAX_VIEW_SCALE)
})

test('center keeps the current scale and centers inside the available width', () => {
  const transform = computeCenterTransform({ x: 320, y: 140 }, VIEWPORT, 0.75, {
    insetRight: 320,
  })
  assert.equal(transform.scale, 0.75)
  assert.equal(transform.x + 320 * 0.75, (VIEWPORT.width - 320) / 2)
  assert.equal(transform.y + 140 * 0.75, VIEWPORT.height / 2)
})

test('center clamps an out-of-range scale', () => {
  const transform = computeCenterTransform({ x: 0, y: 0 }, VIEWPORT, 99)
  assert.equal(transform.scale, MAX_VIEW_SCALE)
})
