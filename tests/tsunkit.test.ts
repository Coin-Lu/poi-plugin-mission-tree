import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildRewardSource,
  clearTsunKitImport,
  countMatchedTsunKitQuests,
  getTsunKitQuest,
  loadTsunKitImport,
  saveTsunKitImport,
  hasTsunKitRewards,
  parseTsunKitJson,
  prerequisiteDiff,
  rewardIconUrl,
  TSUNKIT_JSON_URL,
  TSUNKIT_MAX_FILE_BYTES,
} from '../src/core/tsunkit.ts'
import { parseQuestData } from '../src/core/data.ts'

const API_PAYLOAD = {
  result: {
    modified: '2026-11-26T03:45:36.898Z',
    quests: {
      '101': {
        game_id: 101,
        prereqs: [],
        rewards: {
          resources: [20, 20, 0, 0],
          other: [
            { category: 'ship', id: 10, name: '白雪', name_en: 'Shirayuki', amount: 1 },
            {
              choices: [
                { category: 'equipment', id: 8, name: '41cm連装砲', amount: 2, stars: 6 },
                { category: 'inventory', id: 3, name: '開発資材', amount: 8 },
              ],
            },
            { category: 'senka', name: '戦果', amount: 80 },
          ],
        },
      },
      '102': {
        game_id: 102,
        prereqs: [101, 'not-an-id', 101],
      },
    },
  },
}

test('exposes the TsunKit JSON download URL', () => {
  assert.equal(TSUNKIT_JSON_URL, 'https://tsunkit.net/api/quests/quests/ja?modified=0')
})

test('parses a TsunKit API response into compact rewards and prerequisites', () => {
  const data = parseTsunKitJson(JSON.stringify(API_PAYLOAD), 'tsunkit-ja.json')
  assert.equal(data.schemaVersion, 1)
  assert.equal(data.modified, '2026-11-26T03:45:36.898Z')
  assert.equal(data.fileName, 'tsunkit-ja.json')
  assert.equal(data.total, 2)
  assert.ok(data.importedAt > 0)

  const quest = getTsunKitQuest(data, '101')
  assert.ok(quest)
  assert.deepEqual(quest.prereqs, [])
  assert.deepEqual(quest.rewards?.resources, [20, 20, 0, 0])
  assert.equal(quest.rewards?.other?.length, 3)
  const grant = quest.rewards?.other?.[0]
  assert.equal(grant?.kind, 'grant')
  if (grant?.kind === 'grant') {
    assert.equal(grant.item.category, 'ship')
    assert.equal(grant.item.id, 10)
    assert.equal(grant.item.nameEn, 'Shirayuki')
  }
  const choice = quest.rewards?.other?.[1]
  assert.equal(choice?.kind, 'choice')
  if (choice?.kind === 'choice') {
    assert.equal(choice.items.length, 2)
    assert.equal(choice.items[0]?.stars, 6)
  }
  assert.deepEqual(getTsunKitQuest(data, '102')?.prereqs, ['101'])
})

test('accepts a plain quest map and normalizes unknown reward categories', () => {
  const data = parseTsunKitJson(
    JSON.stringify({
      '201': {
        prereqs: [101],
        rewards: {
          resources: [0, 0, 0, 0],
          other: [{ category: 'mystery', id: 1, name: '未知奖励', amount: 1 }],
        },
      },
    }),
    'raw.json'
  )
  assert.equal(data.modified, null)
  assert.equal(data.total, 1)
  const quest = getTsunKitQuest(data, '201')
  assert.equal(quest?.rewards?.resources, undefined)
  assert.equal(quest?.rewards?.other?.[0]?.kind, 'grant')
  if (quest?.rewards?.other?.[0]?.kind === 'grant') {
    assert.equal(quest.rewards.other[0].item.category, 'unknown')
  }
  assert.equal(hasTsunKitRewards(quest), true)
})

test('rejects malformed or oversized imports', () => {
  assert.throws(() => parseTsunKitJson('{', 'broken.json'), /无法解析 JSON/)
  assert.throws(() => parseTsunKitJson('{"foo": 1}', 'empty.json'), /未找到任务数据/)
  assert.throws(
    () => parseTsunKitJson('x'.repeat(TSUNKIT_MAX_FILE_BYTES + 1), 'huge.json'),
    /文件超过 2 MB/
  )
  assert.throws(
    () => parseTsunKitJson(JSON.stringify({ '1': { rewards: { other: [] } } }), 'empty.json'),
    /没有可用的任务奖励或前置数据/
  )
})

test('prerequisiteDiff reports only added and removed ids in numeric order', () => {
  assert.deepEqual(prerequisiteDiff(['1', '3', '8'], ['1', '2', '8', '10']), {
    added: ['2', '10'],
    removed: ['3'],
  })
  assert.deepEqual(prerequisiteDiff(['1'], ['1']), { added: [], removed: [] })
})

