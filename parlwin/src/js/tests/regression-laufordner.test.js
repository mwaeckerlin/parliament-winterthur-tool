// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

let basis
let wurzel
let helper

beforeEach(() => {
  // Die Variante verlinkt ihre installierten Abhängigkeiten auf das wirkliche
  // Projekt. Diese private Fixture muss ausserhalb von /tmp liegen: Unter
  // /tmp würde schon dessen bestehende Erlaubnis den neuen Fall akzeptieren.
  const projekt = path.dirname(fs.realpathSync(path.join(process.cwd(), 'node_modules')))
  const paket = JSON.parse(fs.readFileSync(path.join(projekt, 'package.json'), 'utf8'))
  expect(paket.name).toBe('@mwaeckerlin/parliament-winterthur-tool')
  expect(projekt === '/tmp' || projekt.startsWith('/tmp/')).toBe(false)
  const ablage = path.join(projekt, 'tests', '.regression')
  fs.mkdirSync(ablage, { recursive: true })
  basis = fs.mkdtempSync(path.join(ablage, 'laufordner-fixture-'))
  fs.chmodSync(basis, 0o700)
  wurzel = path.join(basis, 'projekt')
  helper = path.join(wurzel, 'tests', 'regression', 'hilfen.mjs')
  fs.mkdirSync(path.dirname(helper), { recursive: true })
  fs.copyFileSync(path.join(process.cwd(), 'tests', 'regression', 'hilfen.mjs'), helper)
})

afterEach(() => {
  if (basis) fs.rmSync(basis, { recursive: true, force: true })
  basis = null
})

function aufrufen(ablage, ziel = path.join(ablage, 'probe.json')) {
  const programm = `import fs from 'node:fs'; import { ablagePruefen, atomarSchreiben } from ${JSON.stringify(pathToFileURL(helper).href)}; const ziel = ${JSON.stringify(ziel)}; ablagePruefen(ziel); atomarSchreiben(ziel, 'eigene Daten\\n'); process.stdout.write(JSON.stringify({ ziel, daten: fs.readFileSync(ziel, 'utf8') }));`
  return spawnSync(process.execPath, ['--input-type=module', '-e', programm], {
    cwd: wurzel, encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PARLWIN_REGRESSION_ABLAGE: ablage },
  })
}

function erlaubt(ablage) {
  const r = aufrufen(ablage)
  expect(r.error, r.stderr).toBeUndefined()
  expect(r.status, r.stdout + r.stderr).toBe(0)
  expect(JSON.parse(r.stdout)).toEqual({ ziel: path.join(ablage, 'probe.json'), daten: 'eigene Daten\n' })
}

function verweigert(ablage, ziel = path.join(ablage, 'probe.json')) {
  const r = aufrufen(ablage, ziel)
  expect(r.error, r.stderr).toBeUndefined()
  expect(r.status, r.stdout + r.stderr).not.toBe(0)
  expect(r.stderr).toMatch(/Unzulässige Testablage|Geschützter Pfad|symbolischen Link/)
  expect(fs.existsSync(ziel)).toBe(false)
}

describe('Testablage unter .claude/runs', () => {
  it('schreibt Journaldateien im eigenen Laufordner auf dem Projektdateisystem', () => {
    erlaubt(path.join(wurzel, '.claude', 'runs', 'eigener-lauf', 'runner'))
  })

  it('erhält die bisherige Testablage unter tests/.regression', () => {
    erlaubt(path.join(wurzel, 'tests', '.regression', 'eigener-lauf'))
  })

  it('erhält die bisherige private Testablage unter /tmp', () => {
    const privat = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-laufordner-'))
    try { erlaubt(privat) }
    finally { fs.rmSync(privat, { recursive: true, force: true }) }
  })

  it('verweigert einen ähnlich benannten Nachbarordner von runs', () => {
    verweigert(path.join(wurzel, '.claude', 'runs-fremd', 'runner'))
  })

  it('verweigert einen anderen Ordner unter .claude', () => {
    verweigert(path.join(wurzel, '.claude', 'anderer-ordner'))
  })

  it('verweigert eine Zieldatei ausserhalb des gewählten Laufordners', () => {
    verweigert(path.join(wurzel, '.claude', 'runs', 'eigener-lauf', 'runner'), path.join(wurzel, '.claude', 'runs', 'fremder-lauf', 'probe.json'))
  })

  it('verweigert einen symbolischen Link innerhalb des Laufordners', () => {
    const runs = path.join(wurzel, '.claude', 'runs')
    const fremd = path.join(basis, 'fremd')
    fs.mkdirSync(runs, { recursive: true })
    fs.mkdirSync(fremd)
    fs.symlinkSync(fremd, path.join(runs, 'verlinkt'))
    verweigert(path.join(runs, 'verlinkt', 'runner'))
  })

  it('verweigert weiterhin geschützte Pfadteile innerhalb des Laufordners', () => {
    verweigert(path.join(wurzel, '.claude', 'runs', 'eigener-lauf', '.env', 'runner'))
  })
})
