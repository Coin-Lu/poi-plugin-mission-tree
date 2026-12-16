#!/usr/bin/env node
/**
 * Build the static quest dataset directly from the upstream data projects.
 *
 * Primary source:
 *   https://github.com/kcwikizh/kcQuests (Simplified Chinese quest data)
 *   https://github.com/antest1/kcanotify-gamedata (fallback for quests missing
 *   from kcwiki; equipment types and localized names)
 *
 * Optional audit source:
 *   scripts/tsunkit-audit.json (small supplement/conflict snippets derived from
 *   TsunKit; not the full TsunKit database).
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
import { gunzipSync } from 'node:zlib'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(__dirname, '..')

const KCWIKI_BRANCH_URL = 'https://api.github.com/repos/kcwikizh/kcQuests/branches/main'
const KCWIKI_RAW_URL = 'https://raw.githubusercontent.com/kcwikizh/kcQuests'
const KCANOTIFY_RAW_URL =
  'https://raw.githubusercontent.com/antest1/kcanotify-gamedata/master'
const KCANOTIFY_INFO_URL = `${KCANOTIFY_RAW_URL}/KCAINFO`
const KCANOTIFY_DATA_URL = `${KCANOTIFY_RAW_URL}/files/quests-scn.json`
const KCANOTIFY_API_START2_URL = `${KCANOTIFY_RAW_URL}/api_start2`
const KCANOTIFY_ITEMS_SCN_URL = `${KCANOTIFY_RAW_URL}/files/items-scn.json`
const KCANOTIFY_ITEMS_EN_URL = `${KCANOTIFY_RAW_URL}/files/items-en.json`
const KCANOTIFY_USEITEMS_SCN_URL = `${KCANOTIFY_RAW_URL}/files/useitems-scn.json`
const KCANOTIFY_USEITEMS_EN_URL = `${KCANOTIFY_RAW_URL}/files/useitems-en.json`

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`Cannot read JSON ${file}: ${error.message}`)
  }
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'poi-plugin-mission-tree-data-builder' },
  })
  if (!response.ok) {
    throw new Error(`Fetch failed: ${url} (${response.status} ${response.statusText})`)
  }
  return response.text()
}

async function fetchJson(url) {
  return JSON.parse(await fetchText(url))
}

async function fetchGzipJson(url) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'poi-plugin-mission-tree-data-builder' },
  })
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

  const kcanotifyInfo = await fetchJson(KCANOTIFY_INFO_URL)
  const kcanotifyVersion = String(kcanotifyInfo?.kcadata_version || 'unknown')

  const kcwiki = await fetchJson(`${KCWIKI_RAW_URL}/${kcwikiVersion}/quests-scn.json`)
  const kcanotify = await fetchJson(KCANOTIFY_DATA_URL)
  const kcanotifyStart2 = await fetchGzipJson(KCANOTIFY_API_START2_URL)
  const equipNamesScn = await fetchJson(KCANOTIFY_ITEMS_SCN_URL)
  const equipNamesEn = await fetchJson(KCANOTIFY_ITEMS_EN_URL)
  const useItemNamesScn = await fetchJson(KCANOTIFY_USEITEMS_SCN_URL)
  const useItemNamesEn = await fetchJson(KCANOTIFY_USEITEMS_EN_URL)
  const auditPath = path.join(__dirname, 'tsunkit-audit.json')
  const audit = fs.existsSync(auditPath) ? readJson(auditPath) : null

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

  const ids = new Set([...Object.keys(kcwiki), ...Object.keys(kcanotify)])
  const codeToId = buildCodeMap(kcwiki, kcanotify)
  const frequencyLists = buildFrequencyLists(kcwiki, ids)
  const idToFrequency = new Map()
  const frequencyCounts = {}
  for (const [frequency, list] of Object.entries(frequencyLists)) {
    frequencyCounts[frequency] = list.size
    for (const id of list) idToFrequency.set(id, frequency)
  }

  const supplementByQuest = new Map()
  if (audit?.supplements) {
    for (const [id, supplement] of Object.entries(audit.supplements)) {
      supplementByQuest.set(String(id), supplement)
    }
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
    const supplement = supplementByQuest.get(id)
    if (supplement?.prereqs?.length) {
      resolved.push(...supplement.prereqs.map(String))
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
    const supplement = supplementByQuest.get(id)
    const alt = audit?.conflicts?.find((entry) => String(entry.id) === id)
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
    // kcwiki stores the reward text in `memo`; kcanotify uses `rewards`.
    const rewards = primary.rewards || primary.memo
    if (primary.memo2) node.memo = String(primary.memo2)
    if (rewards) node.rewards = String(rewards)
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
    if (supplement) {
      node.prereqSource = 'tsunkit-supplement'
      node.dataWarning = `上游数据的前置编号无法解析，已使用 TsunKit 备用关系（${unresolved.join(', ') || '无上游前置'}）`
    }
    if (alt) {
      node.altPrerequisites = {
        source: 'tsunkit',
        modified: audit.modified,
        ids: alt.tsunkit,
        wikiIds: alt.tsunkit.map((targetId) =>
          String(kcwiki[targetId]?.code || kcanotify[targetId]?.code || '')
        ),
      }
    }
    if (!node.description) {
      node.dataWarning =
        (node.dataWarning ? node.dataWarning + '；' : '') + '缺少任务描述'
    }
    if (!node.rewards) {
      node.dataWarning = (node.dataWarning ? node.dataWarning + '；' : '') + '缺少奖励文本'
    }
    nodes.push(node)

    if (unresolved.length) {
      unresolvedRecords.push({
        questId: id,
        codes: unresolved,
        supplemented: Boolean(supplement),
      })
    }
    if (unresolved.length && !supplement) {
      warnings.push({
        type: 'unresolved-prerequisite',
        questIds: [id],
        message: `任务 ${id} 的前置编号 ${unresolved.join(', ')} 在上游数据中不存在，已保留为警告，不生成虚假节点。`,
      })
    }
    if (supplement) {
      warnings.push({
        type: 'supplemented-prerequisite',
        questIds: [id],
        message: `任务 ${id} 使用了 TsunKit 备用前置关系：${supplement.prereqs.join(', ')}。`,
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

  const auditConflicts = (audit?.conflicts || []).filter((entry) =>
    nodeIds.has(String(entry.id))
  )
  const auditSupplements = [...supplementByQuest.keys()].filter((id) => nodeIds.has(id))

  const meta = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    dataVersions: {
      kcwiki: kcwikiVersion,
      kcanotify: kcanotifyVersion,
    },
    dataSources: {
      kcwiki: `${KCWIKI_RAW_URL}/${kcwikiVersion}/quests-scn.json`,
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
      unresolvedQuests: unresolvedRecords.filter((entry) => !entry.supplemented).length,
      supplementedQuests: auditSupplements.length,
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
    audit: audit
      ? {
          source: audit.source,
          url: audit.url,
          modified: audit.modified,
          conflictCount: auditConflicts.length,
          supplementCount: auditSupplements.length,
          note: audit.note,
        }
      : null,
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
  fs.mkdirSync(path.join(projectRoot, 'data'), { recursive: true })
  fs.writeFileSync(path.join(projectRoot, 'data', 'quests.json'), JSON.stringify(payload) + '\n')
  fs.writeFileSync(
    path.join(projectRoot, 'data', 'meta.json'),
    JSON.stringify(meta, null, 2) + '\n'
  )
  fs.writeFileSync(
    path.join(projectRoot, 'data', 'equip-types.json'),
    JSON.stringify(equipPayload) + '\n'
  )
  fs.writeFileSync(
    path.join(projectRoot, 'data', 'useitems.json'),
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
