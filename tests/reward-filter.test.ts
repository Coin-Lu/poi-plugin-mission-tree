import test from 'node:test'
import assert from 'node:assert/strict'
import type { FilterState, StatusInfo, TsunKitImport } from '../src/types.ts'
import {
  buildRewardCatalog,
  matchingRewardQuestIds,
  rewardFilterStatus,
  rewardItemKey,
  rewardSelectionFromCatalogItem,
  rewardSelectionFromItem,
  searchRewardCatalog,
} from '../src/core/rewardFilter.ts'
import { cloneDefaultFilter, filterGraph, filterVisibilityKey } from '../src/core/filter.ts'
import { cloneListFilter } from '../src/core/filter.ts'
import { filterListQuests } from '../src/core/list.ts'
import { makeGraph } from './helpers.ts'

const EQUIP_TYPES = {
  '16': { type: 8, icon: 8 },
  '44': { type: 15, icon: 17 },
}

const TSUNKIT: TsunKitImport = {
  schemaVersion: 1,
  modified: null,
  importedAt: 1,
  fileName: 'test.json',
  total: 4,
  quests: {
    '101': {
      prereqs: [],
      rewards: {
        resources: [20, 20, 0, 0],
        other: [
          { kind: 'grant', item: { category: 'ship', id: 10, name: '白雪' } },
          {
            kind: 'choice',
            items: [
              { category: 'equipment', id: 16, name: '九七式舰攻', nameEn: 'Type 97', stars: 1 },
              { category: 'inventory', id: 3, name: '开发资材', amount: 8 },
            ],
          },
          { kind: 'grant', item: { category: 'senka', name: '战果', amount: 80 } },
        ],
      },
    },
    '102': {
      prereqs: [],
      rewards: {
        other: [
          { kind: 'grant', item: { category: 'equipment', id: 44, name: '九四式爆雷投射机' } },
          { kind: 'grant', item: { category: 'inventory', id: 3, name: '开发资材', amount: 2 } },
        ],
      },
    },
    '103': {
      prereqs: [],
      rewards: {
        other: [
          { kind: 'grant', item: { category: 'equipment', id: 9999, name: '未知装备' } },
          { kind: 'grant', item: { category: 'furniture', id: 446, name: '挂轴' } },
        ],
      },
    },
    '999': {
      prereqs: [],
      rewards: {
        other: [{ kind: 'grant', item: { category: 'equipment', id: 16, name: '九七式舰攻' } }],
      },
    },
  },
}

const KNOWN_IDS = ['101', '102', '103']

function status(): StatusInfo {
  return { status: 'active', evidence: 'direct', reason: '', inferred: false }
}

test('reward catalog groups equipment by simplified game category and groups other rewards by category', () => {
  const catalog = buildRewardCatalog(TSUNKIT, EQUIP_TYPES, KNOWN_IDS)
  assert.deepEqual(
    catalog.groups.map((group) => group.label),
    ['舰上轰炸机・攻击机', '对潜装备', '其他装备', '道具', '家具', '舰船', '战果']
  )
  const aircraft = catalog.byKey.get('equipment:16')
  assert.ok(aircraft)
  assert.equal(aircraft.equipCategoryId, 2)
  assert.deepEqual(aircraft.questIds, ['101'])
  assert.equal(catalog.byKey.get('equipment:9999')?.equipCategoryId, 14)

  const supplies = catalog.byKey.get('inventory:3')
  assert.deepEqual(supplies?.questIds, ['101', '102'])
  assert.equal(catalog.items.some((item) => item.questIds.includes('999')), false)
})

test('reward search matches names and English names across categories', () => {
  const catalog = buildRewardCatalog(TSUNKIT, EQUIP_TYPES, KNOWN_IDS)
  assert.deepEqual(
    searchRewardCatalog(catalog, '舰攻').map((item) => item.key),
    ['equipment:16']
  )
  assert.deepEqual(
    searchRewardCatalog(catalog, 'type 97').map((item) => item.key),
    ['equipment:16']
  )
  assert.deepEqual(searchRewardCatalog(catalog, '   '), [])
  assert.equal(searchRewardCatalog(catalog, '不存在的奖励').length, 0)
})