test('rewardIconUrl uses the public TsunKit asset paths', () => {
  assert.equal(
    rewardIconUrl({ category: 'inventory', id: 3, name: '開発資材' }),
    'https://tsunkit.net/api/assets/images/useitems/3'
  )
  assert.equal(
    rewardIconUrl({ category: 'equipment', id: 8, name: '41cm連装砲' }),
    'https://tsunkit.net/api/assets/images/equips/8_25'
  )
  assert.equal(
    rewardIconUrl({ category: 'ship', id: 10, name: '白雪' }),
    'https://tsunkit.net/api/assets/images/shipicons/10_100'
  )
  assert.equal(
    rewardIconUrl({ category: 'furniture', id: 446, name: '掛け軸' }),
    'https://tsunkit.net/api/assets/images/furniture/446?scale=0.25'
  )
  assert.equal(rewardIconUrl({ category: 'feature', id: 1, name: '第2艦隊開放' }), null)
  assert.equal(rewardIconUrl({ category: 'inventory', name: '无 ID' }), null)
})

test('countMatchedTsunKitQuests only counts known static ids', () => {
  const data = parseTsunKitJson(JSON.stringify(API_PAYLOAD), 'tsunkit.json')
  assert.equal(countMatchedTsunKitQuests(data, ['101', '999']), 1)
  assert.equal(countMatchedTsunKitQuests(null, ['101']), 0)
})

test('buildRewardSource exposes bundled rewards and lets imported rewards override them', () => {
  const dataset = parseQuestData({
    schemaVersion: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    nodes: [
      {
        id: '101',
        gameId: 101,
        wikiId: 'A1',
        title: '编成',
        description: '',
        frequency: 'single',
        category: 'composition',
        prerequisites: [],
        source: 'kcwiki',
        confidence: 'high',
        rewardDetails: {
          resources: [10, 0, 0, 0],
          other: [
            {
              kind: 'grant',
              item: {
                category: 'equipment',
                id: 16,
                name: '九七式舰攻',
                stars: 'max',
                bonus: '+2',
                note: '备注',
              },
            },
          ],
        },
      },
      {
        id: '102',
        gameId: 102,
        wikiId: 'A2',
        title: '驱逐队',
        description: '',
        frequency: 'single',
        category: 'composition',
        prerequisites: ['101'],
        source: 'kcwiki',
        confidence: 'high',
        rewardDetails: {
          other: [{ kind: 'grant', item: { category: 'inventory', id: 3, name: '开发资材' } }],
        },
      },
    ],
    meta: { schemaVersion: 1, generatedAt: '2026-01-01T00:00:00.000Z' },
  })
  assert.equal(buildRewardSource(null, null), null)

  const bundled = buildRewardSource(dataset, null)
  assert.ok(bundled)
  assert.equal(bundled.total, 2)
  assert.deepEqual(bundled.quests['101']?.rewards?.resources, [10, 0, 0, 0])
  const bundledItem = bundled.quests['101']?.rewards?.other?.[0]
  assert.equal(bundledItem?.kind, 'grant')
  if (bundledItem?.kind === 'grant') {
    assert.equal(bundledItem.item.stars, 'max')
    assert.equal(bundledItem.item.bonus, '+2')
    assert.equal(bundledItem.item.note, '备注')
  }

  const imported = parseTsunKitJson(
    JSON.stringify({
      result: {
        modified: '2026-11-26T03:45:36.898Z',
        quests: {
          '101': {
            prereqs: ['102'],
            rewards: { other: [{ category: 'inventory', id: 3, name: '开发资材', amount: 8 }] },
          },
          '102': { prereqs: ['101'] },
        },
      },
    }),
    'import.json'
  )
  const merged = buildRewardSource(dataset, imported)
  assert.ok(merged)
  assert.equal(merged.modified, '2026-11-26T03:45:36.898Z')
  assert.deepEqual(merged.quests['101']?.prereqs, ['102'])
  assert.equal(merged.quests['101']?.rewards?.resources, undefined)
  assert.equal(merged.quests['102']?.rewards?.other?.[0]?.kind, 'grant')
  assert.deepEqual(merged.quests['102']?.rewards, dataset.nodes.get('102')?.rewardDetails)
})

test('import storage round-trips and tolerates corrupt data', () => {
  const store = new Map<string, string>()
  const previous = (globalThis as { localStorage?: unknown }).localStorage
  ;(globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  }
  try {
    const data = parseTsunKitJson(JSON.stringify(API_PAYLOAD), 'tsunkit.json')
    assert.equal(saveTsunKitImport(data), true)
    const loaded = loadTsunKitImport()
    assert.equal(loaded?.total, 2)
    assert.equal(loaded?.quests['101']?.rewards?.resources?.[0], 20)
    clearTsunKitImport()
    assert.equal(loadTsunKitImport(), null)
    store.set('poi-plugin-mission-tree:tsunkit:v1', '{')
    assert.equal(loadTsunKitImport(), null)
  } finally {
    ;(globalThis as { localStorage?: unknown }).localStorage = previous
  }
})
