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
      searchPlaceholder?: string
    })
  | (ToolbarSharedProps & {
      mode: 'tracking'
    })

export function Toolbar(props: ToolbarProps): React.ReactElement {
  const { mode, filter, summary, categoryCounts } = props
  const [query, setQuery] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)

  const update = (patch: Partial<FilterState>): void => {
    props.onFilterChange({ ...filter, ...patch })
  }
  const search = (): void => {
    if (props.mode !== 'tracking') props.onSearch(query)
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
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                if (props.mode === 'list') props.onQueryChange(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') search()
              }}
              placeholder={props.searchPlaceholder || '任务编号 / Wiki 编号 / 名称'}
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
        </div>
      ) : null}

      {filterOpen ? (
        <FilterPanel
          filter={filter}
          statusSummary={summary}
          categoryCounts={categoryCounts}
          showDisplayOptions={mode !== 'list'}
          onUpdate={update}
          onReset={resetFilters}
        />
      ) : null}
    </header>
  )
}
