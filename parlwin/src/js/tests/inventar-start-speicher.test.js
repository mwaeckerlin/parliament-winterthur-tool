import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
const GiB = 1024 ** 3
const ablagen = []

async function vorbereiten(frei) {
  const base = path.join(quelle, 'tests/.regression')
  fs.mkdirSync(base, { recursive: true })
  const ablage = fs.mkdtempSync(path.join(base, 'inventar-fixture-'))
  ablagen.push(ablage)
  vi.stubEnv('PARLWIN_REGRESSION_ABLAGE', ablage)
  vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'private-inventar-fixture')
  vi.stubEnv('PARLWIN_TEST_BUILD_MEMORY_BUDGET', '8g')
  vi.stubEnv('PARLWIN_PHP_TEST_MEMORY_LIMIT', '3g')
  vi.stubEnv('PARLWIN_TEST_WERKZEUG', '')
  vi.resetModules()
  const read = fs.readFileSync.bind(fs)
  vi.spyOn(fs, 'readFileSync').mockImplementation((file, ...args) => {
    const name = String(file)
    if (name === '/proc/meminfo') return `MemAvailable: ${frei() / 1024} kB\n`
    if (name === '/proc/self/cgroup') return '0::/inventar-fixture\n'
    if (name.startsWith('/sys/fs/cgroup/inventar-fixture/')) {
      if (name.endsWith('memory.current') || name.endsWith('memory.peak')) return String(GiB)
      if (name.endsWith('memory.max') || name.endsWith('memory.high')) return String(24 * GiB)
      if (name.endsWith('memory.events')) return 'high 0\noom 0\noom_kill 0\n'
    }
    return read(file, ...args)
  })
  return import(pathToFileURL(path.join(quelle, 'tests/regression.mjs')).href)
}

async function abwarten(promise) {
  const result = promise.catch(error => error)
  await vi.advanceTimersByTimeAsync(600_000)
  return result
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  syncBuiltinESMExports()
  vi.resetModules()
  vi.unstubAllEnvs()
  for (const dir of ablagen.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('Startentscheidungen im tatsächlichen Inventar', () => {
  it('prüft das Buildbudget auch vor dem standardmässigen PHP-Inventarbuild', async () => {
    vi.useFakeTimers()
    const starts = []
    vi.spyOn(childProcess, 'spawn').mockImplementation((command, args) => {
      starts.push([command, args])
      const child = new EventEmitter()
      child.stdout = new PassThrough()
      child.stderr = new PassThrough()
      queueMicrotask(() => child.emit('close', 0))
      return child
    })
    syncBuiltinESMExports()
    const { abh, einzelInventar } = await vorbereiten(() => 10 * GiB)
    const vorher = abh.ausfuehren
    abh.ausfuehren = async () => { throw Error('nachgelagerter Inventaraufruf') }
    try {
      const result = await abwarten(einzelInventar())
      expect(starts).toEqual([])
      expect(result.message).toContain('Bau des PHP-Testimages')
      expect(result.message).toContain('8GiB Reserve')
    } finally { abh.ausfuehren = vorher }
  })

  it('erreicht die erste PHP-Inventarerhebung ohne 3GiB plus Reserve nicht', async () => {
    vi.useFakeTimers()
    const { abh, einzelInventar } = await vorbereiten(() => 10 * GiB)
    const vorher = { bauen: abh.phpTestBildBauen, ausfuehren: abh.ausfuehren }
    const starts = []
    abh.phpTestBildBauen = async () => ({ code: 0 })
    abh.ausfuehren = async (...args) => { starts.push(args); throw Error('PHP-Inventar wurde gestartet') }
    try {
      const result = await abwarten(einzelInventar())
      expect(starts).toEqual([])
      expect(result.message).toContain('Inventar php-pdf')
      expect(result.message).toContain('8GiB Reserve')
    } finally { abh.phpTestBildBauen = vorher.bauen; abh.ausfuehren = vorher.ausfuehren }
  })

  it('prüft nach den drei PHP-Inventaren den verbleibenden Bedarf vor Vitest erneut', async () => {
    vi.useFakeTimers()
    let frei = 32 * GiB
    const { abh, einzelInventar } = await vorbereiten(() => frei)
    const vorher = { bauen: abh.phpTestBildBauen, ausfuehren: abh.ausfuehren }
    const phpStarts = []
    const jsStarts = []
    abh.phpTestBildBauen = async () => ({ code: 0 })
    abh.ausfuehren = async (command, args, options) => {
      if (command === 'bash') {
        phpStarts.push(args[1])
        options.zeile(' - FixtureTest::testControl')
        if (phpStarts.length === 3) frei = 9 * GiB
        return { code: 0 }
      }
      jsStarts.push(args)
      throw Error('Vitest-Inventar wurde gestartet')
    }
    try {
      const result = await abwarten(einzelInventar())
      expect(phpStarts).toEqual(['php-pdf', 'php-unit', 'php-live'])
      expect(jsStarts).toEqual([])
      expect(result.message).toContain('Vitest-Inventar')
      expect(result.message).toContain('8GiB Reserve')
    } finally { abh.phpTestBildBauen = vorher.bauen; abh.ausfuehren = vorher.ausfuehren }
  })

  it('prüft den Bedarf vor der zusätzlichen direkten Vitest-Auswahl erneut', async () => {
    vi.useFakeTimers()
    let frei = 32 * GiB
    const { abh, einzelInventar } = await vorbereiten(() => frei)
    vi.stubEnv('PARLWIN_TEST_WERKZEUG', JSON.stringify(['-t', 'Control']))
    vi.stubEnv('PARLWIN_DIREKT_GRUPPEN', 'js')
    const vorher = { bauen: abh.phpTestBildBauen, ausfuehren: abh.ausfuehren }
    const jsStarts = []
    abh.phpTestBildBauen = async () => ({ code: 0 })
    abh.ausfuehren = async (command, args, options) => {
      if (command === 'bash') {
        options.zeile(' - FixtureTest::testControl')
        return { code: 0 }
      }
      jsStarts.push(args)
      if (jsStarts.length > 1) throw Error('Direkte Vitest-Auswahl wurde gestartet')
      const file = args.find(value => value.startsWith('--json=')).slice('--json='.length)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify([{ file: path.join(quelle, 'parlwin/src/js/tests/control.test.js'), name: 'Control' }]))
      frei = 9 * GiB
      return { code: 0 }
    }
    try {
      const result = await abwarten(einzelInventar())
      expect(jsStarts).toHaveLength(1)
      expect(result.message).toContain('Vitest-Auswahl')
      expect(result.message).toContain('8GiB Reserve')
    } finally { abh.phpTestBildBauen = vorher.bauen; abh.ausfuehren = vorher.ausfuehren }
  })
})
