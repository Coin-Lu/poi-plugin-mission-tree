/**
 * Node geometry shared by GraphView and QuestNode.
 *
 * Dense mode is entered while zoomed out. The node itself keeps its world
 * dimensions, so the icon/ID are enlarged in node coordinates and then scale
 * down with the rest of the graph. Keeping this math pure makes the layout
 * testable without a DOM.
 */
export const DENSE_SCALE = 0.48

export const NORMAL_ICON_SIZE = 24
export const NORMAL_ID_FONT_SIZE = 11
export const NORMAL_STATUS_FONT_SIZE = 12

const DENSE_ICON_SIZE = 48
const DENSE_ICON_X = 8
const DENSE_ID_GAP = 4
const DENSE_MAX_ID_FONT_SIZE = 56
const DENSE_SIDE_PADDING = 8
const ID_CHAR_WIDTH_RATIO = 0.62

export interface DenseNodeLayout {
  iconX: number
  iconY: number
  iconSize: number
  idAreaLeft: number
  idCenterX: number
  idMaxFontSize: number
  idMaxWidth: number
}

export function isDenseScale(scale: number): boolean {
  return scale < DENSE_SCALE
}

export function denseNodeLayout(width: number, height: number): DenseNodeLayout {
  const iconSize = Math.min(DENSE_ICON_SIZE, height - 8)
  const idAreaLeft = DENSE_ICON_X + iconSize + DENSE_ID_GAP
  const idMaxWidth = Math.max(0, width - DENSE_SIDE_PADDING - idAreaLeft)
  const heightFit = Math.floor((height - DENSE_SIDE_PADDING) / 1.05)
  return {
    iconX: DENSE_ICON_X,
    iconY: (height - iconSize) / 2,
    iconSize,
    idAreaLeft,
    idCenterX: idAreaLeft + idMaxWidth / 2,
    idMaxFontSize: Math.min(DENSE_MAX_ID_FONT_SIZE, heightFit),
    idMaxWidth,
  }
}

/**
 * Long wiki codes (event quests can exceed six characters) must fit the
 * remaining space. Shrink only those labels; short IDs keep the full dense
 * font size.
 */
export function denseIdFontSize(wikiId: string, layout: DenseNodeLayout): number {
  const units = Math.max(1, Array.from(wikiId).length) * ID_CHAR_WIDTH_RATIO
  const fitted = Math.floor(layout.idMaxWidth / units)
  return Math.max(12, Math.min(layout.idMaxFontSize, fitted))
}
