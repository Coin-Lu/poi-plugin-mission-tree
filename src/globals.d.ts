declare module '*.css'

// POI provides react-redux at runtime; only the hook used by this plugin is needed.
declare module 'react-redux' {
  export function useSelector<T>(selector: (state: any) => T): T
}
