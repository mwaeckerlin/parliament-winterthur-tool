// @vitest-environment node
/**
 * Der Nachlauf des Testlaufs (tests/regression.mjs, `schlussregression`), §9a:
 * Nach den Reparaturrunden führt er nur die Tests aus, die auf dem jetzigen
 * Quellstand noch nicht bestanden haben. Ein freigegebener Lauf beginnt mit
 * unverändertem Quellstand keinen neuen Lauf, und die Aufnahme bleibt Pflicht.
 *
 * Der Treiber läuft ganz, mit seinem Journal, seinem Inventar und seiner
 * Entscheidung über die Freigabe, in einem eigenen Verzeichnis
 * (PARLWIN_REGRESSION_ABLAGE). Ersetzt sind nur die Teile, die Docker brauchen
 * (`abh`): Jede Gruppe liefert das Ergebnis, das der Fall vorgibt.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const PW_TEST = { id: 'pw:chromium:a.spec.js::ein Test', projekt: 'chromium', pfad: ['a.spec.js', 'ein Test'] }
const WAECHTER = { stackErlaubt: () => ({ erlaubt: false, grund: 'Komponententest' }), lokalErlaubt: () => true, projekte: new Set() }

let ablage
let umgebung

async function laden() {
  vi.resetModules()
  return import('../../../../tests/regression.mjs')
}

function journal() {
  const datei = path.join(ablage, 'journal.jsonl')
  if (!fs.existsSync(datei)) return []
  return fs.readFileSync(datei, 'utf8').split('\n').filter(Boolean).map((z) => JSON.parse(z))
}

/**
 * Setzt die Gegenstellen ein. `urteil(gruppe, aufruf)` bestimmt das Ergebnis jeder
 * Gruppe (`aufruf` zählt die Aufrufe dieser Gruppe), `stand.quelle` den Quellstand,
 * `stand.bild` den Rückgabewert der Aufnahme.
 */
function gegenstellen(m, stand) {
  const protokoll = { gruppen: [], aufnahmen: 0 }
  const aufrufe = {}
  m.abh.phpTestBildBauen = async () => ({ code: 0 })
  m.abh.einzelInventar = async () => []
  m.abh.gruppenHash = (g) => `h-${g}-${stand.quelle}`
  m.abh.quellIdentitaet = () => stand.quelle
  m.abh.gruppeAusfuehren = async (lauf, g) => {
    protokoll.gruppen.push(g)
    aufrufe[g] = (aufrufe[g] || 0) + 1
    lauf.beginn(`${g}:gruppe`)
    lauf.ende(`${g}:gruppe`, stand.urteil ? stand.urteil(g, aufrufe[g]) : 'bestanden', {})
    return 0
  }
  m.abh.stack = {
    abschnittListe: () => [],
    aufbauen: async () => ({}),
    playwrightInventar: async () => [PW_TEST],
    zustandHerstellen: async () => 0,
    abschnitte: async () => ({ code: 0, ergebnisse: {} }),
    markenBestimmen: () => ({}),
    projektName: (b) => `test_${b}`,
    playwright: async (browser, { ereignis }) => {
      protokoll.gruppen.push('playwright')
      ereignis({ ereignis: 'beginn', id: PW_TEST.id })
      ereignis({ ereignis: 'ende', id: PW_TEST.id, ergebnis: 'bestanden', dauer_ms: 1 })
      return { code: 0 }
    },
    bild: async () => {
      protokoll.aufnahmen += 1
      return stand.bild ? stand.bild() : { code: 0, bilder: 3 }
    },
  }
  return protokoll
}

const aufruf = (m, stand, neu = false) => m.schlussregression(WAECHTER, stand.quelle, { neu, bildZiel: path.join(ablage, 'bilder') })
const zaehlen = (liste) => liste.reduce((m, g) => ({ ...m, [g]: (m[g] || 0) + 1 }), {})

