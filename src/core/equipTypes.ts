import type { EquipmentTypeInfo } from '../types.ts'

/**
 * The game's simplified equipment filter categories (SlotConst.FILTERING_CATEGORIES),
 * matching poi's equipment picker. The categories are a coarser view than the
 * raw 60+ equipment types: each category groups one or more detail categories.
 */
export const EQUIP_CATEGORY_LABELS: Readonly<Record<number, string>> = {
  1: '舰上战斗机',
  2: '舰上轰炸机・攻击机',
  3: '侦察机・水上机',
  4: '主炮',
  5: '特殊炮弹・强化装备',
  6: '副炮・对空',
  7: '鱼雷・潜航艇',
  8: '对潜装备',
  9: '电探',
  10: '登陆・运输',
  11: '要员・物资',
  12: '陆上机',
  13: '装甲・机关',
  14: '其他装备',
}

interface EquipFilterCategory {
  id: number
  details: number[]
}

const EQUIP_FILTER_CATEGORIES: EquipFilterCategory[] = [
  { id: 1, details: [11, 12] },
  { id: 2, details: [21, 23, 22, 24] },
  { id: 3, details: [31, 32, 33, 35, 34] },
  { id: 4, details: [41, 42, 43] },
  { id: 5, details: [51, 52, 53] },
  { id: 6, details: [61, 62, 63, 64] },
  { id: 7, details: [71, 72, 73] },
  { id: 8, details: [81, 82] },
  { id: 9, details: [91, 92, 93] },
  { id: 10, details: [101, 102, 103] },
  { id: 11, details: [111, 112, 113, 114] },
  { id: 12, details: [121, 122, 123] },
  { id: 13, details: [131, 132] },
  { id: 14, details: [141, 142, 143, 144] },
]

/** Detail category id -> accepted effective equipment types. */
const FILTERING_DETAIL_CATEGORIES: Readonly<Record<number, number[]>> = {
  11: [6, 56],
  12: [82],
  21: [7, 57],
  22: [8, 58],
  23: [83],
  24: [84],
  31: [10, 85],
  32: [9, 94],
  33: [11],
  34: [26, 45, 59],
  35: [25],
  41: [1],
  42: [2],
  43: [3, 38],
  51: [19],
  52: [18],
  53: [20, 33],
  61: [4, 95],
  62: [81],
  63: [21],
  64: [36],
  71: [5],
  72: [22],
  73: [32],
  81: [14, 40],
  82: [15],
  91: [12],
  92: [13, 93],
  93: [51],
  101: [24],
  102: [46],
  103: [30, 50, 52],
  111: [43],
  112: [23],
  113: [39],
  114: [35, 44],
  121: [47, 91],
  122: [48],
  123: [49, 53, 41],
  131: [17],
  132: [16, 27, 28],
  141: [29, 42],
  142: [37],
  143: [54],
  144: [31, 34],
}

/** Per-item type overrides (equipTypeSp), keyed by master equipment id. */
const EQUIP_TYPE_SP_OVERRIDES: Readonly<Record<number, number>> = {
  128: 38,
  281: 38,
  465: 38,
  142: 93,
  460: 93,
  151: 94,
  561: 91,
}

interface EquipTypeSplit {
  types: number[]
  icon: number
  result: number
}

/** Icon-based splits (night planes, high-angle guns) applied before categorization. */
const FILTER_TYPE_SPLITS: EquipTypeSplit[] = [
  { types: [1, 2, 3, 4], icon: 16, result: 81 },
  { types: [6, 56], icon: 45, result: 82 },
  { types: [7, 57], icon: 58, result: 83 },
  { types: [8, 58], icon: 46, result: 84 },
  { types: [10], icon: 50, result: 85 },
]

const TYPE_TO_CATEGORY = new Map<number, number>()
for (const category of EQUIP_FILTER_CATEGORIES) {
  for (const detail of category.details) {
    for (const type of FILTERING_DETAIL_CATEGORIES[detail] || []) {
      if (!TYPE_TO_CATEGORY.has(type)) TYPE_TO_CATEGORY.set(type, category.id)
    }
  }
}

export function equipTypeForFilter(rawType: number, icon: number, itemId: number): number {
  for (const split of FILTER_TYPE_SPLITS) {
    if (split.types.includes(rawType) && icon === split.icon) return split.result
  }
  return EQUIP_TYPE_SP_OVERRIDES[itemId] ?? rawType
}

export function equipFilterCategoryId(
  rawType: number,
  icon: number,
  itemId: number
): number {
  const effectiveType = equipTypeForFilter(rawType, icon, itemId)
  return TYPE_TO_CATEGORY.get(effectiveType) ?? 14
}

export function equipmentCategoryId(
  info: EquipmentTypeInfo | undefined,
  itemId: number
): number {
  if (!info) return 14
  return equipFilterCategoryId(info.type, info.icon, itemId)
}

export function equipCategoryLabel(categoryId: number | undefined): string {
  if (categoryId === undefined) return EQUIP_CATEGORY_LABELS[14]
  return EQUIP_CATEGORY_LABELS[categoryId] || EQUIP_CATEGORY_LABELS[14]
}

export function equipmentName(info: EquipmentTypeInfo | undefined, fallback: string): string {
  return info?.name?.trim() || fallback
}

export function equipmentNameEn(
  info: EquipmentTypeInfo | undefined,
  fallback?: string
): string | undefined {
  return info?.nameEn?.trim() || fallback
}
