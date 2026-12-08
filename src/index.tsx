import { App } from './App'
import reducer, { QUEST_START_ACTION, QUEST_STOP_ACTION } from './reducer'

// Standalone plugin windows are transparent on macOS. Mark the document so
// styles.css can paint an opaque background behind the whole rendering surface.
if (
  typeof window !== 'undefined' &&
  (window.name.startsWith('plugin') || window.location.pathname.endsWith('index-plugin.html')) &&
  document.body
) {
  document.documentElement.classList.add('mt-standalone-window')
  document.body.classList.add('mt-standalone-window')
}

export { reducer }
export const reactClass = App
export const windowMode = true

interface GameResponseDetail {
  path?: string
  body?: { api_result?: number | string; api_quest_id?: number | string }
  postBody?: { api_quest_id?: number | string }
  time?: number
}

function handleGameResponse(event: Event): void {
  const detail = (event as CustomEvent<GameResponseDetail>).detail
  if (!detail?.path) return
  const type =
    detail.path === '/kcsapi/api_req_quest/start'
      ? QUEST_START_ACTION
      : detail.path === '/kcsapi/api_req_quest/stop'
        ? QUEST_STOP_ACTION
        : null
  if (!type) return
  if (detail.body?.api_result != null && Number(detail.body.api_result) !== 1) return
  const id = String(detail.postBody?.api_quest_id ?? detail.body?.api_quest_id ?? '').trim()
  if (!id) return
  const store = (window as unknown as { getStore?: () => { dispatch: (action: unknown) => void } })
    .getStore?.()
  store?.dispatch({
    type,
    postBody: { api_quest_id: id },
    at: Number(detail.time) || undefined,
  })
}

let loaded = false

export function pluginDidLoad(): void {
  loaded = true
  // POI does not expose a Redux action for quest start/stop, but accepting or
  // abandoning a quest should update the list immediately. Mirror those raw
  // game responses into the plugin reducer.
  window.removeEventListener('game.response', handleGameResponse)
  window.addEventListener('game.response', handleGameResponse)
  console.info('[mission-tree] plugin loaded')
}

export function pluginWillUnload(): void {
  loaded = false
  window.removeEventListener('game.response', handleGameResponse)
  console.info('[mission-tree] plugin unloaded')
}

export function isLoaded(): boolean {
  return loaded
}

const plugin = {
  reactClass: App,
  reducer,
  pluginDidLoad,
  pluginWillUnload,
  windowMode,
}

export default plugin