describe('Nachlauf des Testlaufs: nur Tests ohne Bestanden-Ergebnis auf dem jetzigen Stand', () => {
  beforeEach(() => {
    ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-nachlauf-'))
    umgebung = { ablage: process.env.PARLWIN_REGRESSION_ABLAGE, ohne: process.env.PARLWIN_TESTS_OHNE_E2E }
    process.env.PARLWIN_REGRESSION_ABLAGE = ablage
    process.env.PARLWIN_TESTS_OHNE_E2E = '0'
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    for (const [name, wert] of [['PARLWIN_REGRESSION_ABLAGE', umgebung.ablage], ['PARLWIN_TESTS_OHNE_E2E', umgebung.ohne]]) {
      if (wert === undefined) delete process.env[name]
      else process.env[name] = wert
    }
    vi.restoreAllMocks()
    fs.rmSync(ablage, { recursive: true, force: true })
  })

  it('führt nach einer Reparatur nur den reparierten Test noch einmal aus und gibt ohne vollständige Schlussregression frei', async () => {
    const m = await laden()
    // Die Gruppe «lint» fällt im ersten Lauf und besteht im zweiten.
    const stand = { quelle: 'q1', urteil: (g, n) => (g === 'lint' && n === 1 ? 'rot' : 'bestanden') }
    const protokoll = gegenstellen(m, stand)
    const erster = await aufruf(m, stand, true)
    expect(erster.freigegeben).toBe(false)
    const nachErstem = zaehlen(protokoll.gruppen)
    expect(nachErstem.lint).toBe(1)
    const zweiter = await aufruf(m, stand)
    expect(zweiter.freigegeben, 'die Reparatur gibt nicht frei').toBe(true)
    const gesamt = zaehlen(protokoll.gruppen)
    expect(gesamt.lint, 'die reparierte Gruppe läuft einmal in der Reparatur').toBe(2)
    for (const [g, n] of Object.entries(gesamt)) {
      if (g !== 'lint') expect(n, `«${g}» lief nach seinem Bestehen noch einmal`).toBe(nachErstem[g])
    }
    expect(protokoll.aufnahmen, 'die Aufnahme ist Pflicht und läuft einmal').toBe(1)
    expect(journal().filter((e) => e.ereignis === 'lauf')).toHaveLength(1)
  })

  it('ein freigegebener Lauf mit unverändertem Quellstand tut nichts: keine Tests, keine Aufnahme, kein neuer Lauf', async () => {
    const m = await laden()
    const stand = { quelle: 'q1' }
    const protokoll = gegenstellen(m, stand)
    expect((await aufruf(m, stand, true)).freigegeben).toBe(true)
    const vorher = { gruppen: protokoll.gruppen.length, aufnahmen: protokoll.aufnahmen }
    const wieder = await aufruf(m, stand)
    expect(wieder.freigegeben).toBe(true)
    expect(protokoll.gruppen.length, 'ein Test lief noch einmal').toBe(vorher.gruppen)
    expect(protokoll.aufnahmen, 'die Aufnahme lief noch einmal').toBe(vorher.aufnahmen)
    expect(journal().filter((e) => e.ereignis === 'lauf'), 'ein neuer Lauf begann').toHaveLength(1)
    expect(journal().filter((e) => e.ereignis === 'beginn' && e.runde > 1)).toEqual([])
  })

  it('ein geänderter Quellstand nach der Freigabe führt jeden Test einmal auf dem neuen Stand aus, im selben Lauf', async () => {
    const m = await laden()
    const stand = { quelle: 'q1' }
    const protokoll = gegenstellen(m, stand)
    await aufruf(m, stand, true)
    const nachErstem = zaehlen(protokoll.gruppen)
    stand.quelle = 'q2'
    const zweiter = await aufruf(m, stand)
    expect(zweiter.freigegeben).toBe(true)
    const gesamt = zaehlen(protokoll.gruppen)
    for (const [g, n] of Object.entries(nachErstem)) expect(gesamt[g], `«${g}» lief nicht genau einmal auf dem neuen Stand`).toBe(n + 1)
    expect(journal().filter((e) => e.ereignis === 'lauf'), 'der Stand ändert den Lauf nicht').toHaveLength(1)
    // Jede Gruppe trägt auf q2 ihren Hash für die nächste Auswahl.
    const gruen = JSON.parse(fs.readFileSync(path.join(ablage, 'gruppen-gruen.json'), 'utf8'))
    expect(Object.values(gruen).every((e) => e.hash.endsWith('-q2'))).toBe(true)
  })

  it('der Nachlauf nach einer Quelländerung mitten in der Reparatur führt nur die Tests aus, die auf dem neuen Stand nicht bestanden haben', async () => {
    const m = await laden()
    // Lauf 1 auf q1: «lint» rot. Reparatur auf q2: «lint» besteht, alle übrigen bestanden auf q1 und laufen auf q2 im Nachlauf.
    const stand = { quelle: 'q1', urteil: (g, n) => (g === 'lint' && n === 1 ? 'rot' : 'bestanden') }
    const protokoll = gegenstellen(m, stand)
    await aufruf(m, stand, true)
    const nachErstem = zaehlen(protokoll.gruppen)
    stand.quelle = 'q2'
    const zweiter = await aufruf(m, stand)
    expect(zweiter.freigegeben).toBe(true)
    const gesamt = zaehlen(protokoll.gruppen)
    expect(gesamt.lint, '«lint» läuft nach der Reparatur genau einmal auf q2').toBe(2)
    for (const [g, n] of Object.entries(nachErstem)) {
      if (g !== 'lint') expect(gesamt[g], `«${g}» lief auf q2 nicht genau einmal`).toBe(n + 1)
    }
  })

  it('setzt nach einer Unterbrechung in der Aufnahme nur mit der Aufnahme fort und behält die Aufnahme als Pflicht', async () => {
    const m = await laden()
    const stand = { quelle: 'q1', bild: async () => ({ code: 1, bilder: 0 }) }
    const protokoll = gegenstellen(m, stand)
    const erster = await aufruf(m, stand, true)
    expect(erster.freigegeben, 'ohne Bild keine Freigabe').toBe(false)
    const nachErstem = protokoll.gruppen.length
    stand.bild = async () => ({ code: 0, bilder: 3 })
    const zweiter = await aufruf(m, stand)
    expect(zweiter.freigegeben).toBe(true)
    expect(protokoll.gruppen.length, 'ein bestandener Test lief wieder').toBe(nachErstem)
    expect(protokoll.aufnahmen).toBe(2)
  })

  it('ein Quellstand, der sich während des Laufs ändert, verhindert die Freigabe', async () => {
    const m = await laden()
    const stand = { quelle: 'q1' }
    gegenstellen(m, stand)
    m.abh.gruppeAusfuehren = async (lauf, g) => {
      lauf.beginn(`${g}:gruppe`)
      lauf.ende(`${g}:gruppe`, 'bestanden', {})
      stand.quelle = 'q-geaendert'
      return 0
    }
    const r = await m.schlussregression(WAECHTER, 'q1', { neu: true, bildZiel: path.join(ablage, 'bilder') })
    expect(r.freigegeben).toBe(false)
  })
})
