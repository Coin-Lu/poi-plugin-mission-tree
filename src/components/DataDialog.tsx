import React, { useRef, useState } from 'react'
import { Alert, Button, Checkbox, Dialog, DialogBody } from '@blueprintjs/core'
import type { InferenceSettings, ObservedLog, QuestDataset, TsunKitImport } from '../types.ts'
import { parseTsunKitJson, TSUNKIT_JSON_URL, TSUNKIT_MAX_FILE_BYTES } from '../core/tsunkit.ts'
import {
  AGGRESSIVE_INFERENCE_LEVEL,
  resolveAssumeAbsentCompleted,
  usesAutomaticInference,
} from '../core/settings.ts'

interface DataDialogProps {
  dataset: QuestDataset
  settings: InferenceSettings
  admiralLevel: number | null
  onChangeSettings: (next: InferenceSettings) => void
  observed: ObservedLog
  tsunkit: TsunKitImport | null
  tsunkitMatched: number
  onImportTsunKit: (data: TsunKitImport) => boolean
  onClearTsunKit: () => void
  onClose: () => void
  onClearObserved: () => void
}

function formatDate(value?: string): string {
  if (!value) return '未知'
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return value
  return new Date(time).toLocaleString()
}

const DATA_SOURCE_ROLES: Record<string, string> = {
  'kcwikizh/kcQuests': '任务基础数据',
  'antest1/kcanotify-gamedata': '任务兜底数据、装备与道具主数据、名称翻译',
}

interface DataSourceRepo {
  label: string
  href: string
  role?: string
}

function sourceRepo(url: string): DataSourceRepo | null {
  try {
    const parsed = new URL(url)
    if (parsed.hostname === 'raw.githubusercontent.com') {
      const [owner, repo] = parsed.pathname.split('/').filter(Boolean)
      if (owner && repo) {
        const label = `${owner}/${repo}`
        return {
          label,
          href: `https://github.com/${label}`,
          role: DATA_SOURCE_ROLES[label],
        }
      }
    }
    return { label: parsed.hostname, href: url }
  } catch {
    return null
  }
}

function sourceRepos(dataSources?: Record<string, string>): DataSourceRepo[] {
  const repos = new Map<string, DataSourceRepo>()
  for (const url of Object.values(dataSources || {})) {
    const repo = sourceRepo(url)
    if (repo && !repos.has(repo.href)) repos.set(repo.href, repo)
  }
  return [...repos.values()]
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall back to a temporary textarea when the Clipboard API is unavailable.
  }
  try {
    if (typeof document === 'undefined') return false
    const element = document.createElement('textarea')
    element.value = text
    element.style.position = 'fixed'
    element.style.opacity = '0'
    document.body.appendChild(element)
    element.select()
    const copied = document.execCommand('copy')
    element.remove()
    return copied
  } catch {
    return false
  }
}

