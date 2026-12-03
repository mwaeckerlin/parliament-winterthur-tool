// Der gestartete Janus und seine Logs bleiben auch nach compose down messbar.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ABLAGE, WURZEL, LaufFehler, ablagePruefen, atomarSchreiben, ausfuehren, lesen } from './hilfen.mjs'

const FORMAT = '{"id":{{json .Id}},"image":{{json .Image}},"zustand":{{json .State}},"neustarts":{{json .RestartCount}},"pfad":{{json .Path}},"argumente":{{json .Args}},"projekt":{{json (index .Config.Labels "com.docker.compose.project")}},"dienst":{{json (index .Config.Labels "com.docker.compose.service")}},"wurzel":{{json (index .Config.Labels "com.docker.compose.project.working_dir")}},"besitzer":{{json (index .Config.Labels "claude.machine-run")}}}'

/** Erfasst nur den eigenen Janus, seine öffentlichen Startdaten und sein Log. */
export async function janusAufzeichnen(werkzeug, { env, wurzel = WURZEL, anlass }) {
  const projekt = env.COMPOSE_PROJECT_NAME
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(projekt || '')) throw new LaufFehler('Der Janus-Diagnose fehlt der Compose-Projektname')
  const besitzer = env.PARLWIN_STACK_OWNER
  if (typeof besitzer !== 'string' || !besitzer.trim()) throw new LaufFehler('Der Janus-Diagnose fehlt der nachgewiesene Stack-Ersteller', { zuordnungUnsicher: true })
  if (!['start', 'abbau'].includes(anlass)) throw new LaufFehler('Unbekannter Anlass der Janus-Diagnose')
  if (!wurzel || !fs.statSync(wurzel).isDirectory()) throw new LaufFehler('Die tatsächliche Stack-Wurzel der Janus-Diagnose fehlt')
  const basis = ablagePruefen(path.join(ABLAGE, 'janus-diagnose', projekt))
  fs.mkdirSync(basis, { recursive: true, mode: 0o700 })
  const dir = fs.mkdtempSync(path.join(basis, `${anlass}-`))
  const datei = path.join(dir, 'zustand.json')
  const bericht = { datei, zeit: new Date().toISOString(), projekt, wurzel, anlass, container: [], fehler: [] }
  const speichern = () => {
    atomarSchreiben(datei, JSON.stringify(bericht, null, 2))
    fs.chmodSync(datei, 0o600)
  }
  speichern()
  const ids = werkzeug.lesen('docker', ['compose', 'ps', '-aq', 'janus'], { env })
  if (ids.code !== 0) {
    bericht.fehler.push(`Janus-Containerabfrage endete mit ${ids.code}: ${ids.stderr.trim()}`)
    speichern()
    throw new LaufFehler(bericht.fehler[0], { zuordnungUnsicher: true, datei })
  }
  const containerIds = [...new Set(ids.stdout.trim().split(/\s+/).filter(Boolean))]
  const zugeordnet = []
  const messen = (id) => {
    if (!/^[0-9a-f]{12,64}$/.test(id)) throw new LaufFehler('Ungültige Janus-Container-ID', { zuordnungUnsicher: true, datei })
    const r = werkzeug.lesen('docker', ['inspect', '--format', FORMAT, id])
    if (r.code !== 0) throw new LaufFehler(`Janus ${id}: Zustandsabfrage endete mit ${r.code}: ${r.stderr.trim()}`, { zuordnungUnsicher: true, datei })
    let stand
    try { stand = JSON.parse(r.stdout) } catch (e) { throw new LaufFehler(`Janus ${id}: Zustandsantwort ist kein JSON: ${e.message}`, { zuordnungUnsicher: true, datei }) }
    if (!stand || typeof stand.id !== 'string' || !/^[0-9a-f]{64}$/.test(stand.id) || !stand.id.startsWith(id) || stand.projekt !== projekt || stand.dienst !== 'janus' || typeof stand.wurzel !== 'string' || !stand.wurzel || path.resolve(stand.wurzel) !== path.resolve(wurzel) || stand.besitzer !== besitzer) {
      throw new LaufFehler(`Janus ${id} gehört nicht zum aktuellen Lauf und seiner Stack-Wurzel`, { zuordnungUnsicher: true, datei })
    }
    return stand
  }
  // Alle Zuordnungen stehen fest, bevor der erste Logabruf beginnt.
  try {
    for (const id of containerIds) {
      const vorher = messen(id)
      const eintrag = { vorher, log: path.join(dir, `${vorher.id}.log`) }
      bericht.container.push(eintrag)
      zugeordnet.push([id, eintrag])
      speichern()
    }
  } catch (e) {
    bericht.fehler.push(e.message)
    speichern()
    throw e
  }
  for (const [id, eintrag] of zugeordnet) {
    try {
      fs.writeFileSync(eintrag.log, '', { mode: 0o600 })
      const r = await werkzeug.ausfuehren('docker', ['logs', '--timestamps', id], { still: true, protokoll: eintrag.log })
      eintrag.logCode = r.code
      if (r.code !== 0) bericht.fehler.push(`Janus ${id}: Logabruf endete mit ${r.code}`)
    } catch (e) { bericht.fehler.push(`Janus ${id}: Logabruf fehlgeschlagen: ${e.message}`) }
    try { eintrag.nachher = messen(id) } catch (e) {
      bericht.fehler.push(e.message)
      if (e.details?.zuordnungUnsicher) bericht.zuordnungUnsicher = true
    }
    try { speichern() } catch (e) {
      throw new LaufFehler(`Janus-Diagnose konnte nicht gespeichert werden: ${e.message}`, { zuordnungGeprueft: !bericht.zuordnungUnsicher, datei })
    }
  }
  return bericht
}

/** Prüft den tatsächlichen Containerstart; Medien und Signaling werden separat geprüft. */
export function janusStartPruefen(bericht) {
  if (bericht.fehler.length) throw new LaufFehler(`${bericht.fehler.join(' / ')}. Diagnose: ${bericht.datei}`)
  if (!bericht.container.length) throw new LaufFehler(`Kein gestarteter Janus im Compose-Projekt ${bericht.projekt}. Diagnose: ${bericht.datei}`)
  for (const eintrag of bericht.container) {
    for (const stand of [eintrag.vorher, eintrag.nachher]) {
      if (!stand || stand.zustand?.Status !== 'running' || stand.zustand.Running !== true || stand.zustand.Restarting !== false || stand.neustarts !== 0) {
        throw new LaufFehler(`Janus ${stand?.id || eintrag.vorher.id}: Zustand ${stand?.zustand?.Status || 'unbekannt'}, Neustarts ${stand?.neustarts ?? 'unbekannt'}. Diagnose: ${bericht.datei}`)
      }
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  janusAufzeichnen({ lesen, ausfuehren }, { env: process.env, wurzel: process.env.PARLWIN_STACK_WURZEL ?? WURZEL, anlass: 'start' })
    .then((bericht) => { janusStartPruefen(bericht); console.log(`Janus läuft ohne bisherigen Neustart. Diagnose: ${bericht.datei}`) })
    .catch((e) => { console.error(e.message); process.exitCode = 1 })
}
