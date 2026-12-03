// @vitest-environment node
/**
 * Die Reparaturrunde des Testlaufs (tests/regression.mjs) führt nur die roten
 * Tests aus, mit genau den Vorgängern, die sie brauchen.
 *
 * - Ein Playwright-Test, der auf dem Ergebnis eines anderen Tests seiner Datei
 *   aufbaut, nennt diesen als Annotation `braucht`. Das Inventar führt die
 *   Abhängigkeit, und die Reparaturrunde nimmt den Vorgänger mit.
 * - Ein roter vitest-Fall läuft in der Reparaturrunde allein, mit seiner Datei
 *   und seinem Namen aus der Kennung `js:<datei>::<voller Name>`.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const WAECHTER = { stackErlaubt: () => ({ erlaubt: false, grund: 'Komponententest' }), lokalErlaubt: () => true, projekte: new Set() }
const pw = (titel, braucht = []) => ({ id: `pw:chromium:a.spec.js::Ablauf › ${titel}`, projekt: 'chromium', pfad: ['a.spec.js', 'Ablauf', titel], requires: braucht.map((b) => `pw:chromium:a.spec.js::Ablauf › ${b}`) })
const ANLEGEN = pw('4: legt an')
const LESEN = pw('5: liest', ['4: legt an'])
const ANDERS = pw('0: unabhängig')

let ablage
let umgebung

beforeEach(() => {
  ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-reparatur-'))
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

describe('Playwright: Abhängigkeiten zwischen Tests', () => {
  it('das Inventar liest die Annotation «braucht» als Voraussetzung', async () => {
    vi.resetModules()
    const stack = await import('../../../../tests/regression/stack.mjs')
    const bericht = {
      suites: [{ title: 'a.spec.js', suites: [{ title: 'Ablauf', specs: [
        { title: '4: legt an', tests: [{ projectName: 'chromium', annotations: [] }] },
        { title: '5: liest', tests: [{ projectName: 'chromium', annotations: [{ type: 'braucht', description: '4: legt an' }] }] },
      ] }] }],
    }
    stack.werkzeug.lesen = (befehl) => ({ code: 0, stdout: befehl === 'bash' ? 'NEXTCLOUD_DB_PASSWORD=x\n' : 'abc\n', stderr: '' })
    stack.werkzeug.ausfuehren = async (befehl, argumente, optionen = {}) => {
      if (argumente.includes('--list')) optionen.zeile?.(JSON.stringify(bericht), 'stdout')
      return { code: 0 }
    }
    const tests = await stack.playwrightInventar('chromium', ['chromium'])
    expect(tests.find((t) => t.id === LESEN.id).requires).toEqual([ANLEGEN.id])
    expect(tests.find((t) => t.id === ANLEGEN.id).requires).toEqual([])
  })

  it('das Inventar lehnt eine Voraussetzung ab, die es nicht gibt', async () => {
    vi.resetModules()
    const stack = await import('../../../../tests/regression/stack.mjs')
    const bericht = { suites: [{ title: 'a.spec.js', specs: [{ title: '5: liest', tests: [{ projectName: 'chromium', annotations: [{ type: 'braucht', description: '4: gibt es nicht' }] }] }] }] }
    stack.werkzeug.lesen = (befehl) => ({ code: 0, stdout: befehl === 'bash' ? 'NEXTCLOUD_DB_PASSWORD=x\n' : 'abc\n', stderr: '' })
    stack.werkzeug.ausfuehren = async (befehl, argumente, optionen = {}) => {
      if (argumente.includes('--list')) optionen.zeile?.(JSON.stringify(bericht), 'stdout')
      return { code: 0 }
    }
    await expect(stack.playwrightInventar('chromium', ['chromium'])).rejects.toThrow('braucht «4: gibt es nicht»')
  })

  it('die Reparaturrunde nimmt den Vorgänger eines roten Tests mit', async () => {
    vi.resetModules()
    const m = await import('../../../../tests/regression.mjs')
    const auswahlen = []
    let runde = 0
    m.abh.phpTestBildBauen = async () => ({ code: 0 })
    m.abh.einzelInventar = async () => []
    m.abh.gruppenHash = (g) => `h-${g}`
    m.abh.quellIdentitaet = () => 'q1'
    m.abh.gruppeAusfuehren = async (lauf, g) => { lauf.beginn(`${g}:gruppe`); lauf.ende(`${g}:gruppe`, 'bestanden', {}); return 0 }
    m.abh.stack = {
      abschnittListe: () => [],
      aufbauen: async () => ({}),
      playwrightInventar: async () => [ANDERS, ANLEGEN, LESEN],
      zustandHerstellen: async () => 0,
      abschnitte: async () => ({ code: 0, ergebnisse: {} }),
      markenBestimmen: () => ({}),
      projektName: (b) => `test_${b}`,
      bild: async () => ({ code: 0, bilder: 1 }),
      playwright: async (browser, { auswahl, ereignis }) => {
        runde += 1
        auswahlen.push(auswahl)
        const gewaehlt = auswahl ? [ANDERS, ANLEGEN, LESEN].filter((t) => auswahl.some((p) => JSON.stringify(p) === JSON.stringify(t.pfad))) : [ANDERS, ANLEGEN, LESEN]
        for (const t of gewaehlt) {
          ereignis({ ereignis: 'beginn', id: t.id })
          ereignis({ ereignis: 'ende', id: t.id, ergebnis: runde === 1 && t === LESEN ? 'rot' : 'bestanden', dauer_ms: 1 })
        }
        return { code: runde === 1 ? 1 : 0 }
      },
    }
    const bildZiel = path.join(ablage, 'bilder')
    const erster = await m.schlussregression(WAECHTER, 'q1', { neu: true, bildZiel })
    expect(erster.freigegeben).toBe(false)
    await m.schlussregression(WAECHTER, 'q1', { neu: false, bildZiel })
    expect(auswahlen[1], 'die Reparaturrunde führt den roten Test ohne seinen Vorgänger aus').toEqual([ANLEGEN.pfad, LESEN.pfad])
    const inventar = JSON.parse(fs.readFileSync(path.join(ablage, 'inventar.json'), 'utf8'))
    expect(inventar.find((t) => t.id === LESEN.id).requires).toEqual([ANLEGEN.id])
  })

  it('multi-user-sharing.spec.js nennt die Vorgänger jedes Tests, der auf einem anderen aufbaut', () => {
    const quelle = fs.readFileSync(path.join(WURZEL, 'tests', 'e2e', 'multi-user-sharing.spec.js'), 'utf8')
    const braucht = (titel) => {
      const at = quelle.indexOf(`test('${titel}'`)
      expect(at, `kein Test «${titel}»`).toBeGreaterThan(-1)
      const kopf = quelle.slice(at, quelle.indexOf('async', at))
      return [...kopf.matchAll(/braucht\('([^']+)'\)/g)].map((x) => x[1])
    }
    expect(braucht('5: User2 sieht den Termin und bearbeitet ihn')).toEqual(['4: User1 legt einen Termin im geteilten Kalender an (CalDAV)'])
    expect(braucht('6+7: User3 und User1 sehen den bearbeiteten Termin')).toEqual(['5: User2 sieht den Termin und bearbeitet ihn'])
    expect(braucht('9: User2 sieht den geteilten Ordner und bearbeitet das Dokument')).toEqual(['8: User1 legt ein Dokument im geteilten Fraktionsordner an'])
    expect(braucht('10+11: User3 und User1 sehen den bearbeiteten Dokumentinhalt')).toEqual(['9: User2 sieht den geteilten Ordner und bearbeitet das Dokument'])
  })
})

describe('vitest: Reparaturrunde über die Kennung', () => {
  it('übergibt eine Auswahl über 128KiB vollständig an einen echten Kindprozess und erhält Datei und Namen jedes Falls', async () => {
    vi.resetModules()
    const m = await import('../../../../tests/regression.mjs')
    const datei = 'parlwin/src/js/tests/regression-reparatur.test.js'
    const filter = Array.from({ length: 1800 }, (_, i) => `js:${datei}::Gruppe > Fall ${i} ${'ausgewählt '.repeat(10)}`)
    expect(Buffer.byteLength(JSON.stringify(filter))).toBeGreaterThan(128 * 1024)
    let empfangen
    let prozess
    let argumente
    m.abh.laufzeitIdentitaet = () => 'fixture'
    m.abh.ausfuehren = async (_befehl, args, optionen) => {
      argumente = args
      const code = [
        `const m = await import(${JSON.stringify(new URL('../../../../tests/regression/vitest.mjs', import.meta.url).href)})`,
        'process.stdout.write(JSON.stringify(m.auswahlAusUmgebung()))',
      ].join('\n')
      prozess = spawnSync(process.execPath, ['--input-type=module', '-e', code, '--', ...args], {
        cwd: WURZEL, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, ...optionen.env },
      })
      expect(prozess.error?.code, 'die genaue Auswahl verhindert bereits den Prozessstart').toBeUndefined()
      expect(prozess.status, prozess.stderr).toBe(0)
      empfangen = JSON.parse(prozess.stdout)
      const id = filter[0]
      optionen.zeile('##VTJ ' + JSON.stringify({ ereignis: 'beginn', id }))
      optionen.zeile('##VTJ ' + JSON.stringify({ ereignis: 'ende', id, ergebnis: 'bestanden' }))
      return { code: 0 }
    }
    expect(await m.gruppeAusfuehren({ beginn() {}, ende() {} }, 'js', { filter })).toBe(0)
    expect(empfangen).toEqual(filter)
    expect(Math.max(...argumente.map(a => Buffer.byteLength(a)))).toBeLessThan(128 * 1024)
    const { auswahlLesen } = await import('../../../../tests/regression/vitest.mjs')
    expect(auswahlLesen(empfangen).get(path.join(WURZEL, datei))).toEqual(filter.map(id => id.split('::')[1].replaceAll(' > ', ' ')))
  })

  it('liest die genaue Auswahl nur aus ihrer Ablage und erhält die bisherige JSON-Umgebung', async () => {
    vi.resetModules()
    const { auswahlAusUmgebung } = await import('../../../../tests/regression/vitest.mjs')
    const ids = ['js:probe.test.js::Gruppe > Fall']
    expect(auswahlAusUmgebung({ PARLWIN_VITEST_AUSWAHL: JSON.stringify(ids) })).toEqual(ids)
    const datei = path.join(ablage, 'auswahl.json')
    fs.writeFileSync(datei, JSON.stringify(ids))
    expect(auswahlAusUmgebung({ PARLWIN_VITEST_AUSWAHL_DATEI: datei, PARLWIN_VITEST_AUSWAHL: '[]' })).toEqual(ids)
    const lesen = vi.spyOn(fs, 'readFileSync')
    lesen.mockClear()
    for (const verboten of [path.join(os.tmpdir(), 'fremde-auswahl.json'), path.join(ablage, '.env')]) {
      expect(() => auswahlAusUmgebung({ PARLWIN_VITEST_AUSWAHL_DATEI: verboten })).toThrow(/Testablage/)
    }
    expect(lesen).not.toHaveBeenCalled()
    lesen.mockRestore()
    fs.writeFileSync(datei, '{}')
    expect(() => auswahlAusUmgebung({ PARLWIN_VITEST_AUSWAHL_DATEI: datei })).toThrow('keine Liste von Fallkennungen')
  })

  it('übergibt PHPUnit den ausgewählten Filter einmal und erhält die übrigen Optionen', async () => {
    vi.resetModules()
    const m = await import('../../../../tests/regression.mjs')
    const id = 'php-unit:BeispielTest::testFall with data set #2'
    const aufrufe = []
    m.abh.phpTestBildBauen = async () => ({ code: 0 })
    m.abh.ausfuehren = async (_befehl, args, optionen) => {
      if (args.includes('--list-tests')) optionen.zeile(' - Beispiel\\Tests\\BeispielTest::testFall#2')
      else fs.writeFileSync(args.find(a => a.startsWith('--json=')).slice(7), JSON.stringify([{ file: path.join(WURZEL, 'probe.test.js'), name: 'Kontrolle' }]))
      return { code: 0 }
    }
    await m.einzelInventar()
    m.abh.laufzeitIdentitaet = () => 'fixture'
    m.abh.ausfuehren = async (_befehl, args, optionen) => { aufrufe.push({ args, env: optionen.env }); return { code: 0 } }
    for (const filter of [['--filter', 'BeispielTest'], ['--filter=BeispielTest']]) {
      await m.gruppeAusfuehren({ beginn() {}, ende() {} }, 'php-unit', {
        filter: [id], werkzeug: [...filter, '--exclude-filter', 'andererFall', '--debug'],
      })
    }
    for (const { args, env } of aufrufe) {
      expect(args.filter((a) => a === '--test-id-filter-file')).toEqual(['--test-id-filter-file'])
      expect(args).not.toContain('--filter')
      expect(args[args.indexOf('--test-id-filter-file') + 1]).toBe('/test/phpunit-auswahl.txt')
      expect(fs.readFileSync(env.PARLWIN_PHP_AUSWAHL_DATEI, 'utf8')).toBe('Beispiel\\Tests\\BeispielTest::testFall#2\n')
      expect(args).toContain('--exclude-filter')
      expect(args).toContain('andererFall')
      expect(args).toContain('--debug')
    }
  })

  it('wählt bei gleichen Testnamen nur den vollständigen Fall des Bereichs aus', async () => {
    vi.resetModules()
    const m = await import('../../../../tests/regression.mjs')
    const datei = 'parlwin/src/js/tests/regression-reparatur.test.js'
    let argumente
    let env
    m.abh.laufzeitIdentitaet = () => 'fixture'
    m.abh.ausfuehren = async (_befehl, args, optionen) => { argumente = args; env = optionen.env; return { code: 0 } }
    await m.gruppeAusfuehren({ beginn() {}, ende() {} }, 'js', {
      filter: [`js:${datei}::Gruppe A > speichert`],
      werkzeug: ['-t', 'speichert', '--reporter=verbose'],
    })
    const { auswahlAusUmgebung, spezifikationenWaehlen } = await import('../../../../tests/regression/vitest.mjs')
    const specs = spezifikationenWaehlen([{ moduleId: path.join(WURZEL, datei) }], auswahlAusUmgebung(env))
    const { createFileTask, interpretTaskModes } = await import('@vitest/runner/utils')
    const file = createFileTask(path.join(WURZEL, datei), WURZEL, 'fixture', 'forks')
    const a = { type: 'suite', name: 'Gruppe A', mode: 'run', file, tasks: [] }
    const b = { type: 'suite', name: 'Gruppe B', mode: 'run', file, tasks: [] }
    a.tasks = ['speichert', 'speichert weitere Daten'].map((name) => ({ type: 'test', name, mode: 'run', file, suite: a }))
    b.tasks = [{ type: 'test', name: 'speichert', mode: 'run', file, suite: b }]
    file.tasks = [a, b]
    interpretTaskModes(file, specs[0].testNamePattern, undefined, undefined, undefined, false, false, false)
    expect(a.tasks.map((t) => t.mode)).toEqual(['run', 'skip'])
    expect(b.tasks[0].mode).toBe('skip')
    expect(argumente).toContain('--reporter=verbose')
  })

  it('bindet native Namensfilter an ihre Datei und erhält die erfolgreichen Nachbarn anderer Dateien', async () => {
    vi.resetModules()
    const m = await import('../../../../tests/regression.mjs')
    const a = 'parlwin/src/js/tests/regression-reparatur.test.js'
    const b = 'parlwin/src/js/tests/regression-freigabe.test.js'
    let umgebung
    m.abh.laufzeitIdentitaet = () => 'fixture'
    m.abh.ausfuehren = async (_befehl, _args, optionen) => { umgebung = optionen.env; return { code: 0 } }
    await m.gruppeAusfuehren({ beginn() {}, ende() {} }, 'js', { filter: [`js:${a}::Gruppe > speichert`, `js:${b}::Gruppe > entfernt`] })
    const { createFileTask, interpretTaskModes } = await import('@vitest/runner/utils')
    const specs = [a, b].map((datei) => ({ moduleId: path.join(WURZEL, datei) }))
    const { auswahlAusUmgebung, spezifikationenWaehlen } = await import('../../../../tests/regression/vitest.mjs')
    spezifikationenWaehlen(specs, auswahlAusUmgebung(umgebung))
    const modi = specs.map((spec) => {
      const file = createFileTask(spec.moduleId, WURZEL, 'fixture', 'forks')
      const suite = { type: 'suite', name: 'Gruppe', mode: 'run', file, tasks: [] }
      suite.tasks = ['speichert', 'entfernt'].map((name) => ({ type: 'test', name, mode: 'run', file, suite }))
      file.tasks = [suite]
      interpretTaskModes(file, spec.testNamePattern, undefined, undefined, undefined, false, false, false)
      return suite.tasks.map((t) => t.mode)
    })
    expect(modi).toEqual([['run', 'skip'], ['skip', 'run']])
  })

  it('PHPUnit wählt einzelne nummerierte und benannte Datensätze ohne erfolgreiche Nachbarn', async () => {
    vi.resetModules()
    const { phpunitFilter } = await import('../../../../tests/regression.mjs')
    const filter = phpunitFilter(['php-unit:BeispielTest::testFall with data set #1', 'php-unit:BeispielTest::testFall with data set "Name/~"'])
    expect(filter.startsWith('~')).toBe(true)
    expect(filter.endsWith('~u')).toBe(true)
    const ausdruck = new RegExp(filter.slice(1, -2).replaceAll('\\~', '~'), 'u')
    expect(ausdruck.test('OCA\\Tests\\BeispielTest::testFall with data set #1')).toBe(true)
    expect(ausdruck.test('OCA\\Tests\\BeispielTest::testFall with data set "Name/~"')).toBe(true)
    for (const nachbar of ['BeispielTest::testFall with data set #0', 'BeispielTest::testFall with data set #10', 'BeispielTest::testFall', 'AnderesBeispielTest::testFall with data set #1']) expect(ausdruck.test('OCA\\Tests\\' + nachbar), nachbar).toBe(false)
  })

  it('hält einen erst in der PHPUnit-Zusammenfassung genannten Hinweis am betroffenen Fall fest', async () => {
    vi.resetModules()
    const m = await import('../../../../tests/regression.mjs')
    m.abh.laufzeitIdentitaet = () => 'fixture'
    const ergebnisse = new Map()
    m.abh.ausfuehren = async (_befehl, _args, { zeile }) => {
      zeile("##teamcity[testStarted name='testGeschaefteSyncAktualisiertNovemberbriefUndProtokolliertQuellfehler' locationHint='php_qn:///test/parlwin/tests/Command/SyncCommandTest.php::\\OCA\\ParliamentWinterthur\\Tests\\Command\\SyncCommandTest::testGeschaefteSyncAktualisiertNovemberbriefUndProtokolliertQuellfehler']")
      zeile("##teamcity[testFinished name='testGeschaefteSyncAktualisiertNovemberbriefUndProtokolliertQuellfehler']")
      zeile('1 test triggered 6 PHP warnings:')
      zeile('Triggered by:')
      zeile('* OCA\\ParliamentWinterthur\\Tests\\Command\\SyncCommandTest::testGeschaefteSyncAktualisiertNovemberbriefUndProtokolliertQuellfehler')
      return { code: 1 }
    }
    await m.gruppeAusfuehren({ beginn() {}, ende: (id, ergebnis) => ergebnisse.set(id, ergebnis) }, 'php-unit')
    expect(ergebnisse.get('php-unit:SyncCommandTest::testGeschaefteSyncAktualisiertNovemberbriefUndProtokolliertQuellfehler')).toBe('rot')
    expect(ergebnisse.get('php-unit:gruppe')).toBe('rot')
  })

  it('erhält erfolgreiche Nachbarn, die Vitest wegen der Auswahl nicht ausführt', async () => {
    vi.resetModules()
    const m = await import('../../../../tests/regression.mjs')
    const id = 'js:a.test.js::Gruppe > ausgewählt'
    const nachbar = 'js:a.test.js::Gruppe > unverändert'
    const ergebnisse = new Map()
    const begonnen = []
    m.abh.laufzeitIdentitaet = () => 'fixture'
    m.abh.ausfuehren = async (_befehl, _args, { zeile }) => {
      zeile(`##VTJ ${JSON.stringify({ ereignis: 'beginn', id })}`)
      zeile(`##VTJ ${JSON.stringify({ ereignis: 'ende', id, ergebnis: 'bestanden' })}`)
      zeile(`##VTJ ${JSON.stringify({ ereignis: 'beginn', id: nachbar })}`)
      zeile(`##VTJ ${JSON.stringify({ ereignis: 'ende', id: nachbar, ergebnis: 'uebersprungen' })}`)
      return { code: 0 }
    }
    await m.gruppeAusfuehren({ beginn: (id) => begonnen.push(id), ende: (id, ergebnis) => ergebnisse.set(id, ergebnis) }, 'js', { filter: [id] })
    expect(ergebnisse.get(id)).toBe('bestanden')
    expect(ergebnisse.has(nachbar)).toBe(false)
    expect(begonnen).not.toContain(nachbar)
  })

  it('meldet einen tatsächlich ausgeführten ungewählten Nachbarn mit ursprünglichem Ergebnis als Auswahlfehler', async () => {
    vi.resetModules()
    const m = await import('../../../../tests/regression.mjs')
    const id = 'js:a.test.js::Gruppe > ausgewählt'
    const nachbar = 'js:a.test.js::Gruppe > unverändert'
    const ergebnisse = new Map()
    m.abh.laufzeitIdentitaet = () => 'fixture'
    m.abh.ausfuehren = async (_befehl, _args, { zeile }) => {
      for (const fall of [id, nachbar]) {
        zeile(`##VTJ ${JSON.stringify({ ereignis: 'beginn', id: fall })}`)
        zeile(`##VTJ ${JSON.stringify({ ereignis: 'ende', id: fall, ergebnis: 'bestanden' })}`)
      }
      return { code: 0 }
    }
    const code = await m.gruppeAusfuehren({ beginn() {}, ende: (id, ergebnis, beleg) => ergebnisse.set(id, { ergebnis, ...beleg }) }, 'js', { filter: [id] })
    expect(code).toBe(1)
    expect(ergebnisse.get(nachbar)).toMatchObject({ ergebnis: 'bestanden', auswahlabweichung: true })
    expect(ergebnisse.get('js:gruppe')).toMatchObject({ ergebnis: 'rot', fehler: expect.stringContaining('ungewählte') })
  })

  it('meldet einen ausgewählten, aber übersprungenen Fall weiter als Fehler', async () => {
    vi.resetModules()
    const m = await import('../../../../tests/regression.mjs')
    const id = 'js:a.test.js::Gruppe > ausgewählt'
    const ergebnisse = new Map()
    m.abh.laufzeitIdentitaet = () => 'fixture'
    m.abh.ausfuehren = async (_befehl, _args, { zeile }) => {
      zeile(`##VTJ ${JSON.stringify({ ereignis: 'ende', id, ergebnis: 'uebersprungen' })}`)
      return { code: 0 }
    }
    await m.gruppeAusfuehren({ beginn() {}, ende: (id, ergebnis) => ergebnisse.set(id, ergebnis) }, 'js', { filter: [id] })
    expect(ergebnisse.get(id)).toBe('rot')
  })

  it('ruft vitest mit der Datei und dem Namen jedes roten Falls auf', async () => {
    vi.resetModules()
    const m = await import('../../../../tests/regression.mjs')
    let env
    m.abh.laufzeitIdentitaet = () => 'fixture'
    m.abh.ausfuehren = async (_befehl, _args, optionen) => { env = optionen.env; return { code: 0 } }
    const lauf = { kopf: { lauf: 'x', runde: 2, phase: 'reparatur' }, beginn() {}, ende() {} }
    const filter = ['js:parlwin/src/js/tests/regression-reparatur.test.js::Gruppe > macht x (y)', 'js:parlwin/src/js/tests/regression-freigabe.test.js::zweiter Fall']
    await m.gruppeAusfuehren(lauf, 'js', { filter })
    const { auswahlAusUmgebung, spezifikationenWaehlen } = await import('../../../../tests/regression/vitest.mjs')
    expect(auswahlAusUmgebung(env)).toEqual(filter)
    const specs = spezifikationenWaehlen(filter.map(id => ({ moduleId: path.join(WURZEL, id.slice(3, id.indexOf('::'))) })), auswahlAusUmgebung(env))
    expect(specs[0].testNamePattern.test('Gruppe macht x (y)')).toBe(true)
    expect(specs[1].testNamePattern.test('zweiter Fall')).toBe(true)
  })
})
