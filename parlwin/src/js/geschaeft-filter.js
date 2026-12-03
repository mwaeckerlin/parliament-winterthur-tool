/**
 * Filter und Suche über Geschäfte, geteilt von den Ansichten «Geschäfte» und
 * «Sitzungen»: Dieselbe Auswahl bietet überall dieselben Werte in derselben
 * Reihenfolge an und wählt nach derselben Regel aus.
 */
import { vollerName, mitLeerOption, PRIORITAETEN } from './utils.js'

/** Werte des Filters «Beschluss» für den Entscheidungsbedarf (F23). */
export const BESCHLUSS_OFFEN = 'bedarf:offen'
export const BESCHLUSS_NEU = 'bedarf:neu'
/** Partei-Wert eines Geschäfts, das der Stadtrat dem Parlament vorlegt. */
export const PARTEI_STADTRAT = 'Stadtrat'

/** Was ein leerer Filter heisst: kein Filter. */
export function leererFilter() {
  return { zustaendige: [], status: [], typ: [], prioritaet: [], beschluss: [], einreicher: [], nurErsteinreicher: false, partei: [] }
}

/** Typen, die bei den Geschäften vorkommen, alphabetisch. */
export function typOptionen(geschaefte) {
  return [...new Set(geschaefte.map((g) => g?.typ).filter(Boolean))].sort()
}

/** Gesetzte Prioritäten in fester Reihenfolge, «Undefiniert» zuerst, wenn eine fehlt. */
export function prioritaetOptionen(geschaefte) {
  const vorhanden = new Set()
  let hatUndefiniert = false
  for (const g of geschaefte) {
    const p = (g?.prioritaet || '').trim()
    if (p === '') { hatUndefiniert = true } else { vorhanden.add(p) }
  }
  return mitLeerOption(PRIORITAETEN.filter((o) => vorhanden.has(o.value)), hatUndefiniert, 'Undefiniert')
}

/**
 * Die Werte eines Geschäfts im Filter «Beschluss»: sein Entscheidungsbedarf
 * («offen» ohne Beschluss, «neu» nach einer Änderung durch das Parlament) und
 * sein letzter gültiger Beschluss.
 */
export function beschlussWerte(geschaeft) {
  const werte = []
  if (geschaeft?.fraktionsstatus === 'offen') werte.push(BESCHLUSS_OFFEN)
  if (geschaeft?.fraktionsstatus === 'neu_zu_entscheiden') werte.push(BESCHLUSS_NEU)
  const beschluss = geschaeft?.letzterBeschluss
  if (beschluss?.aktionCode) werte.push(beschluss.aktionCode)
  else if (beschluss?.text) werte.push(`text:${beschluss.text}`)
  return werte
}

/** «Offen (noch kein Beschluss)» und «Neu zu entscheiden», dann die vorkommenden Beschlüsse. */
export function beschlussOptionen(geschaefte) {
  const bedarf = new Set()
  const beschluesse = new Map()
  for (const g of geschaefte) {
    for (const wert of beschlussWerte(g)) {
      if (wert === BESCHLUSS_OFFEN || wert === BESCHLUSS_NEU) { bedarf.add(wert); continue }
      if (!beschluesse.has(wert)) {
        const b = g.letzterBeschluss
        beschluesse.set(wert, { value: wert, label: b.aktionCode ? (b.titel || b.aktionCode) : b.text })
      }
    }
  }
  return [
    ...(bedarf.has(BESCHLUSS_OFFEN) ? [{ value: BESCHLUSS_OFFEN, label: 'Offen (noch kein Beschluss)' }] : []),
    ...(bedarf.has(BESCHLUSS_NEU) ? [{ value: BESCHLUSS_NEU, label: 'Neu zu entscheiden' }] : []),
    ...[...beschluesse.values()].sort((a, b) => a.label.localeCompare(b.label)),
  ]
}

export function einreicherNamen(geschaeft) {
  return (Array.isArray(geschaeft?.einreicher) ? geschaeft.einreicher : []).map((e) => e && e.name).filter(Boolean)
}

export function ersteinreicherName(geschaeft) {
  return einreicherNamen(geschaeft)[0] || ''
}

/** Namen aller Einreicher, alphabetisch. */
export function einreicherOptionen(geschaefte) {
  return [...new Set(geschaefte.flatMap(einreicherNamen))].sort((a, b) => a.localeCompare(b))
}

const normName = (name) => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase()

/** Einreicher zu Partei, über die Nummer der Webseite und sonst den Namen, wie im Backend. */
export function parteiIndex(mitglieder) {
  const byExtern = {}
  const byName = {}
  for (const m of mitglieder || []) {
    const partei = m.partei || m.Partei || ''
    if (!partei) continue
    const extId = String(m.externId || m.extern_id || '')
    if (extId) byExtern[extId] = partei
    const name = normName(m.name || '')
    if (name) byName[name] = partei
  }
  return { byExtern, byName }
}

/** Die Parteien der Einreicher eines Geschäfts, und «Stadtrat» bei einer Vorlage des Stadtrats. */
export function einreicherParteien(geschaeft, index) {
  const parteien = new Set()
  for (const e of Array.isArray(geschaeft?.einreicher) ? geschaeft.einreicher : []) {
    if (!e) continue
    const extId = String(e.externId || e.extern_id || '')
    const partei = (extId && index.byExtern[extId]) || index.byName[normName(e.name)] || ''
    if (partei) parteien.add(partei)
  }
  if (geschaeft?.stadtratsantrag) parteien.add(PARTEI_STADTRAT)
  return [...parteien]
}

