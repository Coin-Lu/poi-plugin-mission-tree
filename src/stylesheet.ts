import { pathToFileURL } from 'node:url'

const STYLESHEET_PATH = './styles.css'

function resolveStylesheetHref(): string {
  try {
    return pathToFileURL(require.resolve(STYLESHEET_PATH)).href
  } catch (error) {
    // The entry still imports styles.css; regular tabs are unaffected. This only covers standalone windows.
    console.error('[mission-tree] 无法定位 styles.css', error)
    return ''
  }
}

/**
 * POI's `.css` require hook only inserts a <link> into the main window's
 * document.head. Standalone windows (`poi.plugin.windowmode.<id> = true`)
 * have their own document, so portal-rendered components do not receive the
 * main window stylesheet automatically.
 *
 * Rendering the <link> as a React element makes it follow the portal into the
 * standalone document. Regular tabs get one extra link to the same file, which
 * is harmless. This mirrors poi-plugin-battle-detail in the POI ecosystem.
 */
export const PLUGIN_STYLESHEET_HREF = resolveStylesheetHref()
