#!/usr/bin/env node
/**
 * Build the static quest dataset directly from the upstream data projects.
 *
 * Primary source:
 *   https://github.com/woshiluo/kcQuests (Simplified Chinese quest data with
 *   structured rewards; refreshed periodically from kcwiki)
 *   https://github.com/antest1/kcanotify-gamedata (fallback for quests missing
 *   from kcQuests; equipment types and localized names)
 *
 * Usage:
 *   node scripts/build-data.mjs
 *
 * The build only needs network access; it does not read or modify any installed
 * POI plugin. The current kcwiki commit SHA and kcanotify data version are
 * recorded in data/meta.json.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync } from 'node:zlib'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(__dirname, '..')

const KCWIKI_BRANCH_URL = 'https://api.github.com/repos/kcwikizh/kcQuests/branches/main'
const KCWIKI_RAW_URL = 'https://raw.githubusercontent.com/kcwikizh/kcQuests'
const KCQUESTS_FORK_BRANCH_URL = 'https://api.github.com/repos/woshiluo/kcQuests/branches/main'
const KCQUESTS_FORK_RAW_URL = 'https://raw.githubusercontent.com/woshiluo/kcQuests'
const KCANOTIFY_RAW_URL =
  'https://raw.githubusercontent.com/antest1/kcanotify-gamedata/master'
const KCANOTIFY_INFO_URL = `${KCANOTIFY_RAW_URL}/KCAINFO`
const KCANOTIFY_DATA_URL = `${KCANOTIFY_RAW_URL}/files/quests-scn.json`
const KCANOTIFY_API_START2_URL = `${KCANOTIFY_RAW_URL}/api_start2`
const KCANOTIFY_ITEMS_SCN_URL = `${KCANOTIFY_RAW_URL}/files/items-scn.json`
const KCANOTIFY_ITEMS_EN_URL = `${KCANOTIFY_RAW_URL}/files/items-en.json`
const KCANOTIFY_USEITEMS_SCN_URL = `${KCANOTIFY_RAW_URL}/files/useitems-scn.json`
const KCANOTIFY_USEITEMS_EN_URL = `${KCANOTIFY_RAW_URL}/files/useitems-en.json`

const GITHUB_TOKEN = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim()

function requestHeaders(url) {
  const headers = { 'user-agent': 'poi-plugin-mission-tree-data-builder' }
  // Authenticate GitHub API requests when a token is available to avoid the
  // shared-runner unauthenticated rate limit in CI.
  if (GITHUB_TOKEN && url.startsWith('https://api.github.com/')) {
    headers.authorization = `Bearer ${GITHUB_TOKEN}`
  }
  return headers
}

async function fetchText(url) {
  const response = await fetch(url, { headers: requestHeaders(url) })
  if (!response.ok) {
    throw new Error(`Fetch failed: ${url} (${response.status} ${response.statusText})`)
  }
  return response.text()
}

async function fetchJson(url) {
  return JSON.parse(await fetchText(url))
}

async function fetchGzipJson(url) {
  const response = await fetch(url, { headers: requestHeaders(url) })
  if (!response.ok) {
    throw new Error(`Fetch failed: ${url} (${response.status} ${response.statusText})`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  const text =
    buffer[0] === 0x1f && buffer[1] === 0x8b
      ? gunzipSync(buffer).toString('utf8')
      : buffer.toString('utf8')
  return JSON.parse(text)
}

// Quest category is not part of kcwiki/kcanotify quest objects. The wiki code
// prefix is authoritative; live entries additionally carry api_category.
const CATEGORY_SYMBOLS = {
  A: 'composition',
  B: 'sortie',
  C: 'exercise',
  D: 'expedition',
  E: 'supply',
  F: 'arsenal',
  G: 'modernization',
}

function inferCategory(wikiId) {
  const code = String(wikiId || '').trim().toUpperCase()
  for (const char of code) {
    if (CATEGORY_SYMBOLS[char]) return CATEGORY_SYMBOLS[char]
  }
  return 'unknown'
}

// Replicates the kcwiki quest-code parser used to build the public quest data:
// A1 -> type A, Bq11 -> type Bq, L2401C1 -> type L2401C.
function parseQuestCode(value) {
  const text = String(value || '').trim()
  if (!text) return null
  const number = Number(text.match(/\d+$/)?.[0] ?? '')
  if (!number || Number.isNaN(number)) return null
  const type = text.slice(0, -String(number).length)
  if (!type) return null
  return { type, number }
}

function uniqueStrings(values) {
  return [...new Set(values.map(String).filter(Boolean))]
}

// Reward item ids follow the game's useitem ids, matching TsunKit's icon ids.
const RESOURCE_ITEM_IDS = new Map([
  ['燃料', 31],
  ['弹药', 32],
  ['钢材', 33],
  ['铝土', 34],
])

function normalizeRewardItemName(value) {
  return String(value || '')
    .replace(/[\s（）()【】「」]/g, '')
    .replace(/^给粮舰/, '')
    .toLowerCase()
}

function buildUseItemIdLookup(useItems) {
  const lookup = new Map()
  for (const [id, info] of Object.entries(useItems)) {
    const itemId = Number(id)
    if (!Number.isInteger(itemId) || itemId <= 0) continue
    for (const name of [info?.name, info?.nameEn]) {
      const trimmed = String(name || '').trim()
      if (!trimmed) continue
      lookup.set(trimmed.toLowerCase(), itemId)
      const normalized = normalizeRewardItemName(trimmed)
      if (normalized) lookup.set(normalized, itemId)
    }
  }
  return lookup
}

function lookupUseItemId(name, lookup) {
  const trimmed = String(name || '').trim().toLowerCase()
  if (!trimmed) return undefined
  return lookup.get(trimmed) ?? lookup.get(normalizeRewardItemName(name))
}

function positiveInteger(value) {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : undefined
}

function convertRewardItem(rawItem, context) {
  if (!rawItem || typeof rawItem !== 'object') return null
  const kind = String(rawItem.kind || '').toLowerCase()
  const rawName = String(rawItem.name ?? '').trim()
  let category = 'unknown'
  let itemId
  let name = rawName
  if (kind === 'equipment') {
    category = 'equipment'
    itemId = positiveInteger(rawItem.equip_id)
    if (!name && itemId) name = String(context.equipmentTypes[String(itemId)]?.name || '')
  } else if (kind === 'ship') {
    category = 'ship'
  } else if (kind === 'furniture') {
    category = 'furniture'
  } else if (kind === 'resource') {
    category = 'inventory'
    itemId = RESOURCE_ITEM_IDS.get(rawName) ?? lookupUseItemId(rawName, context.useItemLookup)
  } else if (kind === 'item') {
    if (rawName === '战果') {
      category = 'senka'
    } else {
      category = 'inventory'
      itemId = lookupUseItemId(rawName, context.useItemLookup)
    }
  } else {
    if (rawName === '战果') category = 'senka'
    else if (/(?:开启|开放|功能)/.test(rawName)) category = 'feature'
    itemId = lookupUseItemId(rawName, context.useItemLookup)
  }
  if (!name) return null
  const item = { category, name }
  if (itemId) item.id = itemId
  const count = Number(rawItem.count)
  if (Number.isFinite(count) && count > 1) item.amount = count
  if (rawItem.improvement === 'max') {
    item.stars = 'max'
  } else if (rawItem.improvement !== undefined && rawItem.improvement !== null) {
    const stars = Number(rawItem.improvement)
    if (Number.isFinite(stars) && stars >= 0) item.stars = stars
  }
  if (typeof rawItem.bonus === 'string' && rawItem.bonus.trim()) {
    item.bonus = rawItem.bonus.trim()
  }
  if (typeof rawItem.note === 'string' && rawItem.note.trim()) {
    item.note = rawItem.note.trim()
  }
  return item
}

// Convert the kcQuests fork's structured reward payload into the same shape
// TsunKit imports use, so the UI and reward filter can consume one format.
function convertStructuredRewards(rawRewards, context) {
  if (!rawRewards || typeof rawRewards !== 'object') return null
  const rawResources = rawRewards.resources || {}
  const resources = ['fuel', 'ammo', 'steel', 'bauxite'].map((key) => {
    const value = Number(rawResources[key])
    return Number.isFinite(value) && value > 0 ? value : 0
  })
  const rawItems = Array.isArray(rawRewards.items) ? rawRewards.items : []
  const other = []
  const choiceGroups = new Map()
  for (const rawItem of rawItems) {
    const item = convertRewardItem(rawItem, context)
    if (!item) continue
    const choose = Number(rawItem.choose)
    if (Number.isFinite(choose) && choose > 1) {
      const group = Number.isInteger(Number(rawItem.group)) ? Number(rawItem.group) : 0
      let entry = choiceGroups.get(group)
      if (!entry) {
        entry = { kind: 'choice', items: [] }
        choiceGroups.set(group, entry)
        other.push(entry)
      }
      entry.items.push(item)
    } else {
      other.push({ kind: 'grant', item })
    }
  }
  const rewards = {}
  if (resources.some((value) => value > 0)) rewards.resources = resources
  if (other.length) rewards.other = other
  return rewards.resources || rewards.other ? rewards : null
}

function parseYearlyMonth(text, pattern) {
  if (!text) return undefined
  const match = String(text).match(pattern)
  if (!match) return undefined
  const month = Number(match[1])
  return Number.isInteger(month) && month >= 1 && month <= 12 ? month : undefined
}

function resolveYearlyResetMonth(memo, rewards) {
  const fromMemo = parseYearlyMonth(memo, /年常[^\d]*(\d{1,2})月/)
  const fromRewards = parseYearlyMonth(rewards, /(?:每年|年常[^\d]*)(\d{1,2})月/)
  return {
    resetMonth: fromMemo ?? fromRewards,
    conflict: Boolean(fromMemo && fromRewards && fromMemo !== fromRewards),
    fromMemo,
    fromRewards,
  }
}

function buildFrequencyLists(kcwiki, ids) {
  const lists = {
    daily: new Set(),
    weekly: new Set(),
    monthly: new Set(),
    quarterly: new Set(),
    yearly: new Set(),
  }
  for (const [id, quest] of Object.entries(kcwiki)) {
    const parsed = parseQuestCode(quest.code)
    if (!parsed) continue
    const type = parsed.type
    if (type.endsWith('d')) lists.daily.add(String(id))
    else if (type.endsWith('w')) lists.weekly.add(String(id))
    else if (type.endsWith('m')) lists.monthly.add(String(id))
    else if (type.endsWith('q')) lists.quarterly.add(String(id))
    else if (type.endsWith('y')) lists.yearly.add(String(id))
  }
  const periodic = new Set(
    Object.values(lists).flatMap((list) => [...list])
  )
  const single = new Set([...ids].filter((id) => !periodic.has(id)))
  return { ...lists, single }
}

function buildCodeMap(kcwiki, kcanotify) {
  const codeToId = new Map()
  for (const [id, quest] of Object.entries(kcwiki)) {
    const code = String(quest.code || '').trim()
    if (!code) continue
    if (codeToId.has(code)) {
      throw new Error(`Duplicate kcwiki quest code ${code}: ${codeToId.get(code)} and ${id}`)
    }
    codeToId.set(code, String(id))
  }
  // kcanotify swapped F19/F20 and prefixes event quest codes with "L"; add
  // aliases for quests that kcwiki does not provide, never overwrite kcwiki.
  for (const [id, quest] of Object.entries(kcanotify)) {
    if (kcwiki[id]) continue
    const code = String(quest.code || '').trim()
    if (!code) continue
    if (!codeToId.has(code)) codeToId.set(code, String(id))
    const bare = code.replace(/^L(?=\d)/, '')
    if (!codeToId.has(bare)) codeToId.set(bare, String(id))
  }
  return codeToId
}

function stripGeneratedAt(value) {
  if (Array.isArray(value)) return value.map(stripGeneratedAt)
  if (!value || typeof value !== 'object') return value
  const result = {}
  for (const [key, child] of Object.entries(value)) {
    if (key === 'generatedAt') continue
    result[key] = stripGeneratedAt(child)
  }
  return result
}

function detectCycles(nodes, edges) {
  const adjacency = new Map(nodes.map((node) => [node.id, []]))
  for (const [from, to] of edges) adjacency.get(from).push(to)
  const color = new Map()
  const cycles = []
  function visit(node, stack) {
    color.set(node, 1)
    stack.push(node)
    for (const next of adjacency.get(node) || []) {
      if (color.get(next) === 1) {
        cycles.push([...stack.slice(stack.indexOf(next)), next])
      } else if (!color.get(next)) {
        visit(next, stack)
      }
    }
    stack.pop()
    color.set(node, 2)
  }
  for (const node of adjacency.keys()) if (!color.get(node)) visit(node, [])
  return cycles
}

async function main() {
  const kcwikiBranch = await fetchJson(KCWIKI_BRANCH_URL)
  const kcwikiVersion = String(kcwikiBranch?.commit?.sha || '')
  if (!kcwikiVersion) throw new Error('kcwiki branch response has no commit SHA')

  const kcQuestsForkBranch = await fetchJson(KCQUESTS_FORK_BRANCH_URL)
  const kcQuestsForkVersion = String(kcQuestsForkBranch?.commit?.sha || '')
  if (!kcQuestsForkVersion) throw new Error('kcQuests fork branch response has no commit SHA')

  const kcanotifyInfo = await fetchJson(KCANOTIFY_INFO_URL)
  const kcanotifyVersion = String(kcanotifyInfo?.kcadata_version || 'unknown')

  const kcwiki = await fetchJson(`${KCQUESTS_FORK_RAW_URL}/${kcQuestsForkVersion}/quests-scn.json`)
  const kcanotify = await fetchJson(KCANOTIFY_DATA_URL)
  const kcanotifyStart2 = await fetchGzipJson(KCANOTIFY_API_START2_URL)
  const equipNamesScn = await fetchJson(KCANOTIFY_ITEMS_SCN_URL)
  const equipNamesEn = await fetchJson(KCANOTIFY_ITEMS_EN_URL)
  const useItemNamesScn = await fetchJson(KCANOTIFY_USEITEMS_SCN_URL)
  const useItemNamesEn = await fetchJson(KCANOTIFY_USEITEMS_EN_URL)

  const equipmentTypes = {}
  const slotitems = Array.isArray(kcanotifyStart2?.api_data?.api_mst_slotitem)
    ? kcanotifyStart2.api_data.api_mst_slotitem
    : []
  for (const entry of slotitems) {
    const equipmentId = Number(entry?.api_id)
    const rawType = Array.isArray(entry?.api_type) ? entry.api_type : []
    const typeId = Number(rawType[2])
    const iconId = Number(rawType[3])
    // Enemy equipment shares the master list with sort number 0; only player
    // equipment is usable as a quest reward.
    const sortNo = Number(entry?.api_sortno)
    if (!Number.isInteger(equipmentId) || equipmentId <= 0) continue
    if (!Number.isInteger(sortNo) || sortNo <= 0) continue
    if (!Number.isInteger(typeId) || typeId <= 0) continue
    if (!Number.isInteger(iconId) || iconId < 0) continue
    const japaneseName = String(entry?.api_name || '').trim()
    const scnName = typeof equipNamesScn[japaneseName] === 'string' ? equipNamesScn[japaneseName].trim() : ''
    const enName = typeof equipNamesEn[japaneseName] === 'string' ? equipNamesEn[japaneseName].trim() : ''
    equipmentTypes[String(equipmentId)] = {
      type: typeId,
      icon: iconId,
      ...(scnName ? { name: scnName } : {}),
      ...(enName ? { nameEn: enName } : {}),
    }
  }
  if (!Object.keys(equipmentTypes).length) {
    throw new Error('kcanotify api_start2 has no usable equipment type entries')
  }

  const useItems = {}
  const useitems = Array.isArray(kcanotifyStart2?.api_data?.api_mst_useitem)
    ? kcanotifyStart2.api_data.api_mst_useitem
    : []
  for (const entry of useitems) {
    const itemId = Number(entry?.api_id)
    const japaneseName = String(entry?.api_name || '').trim()
    if (!Number.isInteger(itemId) || itemId <= 0 || !japaneseName) continue
    const scnName =
      typeof useItemNamesScn[japaneseName] === 'string' ? useItemNamesScn[japaneseName].trim() : ''
    const enName =
      typeof useItemNamesEn[japaneseName] === 'string' ? useItemNamesEn[japaneseName].trim() : ''
    useItems[String(itemId)] = {
      ...(scnName ? { name: scnName } : {}),
      ...(enName ? { nameEn: enName } : {}),
    }
  }
  if (!Object.keys(useItems).length) {
    throw new Error('kcanotify api_start2 has no usable useitem entries')
  }
  const useItemLookup = buildUseItemIdLookup(useItems)
  const rewardContext = { equipmentTypes, useItemLookup }

  const ids = new Set([...Object.keys(kcwiki), ...Object.keys(kcanotify)])
  const codeToId = buildCodeMap(kcwiki, kcanotify)
  const frequencyLists = buildFrequencyLists(kcwiki, ids)
  const idToFrequency = new Map()
  const frequencyCounts = {}
  for (const [frequency, list] of Object.entries(frequencyLists)) {
    frequencyCounts[frequency] = list.size
    for (const id of list) idToFrequency.set(id, frequency)
  }

  const effectivePre = new Map()
  const unresolvedByQuest = new Map()
  for (const id of ids) {
    const wiki = kcwiki[id]
    const rawCodes = Array.isArray(wiki?.pre) ? wiki.pre.map(String) : []
    const resolved = []
    const unresolved = []
    for (const code of rawCodes) {
      const target = codeToId.get(code)
      if (target) resolved.push(target)
      else unresolved.push(code)
    }
    effectivePre.set(id, uniqueStrings(resolved))
    if (unresolved.length) unresolvedByQuest.set(id, unresolved)
  }

  const nodes = []
  const warnings = []
  const unresolvedRecords = []

  for (const id of [...ids].sort((a, b) => Number(a) - Number(b))) {
    const wiki = kcwiki[id]
    const kan = kcanotify[id]
    const primary = wiki || kan
    if (!primary) continue
    const unresolved = unresolvedByQuest.get(id) || []
    const frequency = idToFrequency.get(id) || 'other'
    const source = wiki ? 'kcwiki' : 'kcanotify'
    const confidence =
      source === 'kcanotify' || unresolved.length ? (source === 'kcanotify' ? 'low' : 'medium') : 'high'
    const wikiId = String(primary.code || '')

    const node = {
      id,
      gameId: Number(id),
      wikiId,
      title: String(primary.name || `任务 ${id}`),
      description: String(primary.desc || ''),
      frequency,
      category: inferCategory(wikiId),
      prerequisites: effectivePre.get(id) || [],
      source,
      confidence,
    }
    // kcQuests keeps the reward text in `memo` and adds structured `rewards`;
    // kcanotify only provides the legacy reward string.
    const rewardText =
      typeof primary.rewards === 'string' ? primary.rewards : String(primary.memo || '')
    const rewardDetails =
      wiki && wiki.rewards && typeof wiki.rewards === 'object'
        ? convertStructuredRewards(wiki.rewards, rewardContext)
        : null
    if (primary.memo2) node.memo = String(primary.memo2)
    if (rewardText) node.rewards = rewardText
    if (rewardDetails) node.rewardDetails = rewardDetails
    if (frequency === 'yearly') {
      const yearly = resolveYearlyResetMonth(node.memo, node.rewards)
      if (yearly.resetMonth) node.resetMonth = yearly.resetMonth
      if (yearly.conflict) {
        warnings.push({
          type: 'yearly-reset-month-conflict',
          questIds: [id],
          message: `年常任务 ${id} 的备注（${yearly.fromMemo}月）与奖励（${yearly.fromRewards}月）刷新月份不一致，已采用备注月份。`,
        })
      }
    }
    if (unresolved.length) node.unresolvedPrerequisites = unresolved
    if (!node.description) {
      node.dataWarning =
        (node.dataWarning ? node.dataWarning + '；' : '') + '缺少任务描述'
    }
    if (!node.rewards) {
      node.dataWarning = (node.dataWarning ? node.dataWarning + '；' : '') + '缺少奖励文本'
    }
    nodes.push(node)

    if (unresolved.length) {
      unresolvedRecords.push({ questId: id, codes: unresolved })
      warnings.push({
        type: 'unresolved-prerequisite',
        questIds: [id],
        message: `任务 ${id} 的前置编号 ${unresolved.join(', ')} 在上游数据中不存在，已保留为警告，不生成虚假节点。`,
      })
    }
  }

  nodes.sort((a, b) => a.gameId - b.gameId)
  const nodeIds = new Set(nodes.map((node) => node.id))
  const edges = []
  const seenEdges = new Set()
  for (const node of nodes) {
    for (const from of node.prerequisites) {
      if (!nodeIds.has(from)) {
        warnings.push({
          type: 'missing-edge-target',
          questIds: [node.id, from],
          message: `任务 ${node.id} 的前置 ${from} 不在节点集合中，边已忽略。`,
        })
        continue
      }
      const key = `${from}>${node.id}`
      if (seenEdges.has(key)) continue
      seenEdges.add(key)
      edges.push([from, node.id])
    }
  }

  const cycles = detectCycles(nodes, edges)
  if (cycles.length) {
    warnings.push({
      type: 'cycle',
      questIds: cycles.flat(),
      message: `静态数据包含 ${cycles.length} 个循环依赖，布局将降级处理。`,
    })
  }

  const roots = nodes
    .filter((node) => !edges.some(([, to]) => to === node.id))
    .map((node) => node.id)
  const leaves = nodes
    .filter((node) => !edges.some(([from]) => from === node.id))
    .map((node) => node.id)
  const sourceCounts = nodes.reduce((acc, node) => {
    acc[node.source] = (acc[node.source] || 0) + 1
    return acc
  }, {})
  const frequencyTotals = nodes.reduce((acc, node) => {
    acc[node.frequency] = (acc[node.frequency] || 0) + 1
    return acc
  }, {})
  const categoryTotals = nodes.reduce((acc, node) => {
    acc[node.category] = (acc[node.category] || 0) + 1
    return acc
  }, {})

  const generatedAt = new Date().toISOString()
  const meta = {
    schemaVersion: 1,
    generatedAt,
    dataVersions: {
      kcwiki: kcwikiVersion,
      woshiluo: kcQuestsForkVersion,
      kcanotify: kcanotifyVersion,
    },
    dataSources: {
      kcwiki: `${KCWIKI_RAW_URL}/${kcwikiVersion}/quests-scn.json`,
      woshiluo: `${KCQUESTS_FORK_RAW_URL}/${kcQuestsForkVersion}/quests-scn.json`,
      kcanotify: KCANOTIFY_DATA_URL,
      kcanotifyApiStart2: KCANOTIFY_API_START2_URL,
      kcanotifyItemsScn: KCANOTIFY_ITEMS_SCN_URL,
      kcanotifyItemsEn: KCANOTIFY_ITEMS_EN_URL,
      kcanotifyUseitemsScn: KCANOTIFY_USEITEMS_SCN_URL,
      kcanotifyUseitemsEn: KCANOTIFY_USEITEMS_EN_URL,
    },
    counts: {
      nodes: nodes.length,
      edges: edges.length,
      roots: roots.length,
      leaves: leaves.length,
      withDescription: nodes.filter((node) => node.description).length,
      withRewards: nodes.filter((node) => node.rewards).length,
      withRewardDetails: nodes.filter((node) => node.rewardDetails).length,
      unresolvedQuests: unresolvedRecords.length,
      equipment: Object.keys(equipmentTypes).length,
      useitems: Object.keys(useItems).length,
    },
    frequencies: frequencyTotals,
    categories: categoryTotals,
    categoryLists: frequencyCounts,
    sources: sourceCounts,
    roots,
    leaves,
    cycles,
    unresolved: unresolvedRecords,
    warnings,
  }

  const payload = {
    schemaVersion: 1,
    generatedAt: meta.generatedAt,
    dataVersions: meta.dataVersions,
    nodes,
    meta,
  }

  const equipPayload = {
    schemaVersion: 1,
    generatedAt: meta.generatedAt,
    dataVersion: kcanotifyVersion,
    source: meta.dataSources.kcanotifyApiStart2,
    equipment: Object.fromEntries(
      Object.entries(equipmentTypes).sort(([a], [b]) => Number(a) - Number(b))
    ),
  }

  const useItemPayload = {
    schemaVersion: 1,
    generatedAt: meta.generatedAt,
    dataVersion: kcanotifyVersion,
    source: meta.dataSources.kcanotifyApiStart2,
    useitems: Object.fromEntries(
      Object.entries(useItems).sort(([a], [b]) => Number(a) - Number(b))
    ),
  }
  const outputs = [
    ['quests.json', payload],
    ['meta.json', meta],
    ['equip-types.json', equipPayload],
    ['useitems.json', useItemPayload],
  ]
  const dataDir = path.join(projectRoot, 'data')
  // Reuse the previous timestamp when only `generatedAt` would change, so
  // scheduled refreshes do not create empty commits.
  let outputGeneratedAt = generatedAt
  try {
    const unchanged = outputs.every(([name, doc]) => {
      const previousPath = path.join(dataDir, name)
      if (!fs.existsSync(previousPath)) return false
      const previous = JSON.parse(fs.readFileSync(previousPath, 'utf8'))
      return isDeepStrictEqual(stripGeneratedAt(previous), stripGeneratedAt(doc))
    })
    const previousMeta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8'))
    if (unchanged && typeof previousMeta.generatedAt === 'string' && previousMeta.generatedAt) {
      outputGeneratedAt = previousMeta.generatedAt
    }
  } catch {
    // Missing or invalid existing data is replaced with a fresh build.
  }
  meta.generatedAt = outputGeneratedAt
  payload.generatedAt = outputGeneratedAt
  equipPayload.generatedAt = outputGeneratedAt
  useItemPayload.generatedAt = outputGeneratedAt

  fs.mkdirSync(dataDir, { recursive: true })
  fs.writeFileSync(
    path.join(dataDir, 'quests.json'),
    JSON.stringify(payload) + '\n'
  )
  fs.writeFileSync(
    path.join(dataDir, 'meta.json'),
    JSON.stringify(meta, null, 2) + '\n'
  )
  fs.writeFileSync(
    path.join(dataDir, 'equip-types.json'),
    JSON.stringify(equipPayload) + '\n'
  )
  fs.writeFileSync(
    path.join(dataDir, 'useitems.json'),
    JSON.stringify(useItemPayload) + '\n'
  )
  console.log(
    `Wrote ${nodes.length} quests, ${edges.length} edges, ${warnings.length} warnings, ${Object.keys(equipmentTypes).length} equipment type mappings, ${Object.keys(useItems).length} useitem mappings to data/`
  )
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
