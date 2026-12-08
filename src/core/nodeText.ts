/**
 * Width budget in "character units" (CJK = 1, ASCII = 0.56). The left
 * category icon and right status icon leave roughly 145px for the title.
 */
export const TITLE_WIDTH = 13.2

function charWidth(char: string): number {
  return char.charCodeAt(0) > 255 ? 1 : 0.56
}

export function textWidth(text: string): number {
  let width = 0
  for (const char of Array.from(text)) width += charWidth(char)
  return width
}

export function splitTitle(title: string, maxWidth = TITLE_WIDTH): string[] {
  const chars = Array.from(title)
  const lines: string[] = []
  let line = ''
  let width = 0
  for (const char of chars) {
    const w = charWidth(char)
    if (width + w > maxWidth && line) {
      lines.push(line)
      line = ''
      width = 0
      if (lines.length === 2) break
    }
    line += char
    width += w
  }
  if (line && lines.length < 2) lines.push(line)
  if (lines.length === 2 && chars.length > Array.from(lines.join('')).length) {
    lines[1] = `${lines[1].slice(0, -1)}…`
  }
  return lines
}
