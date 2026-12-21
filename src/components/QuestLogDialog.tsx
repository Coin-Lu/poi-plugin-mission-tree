import React, { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Button,
  ButtonGroup,
  Dialog,
  DialogBody,
  HTMLSelect,
  HTMLTable,
  InputGroup,
  NonIdealState,
} from '@blueprintjs/core'
import type { QuestLogEvent, QuestLogEventKind, QuestLogEventSource, QuestNodeData } from '../types.ts'
import { describeQuestLog, filterQuestLog } from '../core/questLog.ts'
import { ToggleGroup } from './ToggleGroup.tsx'

interface QuestLogDialogProps {
  events: QuestLogEvent[]
  nodes: ReadonlyMap<string, QuestNodeData>
  questId?: string
  onClearLog?: () => void
  onClose: () => void
}

const KIND_META: Record<QuestLogEventKind, { label: string; className: string }> = {
  appeared: { label: '出现', className: 'is-appeared' },
  completed: { label: '完成', className: 'is-completed' },
  disappeared: { label: '消失', className: 'is-disappeared' },
}

const SOURCE_LABELS: Record<QuestLogEventSource, string> = {
  questlist: '任务列表',
  claimed: '领取奖励',
  manual: '手动标记',
  'list-absent': '列表消失',
  inferred: '图推断',
}

const PAGE_SIZES = [10, 20, 50] as const
const PAGINATION_PADDING = 2

type KindFilter = QuestLogEventKind | 'all'

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function formatTime(at: number): string {
  const date = new Date(at)
  return `${date.getFullYear()}/${pad2(date.getMonth() + 1)}/${pad2(date.getDate())} ${pad2(
    date.getHours()
  )}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function visiblePages(current: number, max: number): Array<number | 'ellipsis'> {
  if (max <= 0) return []
  const start = Math.max(1, current - PAGINATION_PADDING)
  const end = Math.min(max, current + PAGINATION_PADDING)
  const pages: Array<number | 'ellipsis'> = []
  if (start > 1) {
    pages.push(1)
    if (start > 2) pages.push('ellipsis')
  }
  for (let page = start; page <= end; page += 1) pages.push(page)
  if (end < max) {
    if (end < max - 1) pages.push('ellipsis')
    pages.push(max)
  }
  return pages
}

function EventRow(props: {
  event: QuestLogEvent
  nodes: ReadonlyMap<string, QuestNodeData>
  showQuest: boolean
}): React.ReactElement {
  const { event } = props
  const node = props.nodes.get(event.questId)
  const kind = KIND_META[event.kind]
  const questLabel = node
    ? `#${event.questId} / ${node.wikiId} · ${node.title}`
    : event.title
      ? `#${event.questId} · ${event.title}`
      : `#${event.questId}`
  return (
    <tr>
      <td className="mt-log-time">{formatTime(event.at)}</td>
      <td className="mt-log-kind-cell">
        <span className={`mt-log-kind ${kind.className}`}>{kind.label}</span>
      </td>
      {props.showQuest ? (
        <td className="mt-log-quest mt-log-task-col" title={questLabel}>
          <strong>#{event.questId}</strong>
          {node ? ` / ${node.wikiId} · ${node.title}` : event.title ? ` · ${event.title}` : ''}
        </td>
      ) : null}
      <td className="mt-log-source">{SOURCE_LABELS[event.source]}</td>
    </tr>
  )
}

