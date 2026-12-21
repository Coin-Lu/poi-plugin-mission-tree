#!/usr/bin/env node
/**
 * Validate release metadata and extract the release notes for the current
 * package version from CHANGELOG.md.
 *
 * Usage:
 *   node scripts/release-notes.mjs [output-path]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(__dirname, '..')

function fail(message) {
  console.error(`Release check failed: ${message}`)
  process.exit(1)
}

const packagePath = path.join(projectRoot, 'package.json')
const constantsPath = path.join(projectRoot, 'src', 'constants.ts')
const changelogPath = path.join(projectRoot, 'CHANGELOG.md')

const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'))
const version = String(pkg.version || '').trim()
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  fail(`invalid package.json version "${version}"`)
}

const constants = fs.readFileSync(constantsPath, 'utf8')
if (!constants.includes(`export const PLUGIN_VERSION = '${version}'`)) {
  fail(`src/constants.ts PLUGIN_VERSION does not match ${version}`)
}

const apiVersions = Object.values(pkg.poiPlugin?.apiVer ?? {})
if (!apiVersions.includes(version)) {
  fail(`package.json poiPlugin.apiVer does not contain ${version}`)
}

const changelog = fs.readFileSync(changelogPath, 'utf8')
const lines = changelog.split(/\r?\n/)
const headerIndex = lines.findIndex((line) => line.startsWith(`## [${version}]`))
if (headerIndex === -1) {
  fail(`CHANGELOG.md has no section for ${version}`)
}
let endIndex = lines.findIndex((line, index) => index > headerIndex && line.startsWith('## ['))
if (endIndex === -1) endIndex = lines.length
const notes = lines.slice(headerIndex + 1, endIndex).join('\n').trim()
if (!notes) {
  fail(`CHANGELOG.md section for ${version} is empty`)
}

const outputPath = process.argv[2]
if (outputPath) {
  fs.writeFileSync(outputPath, `${notes}\n`)
  console.error(`Prepared release notes for v${version}.`)
} else {
  process.stdout.write(`${notes}\n`)
  console.error(`Prepared release notes for v${version}.`)
}
