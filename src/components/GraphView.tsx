import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Button, ButtonGroup } from '@blueprintjs/core'
import type {
  EdgeSource,
  FilterState,
  GraphLayout,
  LayoutEdge,
  LayoutNode,
  QuestGraph,
  StatusInfo,
  TsunKitImport,
  VisibleGraph,
} from '../types.ts'
import { QuestNode, NODE_CLIP_ID } from './QuestNode.tsx'
import { ALL_CATEGORIES, categoryIcon } from '../core/category.ts'
import {
  arrowMarkerId,
  edgeRelation,
  relatedNodeRelations,
  type EdgeRelation,
} from '../core/edgeRelation.ts'
import { isDenseScale } from '../core/nodePresentation.ts'
import { NODE_HEIGHT, NODE_WIDTH } from '../core/layout.ts'
import { clampViewScale, computeCenterTransform, computeFitTransform } from '../core/fit.ts'
import { displayStatus } from '../core/status.ts'
import { getTsunKitQuest } from '../core/tsunkit.ts'
import { questDifferenceData } from '../core/questDiff.ts'

export interface GraphViewTransform {
  x: number
  y: number
  scale: number
}

export interface GraphViewHandle {
  fit: () => void
  focus: (id: string) => void
  zoomBy: (factor: number) => void
  getView: () => GraphViewTransform
  restoreView: (view: GraphViewTransform) => void
}

interface GraphViewProps {
  graph: QuestGraph
  layout: GraphLayout
  visible: VisibleGraph
  fitIds: ReadonlySet<string>
  fitInsetRight: number
  statuses: Map<string, StatusInfo>
  filter: FilterState
  tsunkit?: TsunKitImport | null
  trackedIds?: ReadonlySet<string>
  searchMatchIds?: ReadonlySet<string>
  targetId?: string | null
  searchQuery?: string
  notice?: string | null

  dimCompleted?: boolean
  selectedId: string | null
  focusRequest: number
  onSelect: (id: string | null) => void
  onRelayout: () => void
}

interface ViewTransform {
  x: number
  y: number
  scale: number
}

const ARROW_SOURCES = ['data'] as const
const ARROW_RELATION_COLORS = {
  incoming: 'var(--mt-edge-incoming)',
  outgoing: 'var(--mt-edge-outgoing)',
} as const

function edgePath(points: Array<[number, number]>): string {
  return points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x},${y}`).join(' ')
}

interface GraphEdgePathProps {
  edge: LayoutEdge
  source: EdgeSource
  relation: EdgeRelation
}

// Selecting a node changes only a few edge relations. Memoizing each path
// keeps that update from re-rendering every edge in a large graph.
const GraphEdgePath = memo(function GraphEdgePath(props: GraphEdgePathProps): React.ReactElement {
  const relationClass = props.relation === 'none' ? '' : ` is-related is-${props.relation}`
  return (
    <path
      className={`mt-edge mt-edge-${props.source}${relationClass}`}
      d={edgePath(props.edge.points)}
      markerEnd={`url(#${arrowMarkerId(props.source, props.relation)})`}
    />
  )
})

