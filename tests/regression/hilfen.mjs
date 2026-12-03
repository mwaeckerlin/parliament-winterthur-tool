// Gemeinsame Hilfen des Laufs: Prozesse starten und ihre Ausgabe zeilenweise
// lesen, Protokoll mit Uhrzeit, Pfade unter tests/.regression.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

export const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Der Eigentümer der Compose-Projekte eines Checkouts: dieselben acht Zeichen wie E2E_OWNER in tests/stack.sh. */
export function eigentuemer(wurzel = WURZEL) {
  return createHash('sha256').update(fs.realpathSync(wurzel)).digest('hex').slice(0, 8)
}

/**
 * Eine Kopie oder ein Git-Worktree: nur der Haupt-Checkout hat .git als
 * Verzeichnis. Eine Variante der Doppelprüfung unter tests/.regression/ hat ein
 * eigenes .git-Verzeichnis und gilt trotzdem als Kopie (wie stack_ist_kopie in tests/stack.sh).
 */
export function istKopie(wurzel = WURZEL) {
  const echt = fs.realpathSync(wurzel)
  if (echt.split(path.sep).includes('.regression')) return true
  try { return !fs.statSync(path.join(echt, '.git')).isDirectory() } catch { return true }
}

/** Die Images der Testläufe eines Checkouts, getaggt mit seinem Hash. */
export function testBilder(wurzel = WURZEL) {
  const hash = eigentuemer(wurzel)
  return [`parlwin-php-test:${hash}`, `parlwin-composer-audit:${hash}`]
}

/**
 * Entfernt die genannten Images, soweit sie vorhanden sind; sie werden mit
 * `docker image ls --filter reference=` gefunden. Gibt die Fehler zurück: eine
 * Auflistung oder ein Entfernen, das fehlschlägt, ist einer.
 */
export function bilderEntfernen(bilder) {
  const fehler = []
  for (const bild of bilder) {
    const liste = lesen('docker', ['image', 'ls', '--quiet', '--filter', `reference=${bild}`])
    if (liste.code !== 0) { fehler.push(`das Image ${bild} konnte nicht aufgelistet werden (${liste.code}): ${liste.stderr.trim()}`); continue }
    if (!liste.stdout.trim()) continue
    const r = lesen('docker', ['image', 'rm', bild])
    if (r.code !== 0) fehler.push(`das Image ${bild} konnte nicht entfernt werden (${r.code}): ${r.stderr.trim()}`)
  }
  return fehler
}
// PARLWIN_REGRESSION_ABLAGE legt Journal, Protokoll und Zusatzdatei für Compose
// woanders ab; die Komponententests des Laufs schreiben so in ein eigenes
// Verzeichnis und nie in das Journal eines laufenden Laufs.
export const ABLAGE = process.env.PARLWIN_REGRESSION_ABLAGE || path.join(WURZEL, 'tests', '.regression')
/** Journal und abgeleitete Dateien liegen im Projekt oder in einer eigenen temporären Ablage. */
export function ablagePruefen(datei) {
  const ziel = path.resolve(datei)
  const basis = path.resolve(ABLAGE)
  const erlaubt = (p, wurzel) => p === wurzel || p.startsWith(`${wurzel}${path.sep}`)
  if ((!erlaubt(basis, path.join(WURZEL, 'tests', '.regression')) && !erlaubt(basis, path.join(WURZEL, '.claude', 'runs')) && !erlaubt(basis, '/tmp')) || !erlaubt(ziel, basis)) throw new Error(`Unzulässige Testablage: ${ziel}`)
  let teil = path.parse(ziel).root
  for (const name of ziel.slice(teil.length).split(path.sep)) {
    if (/^(?:\.aws|\.ssh|\.gnupg|\.git|\.agents|\.codex|\.env(?:\..*)?)$/.test(name)) throw new Error(`Geschützter Pfad in der Testablage: ${ziel}`)
    teil = path.join(teil, name)
    if (fs.existsSync(teil) && fs.lstatSync(teil).isSymbolicLink()) throw new Error(`Die Testablage enthält einen symbolischen Link: ${teil}`)
  }
  return ziel
}
ablagePruefen(ABLAGE)
fs.mkdirSync(ABLAGE, { recursive: true })

const PROTOKOLL = path.join(ABLAGE, 'lauf.log')

export function uhrzeit() {
  return new Date().toISOString()
}

/** Eine Zeile ins Protokoll und auf die Konsole. */
export function melden(text) {
  const zeile = `${uhrzeit()} ${text}`
  console.log(zeile)
  fs.appendFileSync(PROTOKOLL, `${zeile}\n`)
}

/** Fehler des Laufs selbst (nicht eines Tests): mit Ursache, als Ausnahme. */
export class LaufFehler extends Error {
  constructor(meldung, details = {}) {
    super(meldung)
    this.name = 'LaufFehler'
    this.details = details
  }
}

