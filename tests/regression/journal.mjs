// Das Journal des Laufs: eine Zeile JSON je Ereignis, angehängt an
// tests/.regression/journal.jsonl, ausserhalb jedes Containers. Ein Absturz
// kann höchstens die letzte Zeile halb schreiben; das Lesen lässt eine
// unvollständige letzte Zeile weg, und es gilt der Stand davor.
//
// Ereignisse: lauf (Beginn eines logischen Laufs mit Quellstand, Inventar und
// Auswahl), beginn und ende je Test, hash (die Eingaben einer Gruppe, gemessen
// vor ihrem Start), phase (Beginn und Ende mit Dauer), urteil (das Ergebnis der
// Tests vor der Aufnahme der Bilder), fertig, messung, stack. Daraus ergibt
// sich für jeden Test sein letzter Stand.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { ABLAGE, LaufFehler, uhrzeit, ablagePruefen } from './hilfen.mjs'

const DATEI = path.join(ABLAGE, 'journal.jsonl')
const SPERRE = path.join(ABLAGE, 'lauf.lock')
// flock nimmt die Sperre atomar. Sein Prozess hält sie, solange die Pipe zum
// aufrufenden Lauf offen ist; auch bei dessen Absturz schliesst der Kernel sie.
// Die Datei bleibt stehen, damit alle Aufrufer denselben Inode sperren.
export async function sperreNehmen() {
  ablagePruefen(SPERRE)
  return new Promise((resolve, reject) => {
    const kind = spawn('flock', ['--nonblock', '--no-fork', '--conflict-exit-code', '73', SPERRE,
      process.execPath, '-e', 'process.stdout.write("gesperrt\\n"); process.stdin.resume()'], { stdio: ['pipe', 'pipe', 'pipe'] })
    let bestaetigt = false
    let fehler = ''
    let ausgabe = ''
    const fertig = new Promise((ende) => kind.on('close', ende))
    kind.stderr.on('data', (text) => { fehler += text.toString() })
    kind.on('error', (e) => reject(new LaufFehler(`Die Testsperre konnte nicht starten: ${e.message}`)))
    kind.stdout.on('data', (text) => {
      ausgabe += text.toString()
      if (!bestaetigt && ausgabe.includes('gesperrt\n')) {
        bestaetigt = true
        resolve(async () => { kind.stdin.end(); await fertig })
      }
    })
    kind.on('close', (code) => {
      if (!bestaetigt) reject(new LaufFehler(code === 73 ? `Ein anderer Lauf dieses Projekts läuft (${SPERRE})` : `Die Testsperre endete mit ${code}: ${fehler.trim()}`))
    })
  })
}

export function schreiben(eintrag) {
  ablagePruefen(DATEI)
  fs.appendFileSync(DATEI, `${JSON.stringify({ zeit: uhrzeit(), ...eintrag })}\n`)
}

export function alleEreignisse() {
  ablagePruefen(DATEI)
  if (!fs.existsSync(DATEI)) return []
  const zeilen = fs.readFileSync(DATEI, 'utf8').split('\n')
  const ereignisse = []
  for (const z of zeilen) {
    if (!z.trim()) continue
    try {
      ereignisse.push(JSON.parse(z))
    } catch {
      // eine abgebrochene letzte Zeile
    }
  }
  return ereignisse
}

/**
 * Der Stand des letzten logischen Laufs: seine Kopfdaten und je Test der
 * letzte Stand in jeder Runde.
 */
export function letzterLauf() {
  const ereignisse = alleEreignisse()
  let kopf = null
  let tests = new Map()
  for (const e of ereignisse) {
    if (e.ereignis === 'lauf') {
      kopf = e
      tests = new Map()
    } else if (!kopf || e.lauf !== kopf.lauf) {
      continue
    } else if (e.ereignis === 'runde') {
      // Eine Runde mit neuem Quellstand trägt ihn; jeder Bestanden-Eintrag merkt
      // sich den Quellstand, auf dem er lief.
      kopf = { ...kopf, phase: e.phase, runde: e.runde, ...(e.quelle ? { quelle: e.quelle } : {}) }
    } else if (e.ereignis === 'beginn') {
      const t = tests.get(e.id) || { versuche: [] }
      t.laeuft = { runde: e.runde, phase: e.phase, zeit: e.zeit }
      tests.set(e.id, t)
    } else if (e.ereignis === 'ende') {
      const t = tests.get(e.id) || { versuche: [] }
      t.laeuft = null
      t.versuche.push({ runde: e.runde, phase: e.phase, ergebnis: e.ergebnis, dauer_ms: e.dauer_ms, beleg: e.beleg, hash: e.hash, quelle: kopf.quelle })
      if (e.ergebnis === 'bestanden') t.bestanden = { runde: e.runde, phase: e.phase, quelle: kopf.quelle }
      else t.bestanden = t.bestanden && e.ergebnis === 'gesperrt' ? t.bestanden : null
      tests.set(e.id, t)
    } else if (e.ereignis === 'hash') {
      const versuch = tests.get(e.id)?.versuche.at(-1)
      if (versuch) versuch.hash = e.hash
    } else if (e.ereignis === 'urteil') {
      kopf = { ...kopf, urteil: e }
    } else if (e.ereignis === 'fertig') {
      kopf = { ...kopf, fertig: e }
    }
  }
  return { kopf, tests }
}
