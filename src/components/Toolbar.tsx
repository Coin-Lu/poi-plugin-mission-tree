import React, { useState } from 'react'
import { Button, ButtonGroup, InputGroup, Tab, Tabs } from '@blueprintjs/core'
import type { FilterState, QuestCategory, QuestStatus } from '../types.ts'
import { PLUGIN_TITLE } from '../constants.ts'
import { BRAND_LOGO } from '../core/brandLogo.ts'
import { DEFAULT_FILTER, cloneListFilter } from '../core/filter.ts'
import { FilterPanel } from './FilterPanel.tsx'

interface ToolbarSharedProps {
  filter: FilterState
  summary: Record<QuestStatus, number>
  categoryCounts: Record<QuestCategory, number>
  trackingCount: number
  onFilterChange: (next: FilterState) => void
  onOpenList: () => void
  onOpenTracking: () => void
  onOpenGraph: () => void
  onOpenData: () => void
}

export type ToolbarProps =
  | (ToolbarSharedProps & {
      mode: 'list'
      onSearch: (query: string) => void
      onQueryChange: (query: string) => void
      searchPlaceholder?: string
    })
  | (ToolbarSharedProps & {
      mode: 'graph'
      onSearch: (query: string) => void
      onToggleChain: (direction: 'pre' | 'post') => void
      onClearSearch: () => void
      searchMatchCount?: number
      searchMatchIndex?: number
      onStepMatch?: (delta: number) => void
      searchPlaceholder?: string
    })
  | (ToolbarSharedProps & {
      mode: 'tracking'
    })

export function Toolbar(props: ToolbarProps): React.ReactElement {
  const { mode, filter, summary, categoryCounts } = props
  // The list filters as the user types, so it is driven by the shared filter
  // state instead of a copy that could drift from it. The graph only searches
  // on Enter, so it keeps the typed draft locally.
  const [query, setQuery] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)
  const shownQuery = mode === 'list' ? filter.search : query
  const hasQuery = shownQuery.trim().length > 0

  const changeQuery = (value: string): void => {
    if (props.mode === 'list') props.onQueryChange(value)
    else setQuery(value)
  }
  const clearQuery = (): void => {
    if (props.mode === 'list') {
      props.onQueryChange('')
    } else if (props.mode === 'graph') {
      setQuery('')
      props.onClearSearch()
    }
  }

  const update = (patch: Partial<FilterState>): void => {
    props.onFilterChange({ ...filter, ...patch })
  }
  const search = (): void => {
    if (props.mode !== 'tracking') props.onSearch(shownQuery)
  }

  const resetFilters = (): void => {
    // Keep the current scope/target: "reset filters" should not throw away the
    // chain the user is currently inspecting. The list resets to its default
    // in-progress-only view; the graph resets to all statuses.
    const defaults = mode === 'list' ? cloneListFilter() : DEFAULT_FILTER
    update({
      statuses: { ...defaults.statuses },
      frequencies: { ...defaults.frequencies },
      categories: { ...defaults.categories },
      reward: null,
      showEdges: defaults.showEdges,
      showIds: defaults.showIds,
      showMissing: defaults.showMissing,
    })
  }

  const allScope = filter.scope.kind === 'all'
  const chainPre = filter.scope.kind === 'chain' && filter.scope.pre
  const chainPost = filter.scope.kind === 'chain' && filter.scope.post

  return (
    <header className="mt-toolbar">
      <div className="mt-toolbar-row mt-toolbar-main">
        <div className="mt-brand" title={PLUGIN_TITLE} aria-label={PLUGIN_TITLE}>
          <img className="mt-brand-logo" src={BRAND_LOGO} alt="" width={30} height={30} />
        </div>

        {props.mode !== 'tracking' ? (
          <div className="mt-search">
            <InputGroup
              className="mt-search-input"
              value={shownQuery}
              onChange={(event) => changeQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') search()
              }}
              rightElement={
                hasQuery ? (
                  <Button
                    className="mt-search-clear"
                    variant="minimal"
                    size="small"
                    icon="cross"
                    aria-label="清空搜索"
                    title="清空搜索"
                    onClick={clearQuery}
                  />
                ) : undefined
              }
              placeholder={props.searchPlaceholder || '任务编号 / Wiki 编号 / 名称 / 奖励'}
              aria-label="搜索任务"
            />
            <Button intent="primary" onClick={search} text="搜索" />
          </div>
        ) : null}

        {mode === 'tracking' ? <span className="mt-spacer" /> : null}
        <Tabs
          className="mt-view-tabs"
          selectedTabId={mode}
          onChange={(id) => {
            if (typeof id !== 'string' || id === mode) return
            if (id === 'list') props.onOpenList()
            else if (id === 'tracking') props.onOpenTracking()
            else if (id === 'graph') props.onOpenGraph()
          }}
          large
          renderActiveTabPanelOnly
          aria-label="视图切换"
        >
          <Tab id="list" title="任务列表" />
          <Tab
            id="tracking"
            title={props.trackingCount ? `追踪 ${props.trackingCount}` : '追踪'}
          />
          <Tab id="graph" title="任务树" />
        </Tabs>
        <Button
          active={filterOpen}
          variant="outlined"
          size="small"
          rightIcon={filterOpen ? 'chevron-up' : 'chevron-down'}
          onClick={() => setFilterOpen((open) => !open)}
          aria-expanded={filterOpen}
          aria-controls="mt-filter-panel"
          title={filterOpen ? '收起筛选条件' : '展开筛选条件'}
          text="筛选"
        />
      </div>

      {props.mode === 'graph' ? (
        <div className="mt-toolbar-row mt-toolbar-scope">
          <div className="mt-mode-switch">
            <Button
              active={allScope}
              variant="outlined"
              size="small"
              aria-pressed={allScope}
              onClick={() => update({ scope: { kind: 'all' } })}
              text="全图"
            />
            <ButtonGroup variant="outlined" size="small" aria-label="任务链范围">
              <Button
                active={chainPre}
                aria-pressed={chainPre}
                title="显示目标及其全部上游前置"
                onClick={() => props.onToggleChain('pre')}
                text="前置"
              />
              <Button
                active={chainPost}
                aria-pressed={chainPost}
                title="显示目标及其全部下游后置"
                onClick={() => props.onToggleChain('post')}
                text="后置"
              />
            </ButtonGroup>
          </div>
          {props.searchMatchCount && props.searchMatchCount > 1 ? (
            <div className="mt-search-nav" role="group" aria-label="搜索结果切换">
              <Button
                variant="minimal"
                size="small"
                icon="chevron-left"
                aria-label="上一个匹配结果"
                title="上一个匹配结果"
                onClick={() => props.onStepMatch?.(-1)}
              />
              <span className="mt-search-nav-count" aria-live="polite">
                {(props.searchMatchIndex ?? 0) + 1} / {props.searchMatchCount}
              </span>
              <Button
                variant="minimal"
                size="small"
                icon="chevron-right"
                aria-label="下一个匹配结果"
                title="下一个匹配结果"
                onClick={() => props.onStepMatch?.(1)}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {filterOpen ? (
        <FilterPanel
          filter={filter}
          statusSummary={summary}
          categoryCounts={categoryCounts}
          showDisplayOptions={mode !== 'list'}
          onOpenData={props.onOpenData}
          onUpdate={update}
          onReset={resetFilters}
        />
      ) : null}
    </header>
  )
}
