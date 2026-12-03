import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'

const GiB = 1024 ** 3
let fixture = 0
let dateiLeser
const originalSpawnSync = childProcess.spawnSync
const werkzeugKonfiguration = { aktiv: false, images: false }
const werkzeugAufrufe = []

async function speicher({ frei = 10 * GiB, current = GiB, high = 24 * GiB } = {}) {
  vi.stubEnv('PARLWIN_REGRESSION_ABLAGE', path.join(quelle, 'tests', '.regression', `speicher-fixture-${++fixture}`))
  vi.resetModules()
  const original = fs.readFileSync.bind(fs)
  dateiLeser = vi.spyOn(fs, 'readFileSync').mockImplementation((datei, ...argumente) => {
    const name = String(datei)
    if (name === '/proc/meminfo') return `MemAvailable: ${frei / 1024} kB\n`
    if (name === '/proc/self/cgroup') return '0::/parlwin-private-fixture\n'
    if (name.startsWith('/sys/fs/cgroup/parlwin-private-fixture/')) {
      if (name.endsWith('/memory.current')) return String(current)
      if (name.endsWith('/memory.high')) return String(high)
      if (name.endsWith('/memory.max')) return String(high)
      if (name.endsWith('/memory.peak')) return String(current)
      if (name.endsWith('/memory.events')) return 'high 0\noom 0\noom_kill 0\n'
    }
    return original(datei, ...argumente)
  })
  return import(pathToFileURL(path.join(quelle, 'tests/regression/speicher.mjs')).href)
}

function werkzeugAufruf(befehl, args, ...rest) {
  if (!werkzeugKonfiguration.aktiv) return originalSpawnSync(befehl, args, ...rest)
  if (befehl === 'git') return { status: 0, stdout: '', stderr: '' }
  if (befehl === 'bash') {
    if (args.includes('--umgebung')) return { status: 0, stdout: 'NEXTCLOUD_DB_PASSWORD=synthetic-fixture\nNEXTCLOUD_ADMIN_PASSWORD=synthetic-fixture\n', stderr: '' }
    throw Error('Ungeplanter Bash-Aufruf der privaten Fixture')
  }
  if (befehl === 'docker') {
    const images = werkzeugKonfiguration.images
    const result = args[0] === 'image'
      ? { status: images ? 0 : 1, stdout: images ? 'sha256:' + '1'.repeat(64) : '', stderr: images ? '' : 'not found' }
      : args.includes('inspect') ? { status: 1, stdout: '', stderr: 'not found' }
        : { status: 0, stdout: '', stderr: '' }
    const beleg = { befehl, args: [...args], images, ...result }
    werkzeugAufrufe.push(beleg)
    if (args[0] === 'image') console.log('##START_SPEICHER_IMAGE ' + JSON.stringify(beleg))
    return result
  }
  return originalSpawnSync(befehl, args, ...rest)
}

// Ein benannter nativer Import behält über alle Fälle dieselbe Funktion.
// Jeder Fall ändert nur deren kontrollierte Eingaben.
const spawnSpy = vi.spyOn(childProcess, 'spawnSync').mockImplementation(werkzeugAufruf)
syncBuiltinESMExports()

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
if (!quelle || !path.isAbsolute(quelle)) throw new Error('PARLWIN_START_SPEICHER_QUELLE muss die private geprüfte Quellvariante nennen')

function externeWerkzeuge({ images = false } = {}) {
  werkzeugKonfiguration.aktiv = true
  werkzeugKonfiguration.images = images
  werkzeugAufrufe.length = 0
  return werkzeugAufrufe
}

afterEach(() => {
  vi.useRealTimers()
  dateiLeser?.mockRestore()
  dateiLeser = undefined
  werkzeugKonfiguration.aktiv = false
  vi.resetModules()
  vi.unstubAllEnvs()
})
afterAll(() => { spawnSpy.mockRestore(); syncBuiltinESMExports() })

