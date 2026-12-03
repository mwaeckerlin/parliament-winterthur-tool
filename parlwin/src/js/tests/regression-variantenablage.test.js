// @vitest-environment node
import { afterEach, beforeEach, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

let basis
let wurzel
let ablage
let pakete

beforeEach(() => {
  pakete = fs.realpathSync(path.join(process.cwd(), 'node_modules'))
  const projekt = path.dirname(pakete)
  expect(JSON.parse(fs.readFileSync(path.join(projekt, 'package.json'), 'utf8')).name).toBe('@mwaeckerlin/parliament-winterthur-tool')
  expect(projekt === '/tmp' || projekt.startsWith('/tmp/')).toBe(false)
  const sammlung = path.join(projekt, 'tests', '.regression')
  fs.mkdirSync(sammlung, { recursive: true })
  basis = fs.mkdtempSync(path.join(sammlung, 'variantenablage-fixture-'))
  fs.chmodSync(basis, 0o700)
  wurzel = path.join(basis, 'projekt')
  ablage = path.join(wurzel, 'tests', '.regression', 'aeusserer-lauf')
  fs.mkdirSync(path.join(wurzel, 'tests', 'regression'), { recursive: true })
  for (const name of ['regression.mjs', 'run-all.sh', 'stack.sh']) fs.copyFileSync(path.join(process.cwd(), 'tests', name), path.join(wurzel, 'tests', name))
  for (const name of fs.readdirSync(path.join(process.cwd(), 'tests', 'regression')).filter(name => name.endsWith('.mjs'))) fs.copyFileSync(path.join(process.cwd(), 'tests', 'regression', name), path.join(wurzel, 'tests', 'regression', name))
  fs.copyFileSync(path.join(process.cwd(), '.gitignore'), path.join(wurzel, '.gitignore'))
  fs.mkdirSync(path.join(wurzel, 'parlwin', 'vendor'), { recursive: true })
  const bibliotheken = path.join(wurzel, 'node_modules')
  fs.mkdirSync(path.join(bibliotheken, '@vitest'), { recursive: true })
  for (const name of ['vitest', '@vitest/runner']) fs.symlinkSync(fs.realpathSync(path.join(pakete, name)), path.join(bibliotheken, name))
  fs.writeFileSync(path.join(wurzel, 'package.json'), JSON.stringify({ name: '@mwaeckerlin/parliament-winterthur-tool', type: 'module' }))
  fs.writeFileSync(path.join(wurzel, 'vitest.config.mjs'), "export default { envDir: false, cacheDir: 'tests/.regression/vite-cache', test: { include: ['probe.test.js'], maxWorkers: 1, watch: false } }\n")
  fs.writeFileSync(path.join(wurzel, 'probe.test.js'), "import {it, expect} from 'vitest'\nimport path from 'node:path'\nimport {ABLAGE, WURZEL, atomarSchreiben} from './tests/regression/hilfen.mjs'\nit('schreibt in die Ablage der tatsächlichen Variante', () => { expect(ABLAGE).toBe(path.join(WURZEL, 'tests', '.regression')); atomarSchreiben(path.join(ABLAGE, 'variantenbeleg.json'), JSON.stringify({wurzel: WURZEL, ablage: ABLAGE})) })\n")
  for (const args of [['init', '--quiet'], ['add', '--all']]) {
    const r = spawnSync('git', args, { cwd: wurzel, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: basis, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } })
    expect(r.status, r.stdout + r.stderr).toBe(0)
  }
})

afterEach(() => {
  if (basis) fs.rmSync(basis, { recursive: true, force: true })
  basis = null
})

