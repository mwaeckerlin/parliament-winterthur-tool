// @vitest-environment node
import { expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

it('übergibt die native PHP-Auswahl aus der privaten Gruppenablage an den wirklichen PHP-Suite-Aufrufer', () => {
  const pakete = fs.realpathSync(path.join(process.cwd(), 'node_modules'))
  const projekt = path.dirname(pakete)
  expect(JSON.parse(fs.readFileSync(path.join(projekt, 'package.json'), 'utf8')).name).toBe('@mwaeckerlin/parliament-winterthur-tool')
  expect(projekt === '/tmp' || projekt.startsWith('/tmp/')).toBe(false)
  const sammlung = path.join(projekt, 'tests', '.regression')
  fs.mkdirSync(sammlung, { recursive: true })
  const basis = fs.mkdtempSync(path.join(sammlung, 'php-variantenablage-fixture-'))
  fs.chmodSync(basis, 0o700)
  try {
    const wurzel = path.join(basis, 'projekt')
    const ablage = path.join(wurzel, 'tests', '.regression', 'aeusserer-lauf')
    const bin = path.join(basis, 'bin')
    const log = path.join(basis, 'docker.jsonl')
    const klasse = 'Beispiel\\Tests\\BeispielTest'
    fs.mkdirSync(path.join(wurzel, 'tests', 'regression'), { recursive: true })
    fs.mkdirSync(bin)
    for (const name of ['regression.mjs', 'run-all.sh', 'php-suite.sh', 'stack.sh']) fs.copyFileSync(path.join(process.cwd(), 'tests', name), path.join(wurzel, 'tests', name))
    for (const name of fs.readdirSync(path.join(process.cwd(), 'tests', 'regression')).filter(name => name.endsWith('.mjs'))) fs.copyFileSync(path.join(process.cwd(), 'tests', 'regression', name), path.join(wurzel, 'tests', 'regression', name))
    fs.copyFileSync(path.join(process.cwd(), '.gitignore'), path.join(wurzel, '.gitignore'))
    fs.mkdirSync(path.join(wurzel, 'parlwin', 'vendor', 'bin'), { recursive: true })
    fs.writeFileSync(path.join(wurzel, 'parlwin', 'vendor', 'bin', 'phpunit'), '#!/bin/sh\nexit 91\n', { mode: 0o700 })
    const bibliotheken = path.join(wurzel, 'node_modules')
    fs.mkdirSync(path.join(bibliotheken, '@vitest'), { recursive: true })
    for (const name of ['vitest', '@vitest/runner']) fs.symlinkSync(fs.realpathSync(path.join(pakete, name)), path.join(bibliotheken, name))
    fs.writeFileSync(path.join(wurzel, 'package.json'), JSON.stringify({ name: '@mwaeckerlin/parliament-winterthur-tool', type: 'module' }))
    fs.writeFileSync(path.join(wurzel, 'vitest.config.mjs'), "export default { envDir: false, cacheDir: 'tests/.regression/vite-cache', test: { include: ['probe.test.js'], maxWorkers: 1, watch: false } }\n")
    fs.writeFileSync(path.join(wurzel, 'probe.test.js'), "import {it, expect} from 'vitest'\nit('eigene Sammlungskontrolle', () => expect(2 + 2).toBe(4))\n")
    // Nur Docker ist ersetzt. Die Auswahlprüfung, Shellskripte, Sammlung und
    // Gruppenaufrufer stammen aus den tatsächlich ausgewählten Quellen.
    fs.writeFileSync(path.join(bin, 'docker'), '#!' + process.execPath + '\n' + `
const fs = require('node:fs')
const args = process.argv.slice(2)
const log = process.env.PARLWIN_FIXTURE_DOCKER_LOG
const klasse = process.env.PARLWIN_FIXTURE_PHP_KLASSE
fs.appendFileSync(log, JSON.stringify(args) + '\\n')
if (args[0] === 'compose' && args.includes('build')) process.exit(0)
if (args[0] === 'image' && args[1] === 'inspect') { process.stdout.write('sha256:' + 'a'.repeat(64) + '\\n'); process.exit(0) }
if (args[0] === 'run' || args[0] === 'create') {
  const index = args.indexOf('--cidfile')
  if (index === -1) throw Error('Der tatsächliche Container-Erstellungsnachweis fehlt')
  fs.writeFileSync(args[index + 1], 'a'.repeat(64) + '\\n', { flag: 'wx' })
}
if (args[0] === 'run' && args.includes('--list-tests')) {
  process.stdout.write(' - ' + klasse + '::testAuswahl\\n')
  process.exit(0)
}
if (args[0] === 'create') {
  fs.writeFileSync(log + '.create', JSON.stringify(args))
  process.exit(0)
}
if (args[0] === 'cp' && fs.existsSync(args[1])) {
  const stat = fs.lstatSync(args[1])
  if (!stat.isFile() || stat.isSymbolicLink()) process.exit(91)
  fs.writeFileSync(log + '.auswahl', JSON.stringify({datei: args[1], modus: stat.mode & 0o777, daten: fs.readFileSync(args[1], 'utf8'), ziel: args[2]}))
  process.exit(0)
}
if (args[0] === 'cp' && args[1].endsWith(':/test/parlwin/junit.xml')) {
  fs.writeFileSync(args[2], '<testsuite tests="1" failures="0"/>')
  process.exit(0)
}
if (args[0] === 'start') {
  process.stdout.write("##teamcity[testStarted name='testAuswahl' locationHint='php_qn://fixture::" + klasse + "::testAuswahl']\\n")
  process.stdout.write("##teamcity[testFinished name='testAuswahl']\\n")
  process.exit(0)
}
if (args[0] === 'inspect') { process.stdout.write('0\\n'); process.exit(0) }
if (args[0] === 'rm') process.exit(0)
process.stderr.write('Unzulässiger Docker-Aufruf in der eigenen Fixture: ' + JSON.stringify(args))
process.exit(92)
`, { mode: 0o700 })
    const umgebung = { PATH: bin + path.delimiter + process.env.PATH, HOME: basis, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', PARLWIN_REGRESSION_ABLAGE: ablage, PARLWIN_REGRESSION_INTERN: '1', PARLWIN_FIXTURE_DOCKER_LOG: log, PARLWIN_FIXTURE_PHP_KLASSE: klasse }
    for (const args of [['init', '--quiet'], ['add', '--all']]) {
      const r = spawnSync('git', args, { cwd: wurzel, encoding: 'utf8', env: umgebung })
      expect(r.status, r.stdout + r.stderr).toBe(0)
    }
    const programm = path.join(basis, 'native-php.mjs')
    const ziel = path.join(basis, 'ergebnis.json')
    const modul = JSON.stringify(pathToFileURL(path.join(wurzel, 'tests', 'regression.mjs')).href)
    fs.writeFileSync(programm, `import fs from 'node:fs'
import path from 'node:path'
import * as m from ${modul}
import {WURZEL, ABLAGE} from ${JSON.stringify(pathToFileURL(path.join(wurzel, 'tests', 'regression', 'hilfen.mjs')).href)}
import {gitDateien} from ${JSON.stringify(pathToFileURL(path.join(wurzel, 'tests', 'regression', 'hash.mjs')).href)}
import {projektKopie} from ${JSON.stringify(pathToFileURL(path.join(wurzel, 'tests', 'regression', 'kopie.mjs')).href)}
// Dieser Fall misst die native PHP-Auswahl der Gruppe php-unit. Das Inventar von
// php-pdf, php-live und vitest gehört nicht dazu und kostete rund zwei Drittel
// der Laufzeit (drei Shell-Aufrufe und ein Vitest-Start, gemessen 3,4 von 4,9
// Sekunden); diese drei Sammlungen liefern darum feste Zeilen. Das Inventar von
// php-unit läuft über das echte Skript.
const echt = m.abh.ausfuehren
m.abh.ausfuehren = async (befehl, argumente, optionen) => {
  if (argumente.includes('--list-tests') && (argumente.includes('php-pdf') || argumente.includes('php-live'))) {
    const bs = String.fromCharCode(92)
    optionen.zeile?.(' - Beispiel' + bs + 'Tests' + bs + 'AnderesTest::testAnderes', 'stdout')
    return { code: 0 }
  }
  if (argumente.some((a) => String(a).endsWith('vitest.mjs')) && argumente.includes('list')) {
    const json = argumente.find((a) => String(a).startsWith('--json=')).slice('--json='.length)
    fs.writeFileSync(json, JSON.stringify([{ file: path.join(WURZEL, 'probe.test.js'), name: 'eigene Sammlungskontrolle' }]))
    return { code: 0 }
  }
  return echt(befehl, argumente, optionen)
}
const inventar = await m.einzelInventar()
const filter = inventar.filter(id => id.startsWith('php-unit:'))
const variante = path.join(ABLAGE, 'variante-php')
projektKopie(variante, {quelle: WURZEL, dateien: gitDateien()})
const ereignisse = []
const lauf = {kopf: {lauf: 'eigene-native-php-fixture', runde: 1}, beginn: (id, beleg) => ereignisse.push({id, art: 'beginn', beleg}), ende: (id, ergebnis, beleg) => ereignisse.push({id, art: 'ende', ergebnis, beleg})}
const code = await m.gruppeAusfuehren(lauf, 'php-unit', {filter, wurzel: variante})
fs.writeFileSync(${JSON.stringify(ziel)}, JSON.stringify({code, filter, variante, ereignisse, aeusseresLog: fs.existsSync(path.join(ABLAGE, 'gruppe-php-unit.log'))}))
process.exitCode = code
`)
    const r = spawnSync(process.execPath, [programm], { cwd: wurzel, encoding: 'utf8', env: umgebung })
    expect(r.error, r.stderr).toBeUndefined()
    expect(r.status, r.stdout + r.stderr).toBe(0)
    const ergebnis = JSON.parse(fs.readFileSync(ziel, 'utf8'))
    expect(ergebnis.filter).toEqual(['php-unit:BeispielTest::testAuswahl'])
    expect(ergebnis.ereignisse.filter(e => e.art === 'ende').map(e => [e.id, e.ergebnis])).toEqual([
      ['php-unit:BeispielTest::testAuswahl', 'bestanden'], ['php-unit:gruppe', 'bestanden'],
    ])
    const auswahl = JSON.parse(fs.readFileSync(log + '.auswahl', 'utf8'))
    expect(auswahl.datei.startsWith(path.join(ergebnis.variante, 'tests', '.regression') + path.sep)).toBe(true)
    expect(auswahl.daten).toBe(klasse + '::testAuswahl\n')
    expect(auswahl.modus).toBe(0o444)
    expect(auswahl.ziel.endsWith(':/test/phpunit-auswahl.txt')).toBe(true)
    const create = JSON.parse(fs.readFileSync(log + '.create', 'utf8'))
    expect(create[create.indexOf('--test-id-filter-file') + 1]).toBe('/test/phpunit-auswahl.txt')
    const aufrufe = fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse)
    expect(aufrufe.filter(a => a[0] !== 'image').slice(-6).map(a => a[0])).toEqual(['create', 'cp', 'start', 'inspect', 'cp', 'rm'])
    expect(ergebnis.aeusseresLog).toBe(true)
  } finally {
    fs.rmSync(basis, { recursive: true, force: true })
  }
})
