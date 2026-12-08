import type { QuestCategory } from '../types.ts'
import { QUEST_CATEGORY_ICONS } from './questIcons.ts'

export interface CategoryMeta {
  label: string
  color: string
  /** Wiki symbol used by the game / kcwiki. */
  symbol: string
}

/**
 * Category colors follow the common POI quest-list palette so the graph,
 * filter chips and details panel stay visually familiar.
 */
export const CATEGORY_META: Record<QuestCategory, CategoryMeta> = {
  composition: { label: '编成', color: 'var(--mt-category-composition)', symbol: 'A' },
  sortie: { label: '出击', color: 'var(--mt-category-sortie)', symbol: 'B' },
  exercise: { label: '演习', color: 'var(--mt-category-exercise)', symbol: 'C' },
  expedition: { label: '远征', color: 'var(--mt-category-expedition)', symbol: 'D' },
  supply: { label: '补给/入渠', color: 'var(--mt-category-supply)', symbol: 'E' },
  arsenal: { label: '工厂', color: 'var(--mt-category-arsenal)', symbol: 'F' },
  modernization: { label: '改装', color: 'var(--mt-category-modernization)', symbol: 'G' },
  unknown: { label: '其他', color: 'var(--mt-category-unknown)', symbol: '?' },
}

export const ALL_CATEGORIES: QuestCategory[] = [
  'composition',
  'sortie',
  'exercise',
  'expedition',
  'supply',
  'arsenal',
  'modernization',
  'unknown',
]

function isCategory(value: unknown): value is QuestCategory {
  return typeof value === 'string' && (ALL_CATEGORIES as string[]).includes(value)
}

export function normalizeCategory(value: unknown): QuestCategory | null {
  return isCategory(value) ? value : null
}

/** Same wiki-code prefix rules as the public quest data. */
export function inferCategory(wikiId: string): QuestCategory {
  const code = String(wikiId || '').trim().toUpperCase()
  if (!code) return 'unknown'
  // Event codes are prefixed by letters/numbers ("SB01", "WA01", "2103B1"),
  // so walk forward until a known category symbol is found.
  for (const char of code) {
    switch (char) {
      case 'A':
        return 'composition'
      case 'B':
        return 'sortie'
      case 'C':
        return 'exercise'
      case 'D':
        return 'expedition'
      case 'E':
        return 'supply'
      case 'F':
        return 'arsenal'
      case 'G':
        return 'modernization'
      case '?':
        return 'unknown'
      default:
        break
    }
  }
  return 'unknown'
}

/** Map the game's api_category (1-9) to a quest category. */
export function categoryFromApi(apiCategory: number | undefined | null): QuestCategory {
  switch (Number(apiCategory)) {
    case 1:
      return 'composition'
    case 2:
    case 8:
    case 9:
      return 'sortie'
    case 3:
      return 'exercise'
    case 4:
      return 'expedition'
    case 5:
      return 'supply'
    case 6:
      return 'arsenal'
    case 7:
      return 'modernization'
    default:
      return 'unknown'
  }
}

/** Static category icon bundled with this plugin. */
export function categoryIcon(category: QuestCategory): string | null {
  return QUEST_CATEGORY_ICONS[category] || null
}

export function categoryMeta(category: QuestCategory): CategoryMeta {
  return CATEGORY_META[category] || CATEGORY_META.unknown
}
