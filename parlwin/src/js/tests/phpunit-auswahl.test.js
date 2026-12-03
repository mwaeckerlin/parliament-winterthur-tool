// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

let ablage
let vorher

// Diese Fälle prüfen den direkten CLI-Aufruf ohne AI-Queue oder optionale Testressourcen.
const cliUmgebung = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('PACTA_LOCK_HOLDER_') && name !== 'MACHINE_LOCK_DOCKER_OWNER' && !name.startsWith('PARLWIN_TEST_'))), PACTA_LOCK_HOLDER_MACHINE: '', MACHINE_LOCK_DOCKER_OWNER: '' })
beforeEach(() => {
  ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-php-auswahl-'))
  vorher = process.env.PARLWIN_REGRESSION_ABLAGE
  process.env.PARLWIN_REGRESSION_ABLAGE = ablage
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  if (vorher === undefined) delete process.env.PARLWIN_REGRESSION_ABLAGE
  else process.env.PARLWIN_REGRESSION_ABLAGE = vorher
  vi.restoreAllMocks()
  fs.rmSync(ablage, { recursive: true, force: true })
})

describe('PHPUnit: grosse genaue Auswahl', () => {
  it('ermittelt für den direkten PHP-Aufruf den eigenen Quellstand und erhält den symbolischen Link zu den installierten Paketen', async () => {
    vi.resetModules()
    const root = process.cwd()
    const privat = path.join(ablage, 'projekt')
    const module = path.join(privat, 'tests/regression')
    fs.mkdirSync(module, { recursive: true })
    fs.copyFileSync(path.join(root, 'tests/regression.mjs'), path.join(privat, 'tests/regression.mjs'))
    for (const name of fs.readdirSync(path.join(root, 'tests/regression')).filter(name => name.endsWith('.mjs'))) {
      fs.copyFileSync(path.join(root, 'tests/regression', name), path.join(module, name))
    }
    fs.writeFileSync(path.join(privat, '.gitignore'), '/node_modules/\n/parlwin/vendor/\n')
    fs.mkdirSync(path.join(privat, 'parlwin/vendor'), { recursive: true })
    fs.symlinkSync(fs.realpathSync(path.join(root, 'node_modules')), path.join(privat, 'node_modules'))
    expect(spawnSync('git', ['init', '--quiet'], { cwd: privat }).status).toBe(0)
    fs.appendFileSync(path.join(privat, '.git/info/exclude'), '\n/node_modules\n')
    expect(spawnSync('git', ['add', '--', '.'], { cwd: privat }).status).toBe(0)
    const m = await import(/* @vite-ignore */ pathToFileURL(path.join(privat, 'tests/regression.mjs')).href)
    m.abh.quellIdentitaet = () => 'eigene Fixture'
    m.abh.ausfuehren = async (befehl, args, optionen) => {
      if (befehl === 'git') return { code: spawnSync('git', args, { cwd: optionen.cwd, encoding: 'utf8' }).status }
      expect(befehl).toBe('npm')
      const wurzel = args[1]
      expect(fs.lstatSync(path.join(wurzel, 'node_modules')).isSymbolicLink()).toBe(true)
      expect(fs.realpathSync(path.join(wurzel, 'node_modules'))).toBe(fs.realpathSync(path.join(root, 'node_modules')))
      const quelle = pathToFileURL(path.join(wurzel, 'tests/regression/hash.mjs')).href
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', 'const m = await import(' + JSON.stringify(quelle) + '); process.stdout.write(m.quellIdentitaet())'], { cwd: wurzel, encoding: 'utf8', env: process.env })
      expect(r.status, r.stderr).toBe(0)
      expect(r.stdout).toMatch(/^[a-f0-9]{64}$/)
      const ziel = optionen.env.PARLWIN_REGRESSION_ABLAGE
      fs.mkdirSync(ziel, { recursive: true })
      fs.writeFileSync(path.join(ziel, 'journal.jsonl'), [
        { ereignis: 'beginn', lauf: 'eigene Fixture', runde: 1, id: 'php-unit:Fixture::testQuelle' },
        { ereignis: 'ende', lauf: 'eigene Fixture', runde: 1, id: 'php-unit:Fixture::testQuelle', ergebnis: 'bestanden' },
        { ereignis: 'fertig', lauf: 'eigene Fixture', runde: 1, zahlen: { rot: 0, offen: 0 }, laufFehler: 0 },
      ].map(e => JSON.stringify(e)).join('\n') + '\n')
      return { code: 0 }
    }
    const plan = path.join(ablage, 'plan.json')
    fs.writeFileSync(plan, JSON.stringify({ name: 'eigene direkte Quelle', schalter: [], phasen: [{ name: 'quelle', schalter: [], php: { direkt: true, filter: 'Fixture::testQuelle' }, gruen: ['php-unit:Fixture::testQuelle'] }] }))
    const sauber = await m.doppelpruefung(plan, {}, { quelle: 'eigene Fixture' })
    const stand = JSON.parse(fs.readFileSync(path.join(ablage, 'doppelpruefung-ergebnis.json'), 'utf8'))
    expect(stand.phasen[0].befunde).toEqual([])
    expect(sauber).toBe(true)
  })

  it.each([0, 17])('kopiert die Kennungen vor dem Start als reguläre Datei und erhält Containerstatus %i, Bericht und Aufräumen', (exit) => {
    const root = process.cwd()
    const bin = path.join(ablage, 'bin')
    fs.mkdirSync(bin)
    const log = path.join(ablage, 'docker.jsonl')
    fs.writeFileSync(path.join(bin, 'docker'), '#!' + process.execPath + '\n' + `
const fs = require('node:fs')
const args = process.argv.slice(2)
const log = process.env.PARLWIN_FIXTURE_LOG
fs.appendFileSync(log, JSON.stringify(args) + '\\n')
if (args[0] === 'run') { console.error('Test ID filter file /dev/stdin not found'); process.exit(2) }
if (args[0] === 'create') {
  fs.writeFileSync(log + '.create', JSON.stringify(args))
  const cid = args.indexOf('--cidfile')
  if (cid >= 0) fs.writeFileSync(args[cid + 1], 'a'.repeat(64) + '\\n')
}
if (args[0] === 'cp' && fs.existsSync(args[1])) {
  if (!fs.statSync(args[1]).isFile()) process.exit(91)
  fs.writeFileSync(log + '.inhalt', fs.readFileSync(args[1]))
  fs.writeFileSync(log + '.ziel', args[2].slice(args[2].indexOf(':') + 1))
}
if (args[0] === 'cp' && !fs.existsSync(args[1])) fs.writeFileSync(args[2], '<testsuite tests="1" failures="0"/>')
if (args[0] === 'start') {
  const create = JSON.parse(fs.readFileSync(log + '.create', 'utf8'))
  if (create[create.indexOf('--test-id-filter-file') + 1] !== fs.readFileSync(log + '.ziel', 'utf8')) process.exit(92)
}
if (args[0] === 'inspect') console.log(process.env.PARLWIN_FIXTURE_EXIT)
`, { mode: 0o755 })
    const auswahl = path.join(ablage, 'kennungen.txt')
    const inhalt = 'Beispiel\\Tests\\BeispielTest::testFall#2\nBeispiel\\Tests\\BeispielTest::testFall#Name/~\n'
    fs.writeFileSync(auswahl, inhalt)
    const bericht = path.join(ablage, 'junit.xml')
    const r = spawnSync('bash', ['tests/php-suite.sh', 'unit', bericht, '--', '--test-id-filter-file', '/test/phpunit-auswahl.txt', '--debug'], {
      cwd: root, encoding: 'utf8', env: { ...cliUmgebung(), PATH: bin + path.delimiter + process.env.PATH,
        PARLWIN_REGRESSION_INTERN: '1', PARLWIN_PHP_TEST_GEBAUT: '1', PARLWIN_PHP_AUSWAHL_DATEI: auswahl,
        PARLWIN_FIXTURE_LOG: log, PARLWIN_FIXTURE_EXIT: String(exit) },
    })
    expect(r.status, r.stdout + r.stderr).toBe(exit)
    expect(fs.readFileSync(log + '.inhalt', 'utf8')).toBe(inhalt)
    expect(fs.readFileSync(bericht, 'utf8')).toContain('tests="1"')
    const aufrufe = fs.readFileSync(log, 'utf8').trim().split('\n').map(z => JSON.parse(z))
    expect(aufrufe.map(a => a[0])).toEqual(['create', 'cp', 'start', 'inspect', 'cp', 'rm'])
    if (aufrufe[0].includes('--cidfile')) expect(aufrufe.at(-1).at(-1)).toBe('a'.repeat(64))
    expect(aufrufe[0]).toContain('--init')
    expect(aufrufe[0]).not.toContain('--user')
    expect(aufrufe.at(-1).slice(0, 2)).toEqual(['rm', '-f'])
  })

  it.each([
    ['fehlgeschlagenes Entfernen', 0, 'rm'],
    ['fehlgeschlagenes Entfernen', 17, 'rm'],
    ['einen fehlenden JUnit-Bericht', 0, 'bericht'],
    ['einen fehlenden JUnit-Bericht', 17, 'bericht'],
  ])('meldet %s bei Containerstatus %i und erhält den ursprünglichen Fehler', (_name, exit, operation) => {
    const bin = path.join(ablage, 'bin')
    fs.mkdirSync(bin)
    const log = path.join(ablage, 'transport.jsonl')
    fs.writeFileSync(path.join(bin, 'docker'), '#!' + process.execPath + '\n' + `
const fs = require('node:fs')
const args = process.argv.slice(2)
fs.appendFileSync(process.env.PARLWIN_FIXTURE_LOG, JSON.stringify(args) + '\\n')
if (args[0] === 'create' && args.includes('--cidfile')) fs.writeFileSync(args[args.indexOf('--cidfile') + 1], 'a'.repeat(64) + '\\n')
if (args[0] === 'create' || args[0] === 'start') process.exit(0)
if (args[0] === 'inspect') { console.log(process.env.PARLWIN_FIXTURE_EXIT); process.exit(0) }
if (args[0] === 'rm') process.exit(process.env.PARLWIN_FIXTURE_FEHLER === 'rm' ? 19 : 0)
if (args[0] === 'cp' && fs.existsSync(args[1])) process.exit(0)
if (args[0] === 'cp') {
  if (process.env.PARLWIN_FIXTURE_FEHLER === 'bericht') process.exit(23)
  fs.writeFileSync(args[2], '<testsuite tests="1" failures="0"/>')
  process.exit(0)
}
process.exit(91)
`, { mode: 0o755 })
    const auswahl = path.join(ablage, 'kennungen.txt')
    fs.writeFileSync(auswahl, 'Beispiel\\Tests\\BeispielTest::testFall\n')
    const bericht = path.join(ablage, 'junit.xml')
    const r = spawnSync('bash', ['tests/php-suite.sh', 'unit', bericht, '--', '--test-id-filter-file', '/test/phpunit-auswahl.txt'], {
      cwd: process.cwd(), encoding: 'utf8', env: { ...cliUmgebung(), PATH: bin + path.delimiter + process.env.PATH,
        PARLWIN_REGRESSION_INTERN: '1', PARLWIN_PHP_TEST_GEBAUT: '1', PARLWIN_PHP_AUSWAHL_DATEI: auswahl,
        PARLWIN_FIXTURE_LOG: log, PARLWIN_FIXTURE_EXIT: String(exit), PARLWIN_FIXTURE_FEHLER: operation },
    })
    expect(r.status, r.stdout + r.stderr).toBe(exit || 1)
    expect(r.stderr).toContain(operation === 'rm' ? 'Container konnte nicht entfernt werden' : 'JUnit-Bericht konnte nicht kopiert werden')
    if (operation === 'rm') expect(fs.readFileSync(bericht, 'utf8')).toContain('tests="1"')
    else expect(fs.existsSync(bericht)).toBe(false)
    const aufrufe = fs.readFileSync(log, 'utf8').trim().split('\n').map(z => JSON.parse(z))
    expect(aufrufe.map(a => a[0])).toEqual(['create', 'cp', 'start', 'inspect', 'cp', 'rm'])
    if (aufrufe[0].includes('--cidfile')) expect(aufrufe.at(-1).at(-1)).toBe('a'.repeat(64))
    expect(r.stderr).toContain(operation === 'rm' ? aufrufe[0][aufrufe[0].indexOf('--name') + 1] : bericht)
  })

  it('übergibt alle gesammelten Fälle ohne grossen regulären Ausdruck mit ihren nativen Kennungen', async () => {
    vi.resetModules()
    const root = process.cwd()
    const m = await import(/* @vite-ignore */ pathToFileURL(path.join(root, 'tests/regression.mjs')).href)
    const klasse = 'OCA\\ParliamentWinterthur\\Tests\\Auswahl\\BeispielTest'
    const methoden = [
      ...Array.from({ length: 900 }, (_, i) => 'testAuswahl' + i + 'MitEinemLangenEindeutigenMethodennamen'.repeat(3)),
      'testDatensatz#2', 'testDatensatz"Name/~"', 'testDatensatz""',
    ]
    m.abh.phpTestBildBauen = async () => ({ code: 0 })
    m.abh.ausfuehren = async (_cmd, args, optionen) => {
      if (args.includes('--list-tests')) {
        for (const name of methoden) optionen.zeile(' - ' + klasse + '::' + name, 'stdout')
      } else {
        const ziel = args.find(a => a.startsWith('--json='))?.slice(7)
        expect(ziel).toBeTruthy()
        fs.writeFileSync(ziel, JSON.stringify([{ file: path.join(root, 'parlwin/src/js/tests/phpunit-auswahl.test.js'), name: 'Kontrolle' }]))
      }
      return { code: 0 }
    }
    const inventar = await m.einzelInventar()
    const filter = inventar.filter(id => id.startsWith('php-unit:'))
    expect(Buffer.byteLength(m.phpunitFilter(filter))).toBeGreaterThan(64 * 1024)
    let argumente
    let umgebung
    m.abh.laufzeitIdentitaet = () => 'eigene Fixture'
    m.abh.ausfuehren = async (_cmd, args, optionen) => {
      argumente = args
      umgebung = optionen.env
      for (const id of filter) {
        const name = id.split('::')[1]
        optionen.zeile(`##teamcity[testStarted name='${name}' locationHint='php_qn://fixture::${klasse}::testAuswahl']`)
        optionen.zeile(`##teamcity[testFinished name='${name}']`)
      }
      return { code: 0 }
    }
    expect(await m.gruppeAusfuehren({ beginn() {}, ende() {} }, 'php-unit', { filter })).toBe(0)
    expect(argumente).toContain('--test-id-filter-file')
    expect(argumente[argumente.indexOf('--test-id-filter-file') + 1]).toBe('/test/phpunit-auswahl.txt')
    expect(argumente).not.toContain('--filter')
    const kennungen = fs.readFileSync(umgebung.PARLWIN_PHP_AUSWAHL_DATEI, 'utf8').trimEnd().split('\n')
    expect(fs.statSync(umgebung.PARLWIN_PHP_AUSWAHL_DATEI).mode & 0o777).toBe(0o444)
    expect(kennungen).toEqual(methoden.map(name => klasse + '::' + name.replace(/^([^#"]+)"(.*)"$/, '$1#$2')))
    expect(Math.max(...argumente.map(a => Buffer.byteLength(a)))).toBeLessThan(4096)
  })
})