export function DataDialog(props: DataDialogProps): React.ReactElement {
  const { dataset, observed, tsunkit } = props
  const meta = dataset.meta
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  // Destructive actions ask for confirmation through Blueprint so the dialog
  // stays inside the plugin theme instead of using window.confirm.
  const [pendingClear, setPendingClear] = useState<'observed' | 'tsunkit' | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')

  const importFile = async (file: File | undefined): Promise<void> => {
    if (!file) return
    setImportError(null)
    if (file.size > TSUNKIT_MAX_FILE_BYTES) {
      setImportError('文件超过 2 MB，请选择 TsunKit API 返回的 JSON 数据。')
      return
    }
    setImporting(true)
    try {
      const data = parseTsunKitJson(await file.text(), file.name)
      if (!props.onImportTsunKit(data)) {
        setImportError('导入数据已解析，但保存到本机失败；请检查浏览器存储空间。')
      }
    } catch (error) {
      setImportError(error instanceof Error ? error.message : '导入失败。')
    } finally {
      setImporting(false)
    }
  }

  return (
    <Dialog
      isOpen
      className="mt-modal"
      title="数据来源"
      onClose={props.onClose}
      canOutsideClickClose
      canEscapeKeyClose
    >
      <DialogBody className="mt-modal-body">
        <div className="mt-modal-intro">
          原始任务数据只读；完成观察记录只保存在本机，用于辅助状态判定。
        </div>

        <div className="mt-modal-grid">
          <section>
            <h3>静态数据</h3>
            <dl className="mt-kv">
              <dt>基础关系</dt>
              <dd>{dataset.quests.reduce((sum, quest) => sum + quest.prerequisites.length, 0)}</dd>
              <dt>Kcwiki 指纹</dt>
              <dd>{meta.dataVersions?.kcwiki || '未知'}</dd>
              <dt>Kcanotify 数据版本</dt>
              <dd>{meta.dataVersions?.kcanotify || '未知'}</dd>
              <dt>生成时间</dt>
              <dd>{formatDate(meta.generatedAt)}</dd>
            </dl>
            {meta.warnings?.length ? (
              <details className="mt-memo" open>
                <summary>数据校验提示（{meta.warnings.length}）</summary>
                <ul className="mt-warning-list">
                  {meta.warnings.slice(0, 30).map((warning, index) => (
                    <li key={index}>{warning.message}</li>
                  ))}
                </ul>
              </details>
            ) : null}
            {meta.unresolved?.length ? (
              <div className="mt-warning">
                未解析前置：
                {meta.unresolved.map((item) => `${item.questId}（${item.codes.join('、')}）`).join('；')}
              </div>
            ) : null}
          </section>

          <section>
            <h3>完成观察记录</h3>
            <p className="mt-muted mt-small">
              当前保存 <strong>{Object.keys(observed).length}</strong> 条记录。记录来自任务列表状态或任务从完整列表消失，
              按周期过期；它只影响本机显示，不会修改游戏或 POI 数据。
            </p>
            <div className="mt-button-row">
              <Button
                size="small"
                onClick={() => setPendingClear('observed')}
              >
                清除完成记录
              </Button>
            </div>
          </section>

          <section>
            <Checkbox
              checked={resolveAssumeAbsentCompleted(props.settings, props.admiralLevel)}
              onChange={(event) =>
                props.onChangeSettings({
                  ...props.settings,
                  assumeAbsentCompleted: event.currentTarget.checked,
                })
              }
              label="启用激进推断"
            />
            <p className="mt-muted mt-small">
              {props.admiralLevel === null
                ? '尚未收到提督等级，自动状态下按关闭处理。'
                : `提督等级 Lv${props.admiralLevel}${
                    props.admiralLevel >= AGGRESSIVE_INFERENCE_LEVEL
                      ? ` ≥ ${AGGRESSIVE_INFERENCE_LEVEL}，自动开启`
                      : ` < ${AGGRESSIVE_INFERENCE_LEVEL}，自动关闭`
                  }。`}
              {usesAutomaticInference(props.settings)
                ? '当前跟随等级自动判定。'
                : '当前为手动设置。'}
            </p>
            {usesAutomaticInference(props.settings) ? null : (
              <div className="mt-button-row">
                <Button
                  size="small"
                  onClick={() =>
                    props.onChangeSettings({ ...props.settings, assumeAbsentCompleted: null })
                  }
                >
                  恢复按等级自动判定
                </Button>
              </div>
            )}
          </section>

          <section className="mt-modal-section-wide">
            <h3>TsunKit 详细奖励（可选）</h3>
            <p className="mt-muted mt-small">
              导入 TsunKit 导出的任务 JSON 后，可在任务详情和卡片展开区查看资源、道具、装备与任选奖励，
              并可使用按奖励筛选任务。数据只保存在本机，不会上传，也不修改任务前置关系。图标会从 tsunkit.net
              公开资源接口加载。
            </p>
            {tsunkit ? (
              <div className="mt-info">
                已导入 <strong>{tsunkit.total}</strong> 个任务，匹配当前数据{' '}
                <strong>{props.tsunkitMatched}</strong> 个；TsunKit 数据日期{' '}
                {formatDate(tsunkit.modified || undefined)}，导入于{' '}
                {tsunkit.importedAt ? new Date(tsunkit.importedAt).toLocaleString() : '未知'}。
                <div className="mt-muted mt-small">文件：{tsunkit.fileName}</div>
              </div>
            ) : (
              <div className="mt-muted mt-small">尚未导入 TsunKit 数据，当前只显示静态奖励文本。</div>
            )}
            {importError ? <div className="mt-warning">{importError}</div> : null}
            <div className="mt-button-row">
              <Button
                size="small"
                disabled={importing}
                onClick={() => fileRef.current?.click()}
              >
                {importing ? '导入中…' : tsunkit ? '重新导入 JSON' : '导入 JSON'}
              </Button>
              {tsunkit ? (
                <Button
                  size="small"
                  onClick={() => setPendingClear('tsunkit')}
                >
                  清除导入数据
                </Button>
              ) : null}
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  void importFile(file)
                }}
              />
            </div>
            <div className="mt-copy-row">
              <span className="mt-copy-label">JSON 地址</span>
              <pre className="mt-copy-url">
                <code>{TSUNKIT_JSON_URL}</code>
              </pre>
              <Button
                size="small"
                onClick={() => {
                  void copyText(TSUNKIT_JSON_URL).then((ok) => {
                    setCopyState(ok ? 'copied' : 'failed')
                  })
                }}
              >
                {copyState === 'copied'
                  ? '已复制'
                  : copyState === 'failed'
                    ? '复制失败'
                    : '复制 URL'}
              </Button>
            </div>
            <p className="mt-muted mt-small mt-copy-hint">
              复制到浏览器打开并保存后导入即可。
            </p>
          </section>

          <section className="mt-modal-section-wide">
            <h3>数据来源</h3>
            <p className="mt-muted mt-small">
              构建静态数据时使用的数据仓库如下；点击可打开仓库页面。
            </p>
            <ul className="mt-source-list">
              {sourceRepos(meta.dataSources).map((repo) => (
                <li key={repo.href}>
                  <span className="mt-source-label">{repo.label}</span>
                  <span className="mt-source-value">
                    <a
                      className="mt-source-url"
                      href={repo.href}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {repo.href}
                    </a>
                    {repo.role ? `：${repo.role}` : ''}
                  </span>
                </li>
              ))}
              <li>
                <span className="mt-source-label">TsunKit（可选详细奖励）</span>
                <span className="mt-source-value">
                  <a
                    className="mt-source-url"
                    href="https://tsunkit.net"
                    target="_blank"
                    rel="noreferrer"
                  >
                    tsunkit.net
                  </a>
                  {tsunkit ? '；已导入任务详细奖励数据' : '；未导入'}
                </span>
              </li>
              <li>
                <span className="mt-source-label">游戏运行状态</span>
                <span className="mt-source-value">
                  POI 提供的游戏 questlist 响应，仅在本机用于状态判断与观察记录
                </span>
              </li>
            </ul>
          </section>
        </div>
      </DialogBody>

      {pendingClear ? (
        <Alert
          isOpen
          intent="danger"
          icon={pendingClear === 'observed' ? 'history' : 'trash'}
          confirmButtonText={pendingClear === 'observed' ? '清除记录' : '清除导入数据'}
          cancelButtonText="取消"
          canEscapeKeyCancel
          canOutsideClickCancel
          onCancel={() => setPendingClear(null)}
          onConfirm={() => {
            if (pendingClear === 'observed') {
              props.onClearObserved()
            } else {
              props.onClearTsunKit()
              setImportError(null)
            }
            setPendingClear(null)
          }}
        >
          <p>
            {pendingClear === 'observed'
              ? '清除完成观察记录？之后只能依据任务列表直接状态判断。'
              : '清除已导入的 TsunKit 奖励数据？'}
          </p>
        </Alert>
      ) : null}
    </Dialog>
  )
}
