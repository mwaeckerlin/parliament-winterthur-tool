import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolveConfig } from 'vite'

describe('Vitest: ausschliesslich explizite Prozessumgebung', () => {
  let wurzel
  let gelesen

  beforeEach(() => {
    wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-dotenv-'))
    fs.chmodSync(wurzel, 0o700)
    gelesen = []
    vi.stubEnv('VITE_PARLWIN_DATEI_PRUEFUNG', undefined)
    vi.stubEnv('VITE_PARLWIN_PROZESS_PRUEFUNG', 'ausdruecklicher-testwert')
    const original = fs.readFileSync
    vi.spyOn(fs, 'readFileSync').mockImplementation((datei, ...argumente) => {
      if (typeof datei === 'string' && /^\.env(?:\.|$)/.test(path.basename(datei))) {
        if (path.dirname(path.resolve(datei)) !== wurzel) throw new Error('Die Testfixture verweigert eine fremde dotenv-Datei')
        gelesen.push(path.basename(datei))
      }
      return original(datei, ...argumente)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    fs.rmSync(wurzel, { recursive: true, force: true })
  })

  const konfiguration = () => resolveConfig({
    configFile: path.join(process.cwd(), 'vitest.config.js'),
    root: wurzel,
    mode: 'test',
    logLevel: 'silent',
  }, 'serve', 'test', 'test')

  it.each(['.env', '.env.local', '.env.test', '.env.test.local'])('öffnet %s der privaten Fixture nicht', async (name) => {
    fs.writeFileSync(path.join(wurzel, name), 'VITE_PARLWIN_DATEI_PRUEFUNG=nur-synthetischer-inhalt\n', { mode: 0o600 })
    const config = await konfiguration()
    expect(gelesen).toEqual([])
    expect(config.env.VITE_PARLWIN_DATEI_PRUEFUNG).toBeUndefined()
  })

  it('erhält ausdrücklich gesetzte Prozessvariablen', async () => {
    fs.writeFileSync(path.join(wurzel, '.env'), 'VITE_PARLWIN_PROZESS_PRUEFUNG=synthetischer-dateiwert\n', { mode: 0o600 })
    const config = await konfiguration()
    expect(config.env.VITE_PARLWIN_PROZESS_PRUEFUNG).toBe('ausdruecklicher-testwert')
  })
})