describe('Startentscheidungen mit 8GiB Reserve', () => {
  it('verweigert einen lokalen Start bei ausreichendem Scope und zu wenig freiem Hostspeicher', async () => {
    const { Waechter } = await speicher({ frei: 9 * GiB })
    expect(new Waechter().lokalErlaubt(2 * GiB)).toBe(false)
  })

  it('verlangt auch im Scope Platz für den gesamten lokalen Bedarf', async () => {
    const { Waechter } = await speicher({ frei: 20 * GiB, current: 21 * GiB, high: 24 * GiB })
    expect(new Waechter().lokalErlaubt(4 * GiB)).toBe(false)
  })

  it('erlaubt einen lokalen Start genau an der Grenze mit verbleibenden 8GiB', async () => {
    const { Waechter } = await speicher({ frei: 10 * GiB })
    expect(new Waechter().lokalErlaubt(2 * GiB)).toBe(true)
  })

  it('verweigert einen Start bei fehlender MemAvailable-Messung', async () => {
    const { Waechter } = await speicher({ frei: 0 })
    expect(new Waechter().lokalErlaubt(2 * GiB)).toBe(false)
  })

  it('startet eine tatsächliche JavaScript-Gruppe nach erfolglosem Warten nicht', async () => {
    vi.useFakeTimers()
    vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'private-start-speicher-fixture')
    await speicher({ frei: 9 * GiB })
    const { abh, gruppeAusfuehren } = await import(pathToFileURL(path.join(quelle, 'tests/regression.mjs')).href)
    const starts = []
    const vorher = abh.ausfuehren
    abh.ausfuehren = async (...args) => { starts.push(args); throw Error('Der tatsächliche Gruppenstart wurde erreicht') }
    const lauf = { beginn() {}, ende() {} }
    try {
      const ergebnis = gruppeAusfuehren(lauf, 'js').catch((error) => error)
      await vi.advanceTimersByTimeAsync(600_000)
      const error = await ergebnis
      expect({ starts: starts.length, error: error.message }).toEqual({ starts: 0, error: 'Gruppe js: vor dem Start fehlt Speicher für den Bedarf und 8GiB Reserve' })
    } finally { abh.ausfuehren = vorher }
  })

  it('startet eine tatsächliche PHP-Gruppe ohne Bedarf plus 8GiB nicht', async () => {
    vi.useFakeTimers()
    vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'private-start-speicher-fixture')
    vi.stubEnv('PARLWIN_PHP_TEST_MEMORY_LIMIT', '3g')
    await speicher({ frei: 10 * GiB })
    const { abh, gruppeAusfuehren } = await import(pathToFileURL(path.join(quelle, 'tests/regression.mjs')).href)
    const starts = []
    const vorher = abh.ausfuehren
    externeWerkzeuge({ images: true })
    abh.ausfuehren = async (...args) => { starts.push(args); throw Error('Der tatsächliche Gruppenstart wurde erreicht') }
    const lauf = { beginn() {}, ende() {} }
    try {
      const ergebnis = gruppeAusfuehren(lauf, 'php-unit').catch((error) => error)
      await vi.advanceTimersByTimeAsync(600_000)
      const error = await ergebnis
      expect({ starts: starts.length, error: error.message }).toEqual({ starts: 0, error: 'Gruppe php-unit: vor dem Start fehlt Speicher für den Bedarf und 8GiB Reserve' })
    } finally { abh.ausfuehren = vorher }
  })

  it('erreicht einen tatsächlichen Image-Bau bei zu wenig freiem RAM nicht', async () => {
    vi.useFakeTimers()
    vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'private-start-speicher-fixture')
    vi.stubEnv('PARLWIN_TEST_BUILD_MEMORY_BUDGET', '8g')
    await speicher({ frei: 10 * GiB })
    externeWerkzeuge()
    const stack = await import(pathToFileURL(path.join(quelle, 'tests/regression/stack.mjs')).href)
    const starts = []
    const vorher = stack.werkzeug.ausfuehren
    stack.werkzeug.ausfuehren = async (...args) => { starts.push(args); throw Error('Der tatsächliche Bauaufruf wurde erreicht') }
    try {
      const ergebnis = stack.imagesBauen('chromium').catch((error) => error)
      await vi.advanceTimersByTimeAsync(600_000)
      const error = await ergebnis
      expect(starts.length, error.message).toBe(0)
      expect(error.message).toContain('8GiB Reserve')
    } finally { stack.werkzeug.ausfuehren = vorher }
  })

  it('hält die Warteschlange bei fehlendem Speicher höchstens eine halbe Minute, statt neun Minuten zu warten', async () => {
    vi.useFakeTimers()
    vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'private-start-speicher-fixture')
    const { vorStart, WARTEN_VERSUCHE, WARTEN_INTERVALL } = await speicher({ frei: 9 * GiB })
    expect((WARTEN_VERSUCHE - 1) * WARTEN_INTERVALL, 'die längste Wartezeit').toBeLessThanOrEqual(30_000)
    let ende = null
    const ergebnis = vorStart('Bau des PHP-Testimages', 8 * GiB).catch((error) => { ende = error })
    await vi.advanceTimersByTimeAsync(30_000)
    await ergebnis
    expect(ende?.message, 'nach 30 Sekunden ist der Lauf mit dem Grund beendet').toBe('Bau des PHP-Testimages: vor dem Start fehlt Speicher für den Bedarf und 8GiB Reserve')
  })

  it('das Stackbudget steht auf der gemessenen Spitze plus Reserve und lässt sich einstellen; die Grenzen der Dienste bleiben die Obergrenze', async () => {
    const { stackBudget, testLimits, STACK_BUDGET_STANDARD_MIB } = await import(pathToFileURL(path.join(quelle, 'tests/regression/ressourcen.mjs')).href)
    const gemesseneSpitze = 5.33 * GiB
    expect(stackBudget({}), 'mindestens die höchste gemessene Spitze mit 30% Reserve').toBeGreaterThanOrEqual(gemesseneSpitze * 1.3)
    expect(stackBudget({}), 'nicht mehr als die Summe der Dienstgrenzen').toBeLessThan(Object.values(testLimits({})).reduce((s, g) => s + g, 0))
    expect(stackBudget({})).toBe(STACK_BUDGET_STANDARD_MIB * 1024 ** 2)
    expect(stackBudget({ PARLWIN_TEST_STACK_BUDGET: '9g' })).toBe(9 * GiB)
    expect(testLimits({}).playwright, 'die Grenze eines Containers bleibt').toBe(7168 * 1024 ** 2)
  })

  it('startet bei ausreichendem Speicher sofort', async () => {
    vi.useFakeTimers()
    vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'private-start-speicher-fixture')
    const { vorStart } = await speicher({ frei: 17 * GiB })
    await expect(vorStart('Bau des PHP-Testimages', 8 * GiB)).resolves.toBeUndefined()
  })

  it('erreicht den ersten tatsächlichen Stackaufbau auch bei vorhandenen Images ohne Budget nicht', async () => {
    vi.useFakeTimers()
    vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'private-start-speicher-fixture')
    // 14 GiB frei, 7 GiB Stackbudget: Es blieben 7 GiB, verlangt sind 8 GiB Reserve.
    const { Waechter } = await speicher({ frei: 14 * GiB })
    const aufrufe = externeWerkzeuge({ images: true })
    const stack = await import(pathToFileURL(path.join(quelle, 'tests/regression/stack.mjs')).href)
    const starts = []
    const vorher = stack.werkzeug.ausfuehren
    stack.werkzeug.ausfuehren = async (...args) => { starts.push(args); throw Error('Der tatsächliche Stackaufruf wurde erreicht') }
    try {
      const ergebnis = stack.aufbauen('chromium', new Waechter()).catch((error) => error)
      await vi.advanceTimersByTimeAsync(600_000)
      const error = await ergebnis
      const imageAbfragen = aufrufe.filter(aufruf => aufruf.befehl === 'docker' && aufruf.args[0] === 'image')
      expect(imageAbfragen.length, JSON.stringify(aufrufe)).toBeGreaterThan(0)
      for (const abfrage of imageAbfragen) expect(abfrage).toMatchObject({ images: true, status: 0, stdout: 'sha256:' + '1'.repeat(64) })
      expect(starts.length, error.message).toBe(0)
      expect(error.message).toContain('8GiB Reserve')
    } finally { stack.werkzeug.ausfuehren = vorher }
  })

  it('erhält den tatsächlichen Bauaufruf bei ausreichendem Budget', async () => {
    vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'private-start-speicher-fixture')
    vi.stubEnv('PARLWIN_TEST_BUILD_MEMORY_BUDGET', '8g')
    await speicher({ frei: 32 * GiB })
    externeWerkzeuge()
    const stack = await import(pathToFileURL(path.join(quelle, 'tests/regression/stack.mjs')).href)
    const starts = []
    const vorher = stack.werkzeug.ausfuehren
    stack.werkzeug.ausfuehren = async (...args) => { starts.push(args); throw Error('private-bau-kontrolle') }
    try {
      await expect(stack.imagesBauen('chromium')).rejects.toThrow('private-bau-kontrolle')
      expect(starts).toHaveLength(1)
      expect(starts[0][0]).toBe('docker')
      expect(starts[0][1]).toEqual(['compose', 'build', 'nextcloud-nginx'])
    } finally { stack.werkzeug.ausfuehren = vorher }
  })
})
