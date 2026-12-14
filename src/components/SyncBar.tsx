import React from 'react'
import type { PendingListProgress } from '../core/pluginState.ts'

export interface SyncBarProps {
  /** Set when the shown snapshot comes from the local cache instead of a live response. */
  cachedAt: number | null
  snapshotAt: number | null
  tabId: number | null
  pendingList: PendingListProgress | null
  acceptedCount: number
  capacity: number
  cycleCount: number
  hasSnapshot: boolean
  searchFeedback: string
}

function timeLabel(at: number | null): string {
  if (!at) return '尚未收到'
  return new Date(at).toLocaleTimeString()
}

/**
 * One-line summary of what the plugin currently knows: whether the list is
 * live or cached, how complete it is, and what the search found.
 */
export function SyncBar(props: SyncBarProps): React.ReactElement {
  const { cachedAt, snapshotAt, tabId, pendingList, acceptedCount, capacity } = props
  return (
    <div className="mt-syncbar">
      <span
        className={cachedAt ? 'mt-sync-cached' : props.hasSnapshot ? 'mt-sync-ok' : 'mt-sync-wait'}
        title={cachedAt ? '当前显示来自本地缓存；收到新的任务列表后会自动更新' : undefined}
      >
        {cachedAt ? '使用本地缓存' : props.hasSnapshot ? '任务列表已同步' : '等待任务列表'}
      </span>
      <span>
        最后响应：{timeLabel(snapshotAt)}
        {tabId !== null && tabId !== undefined ? ` · 页签 ${tabId}` : ''}
      </span>
      {pendingList ? (
        <span
          className="mt-sync-cached"
          title="响应没有覆盖“全部”页签的全部任务，收到完整列表前不更新状态"
        >
          列表不完整（{pendingList.received}/{pendingList.total}），暂不更新状态
        </span>
      ) : null}
      {cachedAt ? <span>缓存于 {timeLabel(cachedAt)}</span> : null}
      <span title="已接受任务数 / 当前可接受任务上限">
        已接受 {acceptedCount} / 可接受上限 {capacity}
      </span>
      <span className="mt-spacer" />
      {props.cycleCount ? (
        <span className="mt-sync-danger">
          检测到 {props.cycleCount} 个循环依赖，布局已临时断开
        </span>
      ) : null}
      {props.hasSnapshot ? null : (
        <span className="mt-sync-hint">
          打开游戏任务面板后，本插件将自动接受来自“全部”页签的响应。
        </span>
      )}
      <span className="mt-sync-search" role="status" aria-live="polite">
        {props.searchFeedback}
      </span>
    </div>
  )
}
