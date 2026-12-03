// @vitest-environment node
/**
 * Der Container der Tests eines E2E-Stacks (tests/regression/stack.mjs) ist der
 * Dienst `playwright` des Compose-Projekts. Ein Einmal-Container aus
 * `docker compose run` überstand das Aufräumen der Warteschlange, die jedes
 * Compose-Projekt mit `docker compose down` abbaut. Gemessen wird an den
 * Aufrufen, die stack.mjs an docker gibt (`werkzeug` in stack.mjs), und an der
 * Zusatzdatei für Compose, die es schreibt.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

let ablage
let vorher

async function stackMitGegenstelle({ laeuft = () => '', uebrig = '' } = {}) {
  vi.resetModules()
  const stack = await import('../../../../tests/regression/stack.mjs')
  const aufrufe = []
  stack.werkzeug.lesen = (befehl, argumente) => {
    if (befehl === 'bash') return { code: 0, stdout: 'NEXTCLOUD_DB_PASSWORD=x\n', stderr: '' }
    if (argumente.includes('ps') && argumente.includes('playwright')) return { code: 0, stdout: laeuft(aufrufe), stderr: '' }
    if (argumente[0] === 'ps') return { code: 0, stdout: aufrufe.some(a => a.includes('down')) ? uebrig : '', stderr: '' }
    if (['network', 'volume'].includes(argumente[0]) && argumente[1] === 'inspect') return { code: 1, stdout: '', stderr: 'Error: No such ' + argumente[0] }
    return { code: 0, stdout: '', stderr: '' }
  }
  stack.werkzeug.ausfuehren = async (befehl, argumente) => {
    aufrufe.push([befehl, ...argumente])
    return { code: 0 }
  }
  return { stack, aufrufe }
}

describe('E2E-Stack: der Container der Tests gehört zum Compose-Projekt', () => {
  beforeEach(() => {
    ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-stack-'))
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

  it('startet ihn als Dienst mit `docker compose up`, nie als Einmal-Container mit `run`', async () => {
    const { stack, aufrufe } = await stackMitGegenstelle({ laeuft: (a) => (a.length ? 'abc123\n' : '') })
    const id = await stack.pwContainerStarten('chromium')
    expect(id).toBe('abc123')
    const compose = aufrufe.filter((a) => a[0] === 'docker' && a[1] === 'compose')
    expect(compose, 'kein Aufruf von docker compose').toHaveLength(1)
    expect(compose[0]).toEqual(expect.arrayContaining(['up', '-d', '--no-deps', 'playwright']))
    expect(compose[0]).not.toContain('run')
    expect(compose[0]).not.toContain('--name')
  })

  it('nimmt einen laufenden Container der Tests, ohne einen zweiten zu starten', async () => {
    const { stack, aufrufe } = await stackMitGegenstelle({ laeuft: () => 'def456\n' })
    expect(await stack.pwContainerStarten('chromium')).toBe('def456')
    expect(aufrufe).toEqual([])
  })

  it('gibt dem Dienst playwright in der Zusatzdatei einen Befehl, der den Lauf über wartet', async () => {
    const { stack } = await stackMitGegenstelle()
    stack.overrideSchreiben({ playwright: 'bild:marke', 'nextcloud-nginx': 'nginx:marke' })
    const zeilen = fs.readFileSync(path.join(ablage, 'compose.regression.yml'), 'utf8').split('\n')
    const ab = zeilen.indexOf('  playwright:')
    expect(ab).toBeGreaterThan(-1)
    const dienst = (name) => {
      const start = zeilen.indexOf(`  ${name}:`)
      expect(start).toBeGreaterThan(-1)
      const ende = zeilen.findIndex((zeile, index) => index > start && /^ {2}[a-z][a-z0-9-]*:$/.test(zeile))
      return zeilen.slice(start + 1, ende === -1 ? undefined : ende)
    }
    const playwright = dienst('playwright')
    expect(playwright[0]).toBe('    image: bild:marke')
    expect(playwright.filter(zeile => /^ {4}command:/.test(zeile))).toEqual(['    command: ["node", "-e", "setInterval(() => {}, 1 << 30)"]'])
    expect(dienst('nextcloud-nginx').some(zeile => /^ {4}command:/.test(zeile))).toBe(false)
  })

  it('erlaubt den Sicherungsdienst ausschliesslich mit gemessener UID und GID ohne root', async () => {
    const { stack } = await stackMitGegenstelle()
    stack.overrideSchreiben({ playwright: 'bild:marke' }, '1000:1001')
    const datei = path.join(ablage, 'compose.regression.yml')
    const gueltig = fs.readFileSync(datei, 'utf8')
    expect(gueltig).toContain('user: "1000:1001"')
    for (const nutzer of ['0:0', 'root', '1000', '1000:0', 'fehler']) {
      expect(() => stack.overrideSchreiben({}, nutzer)).toThrow('Sicherungsdienst')
      expect(fs.readFileSync(datei, 'utf8')).toBe(gueltig)
    }
    stack.overrideSchreiben({ playwright: 'bild:marke' })
    expect(fs.readFileSync(datei, 'utf8')).not.toContain('  sicherung:')
    await expect(stack.zustandHerstellen('chromium', 's1')).rejects.toThrow('Sicherungsdienst')
  })

  it('baut den Stack mit dem Profil des Containers der Tests ab und meldet, was danach noch steht', async () => {
    const { stack, aufrufe } = await stackMitGegenstelle({ uebrig: 'aaa\nbbb\n' })
    await expect(stack.abbauen('chromium')).rejects.toThrow('nach docker compose down stehen noch Container des Projekts: aaa, bbb')
    const down = aufrufe.find((a) => a.includes('down'))
    expect(down).toEqual(expect.arrayContaining(['--profile', 'tools', '--remove-orphans']))
  })

  it('kennzeichnet alle Dienste mit dem tatsächlichen Aufrufer der Warteschlange', async () => {
    const { stack } = await stackMitGegenstelle()
    vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'parlwin-test-123')
    try {
      stack.overrideSchreiben({ playwright: 'bild:marke', 'nextcloud-nginx': 'nginx:marke' }, '1000:1000')
      const text = fs.readFileSync(path.join(ablage, 'compose.regression.yml'), 'utf8')
      for (const dienst of ['nextcloud-nginx', 'nextcloud-php-fpm', 'nextcloud-db', 'collabora', 'smtp-relay', 'parlwin-realtime', 'access-fix', 'parlwin-quelle', 'playwright', 'sicherung', 'app-bau']) {
        const block = text.split(`  ${dienst}:\n`)[1]?.split(/\n {2}[a-z]/)[0]
        expect(block, dienst).toContain('claude.machine-run: "parlwin-test-123"')
      }
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('baut einen Stack ohne übrige Container ohne Fehler ab', async () => {
    const { stack } = await stackMitGegenstelle({ uebrig: '' })
    await expect(stack.abbauen('chromium')).resolves.toBeUndefined()
  })

  it('tauscht die private Realtime-Quelle im eigenen Dienst und misst den gestarteten Hauptprozess', async () => {
    const { stack, aufrufe } = await stackMitGegenstelle()
    vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'fixture-123')
    try {
      const quelle = path.join(ablage, 'server.js')
      fs.writeFileSync(quelle, 'console.log("private Variante")\n')
      const { createHash } = await import('node:crypto')
      const sha = createHash('sha256').update(fs.readFileSync(quelle)).digest('hex')
      const stand = path.join(ablage, 'parlwin_e2e_chromium')
      fs.mkdirSync(stand)
      fs.writeFileSync(path.join(stand, 'stack.json'), JSON.stringify({ s1: true, nutzer: '1000:1000', marken: { 'parlwin-realtime': 'fixture:realtime' } }))
      stack.werkzeug.lesen = (_cmd, args) => ({ code: 0, stderr: '', stdout: args.includes('inspect')
        ? JSON.stringify({ 'com.docker.compose.project': 'parlwin_e2e_chromium', 'com.docker.compose.service': 'parlwin-realtime', 'claude.machine-run': 'fixture-123' })
        : args.includes('ps') ? (args.includes('parlwin-realtime') ? 'realtime-id\n' : 'php-id\n') : 'NEXTCLOUD_DB_PASSWORD=x\n' })
      stack.werkzeug.ausfuehren = async (cmd, args, optionen = {}) => {
        aufrufe.push([cmd, ...args])
        if (args.includes('--input-type=commonjs')) optionen.zeile?.(JSON.stringify({ pfad: '/app/server.js', sha, uid: 1000, bereit: true }), 'stdout')
        if (args.some((a) => String(a).includes('status.php'))) optionen.zeile?.('{"installed":true}', 'stdout')
        return { code: 0 }
      }
      await stack.zustandHerstellen('chromium', 's1', [{ dienst: 'parlwin-realtime', ziel: 'server.js', quelle }])
      expect(aufrufe.filter((a) => a[1] === 'cp')).toEqual([['docker', 'cp', quelle, 'realtime-id:/app/server.js']])
      expect(aufrufe.filter((a) => a.includes('restart'))).toEqual([['docker', 'compose', 'restart', 'parlwin-realtime']])
      const gespeichert = JSON.parse(fs.readFileSync(path.join(stand, 'stack.json'), 'utf8'))
      expect(gespeichert.realtimeQuelle).toMatchObject({ pfad: '/app/server.js', sha, quelle })
      stack.werkzeug.ausfuehren = async (_cmd, _args, optionen = {}) => {
        optionen.zeile?.(JSON.stringify({ pfad: '/app/anderes.js', sha, uid: 1000, bereit: true }), 'stdout')
        return { code: 0 }
      }
      await expect(stack.realtimeTauschen('chromium', quelle)).rejects.toThrow('Realtime-Hauptprozess')
      stack.werkzeug.lesen = (_cmd, args) => ({ code: 0, stderr: '', stdout: args.includes('inspect')
        ? JSON.stringify({ 'com.docker.compose.project': 'parlwin_e2e_chromium', 'com.docker.compose.service': 'parlwin-realtime', 'claude.machine-run': 'fremder-lauf' })
        : 'realtime-id\n' })
      const vorher = aufrufe.length
      await expect(stack.realtimeTauschen('chromium', quelle)).rejects.toThrow('gehört nicht zum aktuellen Lauf')
      expect(aufrufe).toHaveLength(vorher)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it.each([
    ['startet die Realtime-Messung bei leerem PATH mit dem laufenden Node-Binary', false],
    ['erhält Exitcode und native stderr-Diagnose einer fehlgeschlagenen Realtime-Messung', true],
  ])('%s', async (_titel, fehler) => {
    const { stack, aufrufe } = await stackMitGegenstelle()
    vi.stubEnv('PACTA_LOCK_HOLDER_MACHINE', 'fixture-123')
    try {
      const quelle = path.join(ablage, 'server.js')
      fs.writeFileSync(quelle, 'console.log("private Variante")\n')
      const { createHash } = await import('node:crypto')
      const sha = createHash('sha256').update(fs.readFileSync(quelle)).digest('hex')
      const stand = path.join(ablage, 'parlwin_e2e_chromium')
      fs.mkdirSync(stand)
      fs.writeFileSync(path.join(stand, 'stack.json'), JSON.stringify({ s1: true, marken: { 'parlwin-realtime': 'fixture:realtime' } }))
      stack.werkzeug.lesen = (_cmd, args) => ({ code: 0, stderr: '', stdout: args.includes('inspect')
        ? JSON.stringify({ 'com.docker.compose.project': 'parlwin_e2e_chromium', 'com.docker.compose.service': 'parlwin-realtime', 'claude.machine-run': 'fixture-123' })
        : args.includes('ps') ? 'realtime-id\n' : 'NEXTCLOUD_DB_PASSWORD=x\n' })
      stack.werkzeug.ausfuehren = async (cmd, args, optionen = {}) => {
        aufrufe.push([cmd, ...args])
        if (!args.includes('exec')) return { code: 0 }
        const executable = args[args.indexOf('parlwin-realtime') + 1]
        if (fehler || executable !== '/proc/1/exe') {
          optionen.zeile?.('OCI runtime exec failed: exec: "node": executable file not found in $PATH', 'stderr')
          return { code: 127 }
        }
        optionen.zeile?.(JSON.stringify({ pfad: '/app/server.js', sha, uid: 1000, bereit: true }), 'stdout')
        return { code: 0 }
      }
      if (fehler) {
        await expect(stack.realtimeTauschen('chromium', quelle)).rejects.toThrow('Realtime-Hauptprozess konnte nicht gemessen werden (127): OCI runtime exec failed: exec: "node": executable file not found in $PATH')
        expect(JSON.parse(fs.readFileSync(path.join(stand, 'stack.json'), 'utf8')).realtimeQuelle).toBeUndefined()
      } else {
        await expect(stack.realtimeTauschen('chromium', quelle)).resolves.toBeUndefined()
        expect(JSON.parse(fs.readFileSync(path.join(stand, 'stack.json'), 'utf8')).realtimeQuelle).toMatchObject({ pfad: '/app/server.js', sha, quelle })
      }
      expect(aufrufe.find((a) => a.includes('exec'))).toEqual(expect.arrayContaining(['exec', '-T', 'parlwin-realtime', '/proc/1/exe', '--input-type=commonjs', '-e']))
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

/**
 * Die Aufnahme der Bilder (`bild()`) legt die Datei des Design-Laufs in den
 * Container der Tests. Bleibt sie dort, nimmt das nächste `--list` sie ins
 * Inventar auf, und der nächste Playwright-Lauf führt sie ohne Kennwort aus.
 */
