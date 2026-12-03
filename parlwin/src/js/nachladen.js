import axios from '@nextcloud/axios'
import { getCurrentUser } from '@nextcloud/auth'

/**
 * Gemeinsame Funktionen zum Bündeln von Echtzeitereignissen und zum Abgleich
 * von Listen. Die Kennung des Fensters und die Benutzer-ID unterscheiden
 * eigene Ereignisse von Änderungen in anderen Fenstern.
 */

/** Der Header, mit dem jede Anfrage ihr Fenster nennt; der Server gibt ihn im Ereignis weiter. */
export const FENSTER_HEADER = 'X-Parlwin-Fenster'

/** Feste Sammelfrist ab dem ersten Ereignis in Millisekunden. */
export const BUENDEL_MS = 300

/** Die Kennung dieses Browserfensters, einmal je geladener Seite. */
export const FENSTER = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
  ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

/** Hängt die Kennung des Fensters an jede Anfrage des geteilten Axios-Clients. */
export function fensterKennungAnhaengen(client = axios) {
  client.interceptors.request.use((config) => {
    config.headers = config.headers || {}
    config.headers[FENSTER_HEADER] = FENSTER
    return config
  })
}

/**
 * Ob ein Ereignis aus diesem Fenster stammt: Die Kennung des Fensters und die
 * Benutzer-ID, die der Server aus der Sitzung einträgt, passen beide.
 */
export function eigenesEreignis(ereignis) {
  const uid = getCurrentUser()?.uid || ''
  return uid !== ''
    && String(ereignis?.payload?._uid || '') === uid
    && String(ereignis?.payload?._fenster || '') === FENSTER
}

/**
 * Sammelt Ereignisse und gibt sie gebündelt weiter: Das erste Ereignis startet
 * die Frist, alle bis zu ihrem Ende kommen in dieselbe Runde. Die Frist wird
 * durch weitere Ereignisse nicht verlängert, damit ein steter Strom die
 * Anzeige nicht aufhält. Eigene Ereignisse fallen weg, ausser eine Ansicht
 * zeigt ihre eigene Änderung erst über das Ereignis (`eigeneUeberspringen`).
 */
export function ereignisseBuendeln(verarbeite, { frist = BUENDEL_MS, eigeneUeberspringen = true } = {}) {
  let gesammelt = []
  let zeitgeber = null
  const annehmen = (ereignis) => {
    if (eigeneUeberspringen && eigenesEreignis(ereignis)) { return }
    gesammelt.push(ereignis)
    if (zeitgeber !== null) { return }
    zeitgeber = setTimeout(() => {
      const runde = gesammelt
      gesammelt = []
      zeitgeber = null
      verarbeite(runde)
    }, frist)
  }
  annehmen.abbrechen = () => {
    if (zeitgeber !== null) { clearTimeout(zeitgeber) }
    zeitgeber = null
    gesammelt = []
  }
  return annehmen
}

/**
 * Gleicht die Liste an, ohne ihr Array zu ersetzen. Vorhandene Einträge
 * behalten ihre Objektidentität und erhalten neue Werte. Fehlende oder
 * doppelte Einträge werden entfernt, neue ergänzt. Die Reihenfolge entspricht
 * der neu geladenen Liste.
 */
export function listeAbgleichen(alt, neu, schluessel = (eintrag) => eintrag.id) {
  const neuNach = new Map(neu.map((eintrag) => [schluessel(eintrag), eintrag]))
  const vorhanden = new Set()
  for (let i = 0; i < alt.length;) {
    const key = schluessel(alt[i])
    if (!neuNach.has(key) || vorhanden.has(key)) {
      alt.splice(i, 1)
      continue
    }
    Object.assign(alt[i], neuNach.get(key))
    vorhanden.add(key)
    i++
  }
  for (const [key, frisch] of neuNach) {
    if (!vorhanden.has(key)) { alt.push(frisch) }
  }
  const reihenfolge = new Map([...neuNach.keys()].map((key, i) => [key, i]))
  alt.sort((a, b) => (reihenfolge.get(schluessel(a)) ?? 0) - (reihenfolge.get(schluessel(b)) ?? 0))
  return alt
}
