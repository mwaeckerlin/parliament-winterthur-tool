// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const fremderErsteller = 'parlwin-prozess-ausgabe-initial-3407001'
const bericht = { suites: [{ title: 'a.spec.js', suites: [{ title: 'Gruppe', specs: [{ title: 'Fall', tests: [{ projectName: 'chromium', annotations: [] }] }] }] }] }
let directory
let savedEnvironment

describe('Regression: Inventar einer lokalen Gruppe ohne E2E-Stack', () => {
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-inventar-ohne-stack-'))
    savedEnvironment = { ablage: process.env.PARLWIN_REGRESSION_ABLAGE, owner: process.env.PACTA_LOCK_HOLDER_MACHINE }
    process.env.PARLWIN_REGRESSION_ABLAGE = directory
    delete process.env.PACTA_LOCK_HOLDER_MACHINE
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })
  afterEach(() => {
    for (const [name, value] of [['PARLWIN_REGRESSION_ABLAGE', savedEnvironment.ablage], ['PACTA_LOCK_HOLDER_MACHINE', savedEnvironment.owner]]) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
    vi.doUnmock(path.join(root, 'tests/regression/hash.mjs'))
    vi.restoreAllMocks()
    fs.rmSync(directory, { recursive: true, force: true })
  })

  it('listet Playwright ohne Stack in einem eigenen Container, lässt den fremden Stand unberührt und der Aufbau prüft den Ersteller weiter', async () => {
    const datei = path.join(directory, 'parlwin_e2e_chromium', 'stack.json')
    fs.mkdirSync(path.dirname(datei), { recursive: true })
    fs.writeFileSync(datei, JSON.stringify({ marken: {}, nutzer: '', owner: fremderErsteller }))
    const vorher = fs.readFileSync(datei, 'utf8')
    vi.resetModules()
    vi.doMock(path.join(root, 'tests/regression/hash.mjs'), async () => ({
      ...await vi.importActual(path.join(root, 'tests/regression/hash.mjs')),
      bildHash: () => 'kontrollierter-hash', bildId: () => '',
    }))
    const stack = await import(pathToFileURL(path.join(root, 'tests/regression/stack.mjs')).href)
    const aufrufe = []
    stack.werkzeug.lesen = (command, args) => {
      aufrufe.push([command, ...args])
      return { code: 0, stdout: '', stderr: '' }
    }
    stack.werkzeug.ausfuehren = async (command, args, options = {}) => {
      aufrufe.push([command, ...args])
      if (args[0] === 'run') options.zeile(JSON.stringify(bericht), 'stdout')
      return { code: 0 }
    }

    const tests = await stack.playwrightInventar('chromium', ['chromium'], { ohneStack: true })

    expect(tests.map((t) => t.id)).toEqual(['pw:chromium:a.spec.js::Gruppe › Fall'])
    expect(aufrufe.map((a) => a.slice(0, 2))).toEqual([['docker', 'build'], ['docker', 'run']])
    const lauf = aufrufe[1]
    expect(lauf).toEqual(expect.arrayContaining(['--rm', '--init', '--network', 'none', 'mwaeckerlin/parliament-winterthur-tool:playwright-kontrollierter-hash', '--list']))
    expect(aufrufe.flat().some((a) => a === 'compose' || String(a).includes('parlwin_e2e_'))).toBe(false)
    expect(fs.readFileSync(datei, 'utf8')).toBe(vorher)
    expect(fs.existsSync(path.join(directory, 'compose.regression.yml'))).toBe(false)

    aufrufe.length = 0
    await expect(stack.imagesBauen('chromium')).rejects.toThrow('parlwin_e2e_chromium: der gespeicherte lokale Ersteller gehört nicht diesem Benutzer')
    expect(aufrufe).toEqual([])
    expect(fs.readFileSync(datei, 'utf8')).toBe(vorher)
  })

  it('nennt den Ladefehler einer Testdatei, wenn Playwright --list scheitert', async () => {
    vi.resetModules()
    vi.doMock(path.join(root, 'tests/regression/hash.mjs'), async () => ({
      ...await vi.importActual(path.join(root, 'tests/regression/hash.mjs')),
      bildHash: () => 'kontrollierter-hash', bildId: () => 'vorhanden',
    }))
    const stack = await import(pathToFileURL(path.join(root, 'tests/regression/stack.mjs')).href)
    stack.werkzeug.ausfuehren = async (command, args, options = {}) => {
      options.zeile(JSON.stringify({ suites: [], errors: [{ message: 'SyntaxError: a.spec.js: Unexpected token (52:0)\n\n  50 | …' }] }), 'stdout')
      options.zeile('stderr-zeile', 'stderr')
      return { code: 1 }
    }

    const fehler = await stack.playwrightInventar('chromium', ['chromium'], { ohneStack: true }).catch((e) => e)

    expect(fehler.message).toBe('Playwright --list endete mit 1: SyntaxError: a.spec.js: Unexpected token (52:0)')
    expect(fehler.details.ausgabe).toEqual(['stderr-zeile'])
  })
})
