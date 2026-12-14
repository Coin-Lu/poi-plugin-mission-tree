import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  EQUIP_CATEGORY_LABELS,
  equipCategoryLabel,
  equipFilterCategoryId,
  equipTypeForFilter,
  equipmentCategoryId,
} from '../src/core/equipTypes.ts'
import type { EquipmentTypeInfo } from '../src/types.ts'

const raw = JSON.parse(
  readFileSync(new URL('../data/equip-types.json', import.meta.url), 'utf8')
) as {
  schemaVersion: number
  dataVersion: string
  source: string
  equipment: Record<string, EquipmentTypeInfo>
}

test('generated equipment data maps known game equipment ids to raw type and icon', () => {
  assert.equal(raw.schemaVersion, 1)
  assert.ok(raw.dataVersion)
  assert.match(raw.source, /\/kcQuests\/.+\/equip\.json$/)
  assert.deepEqual(raw.equipment['1'], { type: 1, icon: 1 })
  assert.deepEqual(raw.equipment['16'], { type: 8, icon: 8 })
  assert.deepEqual(raw.equipment['44'], { type: 15, icon: 17 })
  assert.equal(Object.keys(raw.equipment).length, 767)
})

test('every generated equipment item maps to one of the simplified game filter categories', () => {
  for (const [id, info] of Object.entries(raw.equipment)) {
    const category = equipmentCategoryId(info, Number(id))
    assert.ok(category >= 1 && category <= 14, `invalid category ${category} for equip ${id}`)
    assert.ok(EQUIP_CATEGORY_LABELS[category], `missing label for category ${category}`)
  }
  for (const id of Object.keys(EQUIP_CATEGORY_LABELS)) {
    assert.ok(EQUIP_CATEGORY_LABELS[Number(id)])
  }
})

test('simplified categories mirror the game filter categories and overrides', () => {
  assert.equal(equipmentCategoryId(raw.equipment['1'], 1), 4)
  assert.equal(equipCategoryLabel(4), '主炮')
  assert.equal(equipmentCategoryId(raw.equipment['16'], 16), 2)
  assert.equal(equipCategoryLabel(2), '舰上轰炸机・攻击机')
  assert.equal(equipmentCategoryId(raw.equipment['44'], 44), 8)
  assert.equal(equipCategoryLabel(8), '对潜装备')

  // Icon split: high-angle guns belong to 副炮・对空 even with a main-gun raw type.
  assert.equal(equipTypeForFilter(1, 16, 3), 81)
  assert.equal(equipFilterCategoryId(1, 16, 3), 6)
  // Master id override: 51cm guns use the large main gun type 38.
  assert.equal(equipTypeForFilter(3, 3, 281), 38)
  assert.equal(equipFilterCategoryId(3, 3, 281), 4)

  assert.equal(equipmentCategoryId(undefined, 9999), 14)
  assert.equal(equipCategoryLabel(undefined), '其他')
  assert.equal(equipCategoryLabel(9999), '其他')
})
