import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'

describe('Doppelprüfung: wörtlicher Quelltext', () => {
  it('übernimmt Dollarzeichen und folgende Zeichen unverändert in die private Variante', async () => {
    const url = pathToFileURL(path.join(process.cwd(), 'tests/regression/kopie.mjs')).href
    const { schalterAnwenden } = await import(/* @vite-ignore */ url)
    const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-literal-'))
    const datei = 'quelle.js'
    const pfad = path.join(wurzel, datei)
    const original = 'const wert = true; // bleibt\n'
    try {
      for (const ersatz of ['$&', '$`', "$'", '$$']) {
        fs.writeFileSync(pfad, original)
        const manifest = [{ datei, sha: createHash('sha256').update(original).digest('hex') }]
        schalterAnwenden(wurzel, [['literal', datei, 1, 'true', ersatz]], manifest)
        expect(fs.readFileSync(pfad, 'utf8'), ersatz).toBe('const wert = ' + ersatz + '; // bleibt\n')
      }
    } finally {
      fs.rmSync(wurzel, { recursive: true, force: true })
    }
  })
})