/** Prüft die gewählte Quelle vor dem Lesen, auch bei einer privaten Variantenwurzel. */
export function quelleUnter(wurzel, datei) {
  const teile = datei.split(/[\\/]/)
  const alleTeile = [...wurzel.split(path.sep), ...teile]
  if (path.isAbsolute(datei) || alleTeile.some((t) => ['..', '.env', '.aws', '.ssh', '.git', '.codex', '.agents'].includes(t) || (t.startsWith('.env.') && t !== '.env.sample'))) throw new LaufFehler(`Unzulässige Quelle der Doppelprüfung: ${datei}`)
  let ort = wurzel
  if (fs.lstatSync(ort).isSymbolicLink()) throw new LaufFehler(`Die Quellwurzel ist ein symbolischer Link: ${ort}`)
  for (const teil of teile) {
    ort = path.join(ort, teil)
    if (fs.lstatSync(ort).isSymbolicLink()) throw new LaufFehler(`Die Quelle enthält einen symbolischen Link: ${ort}`)
  }
  return ort
}

/**
 * Startet einen Befehl ohne Shell. Jede Zeile von stdout und stderr geht an
 * `zeile(text, kanal)` und in `protokoll` (Datei), wenn angegeben. `eingabe`
 * ist ein Dateipfad, dessen Inhalt nach stdin geht; `ausgabe` ein Dateipfad,
 * in den stdout unverändert geschrieben wird (dann keine Zeilen für stdout).
 * Die Ausgabedatei, etwa die Sicherung der Datenbank eines Stacks, kann nur
 * das eigene Konto lesen.
 */
export function ausfuehren(befehl, argumente, { env = {}, cwd = WURZEL, zeile = null, protokoll = null, eingabe = null, ausgabe = null, still = false } = {}) {
  return new Promise((fertig, fehler) => {
    const kind = spawn(befehl, argumente, {
      cwd,
      env: { ...process.env, ...env, ...(befehl === 'docker' && argumente[0] === 'compose' ? { COMPOSE_DISABLE_ENV_FILE: '1' } : {}) },
      stdio: [eingabe ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    })
    const log = protokoll ? fs.createWriteStream(protokoll, { flags: 'a' }) : null
    // `mode` wirkt nur auf eine neue Datei; eine bestehende bekommt die Rechte vorher.
    if (ausgabe && fs.existsSync(ausgabe)) fs.chmodSync(ausgabe, 0o600)
    const ziel = ausgabe ? fs.createWriteStream(ausgabe, { mode: 0o600 }) : null
    const reste = { stdout: '', stderr: '' }
    const verarbeiten = (kanal) => (stueck) => {
      const text = stueck.toString()
      if (log) log.write(text)
      if (kanal === 'stdout' && ziel) {
        ziel.write(stueck)
        return
      }
      reste[kanal] += text
      const zeilen = reste[kanal].split('\n')
      reste[kanal] = zeilen.pop()
      for (const z of zeilen) {
        if (zeile) zeile(z, kanal)
        if (!still && !z.startsWith('##')) process.stdout.write(`${z}\n`)
      }
    }
    kind.stdout.on('data', verarbeiten('stdout'))
    kind.stderr.on('data', verarbeiten('stderr'))
    if (eingabe) fs.createReadStream(eingabe).pipe(kind.stdin)
    kind.on('error', (e) => fehler(new LaufFehler(`${befehl} liess sich nicht starten: ${e.message}`, { befehl, argumente })))
    kind.on('close', (code, signal) => {
      for (const kanal of ['stdout', 'stderr']) {
        if (reste[kanal]) {
          if (zeile) zeile(reste[kanal], kanal)
          if (!still && !reste[kanal].startsWith('##')) process.stdout.write(`${reste[kanal]}\n`)
        }
      }
      const schliessen = []
      if (log) schliessen.push(new Promise((r) => log.end(r)))
      if (ziel) schliessen.push(new Promise((r) => ziel.end(r)))
      Promise.all(schliessen).then(() => fertig({ code: code ?? (signal ? 128 : 1), signal }))
    })
  })
}

/** Kurzer Befehl, dessen Ausgabe als Text gebraucht wird. */
export function lesen(befehl, argumente, { env = {}, cwd = WURZEL } = {}) {
  const r = spawnSync(befehl, argumente, { cwd, env: { ...process.env, ...env, ...(befehl === 'docker' && argumente[0] === 'compose' ? { COMPOSE_DISABLE_ENV_FILE: '1' } : {}) }, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  return { code: r.status ?? 1, stdout: r.stdout || '', stderr: r.stderr || '' }
}

export const warte = (ms) => new Promise((weiter) => setTimeout(weiter, ms))

/** Schreibt eine Datei atomar: erst daneben, dann umbenannt. */
export function atomarSchreiben(datei, inhalt) {
  if (path.resolve(datei).startsWith(`${path.resolve(ABLAGE)}${path.sep}`)) ablagePruefen(datei)
  fs.mkdirSync(path.dirname(datei), { recursive: true })
  const neu = `${datei}.${process.pid}.neu`
  fs.writeFileSync(neu, inhalt)
  fs.renameSync(neu, datei)
}

export function dauerText(ms) {
  const s = Math.round(ms / 1000)
  return s >= 60 ? `${Math.floor(s / 60)}min ${s % 60}s` : `${s}s`
}
