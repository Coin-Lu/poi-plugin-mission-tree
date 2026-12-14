import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  EQUIP_TYPE_LABELS,
  UNKNOWN_EQUIP_TYPE_LABEL,
  equipTypeLabel,
} from '../src/core/equipTypes.ts'

const raw = JSON.parse(
  readFileSync(new URL('../data/equip-types.json', import.meta.url), 'utf8')
) as {
  schemaVersion: number
  dataVersion: string
  source: string
  equipment: Record<string, number>
}

test('generated equipment type data maps known game equipment ids', () => {
  assert.equal(raw.schemaVersion, 1)
  assert.ok(raw.dataVersion)
  assert.match(raw.source, /\/kcQuests\/.+\/equip\.json$/)
  assert.equal(raw.equipment['1'], 1)
  assert.equal(raw.equipment['16'], 8)
  assert.equal(raw.equipment['44'], 15)
  assert.equal(Object.keys(raw.equipment).length, 767)
})

test('every generated equipment type id has a Chinese label', () => {
  for (const typeId of new Set(Object.values(raw.equipment))) {
    assert.ok(EQUIP_TYPE_LABELS[typeId], `missing equipment type label: ${typeId}`)
  }
  assert.equal(equipTypeLabel(8), '舰上攻击机')
  assert.equal(equipTypeLabel(undefined), UNKNOWN_EQUIP_TYPE_LABEL)
  assert.equal(equipTypeLabel(9999), UNKNOWN_EQUIP_TYPE_LABEL)
})