export const GraphView = forwardRef<GraphViewHandle, GraphViewProps>(function GraphView(
  props,
  ref
) {
  const {
    graph,
    layout,
    visible,
    fitIds,
    fitInsetRight,
    statuses,
    filter,
    trackedIds,
    searchMatchIds,
    targetId,
    searchQuery,
    notice,

    dimCompleted,
    selectedId,
    focusRequest,
  } = props
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const sizeRef = useRef(size)
  const [view, setView] = useState<ViewTransform>({ x: 0, y: 0, scale: 1 })
  const viewRef = useRef(view)
  const didFit = useRef(false)
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null)
  // Panning is driven by pointer events, which can fire several times per
  // frame on high-polling mice. Coalesce them into one render per frame instead
  // of re-rendering the whole canvas for every event.
  const panFrame = useRef<number | null>(null)
  const pendingPan = useRef<ViewTransform | null>(null)

  const cancelPan = useCallback((): void => {
    if (panFrame.current !== null) {
      window.cancelAnimationFrame(panFrame.current)
      panFrame.current = null
    }
    pendingPan.current = null
  }, [])

  const flushPan = useCallback((): void => {
    const next = pendingPan.current
    cancelPan()
    if (next) setView(next)
  }, [cancelPan])

  const schedulePan = useCallback((next: ViewTransform): void => {
    pendingPan.current = next
    if (panFrame.current !== null) return
    panFrame.current = window.requestAnimationFrame(() => {
      panFrame.current = null
      const pending = pendingPan.current
      pendingPan.current = null
      if (pending) setView(pending)
    })
  }, [])

  useEffect(() => cancelPan, [cancelPan])

  sizeRef.current = size
  viewRef.current = view

  useEffect(() => {
    const element = containerRef.current
    if (!element) return undefined
    const update = (): void => {
      const rect = element.getBoundingClientRect()
      setSize({ width: Math.max(1, rect.width), height: Math.max(1, rect.height) })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const fit = useCallback(() => {
    const { width, height } = sizeRef.current
    if (!width || !height) return
    // Fit only what is currently visible. A chain search may show two nodes
    // from a 657-node layout; using the full-layout bounds would zoom to 10%
    // and leave the result unreadable.
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    const targets = fitIds.size > 0 ? fitIds : visible.ids
    for (const id of targets) {
      const node = layout.nodes.get(id)
      if (!node) continue
      minX = Math.min(minX, node.x - node.width / 2)
      minY = Math.min(minY, node.y - node.height / 2)
      maxX = Math.max(maxX, node.x + node.width / 2)
      maxY = Math.max(maxY, node.y + node.height / 2)
    }
    if (!Number.isFinite(minX)) return
    setView(
      computeFitTransform(
        { minX, minY, maxX, maxY },
        { width, height },
        { insetRight: fitInsetRight }
      )
    )
  }, [fitIds, fitInsetRight, layout, visible])

  const insetRef = useRef(fitInsetRight)
  insetRef.current = fitInsetRight

  const focus = useCallback(
    (id: string) => {
      const node = layout.nodes.get(id)
      if (!node) return
      const { width, height } = sizeRef.current
      const current = viewRef.current.scale
      const scale = clampViewScale(Math.max(1, Math.min(1.45, current)))
      setView(
        computeCenterTransform(node, { width, height }, scale, {
          insetRight: insetRef.current,
        })
      )
    },
    [layout]
  )

  const centerOn = useCallback(
    (id: string) => {
      const node = layout.nodes.get(id)
      if (!node) return
      window.requestAnimationFrame(() => {
        const { width, height } = sizeRef.current
        setView(
          computeCenterTransform(node, { width, height }, viewRef.current.scale, {
            insetRight: insetRef.current,
          })
        )
      })
    },
    [layout]
  )

  const zoomBy = useCallback((factor: number) => {
    const { width, height } = sizeRef.current
    setView((current) => {
      const scale = clampViewScale(current.scale * factor)
      const cx = width / 2
      const cy = height / 2
      const worldX = (cx - current.x) / current.scale
      const worldY = (cy - current.y) / current.scale
      return { scale, x: cx - worldX * scale, y: cy - worldY * scale }
    })
  }, [])

  const getView = useCallback(() => viewRef.current, [])
  const restoreView = useCallback((next: GraphViewTransform) => setView(next), [])

  useImperativeHandle(ref, () => ({ fit, focus, zoomBy, getView, restoreView }), [
    fit,
    focus,
    zoomBy,
    getView,
    restoreView,
  ])

  useEffect(() => {
    if (didFit.current || !size.width || !size.height) return
    didFit.current = true
    fit()
  }, [fit, size.width, size.height])

  useEffect(() => {
    if (focusRequest > 0 && selectedId) focus(selectedId)
    // Only run on an explicit external focus request; do not follow ordinary selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest])

  useEffect(() => {
    const element = containerRef.current
    if (!element) return undefined
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault()
      const rect = element.getBoundingClientRect()
      const px = event.clientX - rect.left
      const py = event.clientY - rect.top
      setView((current) => {
        const scale = clampViewScale(current.scale * Math.exp(-event.deltaY * 0.0014))
        const worldX = (px - current.x) / current.scale
        const worldY = (py - current.y) / current.scale
        return { scale, x: px - worldX * scale, y: py - worldY * scale }
      })
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])

  const edgeSources = useMemo(() => {
    const map = new Map<string, QuestGraph['edges'][number]>()
    for (const edge of graph.edges) map.set(`${edge.from}>${edge.to}`, edge)
    return map
  }, [graph])

  const bounds = useMemo(() => {
    const margin = 90 / Math.max(view.scale, 0.01)
    return {
      x1: -view.x / view.scale - margin,
      y1: -view.y / view.scale - margin,
      x2: (size.width - view.x) / view.scale + margin,
      y2: (size.height - view.y) / view.scale + margin,
    }
  }, [view, size])

  const visibleLayoutNodes = useMemo(() => {
    const result: Array<{ id: string; layoutNode: LayoutNode }> = []
    for (const id of visible.ids) {
      const layoutNode = layout.nodes.get(id)
      if (!layoutNode) continue
      if (
        layoutNode.x + layoutNode.width / 2 < bounds.x1 ||
        layoutNode.x - layoutNode.width / 2 > bounds.x2 ||
        layoutNode.y + layoutNode.height / 2 < bounds.y1 ||
        layoutNode.y - layoutNode.height / 2 > bounds.y2
      ) {
        continue
      }
      result.push({ id, layoutNode })
    }
    return result
  }, [visible.ids, layout, bounds])

  const visibleEdges = useMemo(() => {
    if (!filter.showEdges) return []
    return layout.edges.filter((edge) => {
      if (!visible.ids.has(edge.from) || !visible.ids.has(edge.to)) return false
      const { minX, minY, maxX, maxY } = edge.bounds
      return !(maxX < bounds.x1 || minX > bounds.x2 || maxY < bounds.y1 || minY > bounds.y2)
    })
  }, [layout, visible, filter.showEdges, bounds])

  const showTitle = view.scale >= 0.62
  const showIds = filter.showIds && view.scale >= 0.3
  const dense = isDenseScale(view.scale)
  const differenceIds = useMemo(() => {
    if (!props.tsunkit) return null
    const ids = new Set<string>()
    for (const [id, node] of graph.nodes) {
      if (questDifferenceData(node, getTsunKitQuest(props.tsunkit, id))) ids.add(id)
    }
    return ids
  }, [graph, props.tsunkit])

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>): void => {
    if (event.button !== 0) return
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      vx: view.x,
      vy: view.y,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>): void => {
    const state = drag.current
    if (!state) return
    const dx = event.clientX - state.x
    const dy = event.clientY - state.y
    if (Math.abs(dx) + Math.abs(dy) > 3) state.moved = true
    schedulePan({ scale: viewRef.current.scale, x: state.vx + dx, y: state.vy + dy })
  }

  const handlePointerUp = (event: React.PointerEvent<SVGSVGElement>): void => {
    const state = drag.current
    drag.current = null
    // Apply the final position immediately; the last pointer move may still be
    // waiting for its animation frame.
    flushPan()
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    if (state && !state.moved) props.onSelect(null)
  }

  const hasSelection = selectedId !== null && visible.ids.has(selectedId)
  const relatedNodes = useMemo(
    () =>
      hasSelection
        ? relatedNodeRelations(
            graph.edges.filter(
              (edge) => visible.ids.has(edge.from) && visible.ids.has(edge.to)
            ),
            selectedId
          )
        : new Map(),
    [graph, visible.ids, selectedId, hasSelection]
  )
  const searchActive = Boolean(
    searchMatchIds && [...searchMatchIds].some((id) => visible.ids.has(id))
  )
  return (
    <div
      className={`mt-graph${hasSelection ? ' has-selection' : ''}${searchActive ? ' has-search' : ''}`}
      ref={containerRef}
    >
      <svg
        className="mt-canvas"
        width={size.width}
        height={size.height}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <defs>
          <clipPath id={NODE_CLIP_ID}>
            <rect width={NODE_WIDTH} height={NODE_HEIGHT} rx={10} />
          </clipPath>
          <marker
            id="mt-arrow-data"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L8,4 L0,8 z" fill="var(--mt-edge-default)" />
          </marker>
          <marker
            id="mt-arrow-user"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L8,4 L0,8 z" fill="var(--mt-edge-incoming)" />
          </marker>
          {ARROW_SOURCES.flatMap((source) =>
            (Object.keys(ARROW_RELATION_COLORS) as Array<
              keyof typeof ARROW_RELATION_COLORS
            >).map((relation) => {
              const id = arrowMarkerId(source, relation)
              return (
                <marker
                  key={id}
                  id={id}
                  viewBox="0 0 8 8"
                  refX="7"
                  refY="4"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M0,0 L8,4 L0,8 z" fill={ARROW_RELATION_COLORS[relation]} />
                </marker>
              )
            })
          )}
          <pattern id="mt-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="rgba(148,163,184,0.14)" />
          </pattern>
          {/* Define each category icon once; hundreds of nodes reference these
              symbols instead of repeating the base64 data URI per node. */}
          {ALL_CATEGORIES.map((category) => {
            const icon = categoryIcon(category)
            if (!icon) return null
            return (
              <symbol key={category} id={`mt-cat-icon-${category}`} viewBox="0 0 78 78">
                <image href={icon} width={78} height={78} />
              </symbol>
            )
          })}
        </defs>
        <rect className="mt-grid-bg" width="100%" height="100%" fill="url(#mt-grid)" />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
          {visibleEdges.map((edge) => {
            const source = edgeSources.get(`${edge.from}>${edge.to}`)
            if (!source) return null
            return (
              <GraphEdgePath
                key={`${edge.from}>${edge.to}`}
                edge={edge}
                source={source.source}
                relation={edgeRelation(edge.from, edge.to, selectedId)}
              />
            )
          })}
          {visibleLayoutNodes.map(({ id, layoutNode }) => {
            const node = graph.nodes.get(id)
            const status = statuses.get(id)
            if (!node || !status) return null
            return (
              <QuestNode
                key={id}
                node={node}
                layout={layoutNode}
                status={status}
                selected={id === selectedId}
                tracked={trackedIds?.has(id) ?? false}
                searchMatch={searchMatchIds?.has(id) ?? false}
                target={targetId === id}
                searchQuery={searchQuery}

                relation={relatedNodes.get(id) ?? null}
                dimmed={
                  (dimCompleted ??
                    (filter.scope.kind === 'chain' || filter.scope.kind === 'tracking')) &&
                  displayStatus(status) === 'completed' &&
                  id !== selectedId
                }
                dense={dense}
                showTitle={showTitle}
                showId={showIds}
                showWarning={filter.showMissing}
                hasDifference={differenceIds?.has(id) ?? false}
                onSelect={props.onSelect}
                onFocus={centerOn}
              />
            )
          })}
        </g>
      </svg>

      {visible.ids.size === 0 ? (
        <div className="mt-empty">
          <strong>当前筛选下没有任务</strong>
          <span>在“筛选”中打开更多状态、周期或任务类型。</span>
        </div>
      ) : null}

      <ButtonGroup className="mt-zoom" variant="minimal" size="small" aria-label="缩放与布局">
        <Button
          icon="zoom-out"
          onClick={() => zoomBy(1 / 1.25)}
          title="缩小"
          aria-label="缩小"
        />
        <span className="mt-zoom-value">{Math.round(view.scale * 100)}%</span>
        <Button
          icon="zoom-in"
          onClick={() => zoomBy(1.25)}
          title="放大"
          aria-label="放大"
        />
        <Button icon="zoom-to-fit" onClick={fit} title="适应窗口" aria-label="适应窗口" />
        <Button
          icon="refresh"
          onClick={props.onRelayout}
          title="重新自动布局"
          aria-label="重新自动布局"
        />
      </ButtonGroup>
      <div className="mt-graph-hint" role="status" aria-live="polite">
        拖拽平移 · 滚轮缩放 · 单击详情 · 双击定位 · {notice || '当前未搜索'}
      </div>
    </div>
  )
})