test('reward selection matches grant and choice rewards in imported quests', () => {
  const catalog = buildRewardCatalog(TSUNKIT, EQUIP_TYPES, KNOWN_IDS)
  const aircraftItem = catalog.byKey.get('equipment:16')
  assert.ok(aircraftItem)
  const aircraft = rewardSelectionFromCatalogItem(aircraftItem)
  assert.equal(aircraft.key, 'equipment:16')
  assert.equal(aircraft.equipCategoryId, 2)
  assert.deepEqual([...matchingRewardQuestIds(TSUNKIT, aircraft, KNOWN_IDS)].sort(), ['101'])
  assert.deepEqual([...matchingRewardQuestIds(TSUNKIT, aircraft)].sort(), ['101', '999'])

  const supplies = rewardSelectionFromItem(
    { category: 'inventory', id: 3, name: '开发资材' },
    EQUIP_TYPES
  )
  assert.deepEqual(
    [...matchingRewardQuestIds(TSUNKIT, supplies, KNOWN_IDS)].sort(),
    ['101', '102']
  )
  assert.equal(rewardItemKey({ category: 'inventory', name: ' 开发资材 ' }), 'inventory:name:开发资材')
  assert.deepEqual([...matchingRewardQuestIds(null, aircraft)], [])
})

test('reward filter reports a warning without an imported TsunKit source', () => {
  const emptyCatalog = buildRewardCatalog(null, EQUIP_TYPES, KNOWN_IDS)
  const missing = rewardFilterStatus(null, emptyCatalog)
  assert.equal(missing.available, false)
  assert.match(missing.reason || '', /没有可用的详细奖励数据/)

  const noRewards: TsunKitImport = {
    ...TSUNKIT,
    quests: { '101': { prereqs: [] } },
  }
  const empty = rewardFilterStatus(noRewards, buildRewardCatalog(noRewards, EQUIP_TYPES, KNOWN_IDS))
  assert.equal(empty.available, false)
  assert.match(empty.reason || '', /没有匹配当前任务的奖励/)

  const ready = rewardFilterStatus(
    TSUNKIT,
    buildRewardCatalog(TSUNKIT, EQUIP_TYPES, KNOWN_IDS)
  )
  assert.deepEqual(ready, { available: true })
})

test('graph and list filters apply the selected reward', () => {
  const { graph } = makeGraph([
    { id: '101', wikiId: 'A1' },
    { id: '102', wikiId: 'B1' },
    { id: '103', wikiId: 'C1' },
  ])
  const catalog = buildRewardCatalog(TSUNKIT, EQUIP_TYPES, KNOWN_IDS)
  const aircraftItem = catalog.byKey.get('equipment:16')
  assert.ok(aircraftItem)
  const selection = rewardSelectionFromCatalogItem(aircraftItem)
  const matches = matchingRewardQuestIds(TSUNKIT, selection, KNOWN_IDS)

  const filter: FilterState = { ...cloneDefaultFilter(), reward: selection }
  const visible = filterGraph(graph, new Map(), filter, matches)
  assert.deepEqual([...visible.ids], ['101'])
  assert.notEqual(filterVisibilityKey(filter), filterVisibilityKey(cloneDefaultFilter()))

  const statuses = new Map([
    ['101', status()],
    ['102', status()],
    ['103', status()],
  ])
  const listFilter: FilterState = { ...cloneListFilter(), reward: selection }
  assert.deepEqual(
    filterListQuests(graph, statuses, listFilter, matches).map((node) => node.id),
    ['101']
  )
  // A selected reward hides everything when no imported match set is available.
  assert.equal(filterGraph(graph, new Map(), filter, null).ids.size, 0)
})


