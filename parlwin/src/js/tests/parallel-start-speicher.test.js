// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { setImmediate } from 'node:timers/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
const GiB = 1024 ** 3
const ablagen = []

async function zusammen({ high, current, parallel }) {
  const base = path.join(quelle, 'tests/.regression')
  fs.mkdirSync(base, { recursive: true })
  const dir = fs.mkdtempSync(path.join(base, 'parallel-fixture-'))
  ablagen.push(dir)
  vi.stubEnv('PARLWIN_REGRESSION_ABLAGE', dir)
  vi.stubEnv('PARLWIN_TESTS_OHNE_E2E', '1')
  vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'private-parallel-fixture')
  vi.stubEnv('PARLWIN_TEST_WERKZEUG', '')
  vi.stubEnv('PARLWIN_DIREKT_ABSCHNITTE', '')
  vi.resetModules()
  const read = fs.readFileSync.bind(fs)
  vi.spyOn(fs, 'readFileSync').mockImplementation((file, ...args) => {
    const name = String(file)
    if (name === '/proc/meminfo') return `MemAvailable: ${64 * GiB / 1024} kB\n`
    if (name === '/proc/self/cgroup') return '0::/parallel-fixture\n'
    if (name.startsWith('/sys/fs/cgroup/parallel-fixture/')) {
      if (name.endsWith('memory.current') || name.endsWith('memory.peak')) return String(current * GiB)
      if (name.endsWith('memory.max') || name.endsWith('memory.high')) return String(high * GiB)
      if (name.endsWith('memory.events')) return 'high 0\noom 0\noom_kill 0\n'
    }
    return read(file, ...args)
  })
  const m = await import(pathToFileURL(path.join(quelle, 'tests/regression.mjs')).href)
  let releasePdf
  let pdfGestartet
  const pdfReady = new Promise(resolve => { pdfGestartet = resolve })
  const pdfEnde = new Promise(resolve => { releasePdf = resolve })
  const starts = []
  m.abh.phpTestBildBauen = async () => ({ code: 0 })
  m.abh.einzelInventar = async () => []
  m.abh.gruppenHash = group => 'fixture-' + group
  m.abh.quellIdentitaet = () => 'parallel-fixture'
  m.abh.gruppeAusfuehren = async (lauf, group) => {
    starts.push(group)
    lauf.beginn(group + ':gruppe')
    if (group === 'php-pdf') { pdfGestartet(); await pdfEnde }
    lauf.ende(group + ':gruppe', 'bestanden')
    return 0
  }
  const waechter = { projekte: new Set(), stackErlaubt: () => ({ erlaubt: false }), lokalErlaubt: () => true }
  const run = m.schlussregression(waechter, 'parallel-fixture', { neu: true, gruppen: ['php-pdf', 'js'], bildZiel: null })
  try {
    await pdfReady
    await setImmediate()
    expect(starts.includes('js')).toBe(parallel)
  } finally {
    releasePdf()
    await run
  }
  expect(starts).toEqual(['php-pdf', 'js'])
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetModules()
  vi.unstubAllEnvs()
  for (const dir of ablagen.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('Gemeinsames Budget vor paralleler PDF- und JavaScript-Arbeit', () => {
  it('verhindert gleichzeitige Gruppen bei reichlich Host-RAM und unzureichender gemeinsamer Scopegrenze', async () => {
    await zusammen({ high: 24, current: 16, parallel: false })
  })

  it('erhält gleichzeitige Gruppen bei ausreichendem gemeinsamen Host- und Scopebudget', async () => {
    await zusammen({ high: 64, current: 1, parallel: true })
  })
})
