import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addRuntimeNodes,
  findBestQuest,
  liveNodeFromEntry,
  parseQuestData,
  searchQuests,
} from '../src/core/data.ts'
import { inferCategory } from '../src/core/category.ts'
import type { RawQuestData } from '../src/types.ts'

const RAW: RawQuestData = {
  schemaVersion: 1,
  generatedAt: '2026-01-01T00:00:00.000Z',
  nodes: [
    {
      id: '101',
      gameId: 101,
      wikiId: 'A1',
      title: '第一次舰队编成',
      description: '编成舰队',
      rewards: '奖励:开发资材×2',
      frequency: 'single',
      category: 'composition',
      prerequisites: [],
      source: 'kcwiki',
      confidence: 'high',
    },
    {
      id: '102',
      gameId: 102,
      wikiId: 'A2',
      title: '驱逐舰队',
      description: '编成驱逐舰队',
      frequency: 'daily',
      category: 'composition',
      prerequisites: ['101'],
      source: 'kcwiki',
      confidence: 'high',
    },
  ],
}

test('parseQuestData builds map, array and byte metric', () => {
  const dataset = parseQuestData(RAW)
  assert.equal(dataset.nodes.size, 2)
  assert.equal(dataset.quests.length, 2)
  assert.ok(dataset.byteLength > 0)
  assert.equal(dataset.nodes.get('101')?.category, 'composition')
  assert.equal(dataset.nodes.get('102')?.category, 'composition')
})

test('quest category is inferred from wiki code prefixes and api_category', () => {
  assert.equal(inferCategory('A1'), 'composition')
  assert.equal(inferCategory('B12'), 'sortie')
  assert.equal(inferCategory('C3'), 'exercise')
  assert.equal(inferCategory('D4'), 'expedition')
  assert.equal(inferCategory('E5'), 'supply')
  assert.equal(inferCategory('F19'), 'arsenal')
  assert.equal(inferCategory('G1'), 'modernization')
  assert.equal(inferCategory('SB01'), 'sortie')
  assert.equal(inferCategory('WA01'), 'composition')
  assert.equal(inferCategory('2103B1'), 'sortie')
  assert.equal(inferCategory('L1'), 'unknown')
  assert.equal(inferCategory(''), 'unknown')
})

test('findBestQuest handles numeric id, wiki id and title substring', () => {
  const dataset = parseQuestData(RAW)
  assert.equal(findBestQuest(dataset, '102')?.id, '102')
  assert.equal(findBestQuest(dataset, 'a2')?.id, '102')
  assert.equal(findBestQuest(dataset, '驱逐舰队')?.id, '102')
  assert.equal(findBestQuest(dataset, 'A')?.id, '101')
  assert.equal(findBestQuest(dataset, '不存在'), null)
})

test('searchQuests returns ranked matches with a limit', () => {
  const dataset = parseQuestData(RAW)
  const matches = searchQuests(dataset, 'A2', 1)
  assert.equal(matches.length, 1)
  assert.equal(matches[0].node.id, '102')
})

test('searchQuests matches static reward text', () => {
  const dataset = parseQuestData(RAW)
  const matches = searchQuests(dataset, '开发资材')
  assert.deepEqual(matches.map((match) => match.node.id), ['101'])
})

test('runtime nodes are created for unknown live quest ids and merged without mutation', () => {
  const dataset = parseQuestData(RAW)
  const node = liveNodeFromEntry('900', {
    state: 2,
    progress: 1,
    updatedAt: 1,
    title: '新任务',
    category: 1,
    type: 2,
  })
  assert.equal(node.id, '900')
  assert.equal(node.title, '新任务')
  assert.equal(node.frequency, 'other')
  assert.equal(node.category, 'composition')
  assert.equal(node.source, 'live')
  assert.equal(node.confidence, 'low')

  const nodes = addRuntimeNodes(new Map(dataset.nodes), {
    tabId: 0,
    at: 1,
    quests: { '900': { state: 2, progress: 1, updatedAt: 1, title: '新任务' } },
    responseIds: ['900'],
    execCount: 1,
    total: 1,
    listComplete: true,
  })
  assert.equal(nodes.has('900'), true)
  assert.equal(dataset.nodes.has('900'), false)
})

test('parseQuestData keeps valid yearly resetMonth and ignores invalid values', () => {
  const dataset = parseQuestData({
    schemaVersion: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    nodes: [
      {
        id: '345',
        gameId: 345,
        wikiId: 'Cy1',
        title: '下午茶',
        description: '',
        frequency: 'yearly',
        resetMonth: 10,
        category: 'exercise',
        prerequisites: [],
        source: 'kcwiki',
        confidence: 'high',
      },
      {
        id: '346',
        gameId: 346,
        wikiId: 'Cy2',
        title: '无效月份',
        description: '',
        frequency: 'yearly',
        resetMonth: 13,
        category: 'exercise',
        prerequisites: [],
        source: 'kcwiki',
        confidence: 'high',
      },
      {
        id: '101',
        gameId: 101,
        wikiId: 'A1',
        title: '非年常',
        description: '',
        frequency: 'single',
        resetMonth: 5,
        category: 'composition',
        prerequisites: [],
        source: 'kcwiki',
        confidence: 'high',
      },
    ],
  })
  assert.equal(dataset.nodes.get('345')?.resetMonth, 10)
  assert.equal(dataset.nodes.get('346')?.resetMonth, undefined)
  assert.equal(dataset.nodes.get('101')?.resetMonth, undefined)
})
