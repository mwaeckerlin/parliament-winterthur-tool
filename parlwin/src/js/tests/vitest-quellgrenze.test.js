// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

let basis
let wurzel
let fremd
let ablage

beforeEach(() => {
  basis = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-vitest-quellgrenze-'))
  fs.chmodSync(basis, 0o700)
  wurzel = path.join(basis, 'projekt')
  fremd = path.join(basis, 'ausserhalb')
  ablage = path.join(basis, 'ablage')
  for (const ort of [path.join(wurzel, 'tests/regression'), path.join(wurzel, 'unter'), fremd, ablage]) fs.mkdirSync(ort, { recursive: true })
  for (const name of ['vitest.mjs', 'hilfen.mjs', 'hash.mjs', 'speicher.mjs', 'ressourcen.mjs']) fs.copyFileSync(path.join(process.cwd(), 'tests/regression', name), path.join(wurzel, 'tests/regression', name))
  fs.writeFileSync(path.join(wurzel, 'package.json'), JSON.stringify({ type: 'module' }))
  const pakete = path.join(wurzel, 'node_modules')
  fs.mkdirSync(path.join(pakete, '@vitest'), { recursive: true })
  for (const name of ['vitest', '@vitest/runner']) fs.symlinkSync(fs.realpathSync(path.join(process.cwd(), 'node_modules', name)), path.join(pakete, name))
  const test = "import { it, expect } from 'vitest'\nit('eigene Quelle', () => expect(2 + 2).toBe(4))\n"
  for (const ort of [wurzel, path.join(wurzel, 'unter'), fremd]) fs.writeFileSync(path.join(ort, 'probe.test.js'), test)
})

afterEach(() => { fs.rmSync(basis, { recursive: true, force: true }) })

function konfiguration(datei, marker) {
  fs.mkdirSync(path.dirname(datei), { recursive: true })
  fs.writeFileSync(datei, "import fs from 'node:fs'\nfs.appendFileSync(" + JSON.stringify(marker) + ", 'importiert\\n')\nexport default { envDir: false, test: { include: ['probe.test.js'], watch: false, maxWorkers: 1, pool: 'forks' } }\n")
}

function aufrufen(argumente, modus = 'list') {
  return spawnSync(process.execPath, [path.join(wurzel, 'tests/regression/vitest.mjs'), ...(modus === 'list' ? ['list', '--json=' + path.join(ablage, 'liste.json')] : []), ...argumente], {
    cwd: wurzel, encoding: 'utf8', timeout: 30_000,
    env: { ...process.env, PARLWIN_REGRESSION_INTERN: '1', PARLWIN_REGRESSION_ABLAGE: ablage, PARLWIN_VITEST_AUSWAHL: '[]', PARLWIN_VITEST_AUSWAHL_DATEI: '', NODE_ENV: 'test' },
  })
}

function erlaubt(argumente, marker, modus = 'list') {
  const r = aufrufen(argumente, modus)
  expect(r.error, r.stderr).toBeUndefined()
  expect(r.status, r.stdout + r.stderr).toBe(0)
  expect(fs.readFileSync(marker, 'utf8')).toBe('importiert\n')
  if (modus === 'list') expect(JSON.parse(fs.readFileSync(path.join(ablage, 'liste.json'), 'utf8')).map(t => t.name)).toEqual(['eigene Quelle'])
}

function verweigert(argumente, marker, modus = 'list') {
  const r = aufrufen(argumente, modus)
  expect(r.error, r.stderr).toBeUndefined()
  expect(fs.existsSync(marker), 'die unzulässige Konfiguration wurde vor der Quellprüfung importiert').toBe(false)
  expect(r.status, r.stdout + r.stderr).not.toBe(0)
  expect(r.stderr).toMatch(/Unzulässige Quelle|symbolisch/)
}

describe('Vitest: tatsächliche Root- und Konfigurationsquelle vor dem Import', () => {
  it.each([
    ['lange Optionen', ['--root', 'unter', '--config', 'lokal.mjs']],
    ['Gleichheitszeichen', ['--root=unter', '--config=lokal.mjs']],
    ['native Kurzoptionen', ['-r', 'unter', '-c', 'lokal.mjs']],
  ])('erhält eine gültige eigene Unterordnerkonfiguration über %s', (_name, argumente) => {
    const marker = path.join(basis, 'eigener-import')
    konfiguration(path.join(wurzel, 'unter/lokal.mjs'), marker)
    erlaubt(argumente, marker)
  })

  it('erhält einen nativen Konfigurationspaketnamen innerhalb der eigenen Quelle', () => {
    const marker = path.join(basis, 'paket-import')
    const paket = path.join(wurzel, 'node_modules/eigene-vitest-konfiguration')
    fs.mkdirSync(paket, { recursive: true })
    fs.writeFileSync(path.join(paket, 'package.json'), JSON.stringify({ type: 'module', main: 'index.mjs', exports: './index.mjs' }))
    konfiguration(path.join(paket, 'index.mjs'), marker)
    erlaubt(['--config', 'eigene-vitest-konfiguration'], marker)
  })

  it('prüft den tatsächlich vom eigenen Root gewählten Konfigurationspfad vor dem Import', () => {
    const marker = path.join(basis, 'fremder-import')
    const ziel = path.join(fremd, 'fremd.mjs')
    konfiguration(ziel, marker)
    konfiguration(path.join(wurzel, 'vitest.config.mjs'), path.join(basis, 'ungueltiger-kontrollimport'))
    fs.symlinkSync(ziel, path.join(wurzel, 'unter/vitest.config.mjs'))
    verweigert(['--root', 'unter', '--config', 'vitest.config.mjs'], marker)
  })

  it('verweigert eine automatisch gewählte symbolische Konfiguration vor dem Import', () => {
    const marker = path.join(basis, 'fremder-import')
    const ziel = path.join(fremd, 'fremd.mjs')
    konfiguration(ziel, marker)
    fs.symlinkSync(ziel, path.join(wurzel, 'unter/vitest.config.mjs'))
    verweigert(['--root', 'unter'], marker)
  })

  it('verweigert eine ausdrückliche symbolische Konfiguration innerhalb der eigenen Quelle vor dem Import', () => {
    const marker = path.join(basis, 'symbolischer-import')
    const ziel = path.join(wurzel, 'tatsaechlich.mjs')
    konfiguration(ziel, marker)
    fs.symlinkSync(ziel, path.join(wurzel, 'gewaehlt.mjs'))
    verweigert(['--config', './gewaehlt.mjs'], marker)
  })

  it.each(['list', 'run'])('verweigert eine fremde Konfiguration über -c vor dem %s-Import', modus => {
    const marker = path.join(basis, 'fremder-import')
    const ziel = path.join(fremd, 'fremd.mjs')
    konfiguration(ziel, marker)
    verweigert(['-c', ziel], marker, modus)
  })

  it.each(['list', 'run'])('verweigert einen fremden Root über -r vor dem %s-Import', modus => {
    const marker = path.join(basis, 'fremder-import')
    konfiguration(path.join(fremd, 'vitest.config.mjs'), marker)
    verweigert(['-r', fremd], marker, modus)
  })
})
