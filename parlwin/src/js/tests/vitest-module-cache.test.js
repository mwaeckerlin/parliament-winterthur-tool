import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, expect, it } from 'vitest'

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const require = createRequire(import.meta.url)
const ablagen = []
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const testdatei = 'parlwin/src/js/tests/zeitstempel-lokal.test.js'

// Nur der eigene CLI-Prozess erhält diesen kontrollierten Schreibfehler.
const preload = String.raw`
const fs = require('node:fs')
const promises = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { syncBuiltinESMExports } = require('node:module')
const original = promises.writeFile
console.error('##CACHE_TMPDIR ' + JSON.stringify(os.tmpdir()))
promises.writeFile = async function (target, ...args) {
  if (typeof target === 'string') {
    const parts = path.relative(os.tmpdir(), path.resolve(target)).split(path.sep)
    const stack = new Error().stack || ''
    if (parts.length === 3 && /^[A-Za-z0-9_-]+$/.test(parts[0]) && /^[A-Za-z0-9_-]+$/.test(parts[1]) && parts[2].startsWith('.tmp-') && stack.includes('atomicWriteFile') && stack.includes('cli-api.')) {
      const error = new Error('Controlled EDQUOT for the own temporary Vitest transform write')
      error.code = 'EDQUOT'
      error.errno = -122
      error.syscall = 'write'
      error.path = target
      console.error('##CACHE_EDQUOT ' + JSON.stringify({ pid: process.pid, path: target }))
      throw error
    }
  }
  return Reflect.apply(original, this, [target, ...args])
}
syncBuiltinESMExports()
`

afterEach(() => {
  for (const dir of ablagen.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

it('führt die echten Zeitstempeltests trotz EDQUOT beim temporären Transformschreiben mit Projektcache aus', () => {
  const config = path.join(WURZEL, 'vitest.config.js')
  const selected = path.join(WURZEL, testdatei)
  const before = { config: sha(config), selected: sha(selected), tmpdir: os.tmpdir() }
  const basis = path.join(WURZEL, 'tests/.regression/vitest-module-cache')
  fs.mkdirSync(basis, { recursive: true })
  const ablage = fs.mkdtempSync(path.join(basis, 'cli-fixture-'))
  ablagen.push(ablage)
  const injection = path.join(ablage, 'temporary-transform-edquot.cjs')
  fs.writeFileSync(injection, preload, { mode: 0o600 })
  const cache = path.join(ablage, 'modules')
  const report = path.join(ablage, 'report.json')
  const isolatedConfig = path.join(ablage, 'vitest.fixture.config.cjs')
  fs.writeFileSync(isolatedConfig, `module.exports = async () => {\n  const config = await require(${JSON.stringify(config)})()\n  const experimental = config.test.experimental || {}\n  if (experimental.fsModuleCachePath != null && experimental.fsModuleCachePath !== 'tests/.regression/vitest-module-cache') throw Error('Unexpected project module cache path')\n  config.test.experimental = { ...experimental, fsModuleCachePath: ${JSON.stringify(path.relative(WURZEL, cache))} }\n  return config\n}\n`, { mode: 0o600 })
  const cli = path.join(path.dirname(require.resolve('vitest/package.json')), 'vitest.mjs')
  const version = JSON.parse(fs.readFileSync(require.resolve('vitest/package.json'), 'utf8')).version
  const result = spawnSync(process.execPath, ['--max-old-space-size=512', '--require', injection, cli, 'run', testdatei, '--config', isolatedConfig, '--pool=forks', '--maxWorkers=1', '--no-file-parallelism', '--reporter=json', '--outputFile', report], {
    cwd: WURZEL,
    env: { ...process.env, NODE_OPTIONS: [process.env.NODE_OPTIONS || '', '--max-old-space-size=512', '--require', JSON.stringify(injection)].join(' '), DEBUG: 'vitest:cache:fs' },
    encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
  })
  const output = result.stdout + result.stderr
  const records = output.split('\n').filter((line) => line.startsWith('##CACHE_TMPDIR ')).map((line) => JSON.parse(line.slice('##CACHE_TMPDIR '.length)))
  expect(sha(config)).toBe(before.config)
  expect(sha(selected)).toBe(before.selected)
  expect(os.tmpdir()).toBe(before.tmpdir)
  expect(records.length).toBeGreaterThan(0)
  expect(records.every((value) => value === before.tmpdir)).toBe(true)
  expect(result.error, output).toBeUndefined()
  if (result.status !== 0) {
    expect(output).toContain('##CACHE_EDQUOT ')
    console.log('##CACHE_NEGATIVE_PROOF ' + JSON.stringify({ status: result.status, version, config_sha: before.config, selected_sha: before.selected, output }))
  }
  expect(result.status, output).toBe(0)
  expect(output).not.toContain('##CACHE_EDQUOT ')
  const native = JSON.parse(fs.readFileSync(report, 'utf8'))
  expect(native.numPassedTests).toBe(18)
  expect(native.numFailedTests).toBe(0)
  expect(native.numPendingTests).toBe(0)
  const assertions = native.testResults.flatMap((suite) => suite.assertionResults)
  expect(assertions).toHaveLength(18)
  expect(assertions.every((item) => item.status === 'passed')).toBe(true)
  const modules = fs.readdirSync(cache).filter((name) => /^[a-f0-9]{40}$/.test(name))
  expect(modules.length).toBeGreaterThan(0)
  expect(modules.some((name) => fs.readFileSync(path.join(cache, name), 'utf8').includes('Zeitstempel lokal anzeigen'))).toBe(true)
  console.log('##CACHE_PROOF ' + JSON.stringify({ cli, version, cache, modules: modules.length, passed: native.numPassedTests, config_sha: before.config, selected_sha: before.selected, tmpdir: before.tmpdir }))
}, 130_000)
