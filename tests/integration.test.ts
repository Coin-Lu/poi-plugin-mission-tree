import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseQuestData } from '../src/core/data.ts'
import { buildGraph, findNode, getAncestors } from '../src/core/graph.ts'
import { computeStatuses, summarizeStatuses } from '../src/core/status.ts'
import { layoutGraph } from '../src/core/layout.ts'
import { cloneDefaultFilter, filterGraph } from '../src/core/filter.ts'
import type { RawQuestData } from '../src/types.ts'

const dataPath = fileURLToPath(new URL('../data/quests.json', import.meta.url))
const raw = JSON.parse(readFileSync(dataPath, 'utf8')) as RawQuestData
const equipTypes = JSON.parse(
  readFileSync(fileURLToPath(new URL('../data/equip-types.json', import.meta.url)), 'utf8')
) as {
  schemaVersion: number
  equipment: Record<string, { type: number; icon: number; name?: string; nameEn?: string }>
}
const useItems = JSON.parse(
  readFileSync(fileURLToPath(new URL('../data/useitems.json', import.meta.url)), 'utf8')
) as {
  schemaVersion: number
  dataVersion: string
  source: string
  useitems: Record<string, { name?: string; nameEn?: string }>
}

test('data builder reads upstream sources without quest-info-2', () => {
  const script = readFileSync(
    fileURLToPath(new URL('../scripts/build-data.mjs', import.meta.url)),
    'utf8'
  )
  assert.equal(script.includes('poi-plugin-quest-info-2'), false)
  assert.equal(script.includes('QUEST_INFO_DIR'), false)
  assert.equal(raw.meta?.dataSources?.kcwiki?.startsWith('https://raw.githubusercontent.com/kcwikizh/kcQuests/'), true)
  assert.equal(raw.meta?.dataSources?.woshiluo?.startsWith('https://raw.githubusercontent.com/woshiluo/kcQuests/'), true)
  assert.equal(raw.meta?.dataSources?.kcanotify?.startsWith('https://raw.githubusercontent.com/antest1/kcanotify-gamedata/'), true)
  assert.equal(raw.meta?.dataSources?.kcanotifyApiStart2?.startsWith('https://raw.githubusercontent.com/antest1/kcanotify-gamedata/'), true)
  assert.equal(raw.meta?.dataSources?.kcanotifyItemsScn?.startsWith('https://raw.githubusercontent.com/antest1/kcanotify-gamedata/'), true)
  assert.equal(raw.meta?.dataSources?.kcanotifyItemsEn?.startsWith('https://raw.githubusercontent.com/antest1/kcanotify-gamedata/'), true)
  assert.equal(raw.meta?.dataSources?.kcanotifyUseitemsScn?.startsWith('https://raw.githubusercontent.com/antest1/kcanotify-gamedata/'), true)
  assert.equal(raw.meta?.dataSources?.kcanotifyUseitemsEn?.startsWith('https://raw.githubusercontent.com/antest1/kcanotify-gamedata/'), true)
})

test('static data contains no TsunKit audit snapshot', () => {
  const script = readFileSync(
    fileURLToPath(new URL('../scripts/build-data.mjs', import.meta.url)),
    'utf8'
  )
  assert.equal(script.includes('tsunkit-audit'), false)
  assert.equal(existsSync(fileURLToPath(new URL('../scripts/tsunkit-audit.json', import.meta.url))), false)
  assert.equal(raw.meta && 'audit' in raw.meta, false)
  assert.equal(
    raw.nodes.some(
      (node) =>
        'altPrerequisites' in node ||
        'prereqSource' in node ||
        node.dataWarning?.includes('TsunKit') === true
    ),
    false
  )
  assert.equal(raw.meta?.unresolved?.some((item) => 'supplemented' in item), false)
})

test('generated equipment type map matches the kcanotify data version', () => {
  assert.equal(equipTypes.schemaVersion, 1)
  assert.deepEqual(equipTypes.equipment['1'], {
    type: 1,
    icon: 1,
    name: '12cm单装炮',
    nameEn: '12cm Single Gun Mount',
  })
  assert.equal(raw.meta?.counts?.equipment, Object.keys(equipTypes.equipment).length)
})

