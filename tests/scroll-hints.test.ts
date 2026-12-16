import test from 'node:test'
import assert from 'node:assert/strict'
import { NO_SCROLL_HINTS, sameScrollHintEdges, scrollHintEdges } from '../src/core/scrollHints.ts'

const BASE = {
  scrollTop: 0,
  clientHeight: 100,
  scrollHeight: 100,
}

test('scrollHintEdges reports only vertical directions with remaining content', () => {
  assert.deepEqual(scrollHintEdges(BASE), NO_SCROLL_HINTS)
  assert.deepEqual(scrollHintEdges({ ...BASE, scrollHeight: 200 }), {
    top: false,
    bottom: true,
  })
  assert.deepEqual(scrollHintEdges({ ...BASE, scrollHeight: 200, scrollTop: 50 }), {
    top: true,
    bottom: true,
  })
  assert.deepEqual(scrollHintEdges({ ...BASE, scrollHeight: 200, scrollTop: 100 }), {
    top: true,
    bottom: false,
  })
})

test('scrollHintEdges tolerates subpixel scroll offsets', () => {
  assert.deepEqual(scrollHintEdges({ ...BASE, scrollHeight: 101, scrollTop: 1 }), NO_SCROLL_HINTS)
  assert.equal(sameScrollHintEdges(NO_SCROLL_HINTS, scrollHintEdges(BASE)), true)
  assert.equal(
    sameScrollHintEdges(NO_SCROLL_HINTS, scrollHintEdges({ ...BASE, scrollHeight: 200 })),
    false
  )
})
