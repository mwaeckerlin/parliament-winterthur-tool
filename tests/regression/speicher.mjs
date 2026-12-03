// Speicherwächter: misst, was frei ist, bevor ein Stack oder ein lokaler
// Prozess startet, und schreibt den Verlauf alle 30s ins Protokoll.
//
// Container laufen in der cgroup von dockerd und zählen gegen MemAvailable.
// node, vitest und eslint laufen in der cgroup dieses Prozesses, in der
// Entwicklungsumgebung also in deren Scope mit memory.high und memory.max.
import fs from 'node:fs'
import path from 'node:path'
import { ABLAGE, lesen, melden, LaufFehler, warte } from './hilfen.mjs'
import { stackBudget } from './ressourcen.mjs'

const VERLAUF = path.join(ABLAGE, 'speicher.jsonl')
// Was neben einem Stack mindestens frei bleibt.
export const RESERVE = 8 * 1024 ** 3

export const LOKAL_BEDARF = 2 * 1024 ** 3

// Wer in der Warteschlange läuft, hält sie, solange er wartet. Fehlt der Speicher, wartet
// der Lauf darum nur kurz und endet dann mit dem Grund, statt die Warteschlange
// neun Minuten lang für andere Läufe zu sperren (gemessen: drei Läufe warteten 9 bis
// 13 Minuten, und der Speicher blieb die ganze Zeit 0,2 GiB unter der Grenze).
// Den Wiederholungsversuch stellt der Aufrufer des Laufs neu in die Warteschlange.
export const WARTEN_VERSUCHE = 3
export const WARTEN_INTERVALL = 10_000

/** Der Aufrufer setzt den Bedarf aus seinen tatsächlichen Containergrenzen. */
export async function vorStart(anlass, bedarf, { lokal = false, versuche = WARTEN_VERSUCHE, intervall = WARTEN_INTERVALL } = {}) {
  if (!process.env.PACTA_LOCK_HOLDER_MACHINE) return
  const waechter = new Waechter()
  for (let versuch = 0; versuch < versuche; versuch++) {
    const entscheid = waechter.startErlaubt(bedarf, { lokal })
    if (entscheid.erlaubt) return
    melden(`[speicher] ${anlass} wartet: ${entscheid.grund}`)
    if (versuch + 1 < versuche) await warte(intervall)
  }
  throw new LaufFehler(`${anlass}: vor dem Start fehlt Speicher für den Bedarf und 8GiB Reserve`)
}

export function memAvailable() {
  const text = fs.readFileSync('/proc/meminfo', 'utf8')
  const m = text.match(/^MemAvailable:\s+(\d+) kB/m)
  return m ? Number(m[1]) * 1024 : 0
}

function eigeneCgroup() {
  try {
    const zeile = fs.readFileSync('/proc/self/cgroup', 'utf8').split('\n').find((z) => z.startsWith('0::'))
    return zeile ? path.join('/sys/fs/cgroup', zeile.slice(3)) : ''
  } catch {
    return ''
  }
}

function wert(datei) {
  try {
    return fs.readFileSync(datei, 'utf8').trim()
  } catch {
    return ''
  }
}

export function scope() {
  const pfad = eigeneCgroup()
  const zahl = (name) => {
    const w = wert(path.join(pfad, name))
    return w === 'max' ? Infinity : w === '' ? null : Number(w)
  }
  const ereignisse = Object.fromEntries(wert(path.join(pfad, 'memory.events')).split('\n').filter(Boolean).map((z) => z.split(' ')).map(([k, v]) => [k, Number(v)]))
  return { pfad, current: zahl('memory.current'), high: zahl('memory.high'), max: zahl('memory.max'), peak: zahl('memory.peak'), ereignisse }
}

/** Speicher der Container eines Compose-Projekts, in Byte, je Container und gesamt. */
export function stackSpeicher(projekt) {
  const ids = lesen('docker', ['ps', '-q', '--filter', `label=com.docker.compose.project=${projekt}`]).stdout.split('\n').filter(Boolean)
  if (!ids.length) return { gesamt: 0, je: {} }
  const r = lesen('docker', ['stats', '--no-stream', '--format', '{{json .}}', ...ids])
  const je = {}
  let gesamt = 0
  for (const zeile of r.stdout.split('\n').filter(Boolean)) {
    const d = JSON.parse(zeile)
    const m = String(d.MemUsage || '').match(/^([\d.]+)\s*([KMGT]?i?B)/)
    if (!m) continue
    const faktor = { B: 1, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4, kB: 1000, MB: 1e6, GB: 1e9 }[m[2]] || 1
    je[d.Name] = Math.round(Number(m[1]) * faktor)
    gesamt += je[d.Name]
  }
  return { gesamt, je }
}

