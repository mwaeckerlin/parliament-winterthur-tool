// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WURZEL = Array.from({ length: 4 }).reduce((p) => path.dirname(p), path.dirname(fileURLToPath(import.meta.url)))
const ID = 'a'.repeat(64)
let ablage
let vorher

beforeEach(() => {
  ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-janus-'))
  vorher = process.env.PARLWIN_REGRESSION_ABLAGE
  process.env.PARLWIN_REGRESSION_ABLAGE = ablage
  vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'fixture-janus')
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  if (vorher === undefined) delete process.env.PARLWIN_REGRESSION_ABLAGE
  else process.env.PARLWIN_REGRESSION_ABLAGE = vorher
  vi.restoreAllMocks()
  fs.rmSync(ablage, { recursive: true, force: true })
})

async function gegenstelle({ status = 'running', neustarts = 0, besitzer = 'fixture-janus', kontextOwner = 'fixture-janus', antwortId = ID, logCode = 0 } = {}) {
  vi.resetModules()
  const modul = await import(path.join(WURZEL, 'tests', 'regression', 'janus.mjs'))
  const aufrufe = []
  const stand = {
    id: antwortId, image: `sha256:${'b'.repeat(64)}`, zustand: { Status: status, Running: status === 'running', Restarting: status === 'restarting', ExitCode: 1 },
    neustarts, pfad: '/usr/bin/init', argumente: [], projekt: 'parlwin_e2e_chromium', dienst: 'janus', wurzel: WURZEL, besitzer,
  }
  const werkzeug = {
    lesen: (_b, args) => {
      aufrufe.push(args)
      if (args[0] === 'inspect') return { code: 0, stdout: JSON.stringify(stand), stderr: '' }
      return { code: 0, stdout: `${ID}\n`, stderr: '' }
    },
    ausfuehren: async (_b, args, optionen) => {
      aufrufe.push(args)
      fs.appendFileSync(optionen.protokoll, '2026-01-01T00:00:00Z synthetische Janus-Logzeile\n')
      return { code: logCode }
    },
  }
  return { modul, aufrufe, werkzeug, stand, kontext: { env: { COMPOSE_PROJECT_NAME: 'parlwin_e2e_chromium', PARLWIN_STACK_OWNER: kontextOwner }, wurzel: WURZEL, anlass: 'start' } }
}

