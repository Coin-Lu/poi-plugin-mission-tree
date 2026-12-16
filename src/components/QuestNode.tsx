import React, { memo } from 'react'
import type { LayoutNode, QuestNodeData, StatusInfo } from '../types.ts'
import type { RelatedNodeRelation } from '../core/edgeRelation.ts'
import { FREQUENCY_META, STATUS_META } from '../core/statusMeta.ts'
import { displayStatus, isInProgress } from '../core/status.ts'
import { categoryIcon, categoryMeta } from '../core/category.ts'
import { splitTitle } from '../core/nodeText.ts'
import {
  denseIdFontSize,
  denseNodeLayout,
  NORMAL_ID_X,
  warningAnchorX,
} from '../core/nodePresentation.ts'
import { highlightParts } from '../core/highlight.ts'

const ICON_SIZE = 24

/**
 * Every node card uses the same fixed geometry (see `layout.ts`), so one clip
 * path in the graph `<defs>` serves all of them instead of one per node.
 */
export const NODE_CLIP_ID = 'mt-node-clip'

function highlightedText(text: string, query?: string): React.ReactNode[] {
  return highlightParts(text, query || '').map((part, index) =>
    part.match ? (
      <tspan key={index} className="mt-node-search-text">
        {part.text}
      </tspan>
    ) : (
      part.text
    )
  )
}

interface QuestNodeProps {
  node: QuestNodeData
  layout: LayoutNode
  status: StatusInfo
  selected: boolean
  tracked?: boolean
  searchMatch?: boolean
  target?: boolean
  searchQuery?: string

  relation: RelatedNodeRelation | null
  dimmed: boolean
  dense: boolean
  showTitle: boolean
  showId: boolean
  showWarning: boolean
  hasDifference?: boolean
  onSelect: (id: string) => void
  onFocus: (id: string) => void
}