function starten(text) {
  const datei = path.join(basis, 'native-probe.mjs')
  const ziel = path.join(basis, 'ergebnis.json')
  const prefix = `import fs from 'node:fs'\nimport path from 'node:path'\nimport {WURZEL, ABLAGE} from ${JSON.stringify(pathToFileURL(path.join(wurzel, 'tests', 'regression', 'hilfen.mjs')).href)}\nimport {gitDateien, quellIdentitaet} from ${JSON.stringify(pathToFileURL(path.join(wurzel, 'tests', 'regression', 'hash.mjs')).href)}\nimport {projektKopie} from ${JSON.stringify(pathToFileURL(path.join(wurzel, 'tests', 'regression', 'kopie.mjs')).href)}\nconst ergebnisDatei = ${JSON.stringify(ziel)}\n`
  fs.writeFileSync(datei, prefix + text)
  const r = spawnSync(process.execPath, [datei], { cwd: wurzel, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: basis, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', PARLWIN_REGRESSION_ABLAGE: ablage, PARLWIN_REGRESSION_INTERN: '1' } })
  return { r, ziel }
}

it('führt die wirkliche JavaScript-Gruppe mit der eigenen Ablage ihrer privaten Quellvariante aus', () => {
  const modul = JSON.stringify(pathToFileURL(path.join(wurzel, 'tests', 'regression.mjs')).href)
  const { r, ziel } = starten(`const m = await import(${modul})
const variante = path.join(ABLAGE, 'variante-gruppe')
projektKopie(variante, {quelle: WURZEL, dateien: gitDateien()})
const ereignisse = []
const lauf = {kopf: {lauf: 'eigene-native-fixture', runde: 1}, beginn: (id, beleg) => ereignisse.push({id, art: 'beginn', beleg}), ende: (id, ergebnis, beleg) => ereignisse.push({id, art: 'ende', ergebnis, beleg})}
const code = await m.gruppeAusfuehren(lauf, 'js', {wurzel: variante, werkzeug: ['probe.test.js']})
const belegDatei = path.join(variante, 'tests', '.regression', 'variantenbeleg.json')
fs.writeFileSync(ergebnisDatei, JSON.stringify({code, variante, ereignisse, beleg: fs.existsSync(belegDatei) ? JSON.parse(fs.readFileSync(belegDatei)) : null, aeusseresLog: fs.existsSync(path.join(ABLAGE, 'gruppe-js.log'))}))
process.exitCode = code
`)
  expect(r.error, r.stderr).toBeUndefined()
  expect(r.status, r.stdout + r.stderr).toBe(0)
  const ergebnis = JSON.parse(fs.readFileSync(ziel, 'utf8'))
  expect(ergebnis.code).toBe(0)
  expect(ergebnis.beleg).toEqual({ wurzel: ergebnis.variante, ablage: path.join(ergebnis.variante, 'tests', '.regression') })
  expect(ergebnis.ereignisse.filter(e => e.art === 'ende').map(e => [e.id, e.ergebnis])).toEqual([
    ['js:probe.test.js::schreibt in die Ablage der tatsächlichen Variante', 'bestanden'], ['js:gruppe', 'bestanden'],
  ])
  expect(ergebnis.aeusseresLog).toBe(true)
})

it('erhält die tatsächliche Sourceidentität und kopiert eigene Laufdateien unter .claude/runs nicht in Varianten', () => {
  const { r, ziel } = starten(`const vorher = quellIdentitaet()
const lauf = path.join(WURZEL, '.claude', 'runs', 'eigener-lauf')
fs.mkdirSync(path.join(lauf, 'runner'), {recursive: true, mode: 0o700})
fs.writeFileSync(path.join(lauf, 'orchestrator.mjs'), 'eigene Controllerbytes\\n', {mode: 0o600})
fs.writeFileSync(path.join(lauf, 'runner', 'journal.jsonl'), 'eigene Ergebnisbytes\\n', {mode: 0o600})
const dateien = gitDateien()
const nachher = quellIdentitaet()
const laufdateien = dateien.filter(datei => datei.startsWith('.claude/runs/'))
const variante = path.join(lauf, 'runner', 'variante-eigene')
const manifest = laufdateien.length ? [] : projektKopie(variante, {quelle: WURZEL, dateien})
fs.writeFileSync(ergebnisDatei, JSON.stringify({vorher, nachher, laufdateien, dateien, manifest, variante, laufordnerInVariante: fs.existsSync(path.join(variante, '.claude', 'runs'))}))
`)
  expect(r.error, r.stderr).toBeUndefined()
  expect(r.status, r.stdout + r.stderr).toBe(0)
  const ergebnis = JSON.parse(fs.readFileSync(ziel, 'utf8'))
  expect(ergebnis.nachher).toBe(ergebnis.vorher)
  expect(ergebnis.laufdateien).toEqual([])
  expect(ergebnis.manifest.map(e => e.datei)).toEqual(ergebnis.dateien)
  expect(ergebnis.manifest.length).toBeGreaterThan(0)
  expect(ergebnis.manifest.every(e => e.wurzel === ergebnis.variante && e.sha === e.quellSha)).toBe(true)
  expect(ergebnis.laufordnerInVariante).toBe(false)
})