test('generated useitem map matches the kcanotify translations', () => {
  assert.equal(useItems.schemaVersion, 1)
  assert.ok(useItems.dataVersion)
  assert.match(useItems.source, /kcanotify-gamedata\/master\/api_start2$/)
  assert.deepEqual(useItems.useitems['3'], {
    name: '开发资材',
    nameEn: 'Development Material',
  })
  assert.equal(raw.meta?.counts?.useitems, Object.keys(useItems.useitems).length)
})

test('generated dataset has expected real-data shape', () => {
  const counts = raw.meta?.counts
  assert.ok(counts)
  assert.ok(raw.nodes.length >= 600)
  assert.equal(counts.nodes, raw.nodes.length)
  assert.ok((counts.edges ?? 0) >= 800)
  assert.ok((counts.withRewardDetails ?? 0) >= 600)
  assert.equal(
    counts.withRewardDetails,
    raw.nodes.filter((node) => Boolean(node.rewardDetails)).length
  )
  assert.equal(
    raw.nodes.some((node) => node.rewards?.includes('[object Object]')),
    false
  )
  const sampleReward = raw.nodes.find((node) => node.id === '1001')?.rewardDetails
  assert.deepEqual(sampleReward?.resources, [1000, 1000, 0, 0])
  const firstChoice = sampleReward?.other?.[0]
  assert.equal(firstChoice?.kind, 'choice')
  if (firstChoice?.kind === 'choice') {
    assert.equal(firstChoice.items.length, 3)
    assert.equal(firstChoice.items[0]?.category, 'inventory')
    assert.equal(firstChoice.items[0]?.amount, 3)
    assert.equal(firstChoice.items[1]?.category, 'equipment')
    assert.equal(firstChoice.items[1]?.id, 267)
  }
  assert.equal(raw.meta?.cycles?.length, 0)
  assert.equal(counts.roots, raw.meta?.roots?.length)
  assert.equal(counts.leaves, raw.meta?.leaves?.length)
  assert.ok(raw.meta?.dataVersions?.kcwiki)
  assert.ok(raw.meta?.dataVersions?.woshiluo)
  assert.ok(raw.meta?.dataVersions?.kcanotify)
  assert.ok(raw.nodes.every((node) => Boolean(node.category)))
  const yearly = raw.nodes.filter((node) => node.frequency === 'yearly')
  assert.ok(yearly.length >= 50)
  assert.ok(yearly.every((node) => typeof node.resetMonth === 'number' && node.resetMonth >= 1 && node.resetMonth <= 12))
})

test('real graph is acyclic, connected through known nodes and has no dangling edges', () => {
  const dataset = parseQuestData(raw)
  const graph = buildGraph(dataset)
  assert.equal(graph.nodes.size, raw.nodes.length)
  assert.equal(graph.edges.length, raw.meta?.counts?.edges)
  assert.equal(graph.cycles.length, 0)
  for (const edge of graph.edges) {
    assert.ok(graph.nodes.has(edge.from))
    assert.ok(graph.nodes.has(edge.to))
  }
  assert.ok(findNode(graph, 'A1'))
  assert.ok(findNode(graph, 'A2'))
  const a2 = findNode(graph, 'A2')
  assert.ok(a2)
  assert.ok(getAncestors(graph, a2.id).size >= 1)
})

test('real graph computes statuses and filtered views without errors', () => {
  const dataset = parseQuestData(raw)
  const graph = buildGraph(dataset)
  const statuses = computeStatuses(graph, { now: Date.now() })
  assert.equal(statuses.size, graph.nodes.size)
  const summary = summarizeStatuses(statuses)
  assert.equal(
    summary.completed + summary.unlocked + summary.active + summary.locked + summary.unknown,
    graph.nodes.size
  )
  assert.equal(summary.unknown, graph.nodes.size)

  const filter = cloneDefaultFilter()
  const visible = filterGraph(graph, statuses, filter)
  assert.equal(visible.ids.size, graph.nodes.size)
  assert.equal(visible.edges.length, graph.edges.length)
})

test('real graph layout completes within a generous performance budget', () => {
  const dataset = parseQuestData(raw)
  const graph = buildGraph(dataset)
  const started = performance.now()
  const layout = layoutGraph(graph)
  const elapsed = performance.now() - started
  assert.equal(layout.nodes.size, graph.nodes.size)
  assert.ok(layout.width > 0 && layout.height > 0)
  assert.ok(elapsed < 2000, `layout took ${elapsed.toFixed(1)}ms`)
  console.log(`[perf] nodes=${graph.nodes.size} edges=${graph.edges.length} layout=${elapsed.toFixed(1)}ms`)
})
