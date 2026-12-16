import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DENSE_SCALE,
  denseIdFontSize,
  denseNodeLayout,
  isDenseScale,
  NORMAL_ID_X,
  nodeIdTextWidth,
  warningAnchorX,
} from '../src/core/nodePresentation.ts'

test('dense mode starts below the documented scale threshold', () => {
  assert.equal(DENSE_SCALE, 0.48)
  assert.equal(isDenseScale(0.47), true)
  assert.equal(isDenseScale(0.48), false)
})

test('dense geometry keeps the enlarged icon and ID inside the node box', () => {
  const layout = denseNodeLayout(196, 68)
  assert.equal(layout.iconSize, 48)
  assert.ok(layout.iconX >= 4)
  assert.ok(layout.iconX + layout.iconSize < 196)
  assert.ok(layout.iconY >= 0)
  assert.ok(layout.iconY + layout.iconSize <= 68)
  assert.ok(layout.idAreaLeft > layout.iconX + layout.iconSize)
  assert.equal(layout.idMaxWidth, 128)
  assert.equal(layout.idCenterX, 124)
  assert.equal(layout.idCenterX, layout.idAreaLeft + layout.idMaxWidth / 2)
  assert.ok(layout.idMaxWidth > 80)
  assert.ok(layout.idMaxFontSize >= 44)
})

test('short wiki IDs grow to the maximum size that fits the height', () => {
  const layout = denseNodeLayout(196, 68)
  assert.equal(layout.idMaxFontSize, 56)
  assert.equal(denseIdFontSize('A2', layout), 56)
  assert.equal(denseIdFontSize('2103B1', layout), 34)
})

test('long event IDs shrink to fit the full node width', () => {
  const layout = denseNodeLayout(196, 68)
  const longId = 'LONGCODE'
  const size = denseIdFontSize(longId, layout)
  assert.ok(size < 44)
  assert.ok(size >= 12)
  assert.ok(longId.length * 0.62 * size <= layout.idMaxWidth)
})

test('smaller boxes clamp both the icon and the ID font to the available height', () => {
  const layout = denseNodeLayout(160, 40)
  assert.equal(layout.iconSize, 32)
  assert.ok(layout.iconY >= 0)
  assert.ok(layout.iconY + layout.iconSize <= 40)
  assert.ok(layout.idMaxFontSize <= 40)
})

test('warning marker sits immediately after the rendered node ID', () => {
  const wikiOnly = warningAnchorX('A2', '101', false)
  assert.ok(wikiOnly > NORMAL_ID_X)
  assert.ok(wikiOnly < 196)

  const withNumericId = warningAnchorX('A2', '101', true)
  assert.ok(withNumericId > wikiOnly)
  const expectedDelta =
    nodeIdTextWidth('A2', '101', true) - nodeIdTextWidth('A2', '101', false)
  assert.ok(Math.abs(withNumericId - wikiOnly - expectedDelta) < 1e-9)
  assert.ok(withNumericId < 196)

  const longEventId = warningAnchorX('L2611F1', '2611701', true)
  assert.ok(longEventId > withNumericId)
  assert.ok(longEventId < 196)
})
