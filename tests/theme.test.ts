import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { ALL_CATEGORIES, CATEGORY_META } from '../src/core/category.ts'
import { STATUS_META } from '../src/core/statusMeta.ts'
import type { QuestStatus } from '../src/types.ts'

test('status colors come from semantic theme variables', () => {
  for (const status of Object.keys(STATUS_META) as QuestStatus[]) {
    const meta = STATUS_META[status]
    assert.match(meta.color, new RegExp(`^var\\(--mt-status-${status}\\)$`))
    assert.match(meta.soft, new RegExp(`^var\\(--mt-status-${status}-soft\\)$`))
    assert.match(meta.border, new RegExp(`^var\\(--mt-status-${status}-border\\)$`))
    assert.match(meta.badge, new RegExp(`^var\\(--mt-status-${status}-badge\\)$`))
  }
})

test('category colors come from semantic theme variables', () => {
  for (const category of ALL_CATEGORIES) {
    assert.equal(CATEGORY_META[category].color, `var(--mt-category-${category})`)
  }
})

// The plugin has no CSS bundler: the entry is linked by POI and pulls the
// feature sheets in with @import, so the tests read the entry plus every part.
const ENTRY_URL = new URL('../src/styles.css', import.meta.url)
const PARTS_URL = new URL('../src/styles/', import.meta.url)
const entry = readFileSync(ENTRY_URL, 'utf8')
const partFiles = readdirSync(PARTS_URL)
  .filter((name) => name.endsWith('.css'))
  .sort()
const parts = partFiles.map((name) => readFileSync(new URL(name, PARTS_URL), 'utf8'))
const stylesheet = [entry, ...parts].join('\n')

function themeBlock(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = stylesheet.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`))
  assert.ok(match, `missing theme block: ${selector}`)
  return match[1]
}

function cssValue(block: string, name: string): string {
  const match = block.match(new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})\\s*;`))
  assert.ok(match, `missing hex value for ${name}`)
  return match[1]
}

function relativeLuminance(color: string): number {
  const channels = [1, 3, 5].map((offset) => {
    const value = Number.parseInt(color.slice(offset, offset + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

function contrastRatio(first: string, second: string): number {
  const [bright, dark] = [relativeLuminance(first), relativeLuminance(second)].sort(
    (a, b) => b - a
  )
  return (bright + 0.05) / (dark + 0.05)
}

test('muted text keeps AA contrast on theme surfaces', () => {
  const light = themeBlock(':root')
  const dark = themeBlock('.bp6-dark')
  const lightMuted = cssValue(light, '--mt-muted')
  const darkMuted = cssValue(dark, '--mt-muted')

  assert.ok(contrastRatio(lightMuted, '#f6f7f9') >= 4.5)
  assert.ok(contrastRatio(lightMuted, '#dce0e5') >= 4.5)
  assert.ok(contrastRatio(darkMuted, '#1c2127') >= 4.5)
  assert.ok(contrastRatio(darkMuted, '#2f343c') >= 4.5)
})

test('all semantic colors referenced by metadata are defined', () => {
  const defined = new Set(
    [...stylesheet.matchAll(/(--mt-[a-z0-9-]+)\s*:/g)].map((match) => match[1])
  )
  for (const meta of Object.values(STATUS_META)) {
    for (const value of [meta.color, meta.soft, meta.border, meta.badge]) {
      const name = value.match(/^var\((--mt-[a-z0-9-]+)\)$/)?.[1]
      assert.ok(name && defined.has(name), `undefined theme token: ${value}`)
    }
  }
  for (const category of ALL_CATEGORIES) {
    const value = CATEGORY_META[category].color
    const name = value.match(/^var\((--mt-[a-z0-9-]+)\)$/)?.[1]
    assert.ok(name && defined.has(name), `undefined theme token: ${value}`)
  }
})

test('stylesheet declares its own encoding', () => {
  // POI's plugin windows load index-plugin.html without <meta charset>, so a
  // linked stylesheet would otherwise be decoded as windows-1252.
  assert.ok(
    entry.startsWith('@charset "UTF-8";'),
    'styles.css must start with @charset "UTF-8";'
  )
})

test('the entry imports every part in cascade order', () => {
  const imported = [...entry.matchAll(/@import\s+"\.\/styles\/([^"]+)";/g)].map(
    (match) => match[1]
  )
  assert.deepEqual(
    [...imported].sort(),
    partFiles,
    'every styles/styles/*.css must be imported exactly once'
  )
  // @import has to precede every rule, otherwise the browser drops it and the
  // part silently disappears from the built plugin.
  const lastImport = entry.lastIndexOf('@import')
  const firstRule = entry.search(/^[^@\s/*]/m)
  assert.ok(
    firstRule === -1 || lastImport < firstRule,
    'styles.css must not contain rules before its imports'
  )
})

test('imported parts stay ASCII-only', () => {
  // Parts are separate resources, so the entry's @charset does not cover them.
  for (const [index, text] of parts.entries()) {
    assert.match(text, /^[\x00-\x7f]*$/, `non-ASCII content in ${partFiles[index]}`)
  }
})

test('generated content stays ASCII-only', () => {
  // @charset protects the file as a whole, but keep pseudo-element glyphs
  // written as CSS escapes so they survive any decoding of the sheet.
  const values = [...stylesheet.matchAll(/content:\s*([^;]+);/g)].map((match) => match[1].trim())
  assert.ok(values.length > 0, 'expected at least one content declaration')
  for (const value of values) {
    assert.match(value, /^[\x20-\x7e]*$/, `non-ASCII content value: ${value}`)
  }
})
