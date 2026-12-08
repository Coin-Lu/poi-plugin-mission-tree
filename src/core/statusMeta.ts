import type { Frequency, QuestStatus } from '../types.ts'

export interface StatusMeta {
  label: string
  color: string
  soft: string
  border: string
  badge: string
  icon: string
  description: string
}

export const STATUS_META: Record<QuestStatus, StatusMeta> = {
  completed: {
    label: '已完成',
    color: 'var(--mt-status-completed)',
    soft: 'var(--mt-status-completed-soft)',
    border: 'var(--mt-status-completed-border)',
    badge: 'var(--mt-status-completed-badge)',
    icon: '✓',
    description: '任务列表显示完成，或存在完成记录/可信推断',
  },
  unlocked: {
    label: '已解锁',
    color: 'var(--mt-status-unlocked)',
    soft: 'var(--mt-status-unlocked-soft)',
    border: 'var(--mt-status-unlocked-border)',
    badge: 'var(--mt-status-unlocked-badge)',
    icon: '○',
    description: '任务已出现但尚未接取',
  },
  active: {
    label: '进行中',
    color: 'var(--mt-status-active)',
    soft: 'var(--mt-status-active-soft)',
    border: 'var(--mt-status-active-border)',
    badge: 'var(--mt-status-active-badge)',
    icon: '▶',
    description: '当前已接取，正在游戏中进行',
  },
  locked: {
    label: '未解锁',
    color: 'var(--mt-status-locked)',
    soft: 'var(--mt-status-locked-soft)',
    border: 'var(--mt-status-locked-border)',
    badge: 'var(--mt-status-locked-badge)',
    icon: '·',
    description: '存在未完成的前置任务',
  },
  unknown: {
    label: '未知',
    color: 'var(--mt-status-unknown)',
    soft: 'var(--mt-status-unknown-soft)',
    border: 'var(--mt-status-unknown-border)',
    badge: 'var(--mt-status-unknown-badge)',
    icon: '?',
    description: '证据不足，不猜测状态',
  },
}

export const FREQUENCY_META: Record<Frequency, { label: string; short: string }> = {
  daily: { label: '日常', short: '日' },
  weekly: { label: '周常', short: '周' },
  monthly: { label: '月常', short: '月' },
  quarterly: { label: '季常', short: '季' },
  yearly: { label: '年常', short: '年' },
  single: { label: '单次', short: '单' },
  other: { label: '其他', short: '其' },
}
