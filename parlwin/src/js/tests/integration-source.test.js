// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const wurzel = [0, 1, 2, 3].reduce(ort => path.dirname(ort), path.dirname(fileURLToPath(import.meta.url)))
const skript = 'tests/e2e/run-compose-e2e.sh'
let privat
let vorher

function fixture() {
  fs.mkdirSync(path.join(privat, 'tests/regression'), { recursive: true })
  fs.mkdirSync(path.join(privat, 'tests/e2e'), { recursive: true })
  fs.mkdirSync(path.join(privat, 'parlwin/vendor'), { recursive: true })
  fs.writeFileSync(path.join(privat, 'docker-compose.yml'), 'services: {}\nnetworks: {}\nvolumes: {}\n')
  fs.writeFileSync(path.join(privat, 'tests/e2e/docker-compose.e2e.yml'), 'services: {}\nnetworks: {}\nvolumes: {}\n')
  fs.copyFileSync(path.join(wurzel, 'tests/regression.mjs'), path.join(privat, 'tests/regression.mjs'))
  for (const name of fs.readdirSync(path.join(wurzel, 'tests/regression')).filter(name => name.endsWith('.mjs'))) {
    fs.copyFileSync(path.join(wurzel, 'tests/regression', name), path.join(privat, 'tests/regression', name))
  }
  fs.symlinkSync(fs.realpathSync(path.join(wurzel, 'node_modules')), path.join(privat, 'node_modules'))
  fs.writeFileSync(path.join(privat, '.gitignore'), 'node_modules\nparlwin/vendor\njournal\n')
  // Dieses eigene Programm benötigt weder Docker noch einen Dienst. Es misst die ausgeführte Variante.
  fs.writeFileSync(path.join(privat, skript), `#!/usr/bin/env bash
WERT=korrekt
printf '%s\n' '##INT {"ereignis":"beginn","id":"int:probe"}'
if [[ "$WERT" == korrekt ]]; then
  printf '%s\n' '##INT {"ereignis":"ende","id":"int:probe","ergebnis":"bestanden"}'
else
  printf '%s\n' '##INT {"ereignis":"ende","id":"int:probe","ergebnis":"rot"}'
fi
`)
  for (const args of [['init', '--quiet'], ['add', '--', '.']]) {
    const r = spawnSync('git', args, { cwd: privat, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: privat, GIT_CONFIG_NOSYSTEM: '1' } })
    expect(r.status, r.stderr).toBe(0)
  }
}

async function moduleLaden() {
  vi.resetModules()
  const stack = await import(path.join(privat, 'tests/regression/stack.mjs'))
  const kopie = await import(path.join(privat, 'tests/regression/kopie.mjs'))
  // Die Standardumgebung ist eine fremde Grenze dieses Komponententests; das Abschnittsprogramm läuft tatsächlich.
  stack.werkzeug.lesen = () => ({ code: 0, stdout: '', stderr: '' })
  return { stack, kopie }
}