const GiB = (b) => (b === null || b === undefined ? '?' : b === Infinity ? 'max' : `${(b / 1024 ** 3).toFixed(2)}GiB`)

export class Waechter {
  constructor() {
    this.projekte = new Set()
    this.bedarf = 0
    this.zeitgeber = null
  }

  messen(anlass = 'verlauf') {
    const s = scope()
    const eintrag = { zeit: new Date().toISOString(), anlass, memAvailable: memAvailable(), scope: s, stacks: {} }
    for (const p of this.projekte) {
      eintrag.stacks[p] = stackSpeicher(p)
      this.bedarf = Math.max(this.bedarf, eintrag.stacks[p].gesamt)
    }
    fs.appendFileSync(VERLAUF, `${JSON.stringify(eintrag, (k, v) => (v === Infinity ? 'max' : v))}\n`)
    const stacks = Object.entries(eintrag.stacks).map(([p, v]) => `${p}=${GiB(v.gesamt)}`).join(' ')
    melden(`[speicher] ${anlass}: MemAvailable=${GiB(eintrag.memAvailable)} memory.current=${GiB(s.current)} memory.high=${GiB(s.high)} memory.max=${GiB(s.max)} events.high=${s.ereignisse.high ?? '?'} events.oom_kill=${s.ereignisse.oom_kill ?? '?'} ${stacks}`)
    return eintrag
  }

  starten() {
    this.messen('beginn')
    this.zeitgeber = setInterval(() => this.messen(), 30_000)
    this.zeitgeber.unref()
  }

  anhalten() {
    if (this.zeitgeber) clearInterval(this.zeitgeber)
    this.messen('ende')
  }

  /** Merkt den gemessenen Bedarf des ersten Stacks (Höchstwert über alle Messungen). */
  bedarfMessen(projekt) {
    const s = stackSpeicher(projekt)
    this.bedarf = Math.max(this.bedarf, s.gesamt)
    melden(`[speicher] Stack ${projekt} belegt ${GiB(s.gesamt)}: ${Object.entries(s.je).map(([n, b]) => `${n}=${GiB(b)}`).join(' ')}`)
    return s.gesamt
  }

  /** Darf ein weiterer Stack starten? Erst wenn ein Bedarf gemessen ist. */
  stackErlaubt() {
    const frei = memAvailable()
    if (!this.bedarf) return { erlaubt: false, grund: 'noch kein Bedarf eines Stacks gemessen' }
    const bedarf = stackBudget()
    const rest = this.restBudget()
    const danach = frei - bedarf - rest
    return { erlaubt: danach >= RESERVE, grund: `MemAvailable ${GiB(frei)} minus neues Budget ${GiB(bedarf)} und verbleibende Zusagen ${GiB(rest)} = ${GiB(danach)}, verlangt ${GiB(RESERVE)}` }
  }

  restBudget(ohne = '') {
    let rest = 0
    for (const projekt of this.projekte) {
      if (projekt !== ohne) rest += Math.max(0, stackBudget() - stackSpeicher(projekt).gesamt)
    }
    return rest
  }

  /** Prüft den vollständigen zusätzlichen Bedarf vor einem Start. */
  startErlaubt(bedarf, { lokal = false } = {}) {
    if (!Number.isSafeInteger(bedarf) || bedarf <= 0) throw new LaufFehler('Der zusätzliche Speicherbedarf muss eine positive Bytezahl sein')
    const frei = memAvailable()
    if (frei - bedarf < RESERVE) return { erlaubt: false, grund: `MemAvailable ${GiB(frei)} minus Bedarf ${GiB(bedarf)} unterschreitet ${GiB(RESERVE)}` }
    if (!lokal) return { erlaubt: true, grund: 'Hostreserve bleibt erhalten' }
    const s = scope()
    const grenze = Math.min(s.high ?? 0, s.max ?? 0)
    if (s.current === null || !grenze) return { erlaubt: false, grund: 'Die Speichermessung des eigenen Scopes fehlt' }
    if (s.current + bedarf > grenze || (Number.isFinite(s.high) && s.current + bedarf > 0.9 * s.high)) return { erlaubt: false, grund: `Scope ${GiB(s.current)} plus Bedarf ${GiB(bedarf)} überschreitet die zulässige Grenze` }
    return { erlaubt: true, grund: 'Hostreserve und Scope reichen für den zusätzlichen Bedarf' }
  }

  lokalErlaubt(bedarf = LOKAL_BEDARF) {
    return this.startErlaubt(bedarf, { lokal: true }).erlaubt
  }
}
