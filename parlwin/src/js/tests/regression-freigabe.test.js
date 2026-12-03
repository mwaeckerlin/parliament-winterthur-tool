// @vitest-environment node
/**
 * Die Freigabe des Testlaufs (tests/regression.mjs, `schlussregression`).
 *
 * Der Lauf läuft hier ganz, mit seinem Journal, seinem Inventar und seiner
 * Entscheidung über die Freigabe, in einem eigenen Verzeichnis
 * (PARLWIN_REGRESSION_ABLAGE). Ersetzt sind nur die Teile, die Docker
 * brauchen: die Gruppen, die Stacks, Playwright und die Aufnahme der Bilder
 * (`abh` in tests/regression.mjs). Jede Gruppe meldet ihren Gesamtfall grün,
 * Playwright einen grünen Test.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const PW_TEST = { id: 'pw:chromium:a.spec.js::ein Test', projekt: 'chromium', pfad: ['a.spec.js', 'ein Test'] }
const WAECHTER = { stackErlaubt: () => ({ erlaubt: false, grund: 'Komponententest' }), lokalErlaubt: () => true, projekte: new Set() }

let ablage
let umgebung

async function laden() {
  vi.resetModules()
  return import('../../../../tests/regression.mjs')
}

function journal() {
  const datei = path.join(ablage, 'journal.jsonl')
  if (!fs.existsSync(datei)) return []
  return fs.readFileSync(datei, 'utf8').split('\n').filter(Boolean).map((z) => JSON.parse(z))
}

const ende = (id) => journal().filter((e) => e.ereignis === 'ende' && e.id === id).at(-1)

/** Setzt die Gegenstellen ein; `bild` und `pwCode` bestimmen Aufnahme und Rückgabewert von Playwright. */
function gegenstellen(m, { pwCode = 0, bild = async () => ({ code: 0, bilder: 3 }), quelleEnde = 'q1', hash = (g) => `h-${g}` } = {}) {
  const protokoll = { gruppen: [], aufnahmen: 0, journalBeiAufnahme: null }
  m.abh.phpTestBildBauen = async () => ({ code: 0 })
  m.abh.einzelInventar = async () => []
  m.abh.gruppenHash = hash
  m.abh.quellIdentitaet = () => quelleEnde
  m.abh.gruppeAusfuehren = async (lauf, g) => {
    protokoll.gruppen.push(g)
    lauf.beginn(`${g}:gruppe`)
    lauf.ende(`${g}:gruppe`, 'bestanden', {})
    return 0
  }
  m.abh.stack = {
    abschnittListe: () => [],
    aufbauen: async () => ({}),
    playwrightInventar: async () => [PW_TEST],
    zustandHerstellen: async () => 0,
    abschnitte: async () => ({ code: 0, ergebnisse: {} }),
    markenBestimmen: () => ({}),
    projektName: (b) => `test_${b}`,
    playwright: async (browser, { ereignis }) => {
      ereignis({ ereignis: 'beginn', id: PW_TEST.id })
      ereignis({ ereignis: 'ende', id: PW_TEST.id, ergebnis: 'bestanden', dauer_ms: 1 })
      return { code: pwCode }
    },
    bild: async (ziel) => {
      protokoll.aufnahmen += 1
      protokoll.journalBeiAufnahme = journal()
      return bild(ziel)
    },
  }
  return protokoll
}

const lauf = (m, neu = true) => m.schlussregression(WAECHTER, 'q1', { neu, bildZiel: path.join(ablage, 'bilder') })