describe('Janus-Diagnose vor dem Abbau', () => {
  it('sichert Zustand, Image-ID und vollständiges Log eines Neustarts vor der roten Startprüfung', async () => {
    const { modul, werkzeug, kontext, stand, aufrufe } = await gegenstelle({ status: 'restarting', neustarts: 3 })
    const bericht = await modul.janusAufzeichnen(werkzeug, kontext)
    expect(() => modul.janusStartPruefen(bericht)).toThrow('restarting')
    const gespeichert = JSON.parse(fs.readFileSync(bericht.datei, 'utf8'))
    expect(gespeichert.container[0].vorher).toEqual(stand)
    expect(gespeichert.container[0].nachher).toEqual(stand)
    expect(fs.readFileSync(gespeichert.container[0].log, 'utf8')).toContain('synthetische Janus-Logzeile')
    expect(aufrufe.find((a) => a[0] === 'logs')).toEqual(['logs', '--timestamps', ID])
    expect(aufrufe.some((a) => a.includes('--follow'))).toBe(false)
  })

  it('erhält einen laufenden Janus ohne bisherigen Neustart als begrenzten Startnachweis', async () => {
    const { modul, werkzeug, kontext } = await gegenstelle()
    const bericht = await modul.janusAufzeichnen(werkzeug, kontext)
    expect(() => modul.janusStartPruefen(bericht)).not.toThrow()
    expect(JSON.parse(fs.readFileSync(bericht.datei, 'utf8')).anlass).toBe('start')
  })

  it('liest kein Log eines Containers mit fremdem Queue-Owner', async () => {
    const { modul, werkzeug, kontext, aufrufe } = await gegenstelle({ besitzer: 'fremder-lauf' })
    await expect(modul.janusAufzeichnen(werkzeug, kontext)).rejects.toMatchObject({ details: { zuordnungUnsicher: true } })
    expect(aufrufe.some((a) => a[0] === 'logs')).toBe(false)
  })

  it('verweigert einen leeren erwarteten Ersteller auch bei leerem Containerlabel', async () => {
    const { modul, werkzeug, kontext, aufrufe } = await gegenstelle({ besitzer: '', kontextOwner: '' })
    await expect(modul.janusAufzeichnen(werkzeug, kontext)).rejects.toMatchObject({ details: { zuordnungUnsicher: true } })
    expect(aufrufe.some((a) => a[0] === 'logs')).toBe(false)
  })

  it.each([ID + 'ff', ID + '/fremd', 'b'.repeat(64)])('verweigert eine manipulierte oder fremde Container-ID vor jeder Logdatei: %s', async (antwortId) => {
    const { modul, werkzeug, kontext, aufrufe } = await gegenstelle({ antwortId })
    await expect(modul.janusAufzeichnen(werkzeug, kontext)).rejects.toMatchObject({ details: { zuordnungUnsicher: true } })
    expect(aufrufe.some((a) => a[0] === 'logs')).toBe(false)
    expect(fs.readdirSync(ablage, { recursive: true }).some((name) => name.endsWith('.log'))).toBe(false)
  })

  it('meldet einen gescheiterten Logabruf und erhält dessen gemessenen Exitcode', async () => {
    const { modul, werkzeug, kontext } = await gegenstelle({ logCode: 125 })
    const bericht = await modul.janusAufzeichnen(werkzeug, kontext)
    expect(() => modul.janusStartPruefen(bericht)).toThrow('125')
    expect(JSON.parse(fs.readFileSync(bericht.datei, 'utf8')).container[0].logCode).toBe(125)
  })

  it('sichert vor compose down und erhält die Diagnose nach dem Entfernen des Stackverzeichnisses', async () => {
    const { werkzeug, aufrufe } = await gegenstelle()
    const stack = await import(path.join(WURZEL, 'tests', 'regression', 'stack.mjs'))
    let abgebaut = false
    stack.werkzeug.lesen = (b, args, optionen) => {
      if (b === 'bash') return { code: 0, stdout: 'NEXTCLOUD_DB_PASSWORD=x\n', stderr: '' }
      if (args[0] === 'ps') return { code: 0, stdout: abgebaut ? '' : ID, stderr: '' }
      if (args[0] === 'network' || args[0] === 'volume') return args[1] === 'inspect'
        ? { code: 1, stdout: '', stderr: 'Error: No such ' + args[0] }
        : { code: 0, stdout: '', stderr: '' }
      if (args.includes('{{json .Config.Labels}}')) return { code: 0, stderr: '', stdout: JSON.stringify({
        'com.docker.compose.project': 'parlwin_e2e_chromium', 'com.docker.compose.project.working_dir': WURZEL, 'claude.machine-run': 'fixture-janus',
      }) }
      return werkzeug.lesen(b, args, optionen)
    }
    stack.werkzeug.ausfuehren = async (b, args, optionen) => {
      if (args.includes('down')) { abgebaut = true; aufrufe.push(args); return { code: 0 } }
      return werkzeug.ausfuehren(b, args, optionen)
    }
    const standDir = path.join(ablage, 'parlwin_e2e_chromium')
    fs.mkdirSync(standDir)
    fs.writeFileSync(path.join(standDir, 'stack.json'), '{}')
    await stack.abbauen('chromium')
    expect(aufrufe.findIndex((a) => a[0] === 'logs')).toBeLessThan(aufrufe.findIndex((a) => a.includes('down')))
    expect(fs.existsSync(standDir)).toBe(false)
    const verzeichnis = path.join(ablage, 'janus-diagnose', 'parlwin_e2e_chromium')
    const berichte = fs.readdirSync(verzeichnis, { recursive: true }).filter((n) => n.endsWith('zustand.json'))
    expect(berichte).toHaveLength(1)
    const bericht = JSON.parse(fs.readFileSync(path.join(verzeichnis, berichte[0]), 'utf8'))
    expect(fs.readFileSync(bericht.container[0].log, 'utf8')).toContain('synthetische Janus-Logzeile')
  })
})