describe('Private Quelle der Integrationsabschnitte', () => {
  beforeEach(() => {
    privat = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-int-quelle-'))
    vorher = process.env.PARLWIN_REGRESSION_ABLAGE
    process.env.PARLWIN_REGRESSION_ABLAGE = path.join(privat, 'journal')
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', '')
    vi.stubEnv('MACHINE_LOCK_DOCKER_OWNER', '')
    fixture()
  })

  afterEach(() => {
    if (vorher === undefined) delete process.env.PARLWIN_REGRESSION_ABLAGE
    else process.env.PARLWIN_REGRESSION_ABLAGE = vorher
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    fs.rmSync(privat, { recursive: true, force: true })
  })

  it('führt die tatsächliche private Bash-Variante aus und erhält den gemeinsamen Quellstand', async () => {
    const { stack, kopie } = await moduleLaden()
    const original = fs.readFileSync(path.join(privat, skript), 'utf8')
    const ziel = path.join(privat, 'journal/variante')
    const manifest = kopie.projektKopie(ziel, { quelle: privat, dateien: [skript], pakete: false })
    kopie.schalterAnwenden(ziel, [['probe', skript, 2, 'WERT=korrekt', 'WERT=falsch']], manifest)
    const r = await stack.abschnitte('chromium', ['int:probe'], () => {}, {}, { wurzel: ziel, manifest })
    expect(r.ergebnisse['int:probe'].ergebnis).toBe('rot')
    expect(fs.readFileSync(path.join(privat, skript), 'utf8')).toBe(original)
    expect((await stack.abschnitte('chromium', ['int:probe'])).ergebnisse['int:probe'].ergebnis).toBe('bestanden')
  })

  it('verweigert eine nach ihrer Erfassung geänderte Variante vor dem Programmstart', async () => {
    const { stack, kopie } = await moduleLaden()
    const ziel = path.join(privat, 'journal/variante')
    const manifest = kopie.projektKopie(ziel, { quelle: privat, dateien: [skript], pakete: false })
    fs.appendFileSync(path.join(ziel, skript), '# Nach der Erfassung geändert\n')
    const start = vi.spyOn(stack.werkzeug, 'ausfuehren')
    await expect(stack.abschnitte('chromium', ['int:probe'], () => {}, {}, { wurzel: ziel, manifest })).rejects.toThrow('Variante änderte sich')
    expect(start).not.toHaveBeenCalled()
  })

  it('bindet die tatsächliche Stack-Wurzel nach zusätzlicher Umgebung und erhält die private Quellwurzel', async () => {
    const { stack, kopie } = await moduleLaden()
    fs.writeFileSync(path.join(privat, skript), `#!/usr/bin/env bash
printf '##INT {"ereignis":"ende","id":"int:probe","ergebnis":"bestanden","quelle":"%s","stack_wurzel":"%s"}\\n' "\${BASH_SOURCE[0]}" "$PARLWIN_STACK_WURZEL"
`)
    const ziel = path.join(privat, 'journal/variante')
    const manifest = kopie.projektKopie(ziel, { quelle: privat, dateien: [skript], pakete: false })
    const r = await stack.abschnitte('chromium', ['int:probe'], () => {}, { PARLWIN_STACK_WURZEL: '/falsche-stack-wurzel' }, { wurzel: ziel, manifest })
    expect(r.ergebnisse['int:probe'].stack_wurzel).toBe(privat)
    expect(r.ergebnisse['int:probe'].quelle).toBe(path.join(ziel, skript))
  })

  it('verweigert eine symbolische Variantenwurzel vor dem Programmstart', async () => {
    const { stack, kopie } = await moduleLaden()
    const ziel = path.join(privat, 'journal/variante')
    const manifest = kopie.projektKopie(ziel, { quelle: privat, dateien: [skript], pakete: false })
    const alias = path.join(privat, 'journal/alias')
    fs.symlinkSync(ziel, alias)
    const start = vi.spyOn(stack.werkzeug, 'ausfuehren')
    await expect(stack.abschnitte('chromium', ['int:probe'], () => {}, {}, { wurzel: alias, manifest })).rejects.toThrow('symbolischen Link')
    expect(start).not.toHaveBeenCalled()
  })

  it('erhält den tatsächlich ausgeführten Variantenpfad über negative und positive Integrationsphasen', async () => {
    const { stack } = await moduleLaden()
    const m = await import(path.join(privat, 'tests/regression.mjs'))
    m.abh.quellIdentitaet = () => 'eigene-quelle'
    m.abh.laufzeitIdentitaet = () => 'eigene-laufzeit'
    const varianten = []
    m.abh.stack = {
      aufbauen: async () => ({}),
      abschnittListe: () => [{ id: 'int:probe', requires: [], gesamtlauf: true }],
      zustandHerstellen: async () => 0,
      abschnitte: async (...args) => {
        expect(args[4]?.wurzel).toBeTruthy()
        expect(fs.existsSync(path.join(args[4].wurzel, skript))).toBe(true)
        varianten.push(args[4].wurzel)
        return stack.abschnitte(...args)
      },
    }
    const plan = path.join(privat, 'journal/plan.json')
    const phasen = [true, false, true, false].map((negativ, i) => ({ name: 'phase-' + i,
      schalter: negativ ? ['probe'] : [], int: ['int:probe'], rot: negativ ? ['int:probe'] : [], gruen: negativ ? [] : ['int:probe'] }))
    fs.writeFileSync(plan, JSON.stringify({ name: 'Eigener Bash-Pfad', schalter: [['probe', skript, 2, 'WERT=korrekt', 'WERT=falsch', 'alle']], phasen }))
    expect(await m.doppelpruefung(plan, { projekte: new Set() }, { quelle: 'eigene-quelle' })).toBe(true)
    expect(varianten).toHaveLength(4)
    for (const variante of varianten) expect(fs.existsSync(variante)).toBe(false)
  })
})