export function parteiOptionen(geschaefte, index) {
  return [...new Set(geschaefte.flatMap((g) => einreicherParteien(g, index)))].sort((a, b) => a.localeCompare(b))
}

/** Ob ein Geschäft zu jedem gesetzten Filter passt; mehrere Werte eines Filters wirken als «oder». */
export function passtGeschaeftFilter(geschaeft, filter, index) {
  const statusWerte = (filter.status || []).map((o) => (o && typeof o === 'object' ? o.value : o))
  if (statusWerte.length && !statusWerte.includes(geschaeft.status)) return false
  if (filter.typ?.length && !filter.typ.includes(geschaeft.typ)) return false
  if (!passtZustaendigkeit(geschaeft, filter.zustaendige)) return false
  if (filter.beschluss?.length && !beschlussWerte(geschaeft).some((w) => filter.beschluss.includes(w))) return false
  if (filter.prioritaet?.length && !filter.prioritaet.includes((geschaeft.prioritaet || '').trim())) return false
  if (filter.einreicher?.length) {
    const treffer = filter.nurErsteinreicher
      ? filter.einreicher.includes(ersteinreicherName(geschaeft))
      : einreicherNamen(geschaeft).some((n) => filter.einreicher.includes(n))
    if (!treffer) return false
  }
  if (filter.partei?.length && !einreicherParteien(geschaeft, index).some((p) => filter.partei.includes(p))) return false
  return true
}

/** Ob irgendein Filter gesetzt ist. */
export function filterGesetzt(filter) {
  return ['zustaendige', 'status', 'typ', 'prioritaet', 'beschluss', 'einreicher', 'partei'].some((k) => filter[k]?.length)
}

/**
 * Die Werte des Filters «Zuständigkeit»: die Hauptzuständigen, die an
 * mindestens einem der Geschäfte eingetragen sind. Der angemeldete Benutzer
 * steht zuoberst, danach «Nicht zugewiesen», wenn ein Geschäft keinen
 * Hauptzuständigen hat, dann die aktiven und zuletzt die übrigen Mitglieder,
 * je alphabetisch.
 */
export function zustaendigkeitOptionen(geschaefte, mitglieder, eigeneUid = '') {
  const personen = new Map()
  let hatUnzugewiesen = false
  for (const geschaeft of geschaefte) {
    const label = (geschaeft?.hauptZustaendigePerson || '').trim()
    if (label === '') {
      hatUnzugewiesen = true
      continue
    }
    if (personen.has(label)) continue
    const mitglied = (mitglieder || []).find((m) => vollerName(m) === label)
    personen.set(label, {
      value: label,
      label,
      aktiv: mitglied ? mitglied.aktiv !== false : false,
      eigene: !!eigeneUid && !!mitglied && (mitglied.nextcloudUid || mitglied.nextcloud_uid) === eigeneUid,
    })
  }
  const sortiert = [...personen.values()].sort((a, b) => {
    if (a.aktiv !== b.aktiv) return a.aktiv ? -1 : 1
    return a.label.localeCompare(b.label)
  })
  const eigene = sortiert.filter((o) => o.eigene)
  const uebrige = mitLeerOption(sortiert.filter((o) => !o.eigene), hatUnzugewiesen, 'Nicht zugewiesen')
  return [...eigene, ...uebrige].map(({ value, label }) => ({ value, label }))
}

/** Ob ein Geschäft zu den gewählten Hauptzuständigen passt; ohne Wahl passt jedes. */
export function passtZustaendigkeit(geschaeft, gewaehlt) {
  if (!gewaehlt || gewaehlt.length === 0) return true
  return gewaehlt.includes((geschaeft?.hauptZustaendigePerson || '').trim())
}

/**
 * Was eine Ansicht von einem Geschäft zeigt und die Suche darum vergleicht:
 * Nummer, Titel, Typ, Status, Zuständige, Einreicher, letzter Beschluss und
 * die Titel der amtlichen Dokumente.
 */
export function geschaeftSuchtexte(geschaeft) {
  if (!geschaeft) return []
  return [
    geschaeft.nummer,
    geschaeft.titel,
    geschaeft.typ,
    geschaeft.status,
    geschaeft.hauptZustaendigePerson,
    ...(geschaeft.zustaendigkeiten || []).map((z) => z?.personName),
    ...(geschaeft.einreicher || []).map((e) => e?.name),
    geschaeft.letzterBeschluss?.titel,
    geschaeft.letzterBeschluss?.text,
    ...(geschaeft.amtlicheDokumente || []).map((d) => d?.titel),
  ]
}

/** Ob einer der Texte den Suchbegriff enthält, ohne Rücksicht auf Gross- und Kleinschreibung. */
export function enthaeltBegriff(texte, begriff) {
  const gesucht = String(begriff || '').trim().toLowerCase()
  if (!gesucht) return true
  return texte.some((text) => String(text ?? '').toLowerCase().includes(gesucht))
}

/** Ab so vielen Zeichen fragt eine Suche zusätzlich den Server nach Dokumenttext und Notizen. */
export const SERVERSUCHE_AB = 3
