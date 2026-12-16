import type { UseItemInfo } from '../types.ts'

export function useItemName(info: UseItemInfo | undefined, fallback: string): string {
  return info?.name?.trim() || fallback
}

export function useItemNameEn(
  info: UseItemInfo | undefined,
  fallback?: string
): string | undefined {
  return info?.nameEn?.trim() || fallback
}