describe('Testlauf: Urteil, Aufnahme und Freigabe', () => {
  beforeEach(() => {
    ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-regression-'))
    umgebung = { ablage: process.env.PARLWIN_REGRESSION_ABLAGE, ohne: process.env.PARLWIN_TESTS_OHNE_E2E }
    process.env.PARLWIN_REGRESSION_ABLAGE = ablage
    process.env.PARLWIN_TESTS_OHNE_E2E = '0'
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    for (const [name, wert] of [['PARLWIN_REGRESSION_ABLAGE', umgebung.ablage], ['PARLWIN_TESTS_OHNE_E2E', umgebung.ohne]]) {
      if (wert === undefined) delete process.env[name]
      else process.env[name] = wert
    }
    vi.restoreAllMocks()
    fs.rmSync(ablage, { recursive: true, force: true })
  })

  function composeFixture() {
    const dir = path.join(ablage, 'compose-umgebung')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, '.env'), 'PARLWIN_SYNTHETISCH=implizite-datei\n')
    fs.writeFileSync(path.join(dir, 'sample.env'), 'PARLWIN_SYNTHETISCH=explizite-datei\n')
    fs.writeFileSync(path.join(dir, 'compose.yml'), 'services:\n  probe:\n    image: synthetisch\n    environment:\n      MARKER: ${PARLWIN_SYNTHETISCH:-standard}\n')
    const sauber = Object.fromEntries(Object.keys(process.env).filter((name) => name.startsWith('COMPOSE_')).map((name) => [name, undefined]))
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('PACTA_LOCK_HOLDER_') && name !== 'MACHINE_LOCK_DOCKER_OWNER' && !name.startsWith('PARLWIN_TEST_'))), ...sauber, PACTA_LOCK_HOLDER_MACHINE: '', MACHINE_LOCK_DOCKER_OWNER: '', PARLWIN_SYNTHETISCH: undefined, COMPOSE_DISABLE_ENV_FILE: '0' }
    const args = ['compose', '--project-directory', dir, '--file', path.join(dir, 'compose.yml')]
    const docker = process.env.PATH.split(path.delimiter).map((p) => path.join(p, 'docker')).find((p) => fs.existsSync(p))
    expect(docker).toBeTruthy()
    const marker = (r) => {
      expect(r.status ?? r.code, r.stderr).toBe(0)
      return JSON.parse(r.stdout).services.probe.environment.MARKER
    }
    expect(marker(spawnSync(docker, [...args, 'config', '--format', 'json'], { cwd: dir, env, encoding: 'utf8' }))).toBe('implizite-datei')
    return { dir, args, env, docker, marker }
  }

  it.each(['lesen', 'ausfuehren'])('Compose liest über %s ausschliesslich die explizite Testumgebung', async (art) => {
    const f = composeFixture()
    const h = await import('../../../../tests/regression/hilfen.mjs')
    const config = async (env, extra = []) => {
      const args = [...f.args, ...extra, 'config', '--format', 'json']
      if (art === 'lesen') return h.lesen('docker', args, { cwd: f.dir, env })
      const zeilen = []
      const r = await h.ausfuehren('docker', args, { cwd: f.dir, env, still: true, zeile: (z, kanal) => { if (kanal === 'stdout') zeilen.push(z) } })
      return { ...r, stdout: zeilen.join('\n') }
    }
    expect(f.marker(await config(f.env))).toBe('standard')
    const sample = ['--env-file', path.join(f.dir, 'sample.env')]
    expect(f.marker(await config(f.env, sample))).toBe('explizite-datei')
    expect(f.marker(await config({ ...f.env, PARLWIN_SYNTHETISCH: 'prozess' }, sample))).toBe('prozess')
  })

  it.each(['run-all.sh', 'php-suite.sh', 'e2e/run-compose-e2e.sh', 'quelle-contract.sh', 'stop:e2e'])('Compose liest beim Shell-Eintritt %s keine implizite .env', async (script) => {
    const f = composeFixture()
    const { WURZEL: wurzel } = await import('../../../../tests/regression/hilfen.mjs')
    const ziel = path.join(f.dir, 'tests', script)
    fs.mkdirSync(path.dirname(ziel), { recursive: true })
    if (script === 'stop:e2e') {
      const paket = JSON.parse(fs.readFileSync(path.join(wurzel, 'package.json'), 'utf8'))
      fs.writeFileSync(path.join(f.dir, 'package.json'), JSON.stringify({ private: true, scripts: { 'stop:e2e': paket.scripts['stop:e2e'] } }))
      fs.mkdirSync(path.join(f.dir, 'tests/e2e'), { recursive: true })
      fs.copyFileSync(path.join(wurzel, 'tests/e2e/run-compose-e2e.sh'), path.join(f.dir, 'tests/e2e/run-compose-e2e.sh'))
    } else fs.copyFileSync(path.join(wurzel, 'tests', script), ziel)
    // Das Skript des Stacks bindet tests/stack.sh seines Checkouts ein.
    if (['stop:e2e', 'run-all.sh', 'php-suite.sh'].includes(script) || script.startsWith('e2e/')) fs.copyFileSync(path.join(wurzel, 'tests/stack.sh'), path.join(f.dir, 'tests/stack.sh'))
    if (script === 'php-suite.sh') {
      fs.mkdirSync(path.join(f.dir, 'tests/regression'), { recursive: true })
      fs.copyFileSync(path.join(wurzel, 'tests/regression/php-container.mjs'), path.join(f.dir, 'tests/regression/php-container.mjs'))
      fs.copyFileSync(path.join(wurzel, 'tests/regression/ressourcen.mjs'), path.join(f.dir, 'tests/regression/ressourcen.mjs'))
    }
    const env = { ...f.env, PARLWIN_REGRESSION_INTERN: '1', PARLWIN_JUNIT_DIR: path.join(f.dir, 'junit'), NEXTCLOUD_HTTP_PORT: '0' }
    if (script.startsWith('e2e/')) {
      const r = spawnSync('bash', [ziel, '--umgebung'], { cwd: f.dir, env, encoding: 'utf8' })
      expect(r.status, r.stderr).toBe(0)
      const metadata = Object.fromEntries(r.stdout.trim().split('\n').filter((z) => z.includes('=')).map((z) => [z.slice(0, z.indexOf('=')), z.slice(z.indexOf('=') + 1)]))
      expect(metadata.COMPOSE_DISABLE_ENV_FILE).toBe('1')
      expect(f.marker(spawnSync(f.docker, [...f.args, 'config', '--format', 'json'], { cwd: f.dir, env: { ...f.env, COMPOSE_DISABLE_ENV_FILE: metadata.COMPOSE_DISABLE_ENV_FILE }, encoding: 'utf8' }))).toBe('standard')
      return
    }
    const bin = path.join(f.dir, 'bin')
    const beleg = path.join(f.dir, 'compose.json')
    const konfig = path.join(bin, 'compose-config.cjs')
    fs.mkdirSync(bin)
    fs.writeFileSync(konfig, `const { spawnSync } = require('node:child_process')\nconst fs = require('node:fs')\nconst env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !['COMPOSE_FILE', 'COMPOSE_PROJECT_NAME'].includes(name)))\nconst r = spawnSync(${JSON.stringify(f.docker)}, ${JSON.stringify([...f.args, 'config', '--format', 'json'])}, { env, encoding: 'utf8' })\nfs.writeFileSync(${JSON.stringify(beleg)}, r.stdout)\nprocess.exit(73)\n`)
    fs.writeFileSync(path.join(bin, 'docker'), '#!/bin/sh\nif [ ! -f "$PARLWIN_COMPOSE_BELEG" ]; then\n  exec "$PARLWIN_COMPOSE_NODE" "$PARLWIN_COMPOSE_KONFIG"\nfi\nexit 73\n', { mode: 0o755 })
    const args = script === 'run-all.sh' ? ['image'] : ['pruefung', '--']
    const befehl = script === 'stop:e2e' ? 'npm' : 'bash'
    const argumente = script === 'stop:e2e' ? ['--prefix', f.dir, 'run', 'stop:e2e'] : [ziel, ...args]
    const r = spawnSync(befehl, argumente, { cwd: f.dir, env: { ...env, PARLWIN_QUELLE_PROJEKT: 'synthetisch', PARLWIN_COMPOSE_BELEG: beleg, PARLWIN_COMPOSE_NODE: process.execPath, PARLWIN_COMPOSE_KONFIG: konfig, PATH: `${bin}${path.delimiter}${process.env.PATH}` }, encoding: 'utf8' })
    expect(r.status).not.toBe(0)
    expect(fs.existsSync(beleg), r.stderr).toBe(true)
    expect(JSON.parse(fs.readFileSync(beleg, 'utf8')).services.probe.environment.MARKER).toBe('standard')
  })

  it('führt die Aufnahme und den Rückgabewert jedes Stacks im Inventar', async () => {
    const m = await laden()
    gegenstellen(m)
    await lauf(m)
    const ids = JSON.parse(fs.readFileSync(path.join(ablage, 'inventar.json'), 'utf8')).map((t) => t.id)
    expect(ids).toContain('bild:aufnahme')
    expect(ids).toContain('pw:chromium:lauf')
    expect(ids).toContain('composer-audit:gruppe')
  })

  it('führt Lint im vollständigen Inventar einmal als reguläre lokale Gruppe aus', async () => {
    const m = await laden()
    const protokoll = gegenstellen(m)
    expect(m.GRUPPEN).toContain('lint')
    await lauf(m)
    const ids = JSON.parse(fs.readFileSync(path.join(ablage, 'inventar.json'), 'utf8')).map((t) => t.id)
    expect(ids.filter((id) => id === 'lint:gruppe')).toHaveLength(1)
    expect(protokoll.gruppen.filter((g) => g === 'lint')).toEqual(['lint'])
    expect(ende('lint:gruppe').ergebnis).toBe('bestanden')
  })

  it('führt neue PHP-Fälle schon vor ihrer ersten Ausführung im Inventar und erhält offene Pflichten', async () => {
    const m = await laden()
    gegenstellen(m)
    const id = 'php-unit:NeuerTest::testNeuePflicht'
    m.abh.einzelInventar = async () => [id]
    const r = await m.schlussregression(WAECHTER, 'q1', { neu: true, gruppen: ['php-unit'], bildZiel: null })
    expect(JSON.parse(fs.readFileSync(path.join(ablage, 'inventar.json'), 'utf8')).map((t) => t.id)).toContain(id)
    expect(r.ausstehend).toBe(1)
    expect(r.freigegeben).toBe(false)
  })

  it('sammelt das Inventar aus PHPUnit und Vitest und lehnt eine leere Sammlung ab', async () => {
    const m = await laden()
    m.abh.phpTestBildBauen = async () => ({ code: 0 })
    m.abh.ausfuehren = async (_cmd, args, optionen = {}) => {
      const ziel = args.find((a) => a.startsWith('--json='))
      if (ziel) fs.writeFileSync(ziel.slice(7), JSON.stringify([{ file: path.join(process.cwd(), 'neu.test.js'), name: 'Neuer Fall' }]))
      else optionen.zeile?.(' - OCA\\ParliamentWinterthur\\Tests\\NeuTest::testNeu#0')
      return { code: 0 }
    }
    expect(await m.einzelInventar()).toEqual([
      'php-pdf:NeuTest::testNeu with data set #0', 'php-unit:NeuTest::testNeu with data set #0',
      'php-live:NeuTest::testNeu with data set #0', 'js:neu.test.js::Neuer Fall',
    ])
    m.abh.ausfuehren = async () => ({ code: 0 })
    await expect(m.einzelInventar()).rejects.toThrow('Inventar fehlt')
  })

  it('Einzelaufrufe behalten Filter, Bereich und Wiederaufnahme', async () => {
    const { auswahl } = await import('../../../../tests/regression/direkt.mjs')
    expect(auswahl(['php-unit', '--from', '7', '--to', '9', '--resume', '--', '--filter', 'Budget.*Import', '--verbose'])).toEqual({
      gruppen: ['php-unit'], optionen: ['--from', '7', '--to', '9'],
      werkzeug: ['--filter', 'Budget.*Import', '--verbose'],
    })
    expect(() => auswahl(['js', '--', '-t'])).toThrow('braucht einen Wert')
  })

  it('der direkte Aufruf übernimmt JUnit aus dem tatsächlich konfigurierten Verzeichnis', () => {
    const privat = path.join(ablage, 'direkt-junit')
    fs.mkdirSync(privat)
    fs.copyFileSync(new URL('../../../../tests/regression/direkt.mjs', import.meta.url), path.join(privat, 'direkt.mjs'))
    fs.writeFileSync(path.join(privat, 'hilfen.mjs'), `export const WURZEL = ${JSON.stringify(privat)}\n`)
    fs.mkdirSync(path.join(privat, 'tests'))
    fs.writeFileSync(path.join(privat, 'tests', 'regression.mjs'), [
      "import fs from 'node:fs'",
      "import path from 'node:path'",
      "fs.mkdirSync(process.env.PARLWIN_JUNIT_DIR, { recursive: true })",
      "fs.writeFileSync(path.join(process.env.PARLWIN_JUNIT_DIR, 'php-unit.xml'), '<testsuite tests=\"1\" failures=\"0\"/>')",
    ].join('\n'))
    const quelle = path.join(privat, 'eigene-berichte')
    const ziel = path.join(privat, 'angeforderter-bericht.xml')
    const r = spawnSync(process.execPath, [path.join(privat, 'direkt.mjs'), 'php-unit'], {
      cwd: privat, encoding: 'utf8',
      env: { ...process.env, PARLWIN_JUNIT_DIR: quelle, PARLWIN_DIREKT_JUNIT: ziel },
    })
    expect(fs.readFileSync(path.join(quelle, 'php-unit.xml'), 'utf8')).toContain('tests="1"')
    expect(r.status, r.stderr).toBe(0)
    expect(fs.readFileSync(ziel, 'utf8')).toBe(fs.readFileSync(path.join(quelle, 'php-unit.xml'), 'utf8'))
  })

  it('direkte E2E-Aufrufe erhalten genaue Abschnitts-IDs und den Bereich', async () => {
    const { auswahl } = await import('../../../../tests/regression/direkt.mjs')
    expect(auswahl(['e2e', '--', '--nur', 'aufbau:app,int:websocket', '--from', 'int:websocket', '--to', 'int:websocket', '--resume'])).toEqual({
      gruppen: ['e2e'], optionen: ['--from', 'int:websocket', '--to', 'int:websocket'],
      werkzeug: [], abschnitte: ['aufbau:app', 'int:websocket'],
    })
    expect(() => auswahl(['e2e', '--', '--nur'])).toThrow('braucht einen Wert')
  })

  it('direkte Abschnittswahl führt genau gewählte Abschnitte und behält das vollständige Inventar', async () => {
    vi.stubEnv('PARLWIN_DIREKT_ABSCHNITTE', JSON.stringify(['aufbau:app', 'int:ziel']))
    try {
      const m = await laden()
      gegenstellen(m)
      const aufgerufen = []
      m.abh.stack.abschnittListe = () => [
        { id: 'aufbau:app', gesamtlauf: true, requires: [] },
        { id: 'int:ziel', gesamtlauf: true, requires: ['aufbau:app'] },
        { id: 'int:nachbar', gesamtlauf: true, requires: [] },
        { id: 'int:playwright', gesamtlauf: true, requires: [] },
      ]
      m.abh.stack.abschnitte = async (_browser, ids, ereignis) => {
        aufgerufen.push(...ids)
        const ergebnisse = {}
        for (const id of ids) {
          ereignis({ ereignis: 'beginn', id })
          const e = { ereignis: 'ende', id, ergebnis: 'bestanden', sekunden: 0 }
          ereignis(e)
          ergebnisse[id] = e
        }
        return { code: 0, ergebnisse }
      }
      const r = await m.schlussregression(WAECHTER, 'q1', { neu: true, gruppen: ['int', 'aufbau'], bildZiel: null })
      expect(aufgerufen).toEqual(['aufbau:app', 'int:ziel'])
      const inventar = JSON.parse(fs.readFileSync(path.join(ablage, 'inventar.json'), 'utf8'))
      expect(inventar.map((t) => t.id)).toEqual(expect.arrayContaining(['aufbau:app', 'int:ziel', 'int:nachbar', PW_TEST.id]))
      expect(r.rot).toBe(0)
      expect(r.ausstehend).toBe(0)
      expect(r.freigegeben).toBe(false)
    } finally { vi.unstubAllEnvs() }
  })

  it('direkte Playwright-Auswahl verwendet die native Sammlung und erhält ungewählte Nachbarn im Inventar', async () => {
    vi.stubEnv('PARLWIN_DIREKT_PLAYWRIGHT', JSON.stringify(['a.spec.js', '--grep', 'gewählt', '--project', 'chromium']))
    try {
      const m = await laden()
      gegenstellen(m)
      const ziel = { ...PW_TEST, id: 'pw:chromium:a.spec.js::gewählt', pfad: ['a.spec.js', 'gewählt'] }
      const gesammelt = []
      m.abh.stack.playwrightInventar = async (_browser, _projekte, optionen) => {
        gesammelt.push(optionen.argumente || [])
        return optionen.argumente?.length ? [ziel] : [PW_TEST, ziel]
      }
      const ausgefuehrt = []
      m.abh.stack.playwright = async (_browser, { auswahl, argumente, ereignis }) => {
        ausgefuehrt.push({ auswahl, argumente })
        ereignis({ ereignis: 'beginn', id: ziel.id })
        ereignis({ ereignis: 'ende', id: ziel.id, ergebnis: 'bestanden', dauer_ms: 1 })
        return { code: 0 }
      }
      const r = await m.schlussregression(WAECHTER, 'q1', { neu: true, gruppen: ['pw'], bildZiel: null })
      expect(gesammelt).toEqual([[], ['a.spec.js', '--grep', 'gewählt', '--project', 'chromium']])
      expect(ausgefuehrt).toEqual([{ auswahl: [ziel.pfad], argumente: ['a.spec.js', '--grep', 'gewählt', '--project', 'chromium'] }])
      expect(JSON.parse(fs.readFileSync(path.join(ablage, 'inventar.json'), 'utf8')).map((t) => t.id)).toContain(PW_TEST.id)
      expect(r.ausstehend).toBe(0)
      expect(r.freigegeben).toBe(false)
    } finally { vi.unstubAllEnvs() }
  })

  it('der tatsächliche Playwright-Aufruf erhält Bericht, genaue Auswahl und ursprünglichen Fehler', async () => {
    vi.resetModules()
    const stack = await import('../../../../tests/regression/stack.mjs')
    const aufrufe = []
    stack.werkzeug.lesen = (cmd, args) => ({ code: 0, stderr: '', stdout: cmd === 'bash' ? 'NEXTCLOUD_DB_PASSWORD=fixture\n' : args.includes('ps') ? 'pw-fixture\n' : '' })
    stack.werkzeug.ausfuehren = async (cmd, args, optionen = {}) => {
      aufrufe.push([cmd, ...args])
      if (args.includes('test')) {
        optionen.zeile?.('##PWJ ' + JSON.stringify({ ereignis: 'ende', id: PW_TEST.id, ergebnis: 'rot', fehler: ['Ursprünglicher Fehler'], dauer_ms: 7 }), 'stdout')
        return { code: 1 }
      }
      return { code: 0 }
    }
    const ereignisse = []
    const r = await stack.playwright('chromium', {
      projekte: ['chromium'], auswahl: [PW_TEST.pfad], phase: 'direkt',
      argumente: ['--grep', 'ein Test', '--project', 'chromium', '--reporter', 'dot', '--timeout', '12345'],
      ereignis: (e) => ereignisse.push(e),
    })
    expect(r.code).toBe(1)
    expect(ereignisse).toEqual([expect.objectContaining({ ergebnis: 'rot', fehler: ['Ursprünglicher Fehler'], dauer_ms: 7 })])
    const befehl = aufrufe.find((a) => a.includes('playwright') && a.includes('test'))
    expect(befehl).toContain('PW_AUSWAHL=/work/auswahl.json')
    expect(befehl).toContain('dot,junit,./journal-reporter.js')
    expect(befehl).toContain('12345')
    expect(befehl).not.toContain('--grep')
    expect(befehl.filter((a) => a === '--project')).toHaveLength(1)
    expect(JSON.parse(fs.readFileSync(path.join(ablage, 'parlwin_e2e_chromium', 'auswahl-direkt.json'), 'utf8'))).toEqual([PW_TEST.pfad])
  })

  it('eine eingegrenzte Reparatur behält erfolgreiche Fälle aus der vorherigen Runde im Urteil', async () => {
    const m = await laden()
    gegenstellen(m)
    const a = 'php-unit:BeispielTest::testA'
    const b = 'php-unit:BeispielTest::testB'
    m.abh.einzelInventar = async () => [a, b]
    let erster = true
    const ausgefuehrt = []
    m.abh.gruppeAusfuehren = async (lauf, _gruppe, { filter }) => {
      ausgefuehrt.push(filter)
      for (const id of filter) lauf.ende(id, erster && id === b ? 'rot' : 'bestanden')
      lauf.ende('php-unit:gruppe', erster ? 'rot' : 'bestanden')
      return erster ? 1 : 0
    }
    const r1 = await m.schlussregression(WAECHTER, 'q1', { neu: true, gruppen: ['php-unit'], bildZiel: null })
    expect(r1.rot).toBeGreaterThan(0)
    erster = false
    m.abh.quellIdentitaet = () => 'q2'
    const r2 = await m.schlussregression(WAECHTER, 'q2', { gruppen: ['php-unit'], bildZiel: null })
    expect(ausgefuehrt[1]).toEqual([b])
    expect(r2.rot).toBe(0)
    expect(r2.ausstehend).toBe(0)
  })

  it('die Betriebssystem-Sperre weist einen zweiten Lauf ab und gibt nach Ende wieder frei', async () => {
    await laden()
    const { sperreNehmen } = await import('../../../../tests/regression/journal.mjs')
    const freigeben = await sperreNehmen()
    try {
      await expect(sperreNehmen()).rejects.toThrow('Ein anderer Lauf')
    } finally {
      await freigeben()
    }
    const nochmals = await sperreNehmen()
    await nochmals()
  })

  it('die Doppelprüfung ändert nur eigene Quellen und prüft die tatsächlich gewählte Kopie', async () => {
    const { projektKopie, schalterAnwenden, kopiePruefen } = await import('../../../../tests/regression/kopie.mjs')
    const quelle = path.join(ablage, 'quelle')
    const ziel = path.join(ablage, 'variante')
    fs.mkdirSync(quelle)
    fs.writeFileSync(path.join(quelle, 'quelle.mjs'), 'export const zahl = 2\n', { mode: 0o755 })
    const manifest = projektKopie(ziel, { quelle, dateien: ['quelle.mjs'], pakete: false })
    schalterAnwenden(ziel, [['zahl', 'quelle.mjs', 1, '= 2', '= 1']], manifest)
    kopiePruefen(manifest)
    expect(fs.readFileSync(path.join(quelle, 'quelle.mjs'), 'utf8')).toBe('export const zahl = 2\n')
    expect((await import(path.join(ziel, 'quelle.mjs'))).zahl).toBe(1)
    expect(fs.statSync(path.join(ziel, 'quelle.mjs')).mode & 0o777).toBe(0o755)
    fs.writeFileSync(path.join(ziel, 'quelle.mjs'), 'export const zahl = 3\n')
    expect(() => kopiePruefen(manifest)).toThrow('Variante änderte sich')
    fs.symlinkSync(path.join(quelle, 'quelle.mjs'), path.join(quelle, 'alias.js'))
    expect(() => projektKopie(path.join(ablage, 'alias'), { quelle, dateien: ['alias.js'], pakete: false })).toThrow('symbolischen Link')
  })

  it.each(['Aufbau', 'Inventar'])('führt unabhängige PHP- und JS-Phasen vor und nach einem Fehler beim Browser-%s aus und speichert alle Ergebnisse', async (fehlerOrt) => {
    const privat = path.join(ablage, 'projekt')
    const module = path.join(privat, 'tests', 'regression')
    fs.mkdirSync(module, { recursive: true })
    fs.copyFileSync(new URL('../../../../tests/regression.mjs', import.meta.url), path.join(privat, 'tests', 'regression.mjs'))
    const ursprung = new URL('../../../../tests/regression/', import.meta.url)
    for (const name of fs.readdirSync(ursprung).filter(name => name.endsWith('.mjs'))) {
      fs.copyFileSync(new URL(name, ursprung), path.join(module, name))
    }
    fs.writeFileSync(path.join(privat, '.gitignore'), 'node_modules\nparlwin/vendor\n')
    fs.mkdirSync(path.join(privat, 'parlwin', 'vendor'), { recursive: true })
    fs.symlinkSync(fs.realpathSync(new URL('../../../../node_modules', import.meta.url)), path.join(privat, 'node_modules'))
    for (const args of [['init', '--quiet'], ['add', '--', '.']]) {
      const r = spawnSync('git', args, { cwd: privat, encoding: 'utf8' })
      expect(r.status, r.stderr).toBe(0)
    }
    const m = await import(path.join(privat, 'tests', 'regression.mjs'))
    m.abh.quellIdentitaet = () => 'q1'
    m.abh.laufzeitIdentitaet = () => 'fixture-laufzeit'
    const reihenfolge = []
    const gruppen = []
    m.abh.ausfuehren = async (cmd, args, optionen) => {
      if (cmd === 'git') {
        const r = spawnSync(cmd, args, { cwd: optionen.cwd, env: { ...process.env, ...optionen.env }, encoding: 'utf8', timeout: 10000, maxBuffer: 4 * 1024 * 1024 })
        expect(r.error).toBeUndefined()
        expect(r.status, r.stderr).toBe(0)
        return { code: r.status }
      }
      if (cmd === 'docker' && args.includes('build')) return { code: 0 }
      expect(cmd).toBe('bash')
      const gruppe = args[1]
      expect(['js', 'php-unit']).toContain(gruppe)
      reihenfolge.push(gruppe)
      gruppen.push(gruppe)
      const name = `probe${gruppen.length}`
      if (gruppe === 'js') {
        const id = `js:probe.test.js::${name}`
        optionen.zeile('##VTJ ' + JSON.stringify({ ereignis: 'beginn', id }))
        optionen.zeile('##VTJ ' + JSON.stringify({ ereignis: 'ende', id, ergebnis: 'bestanden' }))
      } else {
        optionen.zeile(`##teamcity[testStarted name='${name}' locationHint='ProbeTest::${name}']`)
        optionen.zeile(`##teamcity[testFinished name='${name}']`)
      }
      return { code: 0 }
    }
    const meldung = `Belegter Fehler beim Browser-${fehlerOrt}`
    const aufbauen = vi.fn(async () => {
      reihenfolge.push('Aufbau')
      if (fehlerOrt === 'Aufbau') throw new Error(meldung)
    })
    const inventar = vi.fn(async () => { throw new Error(meldung) })
    const browserLauf = vi.fn(async () => { throw new Error('Browserlauf trotz fehlgeschlagener Vorbereitung') })
    m.abh.stack = { aufbauen, playwrightInventar: inventar, zustandHerstellen: browserLauf, abschnitte: browserLauf, playwright: browserLauf }
    const phasen = [
      { name: 'js-vorher', vitest: {} },
      { name: 'php-vorher', php: { filter: 'ProbeTest' } },
      { name: 'browser-eins', e2e: {} },
      { name: 'php-nachher', php: { filter: 'ProbeTest' } },
      { name: 'js-nachher', vitest: {} },
      { name: 'integration-nachher', int: ['int:probe'] },
      { name: 'browser-zwei', e2e: {} },
    ]
    const plan = path.join(ablage, 'aufbaufehler-plan.json')
    fs.writeFileSync(plan, JSON.stringify({ name: 'Unabhängige Phasen', schalter: [], phasen }))
    expect(await m.doppelpruefung(plan, WAECHTER, { quelle: 'q1' })).toBe(false)
    expect(reihenfolge).toEqual(['js', 'php-unit', 'Aufbau', 'php-unit', 'js'])
    expect(aufbauen).toHaveBeenCalledTimes(1)
    expect(inventar).toHaveBeenCalledTimes(fehlerOrt === 'Inventar' ? 1 : 0)
    expect(browserLauf).not.toHaveBeenCalled()
    const stand = JSON.parse(fs.readFileSync(path.join(ablage, 'doppelpruefung-ergebnis.json'), 'utf8'))
    expect(stand.abgeschlossen).toBe(true)
    expect(stand.sauber).toBe(false)
    expect(stand.phasen.map(p => p.phase)).toEqual(phasen.map(p => p.name))
    for (const name of ['js-vorher', 'php-vorher', 'php-nachher', 'js-nachher']) {
      expect(stand.phasen.find(p => p.phase === name).befunde, name).toEqual([])
    }
    for (const name of ['browser-eins', 'integration-nachher', 'browser-zwei']) {
      expect(stand.phasen.find(p => p.phase === name).befunde, name).toContain(`Fehler der Beweisphase: ${meldung}`)
    }
    const checkpoints = journal()
    expect(checkpoints.filter(e => e.ereignis === 'doppelpruefung').map(e => e.phase)).toEqual(phasen.map(p => p.name))
    expect(checkpoints.filter(e => e.ereignis === 'ende' && ['js:gruppe', 'php-unit:gruppe'].includes(e.id))).toHaveLength(4)
  })

  it('schreibt das Urteil über die Tests ins Journal, bevor die Aufnahme beginnt', async () => {
    const m = await laden()
    const p = gegenstellen(m)
    const r = await lauf(m)
    const urteil = p.journalBeiAufnahme.filter((e) => e.ereignis === 'urteil')
    expect(urteil, 'kein Urteil im Journal, als die Aufnahme begann').toHaveLength(1)
    expect(urteil[0].tests_gruen).toBe(true)
    expect(urteil[0].zahlen.rot).toBe(0)
    expect(ende('bild:aufnahme').ergebnis).toBe('bestanden')
    expect(ende('pw:chromium:lauf').ergebnis).toBe('bestanden')
    expect(r.freigegeben).toBe(true)
  })

  it('startet für eine reine PHP-Auswahl keinen Nextcloud-Stack und behält das volle Inventar', async () => {
    const m = await laden()
    const p = gegenstellen(m)
    m.abh.stack.aufbauen = vi.fn(async () => ({}))
    const inventar = vi.spyOn(m.abh.stack, 'playwrightInventar')
    const r = await m.schlussregression(WAECHTER, 'q1', {
      neu: true,
      von: 'php-unit:gruppe',
      bis: 'php-unit:gruppe',
      bildZiel: null,
    })
    expect(m.abh.stack.aufbauen).not.toHaveBeenCalled()
    expect(inventar).toHaveBeenCalledWith('chromium', ['chromium', 'firefox', 'iphone'], { ohneStack: true })
    expect(p.gruppen).toEqual(['php-unit'])
    expect(p.aufnahmen).toBe(0)
    expect(r.teil).toBe(true)
    expect(r.freigegeben).toBe(false)
    const ids = JSON.parse(fs.readFileSync(path.join(ablage, 'inventar.json'), 'utf8')).map((t) => t.id)
    expect(ids).toContain(PW_TEST.id)
    expect(ids).toContain('bild:aufnahme')
  })

  it('setzt nach einem Abbruch in der Aufnahme nur mit der Aufnahme fort', async () => {
    const erster = await laden()
    const p1 = gegenstellen(erster, { bild: () => new Promise(() => {}) })
    void lauf(erster)
    await vi.waitFor(() => expect(p1.aufnahmen).toBe(1))
    expect(journal().filter((e) => e.ereignis === 'urteil')).toHaveLength(1)

    const zweiter = await laden()
    const p2 = gegenstellen(zweiter)
    const r = await lauf(zweiter, false)
    expect(p2.gruppen, 'die Tests liefen nach dem Abbruch ein zweites Mal').toEqual([])
    expect(p2.aufnahmen).toBe(1)
    expect(r.freigegeben).toBe(true)
  })

  it('gibt nicht frei, wenn die Aufnahme kein Bild liefert', async () => {
    const m = await laden()
    gegenstellen(m, { bild: async () => ({ code: 0, bilder: 0 }) })
    const r = await lauf(m)
    expect(ende('bild:aufnahme').ergebnis).toBe('rot')
    expect(ende('bild:aufnahme').fehler).toBe('Aufnahme lieferte kein Bild')
    expect(r.freigegeben).toBe(false)
  })

  it('gibt nicht frei, wenn die Aufnahme nicht mit 0 endet', async () => {
    const m = await laden()
    gegenstellen(m, { bild: async () => ({ code: 1, bilder: 5 }) })
    const r = await lauf(m)
    expect(ende('bild:aufnahme').ergebnis).toBe('rot')
    expect(r.freigegeben).toBe(false)
  })

  it('gibt nicht frei, wenn sich der Quellstand während des Laufs ändert', async () => {
    const m = await laden()
    gegenstellen(m, { quelleEnde: 'q2' })
    const r = await lauf(m)
    expect(r.freigegeben).toBe(false)
    expect(journal().find((e) => e.ereignis === 'fertig').quelle_gleich).toBe(false)
    expect(fs.existsSync(path.join(ablage, 'gruppen-gruen.json'))).toBe(false)
  })

  it('hält die Hashes fest, die jede Gruppe vor ihrem Start hatte', async () => {
    const m = await laden()
    const aufrufe = new Map()
    gegenstellen(m, {
      hash: (g) => {
        aufrufe.set(g, (aufrufe.get(g) || 0) + 1)
        return aufrufe.get(g) === 1 ? `start-${g}` : `spaet-${g}`
      },
    })
    const r = await lauf(m)
    expect(r.freigegeben).toBe(true)
    const gruen = JSON.parse(fs.readFileSync(path.join(ablage, 'gruppen-gruen.json'), 'utf8'))
    for (const g of ['php-pdf', 'php-unit', 'js', 'compose']) expect(gruen[g].hash).toBe(`start-${g}`)
  })

  it('führt php-live, audit und composer-audit auch mit unverändertem Hash aus', async () => {
    const m = await laden()
    const gruen = Object.fromEntries(m.GRUPPEN.map((g) => [g, { hash: `h-${g}`, zeit: '2000-01-01T00:00:00.000Z' }]))
    fs.writeFileSync(path.join(ablage, 'gruppen-gruen.json'), JSON.stringify(gruen))
    const p = gegenstellen(m)
    await lauf(m)
    expect(p.gruppen).toEqual(expect.arrayContaining(['php-live', 'audit', 'composer-audit']))
    for (const g of ['php-pdf', 'php-unit', 'js', 'compose']) expect(p.gruppen, `${g} lief trotz unverändertem Hash`).not.toContain(g)
  })

  it('wertet den Rückgabewert von Playwright aus: ein Lauf mit grünen Tests und Code 1 ist rot', async () => {
    const m = await laden()
    gegenstellen(m, { pwCode: 1 })
    const r = await lauf(m)
    expect(ende(PW_TEST.id).ergebnis).toBe('bestanden')
    expect(ende('pw:chromium:lauf').ergebnis).toBe('rot')
    expect(ende('pw:chromium:lauf').fehler).toBe('Playwright endete mit 1')
    expect(r.freigegeben).toBe(false)
  })
})

