/**
 * Minimal declaration for the Babel API used by tests/lazy-popover.test.ts.
 * `@babel/core` ships no types and the repo only needs `transformSync` here.
 */
declare module '@babel/core' {
  export interface TransformOptions {
    filename?: string
    sourceType?: 'module' | 'script' | 'unambiguous'
    presets?: unknown[]
  }
  export function transformSync(
    code: string,
    options?: TransformOptions
  ): { code?: string | null } | null
}