describe('E2E-Stack: die Aufnahme der Bilder räumt den Container der Tests auf', () => {
  const ID = 'c0ffee'
  let ziel

  async function stackFuerBild({ aufnahme }) {
    vi.resetModules()
    const stack = await import('../../../../tests/regression/stack.mjs')
    const aufrufe = []
    const umgebungen = []
    const stand = path.join(ablage, 'parlwin_e2e_chromium')
    fs.mkdirSync(stand, { recursive: true })
    fs.writeFileSync(path.join(stand, 'stack.json'), JSON.stringify({ nutzer: '1000:1000' }))
    stack.werkzeug.lesen = (befehl, argumente) => {
      if (befehl === 'bash') return { code: 0, stdout: 'NEXTCLOUD_DB_PASSWORD=x\n', stderr: '' }
      if (argumente.includes('ps')) return { code: 0, stdout: `${ID}\n`, stderr: '' }
      return { code: 0, stdout: '', stderr: '' }
    }
    stack.werkzeug.ausfuehren = async (befehl, argumente, optionen = {}) => {
      aufrufe.push([befehl, ...argumente])
      umgebungen.push(optionen.env)
      if (argumente.some((a) => String(a).includes('status.php'))) optionen.zeile?.('{"installed":true}', 'stdout')
      if (argumente.includes('design-capture.spec.js')) return aufnahme(argumente)
      if (argumente[0] === 'cp' && String(argumente[1]).endsWith(':/work/bilder')) {
        fs.mkdirSync(argumente[2], { recursive: true })
        fs.writeFileSync(path.join(argumente[2], 'bild.png'), 'png')
      }
      return { code: 0 }
    }
    return { stack, aufrufe, umgebungen }
  }

  const imContainer = (aufrufe) => aufrufe.filter((a) => a[0] === 'docker' && a[1] === 'exec' && a[2] === ID)
  const entfernt = (aufruf, pfad) => aufruf.includes('rm') && aufruf.includes(pfad)

  beforeEach(() => {
    ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-stack-'))
    ziel = path.join(ablage, 'design')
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

  it('entfernt die Datei des Design-Laufs nach der Aufnahme aus dem Container', async () => {
    const { stack, aufrufe } = await stackFuerBild({ aufnahme: async () => ({ code: 0 }) })
    const r = await stack.bild(ziel)
    expect(r).toEqual({ code: 0, bilder: 1 })
    const danach = imContainer(aufrufe).at(-1)
    expect(danach, 'nach der Aufnahme bleibt /work/design-capture.spec.js im Container').toBeDefined()
    expect(entfernt(danach, '/work/design-capture.spec.js')).toBe(true)
  })

  it('erzeugt das Wegwerfpasswort mit 24 kryptographisch zufälligen Bytes und gibt es über die Umgebung weiter', async () => {
    const { stack, aufrufe, umgebungen } = await stackFuerBild({ aufnahme: async () => ({ code: 0 }) })
    const { randomBytes } = await import('node:crypto')
    stack.werkzeug.randomBytes = vi.fn(randomBytes)
    await stack.bild(ziel)
    expect(stack.werkzeug.randomBytes).toHaveBeenCalledOnce()
    expect(stack.werkzeug.randomBytes).toHaveBeenCalledWith(24)
    const anlegen = aufrufe.findIndex((a) => a.includes('user:add'))
    const passwort = umgebungen[anlegen].OC_PASS
    expect(passwort).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(Buffer.from(passwort, 'base64url')).toHaveLength(24)
    expect(aufrufe.flat()).not.toContain(passwort)
    expect(umgebungen.find((u) => u?.PW_DESIGN_PASS)?.PW_DESIGN_PASS).toBe(passwort)
  })

  it('entfernt die Datei auch, wenn die Aufnahme abbricht', async () => {
    const { stack, aufrufe } = await stackFuerBild({ aufnahme: async () => { throw new Error('Playwright brach ab') } })
    await expect(stack.bild(ziel)).rejects.toThrow('Playwright brach ab')
    expect(entfernt(imContainer(aufrufe).at(-1), '/work/design-capture.spec.js')).toBe(true)
  })

  it('leert die Bilder im Container vor der Aufnahme, damit keine alten mitgezählt werden', async () => {
    const { stack, aufrufe } = await stackFuerBild({ aufnahme: async () => ({ code: 0 }) })
    await stack.bild(ziel)
    const aufnahme = aufrufe.findIndex((a) => a.includes('design-capture.spec.js') && a.includes('npx'))
    const leeren = aufrufe.findIndex((a) => a[1] === 'exec' && entfernt(a, '/work/bilder'))
    expect(leeren, 'die Bilder eines früheren Laufs bleiben im Container').toBeGreaterThan(-1)
    expect(leeren).toBeLessThan(aufnahme)
  })
})
