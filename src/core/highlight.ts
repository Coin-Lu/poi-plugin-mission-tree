export interface HighlightPart {
  text: string
  match: boolean
}

/** Split text into plain and case-insensitive query-matching segments. */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const needle = query.trim()
  if (!needle) return [{ text, match: false }]
  const lowerText = text.toLowerCase()
  const lowerNeedle = needle.toLowerCase()
  const parts: HighlightPart[] = []
  let start = 0
  let index = lowerText.indexOf(lowerNeedle)
  while (index >= 0) {
    if (index > start) parts.push({ text: text.slice(start, index), match: false })
    parts.push({ text: text.slice(index, index + needle.length), match: true })
    start = index + needle.length
    index = lowerText.indexOf(lowerNeedle, start)
  }
  if (start < text.length) parts.push({ text: text.slice(start), match: false })
  return parts.length ? parts : [{ text, match: false }]
}