describe('Doppelprüfung: Rückgabewert von Playwright gegen die Tests', () => {
  beforeEach(() => {
    ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-regression-'))
    umgebung = { ablage: process.env.PARLWIN_REGRESSION_ABLAGE }
    process.env.PARLWIN_REGRESSION_ABLAGE = ablage
  })

  afterEach(() => {
    if (umgebung.ablage === undefined) delete process.env.PARLWIN_REGRESSION_ABLAGE
    else process.env.PARLWIN_REGRESSION_ABLAGE = umgebung.ablage
    fs.rmSync(ablage, { recursive: true, force: true })
  })

  const phase = { name: 'aus', rot: [PW_TEST.id] }

  it('nimmt einen roten Lauf mit rotem Test als erwartet hin, ohne Eintrag in der Datei', async () => {
    const { erwartungPruefen } = await laden()
    const ergebnisse = new Map([[PW_TEST.id, { ergebnis: 'rot' }], ['pw:chromium:lauf', { ergebnis: 'rot', fehler: 'Playwright endete mit 1', tests: 1, rot_tests: 1 }]])
    expect(erwartungPruefen(phase, ergebnisse)).toEqual([])
  })

  it('meldet einen roten Lauf ohne roten Test', async () => {
    const { erwartungPruefen } = await laden()
    const ergebnisse = new Map([[PW_TEST.id, { ergebnis: 'bestanden' }], ['pw:chromium:lauf', { ergebnis: 'rot', fehler: 'Playwright endete mit 1', tests: 1, rot_tests: 0 }]])
    expect(erwartungPruefen({ name: 'an' }, ergebnisse)).toEqual(['pw:chromium:lauf ist rot (Playwright endete mit 1) bei 0 roten von 1 Tests'])
  })

  it('meldet einen grünen Lauf mit rotem Test', async () => {
    const { erwartungPruefen } = await laden()
    const ergebnisse = new Map([[PW_TEST.id, { ergebnis: 'rot' }], ['pw:chromium:lauf', { ergebnis: 'bestanden', tests: 1, rot_tests: 1 }]])
    expect(erwartungPruefen(phase, ergebnisse)).toEqual(['pw:chromium:lauf ist bestanden bei 1 roten von 1 Tests'])
  })
})