test('reward catalog excludes the four resource rewards', () => {
  const withResources: TsunKitImport = {
    ...TSUNKIT,
    quests: {
      ...TSUNKIT.quests,
      '101': {
        ...TSUNKIT.quests['101'],
        rewards: {
          ...TSUNKIT.quests['101'].rewards,
          other: [
            ...(TSUNKIT.quests['101'].rewards?.other || []),
            { kind: 'grant', item: { category: 'inventory', id: 31, name: '燃料' } },
            { kind: 'grant', item: { category: 'inventory', id: 32, name: '弾薬' } },
            { kind: 'grant', item: { category: 'inventory', id: 33, name: '鋼材' } },
            { kind: 'grant', item: { category: 'inventory', id: 34, name: 'ボーキサイト' } },
            { kind: 'grant', item: { category: 'unknown', name: '铝土' } },
          ],
        },
      },
    },
  }
  const catalog = buildRewardCatalog(withResources, EQUIP_TYPES, KNOWN_IDS)
  assert.equal(catalog.byKey.has('inventory:31'), false)
  assert.equal(catalog.byKey.has('inventory:32'), false)
  assert.equal(catalog.byKey.has('inventory:33'), false)
  assert.equal(catalog.byKey.has('inventory:34'), false)
  assert.equal(catalog.items.some((item) => ['燃料', '弾薬', '鋼材', 'ボーキサイト', '铝土'].includes(item.name)), false)
  assert.equal(catalog.byKey.has('inventory:3'), true)
})

test('equipment reward names use simplified Chinese and English names from equip types', () => {
  const catalog = buildRewardCatalog(
    {
      schemaVersion: 1,
      modified: null,
      importedAt: 1,
      fileName: 'names.json',
      total: 1,
      quests: {
        '201': {
          prereqs: [],
          rewards: {
            other: [
              {
                kind: 'grant',
                item: {
                  category: 'equipment',
                  id: 529,
                  name: '12.7cm連装砲C型改三H',
                  nameEn: 'Raw English Name',
                },
              },
            ],
          },
        },
      },
    },
    {
      '529': {
        type: 1,
        icon: 1,
        name: '12.7cm连装炮C型改三H',
        nameEn: '12.7cm Twin Gun Mount Model C Kai 3H',
      },
    },
    ['201']
  )
  const item = catalog.byKey.get('equipment:529')
  assert.ok(item)
  assert.equal(item.name, '12.7cm连装炮C型改三H')
  assert.equal(item.nameEn, '12.7cm Twin Gun Mount Model C Kai 3H')
  assert.equal(item.equipCategoryId, 4)
  assert.deepEqual(searchRewardCatalog(catalog, 'C型改三H').map((entry) => entry.key), [
    'equipment:529',
  ])
  assert.deepEqual(searchRewardCatalog(catalog, 'Kai 3H').map((entry) => entry.key), [
    'equipment:529',
  ])
})

test('inventory reward names use translated names from useitem data', () => {
  const catalog = buildRewardCatalog(
    {
      schemaVersion: 1,
      modified: null,
      importedAt: 1,
      fileName: 'useitems.json',
      total: 1,
      quests: {
        '202': {
          prereqs: [],
          rewards: {
            other: [
              {
                kind: 'grant',
                item: {
                  category: 'inventory',
                  id: 50,
                  name: '応急修理要員',
                  nameEn: 'Raw English Name',
                },
              },
            ],
          },
        },
      },
    },
    {},
    ['202'],
    {
      '50': {
        name: '应急修理要员',
        nameEn: 'Repair Team',
      },
    }
  )
  const item = catalog.byKey.get('inventory:50')
  assert.ok(item)
  assert.equal(item.name, '应急修理要员')
  assert.equal(item.nameEn, 'Repair Team')
  assert.deepEqual(searchRewardCatalog(catalog, '应急修理').map((entry) => entry.key), [
    'inventory:50',
  ])
  assert.deepEqual(searchRewardCatalog(catalog, 'Repair Team').map((entry) => entry.key), [
    'inventory:50',
  ])
})
