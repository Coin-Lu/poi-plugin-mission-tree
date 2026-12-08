#!/usr/bin/env node
/**
 * Transpile every .ts/.tsx source file with POI-compatible Babel settings.
 * This catches syntax/JSX problems without launching POI. It does not write output.
 *
 * Requires the devDependencies from package.json:
 *   npm install
 *   npm run check:babel
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { transformFileSync } from '@babel/core'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const src = path.join(root, 'src')
const presetEnv = require.resolve('@babel/preset-env')
const presetTs = require.resolve('@babel/preset-typescript')
const presetReact = require.resolve('@babel/preset-react')
const pluginDynamic = require.resolve('@babel/plugin-transform-dynamic-import')

const files = []
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full)
  }
}
walk(src)
let failed = 0
for (const file of files) {
  try {
    const presets = [
      [presetEnv, { targets: { electron: '43' }, modules: 'commonjs' }],
      [presetTs, { onlyRemoveTypeImports: false }],
    ]
    if (file.endsWith('.tsx')) presets.push([presetReact, { runtime: 'classic' }])
    transformFileSync(file, {
      filename: file,
      babelrc: false,
      configFile: false,
      presets,
      plugins: [pluginDynamic],
    })
    console.log('ok', path.relative(root, file))
  } catch (error) {
    failed += 1
    console.error('FAIL', path.relative(root, file))
    console.error(error instanceof Error ? error.message : error)
  }
}
console.log(`\n${files.length - failed}/${files.length} files transformed`)
process.exit(failed ? 1 : 0)