export const QuestNode = memo(function QuestNode(props: QuestNodeProps): React.ReactElement {
  const {
    node,
    layout,
    status,
    selected,
    tracked,
    searchMatch,
    target,
    searchQuery,

    relation,
    dimmed,
    dense,
    showTitle,
    showId,
    showWarning,
    hasDifference,
  } = props
  const viewStatus = displayStatus(status)
  const meta = STATUS_META[viewStatus]
  const frequency = FREQUENCY_META[node.frequency]
  // One-time quests are the default; showing the single-quest marker adds noise.
  const showFrequency = node.frequency !== 'single'
  const category = categoryMeta(node.category)
  const icon = categoryIcon(node.category)
  const hasWarning =
    showWarning &&
    Boolean(hasDifference || node.unresolvedPrerequisites?.length || node.dataWarning)
  const width = layout.width
  const height = layout.height
  const x = layout.x - width / 2
  const y = layout.y - height / 2
  const lines = splitTitle(node.title)
  const denseLayout = denseNodeLayout(width, height)
  const iconX = dense ? denseLayout.iconX : 10
  const iconY = dense ? denseLayout.iconY : 9
  const iconSize = dense ? denseLayout.iconSize : ICON_SIZE
  const denseFontSize = dense ? denseIdFontSize(node.wikiId, denseLayout) : undefined
  const title = `#${node.id} ${node.wikiId} ${node.title}\n类型：${category.label} · 状态：${meta.label}（${status.reason}）${tracked ? '\n追踪目标' : ''}${target ? '\n当前任务链目标' : ''}`

  return (
    <g
      className={`mt-node mt-node-${viewStatus}${selected ? ' is-selected' : ''}${tracked ? ' is-tracked' : ''}${searchMatch ? ' is-search-match' : ''}${target ? ' is-target' : ''}${relation ? ` is-neighbor-${relation}` : ''}${dimmed ? ' is-dimmed' : ''}${dense ? ' is-dense' : ''}`}
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={0}
      aria-label={`任务 ${node.id} ${node.title}，${category.label}，${meta.label}${tracked ? '，追踪目标' : ''}${target ? '，当前任务链目标' : ''}`}
      onClick={(event) => {
        event.stopPropagation()
        props.onSelect(node.id)
      }}
      onDoubleClick={(event) => {
        event.stopPropagation()
        props.onFocus(node.id)
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          props.onSelect(node.id)
        }
      }}
    >
      <title>{title}</title>
      {tracked ? (
        <rect
          className="mt-node-tracked-halo"
          x={-2}
          y={-2}
          width={width + 4}
          height={height + 4}
          rx={12}
        />
      ) : null}
      {target ? (
        <g className="mt-node-target-mark">
          <rect
            className="mt-node-target-halo"
            x={-4}
            y={-4}
            width={width + 8}
            height={height + 8}
            rx={14}
          />
        </g>
      ) : searchMatch ? (
        <g className="mt-node-search-mark">
          <rect
            className="mt-node-search-halo"
            x={-4}
            y={-4}
            width={width + 8}
            height={height + 8}
            rx={14}
          />
        </g>
      ) : null}
      {selected ? (
        <rect
          className="mt-node-selected-halo"
          x={-6}
          y={-6}
          width={width + 12}
          height={height + 12}
          rx={16}
        />
      ) : relation ? (
        <rect
          className={`mt-node-neighbor-halo mt-node-neighbor-${relation}`}
          x={-4}
          y={-4}
          width={width + 8}
          height={height + 8}
          rx={14}
        />
      ) : null}
      {isInProgress(status) ? (
        <rect className="mt-node-ring" x={-3} y={-3} width={width + 6} height={height + 6} rx={13} />
      ) : null}
      <rect
        className="mt-node-box"
        width={width}
        height={height}
        rx={10}
        fill={meta.soft}
        stroke={meta.color}
      />
      {/* The category bar is clipped to the rounded card so it cannot poke out
          of the corners at any zoom level. */}
      <rect
        className="mt-node-accent"
        width={4}
        height={height}
        clipPath={`url(#${NODE_CLIP_ID})`}
        fill={category.color}
      />

      {icon ? (
        <use
          className="mt-node-category"
          href={`#mt-cat-icon-${node.category}`}
          x={iconX}
          y={iconY}
          width={iconSize}
          height={iconSize}
        />
      ) : (
        <g className="mt-node-category-fallback">
          <rect
            x={iconX}
            y={iconY}
            width={iconSize}
            height={iconSize}
            rx={dense ? 8 : 6}
            fill={category.color}
            opacity={0.18}
          />
          <text
            x={iconX + iconSize / 2}
            y={dense ? height / 2 + 10 : 26}
            textAnchor="middle"
            fill={category.color}
          >
            {category.symbol}
          </text>
        </g>
      )}

      {dense ? (
        <>
          <text
            className="mt-node-id"
            x={denseLayout.idCenterX}
            y={height / 2}
            textAnchor="middle"
            dominantBaseline="central"
            style={denseFontSize ? { fontSize: denseFontSize } : undefined}
          >
            {highlightedText(node.wikiId, searchQuery)}
          </text>
        </>
      ) : (
        <>
          <text className="mt-node-id" x={NORMAL_ID_X} y={19}>
            {highlightedText(node.wikiId, searchQuery)}
            {showId ? (
              <tspan className="mt-node-num">
                #{highlightedText(node.id, searchQuery)}
              </tspan>
            ) : null}
          </text>
          {showFrequency ? (
            <text className="mt-node-freq" x={width - 11} y={19} textAnchor="end">
              {frequency.short}
            </text>
          ) : null}
          {hasWarning ? (
            <g
              className="mt-node-warning"
              transform={`translate(${warningAnchorX(node.wikiId, node.id, showId)} 14.5)`}
            >
              <circle r={6.5} />
              <text y={0} textAnchor="middle" dominantBaseline="central">
                !
              </text>
            </g>
          ) : null}
          {showTitle ? (
            lines.map((line, index) => (
              <text key={index} className="mt-node-title" x={40} y={38 + index * 15}>
                {highlightedText(line, searchQuery)}
              </text>
            ))
          ) : (
            lines.map((line, index) => (
              <text
                key={index}
                className="mt-node-title mt-node-title-dense"
                x={40}
                y={lines.length > 1 ? 38 + index * 15 : 44}
              >
                {highlightedText(line, searchQuery)}
              </text>
            ))
          )}
          {isInProgress(status) ? (
            <text className="mt-node-badge" x={width - 11} y={height - 9} textAnchor="end">
              进行中
            </text>
          ) : null}
        </>
      )}
      {target ? (
        <g className="mt-node-target-badge" transform={`translate(${width - 34} -16)`}>
          <rect width={32} height={14} rx={7} />
          <text x={16} y={10} textAnchor="middle">
            目标
          </text>
        </g>
      ) : searchMatch ? (
        <g className="mt-node-search-badge" transform={`translate(${width - 34} -16)`}>
          <rect width={32} height={14} rx={7} />
          <text x={16} y={10} textAnchor="middle">
            匹配
          </text>
        </g>
      ) : null}
    </g>
  )
})
