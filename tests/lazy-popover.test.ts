import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { transformSync } from '@babel/core'

/**
 * The quest list can render every quest at once. A mounted Blueprint popover
 * costs a floating-ui instance, an overlay portal and its listeners, so relation
 * tags and help markers must stay plain elements until they are used. Rendering
 * the list on the server is the cheapest way to count what the first render
 * actually mounts.
 */

const nodeMajor = Number(process.versions.node.split('.')[0])
const canHook = typeof registerHooks === 'function' && nodeMajor >= 22

const TRANSFORM = (url: string, source: string): string => {
  const result = transformSync(source, {
    filename: url,
    sourceType: 'module',
    presets: [
      ['@babel/preset-env', { targets: { node: 'current' }, modules: false }],
      ['@babel/preset-react', { runtime: 'automatic' }],
      '@babel/preset-typescript',
    ],
  })
  return result?.code ?? ''
}

function installLoaderHook(): void {
  registerHooks({
    load(url, context, nextLoad) {
      if (url.startsWith('file:') && (url.endsWith('.ts') || url.endsWith('.tsx'))) {
        const source = readFileSync(new URL(url), 'utf8')
        return { format: 'module', source: TRANSFORM(url, source), shortCircuit: true }
      }
      return nextLoad(url, context)
    },
  })
}

test('the quest list mounts no popovers before they are used', { skip: canHook ? false : 'module.registerHooks is unavailable' }, async () => {
  installLoaderHook()
  const React = (await import('react')).default
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { parseQuestData } = await import('../src/core/data.ts')
  const { buildGraph } = await import('../src/core/graph.ts')
  const { computeStatuses } = await import('../src/core/status.ts')
  const { filterListQuests } = await import('../src/core/list.ts')
  const { cloneListFilter } = await import('../src/core/filter.ts')
  const { QuestList } = await import('../src/components/QuestList.tsx')
  const { QuestWorkspaceProvider } = await import('../src/components/QuestWorkspace.tsx')

  const dataset = parseQuestData(
    JSON.parse(readFileSync(new URL('../data/quests.json', import.meta.url), 'utf8'))
  )
  const now = Date.UTC(2026, 4, 15, 12)
  const snapshot = {
    tabId: 0,
    at: now,
    quests: {},
    responseIds: [],
    execCount: 0,
    total: 0,
    listComplete: true,
  }
  const graph = buildGraph(dataset, snapshot)
  const statuses = computeStatuses(graph, {
    snapshot,
    now,
  })
  const filter = cloneListFilter()
  filter.statuses = { completed: true, unlocked: true, active: true, locked: true, unknown: true }
  const quests = filterListQuests(graph, statuses, filter)
  assert.ok(quests.length > 100, 'expected a large list to exercise the case')

  const noop = (): void => {}
  const html = renderToStaticMarkup(
    React.createElement(
      QuestWorkspaceProvider as never,
      {
        graph,
        statuses,
        manualStatuses: {},
        progressByQuest: {},
        tsunkit: null,
        rewardSource: null,
        equipTypes: {},
        useItems: {},
        trackedIds: new Set<string>(),
        questLogEvents: [],
        onToggleTracking: noop,
        onSetStatus: noop,
        onRestore: noop,
      },
      React.createElement(QuestList as never, {
        quests,
        expandedId: null,
        searchQuery: '',
        onToggle: noop,
        onOpenChain: noop,
      })
    )
  )
  // Every card keeps its relation tags and its help marker, but neither may
  // mount a popover before it is used.
  const tags = (html.match(/mt-card-tag-relation/g) || []).length
  assert.ok(tags >= 100, `expected relation tags in the render, got ${tags}`)
  assert.equal((html.match(/mt-help-trigger/g) || []).length, quests.length)
  assert.ok((html.match(/mt-diff-trigger/g) || []).length > 0)
  assert.equal((html.match(/popover/g) || []).length, 0)
  assert.equal((html.match(/mt-hover-preview/g) || []).length, 0)
})