export function QuestLogDialog(props: QuestLogDialogProps): React.ReactElement {
  const { events, nodes, questId } = props
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<KindFilter>('all')
  const [pageSize, setPageSize] = useState<number>(10)
  const [page, setPage] = useState(1)
  const [pendingClear, setPendingClear] = useState(false)

  const scopedEvents = useMemo(
    () => filterQuestLog(events, nodes, questId ? { questId } : {}),
    [events, nodes, questId]
  )
  const visibleEvents = useMemo(
    () =>
      filterQuestLog(scopedEvents, nodes, {
        kind,
        search: questId ? '' : query,
      }),
    [scopedEvents, nodes, kind, query, questId]
  )
  const stats = useMemo(() => describeQuestLog(events), [events])
  const targetNode = questId ? nodes.get(questId) : undefined
  const targetTitle =
    targetNode?.title || (questId ? scopedEvents.find((event) => event.title)?.title : undefined)
  const pageCount = Math.max(1, Math.ceil(visibleEvents.length / pageSize))
  const safePage = Math.min(Math.max(1, page), pageCount)
  const pageEvents = useMemo(
    () => visibleEvents.slice((safePage - 1) * pageSize, safePage * pageSize),
    [visibleEvents, safePage, pageSize]
  )

  useEffect(() => {
    setPage(1)
  }, [query, kind, questId])
  useEffect(() => {
    if (page !== safePage) setPage(safePage)
  }, [page, safePage])

  const title = questId ? '任务日志' : '日志查询'
  const hasFilter = visibleEvents.length !== scopedEvents.length

  return (
    <Dialog
      isOpen
      className="mt-modal mt-log-dialog"
      title={title}
      onClose={props.onClose}
      canOutsideClickClose
      canEscapeKeyClose
    >
      <DialogBody className="mt-modal-body">
        <div className="mt-log-content">
          {questId ? (
            <div className="mt-log-target">
              <strong>
                #{questId}
                {targetNode ? ` / ${targetNode.wikiId}` : ''}
              </strong>
              {targetTitle ? <span>{targetTitle}</span> : null}
            </div>
          ) : (
            <div className="mt-modal-intro mt-log-intro">
              记录任务的出现、完成与消失时间，只保存在本机；清空日志不影响任务状态推断。
            </div>
          )}

          <div className="mt-log-toolbar">
            {!questId ? (
              <InputGroup
                className="mt-log-search"
                leftIcon="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索任务编号 / Wiki 编号 / 名称"
                aria-label="搜索任务日志"
                rightElement={
                  query ? (
                    <Button
                      variant="minimal"
                      size="small"
                      icon="cross"
                      aria-label="清空日志搜索"
                      title="清空日志搜索"
                      onClick={() => setQuery('')}
                    />
                  ) : undefined
                }
              />
            ) : null}
            <ToggleGroup
              ariaLabel="事件类型"
              options={(
                [
                  ['all', '全部'],
                  ['appeared', '出现'],
                  ['completed', '完成'],
                  ['disappeared', '消失'],
                ] as const
              ).map(([value, label]) => ({
                id: value,
                label,
                active: kind === value,
                onClick: () => setKind(value),
              }))}
            />
          </div>

          <div className="mt-log-table-controls">
            <div className="mt-log-summary">
              {questId
                ? hasFilter
                  ? `共 ${scopedEvents.length} 条日志，当前显示 ${visibleEvents.length} 条`
                  : `共 ${scopedEvents.length} 条与任务有关的日志`
                : hasFilter
                  ? `显示 ${visibleEvents.length} / 共 ${events.length} 条日志`
                  : `共 ${events.length} 条日志`}
            </div>
            <HTMLSelect
              minimal
              value={pageSize}
              aria-label="每页显示条数"
              onChange={(event) => {
                setPageSize(Number(event.currentTarget.value) || 10)
                setPage(1)
              }}
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  每页 {size} 条
                </option>
              ))}
            </HTMLSelect>
          </div>

          {props.onClearLog ? (
            <section className="mt-log-stats" aria-label="日志统计">
              <dl className="mt-log-stats-grid">
                <div>
                  <dt>出现 / 完成 / 消失</dt>
                  <dd>
                    {stats.appeared} / {stats.completed} / {stats.disappeared}
                  </dd>
                </div>
                <div>
                  <dt>占用空间</dt>
                  <dd>{formatBytes(stats.bytes)}</dd>
                </div>
                <div>
                  <dt>最早日志</dt>
                  <dd>{stats.oldestAt === null ? '—' : formatTime(stats.oldestAt)}</dd>
                </div>
                <div>
                  <dt>最新日志</dt>
                  <dd>{stats.newestAt === null ? '—' : formatTime(stats.newestAt)}</dd>
                </div>
              </dl>
            </section>
          ) : null}

          {visibleEvents.length ? (
            <>
              <div className="mt-log-list">
                <HTMLTable
                  striped
                  bordered
                  compact
                  className={`mt-log-table${questId ? ' is-single-quest' : ''}`}
                >
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th className="mt-log-kind-col">类型</th>
                      {!questId ? <th className="mt-log-task-col" aria-label="任务" /> : null}
                      <th className="mt-log-source-col">来源</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageEvents.map((event) => (
                      <EventRow
                        key={event.id}
                        event={event}
                        nodes={nodes}
                        showQuest={!questId}
                      />
                    ))}
                  </tbody>
                </HTMLTable>
              </div>
              {pageCount > 1 ? (
                <div className="mt-log-pagination">
                  <ButtonGroup>
                    <Button
                      size="small"
                      icon="chevron-left"
                      disabled={safePage <= 1}
                      aria-label="上一页"
                      title="上一页"
                      onClick={() => setPage(Math.max(1, safePage - 1))}
                    />
                    {visiblePages(safePage, pageCount).map((entry, index) =>
                      entry === 'ellipsis' ? (
                        <Button
                          key={`ellipsis-${index}`}
                          size="small"
                          disabled
                          icon="more"
                          aria-label="更多页"
                        />
                      ) : (
                        <Button
                          key={entry}
                          size="small"
                          active={entry === safePage}
                          intent={entry === safePage ? 'primary' : 'none'}
                          onClick={() => setPage(entry)}
                        >
                          {entry}
                        </Button>
                      )
                    )}
                    <Button
                      size="small"
                      icon="chevron-right"
                      disabled={safePage >= pageCount}
                      aria-label="下一页"
                      title="下一页"
                      onClick={() => setPage(Math.min(pageCount, safePage + 1))}
                    />
                  </ButtonGroup>
                </div>
              ) : null}
            </>
          ) : (
            <div className="mt-log-empty">
              <NonIdealState
                icon="history"
                title={scopedEvents.length ? '没有匹配的日志' : '暂无日志记录'}
                description={
                  scopedEvents.length
                    ? '请调整搜索词或事件类型筛选。'
                    : questId
                      ? '该任务暂无日志记录。'
                      : '打开游戏任务面板后会自动记录任务的出现、完成与消失。'
                }
              />
            </div>
          )}

          <div className="mt-log-footer">
            {props.onClearLog ? (
              <div className="mt-button-row">
                <Button
                  size="small"
                  intent="danger"
                  icon="trash"
                  text="清空日志"
                  onClick={() => setPendingClear(true)}
                />
              </div>
            ) : null}
            <Button size="small" onClick={props.onClose} text="关闭" />
          </div>
        </div>
      </DialogBody>

      {pendingClear ? (
        <Alert
          isOpen
          intent="danger"
          icon="trash"
          confirmButtonText="清空日志"
          cancelButtonText="取消"
          canEscapeKeyCancel
          canOutsideClickCancel
          onCancel={() => setPendingClear(false)}
          onConfirm={() => {
            props.onClearLog?.()
            setPendingClear(false)
          }}
        >
          <p>清空全部任务日志？该操作不会影响任务状态和完成观察记录。</p>
        </Alert>
      ) : null}
    </Dialog>
  )
}
