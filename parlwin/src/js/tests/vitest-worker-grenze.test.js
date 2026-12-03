// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
const ablagen = []

function aufrufen(args) {
  const base = path.join(quelle, 'tests/.regression')
  fs.mkdirSync(base, { recursive: true })
  const dir = fs.mkdtempSync(path.join(base, 'worker-fixture-'))
  ablagen.push(dir)
  const preload = path.join(dir, 'kernel.cjs')
  fs.writeFileSync(preload, `const fs = require('node:fs')
const read = fs.readFileSync.bind(fs)
fs.readFileSync = (file, ...args) => {
  const name = String(file)
  if (name === '/proc/meminfo') return 'MemAvailable: 33554432 kB\\n'
  if (name === '/proc/self/cgroup') return '0::/worker-fixture\\n'
  if (name.startsWith('/sys/fs/cgroup/worker-fixture/')) {
    if (name.endsWith('memory.current') || name.endsWith('memory.peak')) return String(1024 ** 3)
    if (name.endsWith('memory.high') || name.endsWith('memory.max')) return String(24 * 1024 ** 3)
    if (name.endsWith('memory.events')) return 'high 0\\noom 0\\noom_kill 0\\n'
  }
  return read(file, ...args)
}
require('node:module').syncBuiltinESMExports()
`)
  const config = path.join(dir, 'vitest.config.mjs')
  // Der echte Resolver und die echte API laufen bis zur Konfiguration.
  // Exit 89 beendet ausschliesslich diesen eigenen Node-Prozess vor jedem Workerstart.
  fs.writeFileSync(config, `export default { plugins: [{ name: 'fixture-worker-config', configResolved(config) { console.log('##WORKER_LIMIT ' + JSON.stringify({ maxWorkers: config._vitest.maxWorkers })); process.exit(89) } }] }\n`)
  const env = { ...process.env, NODE_OPTIONS: '--max-old-space-size=512', PARLWIN_REGRESSION_INTERN: '1', PACTA_LOCK_HOLDER_MACHINE: 'private-worker-fixture', PARLWIN_REGRESSION_ABLAGE: path.join(dir, 'output'), PARLWIN_VITEST_AUSWAHL: '[]', PARLWIN_VITEST_AUSWAHL_DATEI: '' }
  const result = spawnSync(process.execPath, ['--require', preload, path.join(quelle, 'tests/regression/vitest.mjs'), '--config', config, ...args], { cwd: quelle, env, encoding: 'utf8', timeout: 15000 })
  expect(result.error).toBeUndefined()
  return result
}

afterEach(() => { for (const dir of ablagen.splice(0)) fs.rmSync(dir, { recursive: true, force: true }) })

describe('Workergrenze am tatsächlichen Vitest-Einstieg', () => {
  it('verweigert acht angeforderte Worker vor jeder Vitest-Konfiguration und jedem Workerstart', () => {
    const r = aufrufen(['--maxWorkers', '8'])
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('höchstens zwei Worker')
    expect(r.stdout).not.toContain('##WORKER_LIMIT')
  })

  it('setzt ohne explizite Angabe zwei Worker in der echten Konfiguration', () => {
    const r = aufrufen([])
    expect(r.status, r.stderr).toBe(89)
    expect(r.stdout).toContain('##WORKER_LIMIT {"maxWorkers":2}')
  })

  it('erhält einen ausdrücklich angeforderten einzelnen Worker', () => {
    const r = aufrufen(['--maxWorkers', '1'])
    expect(r.status, r.stderr).toBe(89)
    expect(r.stdout).toContain('##WORKER_LIMIT {"maxWorkers":1}')
  })
})