describe('Doppelprüfung: PHPUnit sieht die umgeschalteten Dateien', () => {
  beforeEach(() => {
    // Die vollständigen Quellkopien benötigen Platz auf dem Projektdateisystem.
    const basis = path.join(process.cwd(), 'tests/.regression')
    fs.mkdirSync(basis, { recursive: true })
    ablage = fs.mkdtempSync(path.join(basis, 'parlwin-np-int-'))
    umgebung = { ablage: process.env.PARLWIN_REGRESSION_ABLAGE }
    process.env.PARLWIN_REGRESSION_ABLAGE = ablage
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    if (umgebung.ablage === undefined) delete process.env.PARLWIN_REGRESSION_ABLAGE
    else process.env.PARLWIN_REGRESSION_ABLAGE = umgebung.ablage
    vi.restoreAllMocks()
    fs.rmSync(ablage, { recursive: true, force: true })
  })

  // Echte Kopie aller Projektdateien samt parlwin/vendor (21 MB) und eigener Git-Wurzel: allein 4,1 s, unter Last über 5 s.
  it('führt die Handshake-Prüfung mit der privaten Realtime-Quelle auch in der positiven Phase aus', async () => {
    const m = await laden()
    m.abh.quellIdentitaet = () => 'q1'
    const pfad = 'realtime-server/server.js'
    const quelle = fs.readFileSync(path.join(__dirname, '../../../../', pfad), 'utf8')
    const ersteZeile = quelle.split('\n')[0]
    const datei = path.join(ablage, 'realtime-plan.json')
    fs.writeFileSync(datei, JSON.stringify({ name: 'Realtime-Quelle', schalter: [['realtime', pfad, 1, ersteZeile, ersteZeile, 'alle']], phasen: [
      { name: 'an', schalter: [], int: ['int:websocket-appfreigabe'], gruen: ['int:websocket-appfreigabe'] },
    ] }))
    const geladen = []
    const abschnitte = []
    m.abh.stack = {
      aufbauen: async () => ({}),
      abschnittListe: () => [{ id: 'int:websocket-appfreigabe', requires: ['aufbau:benutzer'], gesamtlauf: true }],
      zustandHerstellen: async (_browser, name, tausch) => {
        expect(name).toBe('s1')
        const t = tausch.find((t) => t.dienst === 'parlwin-realtime')
        expect(t?.ziel).toBe('server.js')
        geladen.push(fs.readFileSync(t.quelle, 'utf8'))
      },
      abschnitte: async (_browser, ids, ereignis) => {
        abschnitte.push(ids)
        ereignis({ ereignis: 'beginn', id: ids[0] })
        ereignis({ ereignis: 'ende', id: ids[0], ergebnis: 'bestanden', sekunden: 1 })
        return { code: 0 }
      },
    }
    const sauber = await m.doppelpruefung(datei, WAECHTER, { quelle: 'q1' })
    expect(sauber, fs.readFileSync(path.join(ablage, 'doppelpruefung-ergebnis.json'), 'utf8')).toBe(true)
    expect(abschnitte).toEqual([['int:websocket-appfreigabe']])
    expect(geladen).toEqual([quelle])
  }, 60_000)

  it('baut das PHP-Testimage in jeder Phase neu, bevor PHPUnit läuft', async () => {
    const { doppelpruefungPhpOptionen } = await laden()
    const optionen = doppelpruefungPhpOptionen('(SyncCommandTest)')
    // tests/php-suite.sh baut das Image, das das Projekt hineinkopiert, nur
    // ohne PARLWIN_PHP_TEST_GEBAUT=1 neu.
    expect(optionen.env.PARLWIN_PHP_TEST_GEBAUT).toBe('0')
    expect(optionen.werkzeug).toEqual(['--filter', '(SyncCommandTest)'])
    const quelle = fs.readFileSync(path.join(__dirname, '../../../../tests/regression.mjs'), 'utf8')
    expect(quelle).toContain("gruppeAusfuehren(lauf, 'php-unit', doppelpruefungPhpOptionen(phase.php.filter))")
    const suite = fs.readFileSync(path.join(__dirname, '../../../../tests/php-suite.sh'), 'utf8')
    expect(suite).toMatch(/if \[\[ "\$\{PARLWIN_PHP_TEST_GEBAUT:-0\}" != "1" \]\]; then/)
  })
})
