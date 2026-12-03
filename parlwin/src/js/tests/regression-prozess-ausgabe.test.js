// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

let directory, savedDirectory, writes, ausfuehren
beforeEach(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-prozess-ausgabe-'))
  savedDirectory = process.env.PARLWIN_REGRESSION_ABLAGE
  process.env.PARLWIN_REGRESSION_ABLAGE = directory
  vi.resetModules()
  ;({ ausfuehren } = await import(pathToFileURL(path.join(process.cwd(), 'tests/regression/hilfen.mjs')).href))
  writes = []
  vi.spyOn(process.stdout, 'write').mockImplementation(value => { writes.push(String(value)); return true })
})
afterEach(() => {
  vi.restoreAllMocks()
  if (savedDirectory === undefined) delete process.env.PARLWIN_REGRESSION_ABLAGE
  else process.env.PARLWIN_REGRESSION_ABLAGE = savedDirectory
  fs.rmSync(directory, { recursive: true, force: true })
})

describe('Prozessausgabe ohne letzten Zeilenumbruch', () => {
  for (const channel of ['stdout', 'stderr']) {
    it(`erhält die letzte native ${channel}-Ausgabe auf der Konsole`, async () => {
      const seen = []
      const logfile = path.join(directory, 'native.log')
      const result = await ausfuehren(process.execPath, ['-e', `process.${channel}.write('native-ausgabe'); process.exitCode = 17`], {
        protokoll: logfile,
        zeile: (text, source) => seen.push([text, source]),
      })
      expect(result.code).toBe(17)
      expect(writes.join('')).toBe('native-ausgabe\n')
      expect(seen).toEqual([['native-ausgabe', channel]])
      expect(fs.readFileSync(logfile, 'utf8')).toBe('native-ausgabe')
    })
  }

  it('erhält still, vollständige Zeilen und den nativen Exitcode', async () => {
    const seen = []
    const result = await ausfuehren(process.execPath, ['-e', "process.stdout.write('erste\\nletzte'); process.exitCode = 17"], {
      still: true,
      zeile: (text, source) => seen.push([text, source]),
    })
    expect(result.code).toBe(17)
    expect(writes).toEqual([])
    expect(seen).toEqual([['erste', 'stdout'], ['letzte', 'stdout']])
  })
})
