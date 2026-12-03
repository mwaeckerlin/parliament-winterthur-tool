export function vollerName(m) {
  return `${m.vorname || ''} ${m.name || ''}`.trim()
}

/**
 * Ein Frankenbetrag in Schweizer Schreibweise: Tausender mit ’ getrennt, kein
 * Rappen, negative Beträge mit dem echten Minuszeichen. Eine Quelle für alle
 * Ansichten — die Zahlen im Budget sehen überall gleich aus.
 */
export function frankenFormat(n) {
  const v = Math.round(Number(n) || 0)
  const ziffern = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '’')
  return (v < 0 ? '−' : '') + ziffern
}

/**
 * Der Name einer parlamentarischen Zielvorgabe, wie das Buch ihn schreibt:
 * Ziel, Unterabschnitt und Messgrösse. Der Unterabschnitt gliedert mehrere
 * Blöcke mit denselben Messgrössen — Ziel 1 der Produktegruppe Immobilien führt
 * «Wohnliegenschaften (in %)» unter «Minimale Nettorendite» und unter
 * «Durchschnittliche Nettorendite». Ohne ihn stand dieselbe Bezeichnung
 * mehrfach da (Befund von Marc am 24.10.2026).
 */
export function zielName(zv) {
  if (!zv) return ''
  return [zv.zielTitel, zv.unterTitel, zv.messgroesse].filter(t => t).join(' — ')
}

/**
 * Ob eine Zielvorgaben-Änderung eines Antrags genau diese Zielvorgabe meint.
 * Ein Antrag aus einem Buch, das noch ohne Unterabschnitt eingelesen wurde,
 * trägt ihn leer und passt wie bisher auf die Messgrösse allein.
 */
export function gleicheZielvorgabe(aenderung, zv) {
  if (!aenderung || !zv) return false
  if (aenderung.zielNummer !== zv.zielNummer) return false
  if (aenderung.messgroesse !== zv.messgroesse) return false
  const a = aenderung.unterTitel || ''
  return a === '' || a === (zv.unterTitel || '')
}

export function personKey(m) {
  const externId = m.externId || m.extern_id || ''
  if (externId) return `mitglied:${externId}`
  return `name:${vollerName(m)}`
}

export function parseNotizen(raw) {
  if (!raw) return []
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'

// Notizen werden intern als Markdown gespeichert (siehe PwWysiwyg). Für die
// Anzeige wird mit demselben Parser (markdown-it) nach HTML gerendert und
// anschliessend gesäubert (XSS-Schutz vor v-html).
const markdownRenderer = new MarkdownIt({ html: false, linkify: true, breaks: true })

export function markdownZuHtml(text) {
  if (!text) return ''
  return DOMPurify.sanitize(markdownRenderer.render(String(text)))
}

/** Das Repository, in dem die Dateien liegen, auf die das README relativ verweist. */
export const REPOSITORY_URL = 'https://github.com/mwaeckerlin/parliament-winterthur-tool'
/** Ordner im Repository und im App-Verzeichnis, aus dem die App ihre Bilder ausliefert. */
export const APP_BILDER_ORDNER = 'parlwin/img/'
const README_ID_VORSATZ = 'anleitung-'

function hatSchema(adresse) {
  return /^[a-z][a-z0-9+.-]*:/i.test(adresse) || adresse.startsWith('//')
}

/** Der Anker einer Überschrift wie bei GitHub: klein, ohne Satzzeichen, Leerzeichen als Bindestrich. */
export function ueberschriftAnker(text) {
  return String(text).trim().toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/g, '-')
}

/** Der relative Pfad ohne «./», oder null, wenn er das Repository verlässt oder leer ist. */
function repositoryPfad(adresse) {
  const pfad = adresse.replace(/^(\.\/)+/, '')
  if (!pfad || pfad.startsWith('/') || pfad.split('/').includes('..')) return null
  return pfad
}

function zuText(token, inhalt) {
  token.type = 'text'
  token.tag = ''
  token.attrs = null
  token.content = inhalt
  token.children = null
}

/**
 * Regeln nur für das README: Überschriften tragen eine Kennung, Verweise
 * innerhalb der Seite führen zu ihr, relative Verweise auf Dateien führen ins
 * Repository, relative Bilder aus `parlwin/img/` kommen aus der App; jedes
 * andere relative Bild und jeder Verweis, der das Repository verlässt, steht
 * als Text da, weil das Image nur `parlwin/` ausliefert.
 */
function readmeRegeln(md, { bildUrl }) {
  md.core.ruler.push('readme_regeln', (state) => {
    const vergeben = new Map()
    const tokens = state.tokens
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]
      if (token.type === 'heading_open' && tokens[i + 1]?.type === 'inline') {
        const anker = ueberschriftAnker(tokens[i + 1].content)
        if (anker) {
          const anzahl = vergeben.get(anker) || 0
          vergeben.set(anker, anzahl + 1)
          token.attrSet('id', README_ID_VORSATZ + anker + (anzahl ? `-${anzahl}` : ''))
        }
      }
      if (token.type !== 'inline') continue
      let offen = null
      for (const kind of token.children) {
        if (kind.type === 'link_open') {
          const href = kind.attrGet('href') || ''
          offen = { kind, ende: null }
          if (href.startsWith('#')) {
            kind.attrSet('href', '#' + README_ID_VORSATZ + href.slice(1))
          } else if (hatSchema(href)) {
            kind.attrSet('target', '_blank')
            kind.attrSet('rel', 'noopener noreferrer')
          } else {
            const pfad = repositoryPfad(href)
            if (pfad === null) {
              offen.text = true
              zuText(kind, '')
            } else {
              kind.attrSet('href', `${REPOSITORY_URL}/blob/master/${pfad}`)
              kind.attrSet('target', '_blank')
              kind.attrSet('rel', 'noopener noreferrer')
            }
          }
        } else if (kind.type === 'link_close' && offen) {
          if (offen.text) zuText(kind, '')
          offen = null
        } else if (kind.type === 'image') {
          const src = kind.attrGet('src') || ''
          if (hatSchema(src)) continue
          const pfad = repositoryPfad(src)
          if (pfad !== null && pfad.startsWith(APP_BILDER_ORDNER) && bildUrl) {
            kind.attrSet('src', bildUrl(pfad.slice(APP_BILDER_ORDNER.length)))
          } else {
            zuText(kind, kind.content)
          }
        }
      }
    }
  })
}

/**
 * Das README als HTML für die Bedienungsanleitung. Gesäubert wird wie bei den
 * Notizen; zusätzlich bleibt `target` erhalten, damit Verweise ins Repository
 * in einem neuen Fenster öffnen. `bildUrl(name)` liefert die Adresse eines
 * Bildes aus `parlwin/img/`.
 */
export function readmeZuHtml(text, { bildUrl } = {}) {
  if (!text) return ''
  const md = new MarkdownIt({ html: false, linkify: true, breaks: true })
  readmeRegeln(md, { bildUrl })
  return DOMPurify.sanitize(md.render(String(text)), { ADD_ATTR: ['target'] })
}

// Prioritätsstufen für Geschäfte UND Vorstösse; der Standard ist nicht gesetzt (leer).
export const PRIORITAETEN = [
  { value: 'hoch', label: 'Hoch' },
  { value: 'mittel', label: 'Mittel' },
  { value: 'tief', label: 'Tief' },
]

/**
 * Grundprinzip für ALLE Wertefilter: ein leerer/undefinierter Wert ist ebenfalls
 * ein realer Wert in den Daten. Kommt er vor, wird er als eigene Filteroption
 * `{ value: '', label }` vorangestellt — genau wie der «—»-Eintrag beim
 * Beschluss-Filter. EIN gemeinsamer Mechanismus, damit das nicht pro Filter neu
 * erfunden wird; `optionen` sind die aus den Daten gegründeten Nicht-Leer-Werte.
 */
export function mitLeerOption(optionen, hatLeer, leerLabel) {
  return hatLeer ? [{ value: '', label: leerLabel }, ...optionen] : optionen
}

// Anzeigetext einer Prioritätsstufe (der EINE Ort für die Wert→Text-Umrechnung).
export function prioritaetLabel(value) {
  return (PRIORITAETEN.find(p => p.value === value) || {}).label || ''
}

// Wendet die konfigurierten Kürzel (Suchtext → Kürzel) auf einen Anzeigetext an.
// Gilt gleichermassen für Status-, Partei-, Fraktions- und Kommissionsnamen.
// Längere Suchtexte werden zuerst ersetzt, damit ein kürzerer Eintrag einen
// längeren nicht zerstückelt. Gespeichert wird immer der Originalwert.
export function kuerze(text, liste) {
  if (!text) return text
  const regeln = liste || (typeof window !== 'undefined' && window.PARLWIN_CONFIG?.statusKuerzel) || []
  let result = String(text)
  for (const { suche, kuerzel } of [...regeln].sort((a, b) => (b.suche || '').length - (a.suche || '').length)) {
    if (suche && kuerzel) result = result.split(suche).join(kuerzel)
  }
  return result
}

// Einfaches Titel-Ähnlichkeitsmass: Zahl gemeinsamer Wörter (länger als zwei
// Zeichen). Wird beim Verknüpfen (Vorstoss→Geschäft, eigenes→offizielles
// Geschäft) genutzt, um ähnliche Ziele zuoberst vorzuschlagen.
export function titelAehnlichkeit(a, b) {
  const worte = t => new Set((t || '').toLowerCase().split(/\W+/).filter(w => w.length > 2))
  const wa = worte(a)
  const wb = worte(b)
  let gemeinsam = 0
  wa.forEach(w => { if (wb.has(w)) gemeinsam++ })
  return gemeinsam
}

// SQL-Zeitstempel aus der API sind UTC. Ein Datum ohne Uhrzeit ist ein Kalendertag.
function datumFuerAnzeige(wert) {
  const nurDatum = typeof wert === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(wert)
  let quelle = wert
  if (typeof quelle === 'string') {
    quelle = quelle.replace(/^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}:\d{2}(?::\d{2})?)$/, '$3-$2-$1T$4Z')
    quelle = quelle.replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T')
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(quelle)) quelle += 'Z'
  }
  return { datum: new Date(quelle), nurDatum }
}

export function formatiereDatum(wert, optionen = {}) {
  if (!wert) return ''
  const { datum, nurDatum } = datumFuerAnzeige(wert)
  if (Number.isNaN(datum.getTime())) return wert
  return datum.toLocaleDateString('de-CH', { ...optionen, ...(nurDatum ? { timeZone: 'UTC' } : {}) })
}

export function formatiereUhrzeit(wert) {
  if (!wert) return ''
  const { datum, nurDatum } = datumFuerAnzeige(wert)
  if (nurDatum || Number.isNaN(datum.getTime())) return ''
  return datum.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })
}

export function formatiereZeitpunkt(wert) {
  if (!wert) return '—'
  const { datum, nurDatum } = datumFuerAnzeige(wert)
  if (Number.isNaN(datum.getTime())) return wert
  return nurDatum ? formatiereDatum(wert) : datum.toLocaleString('de-CH')
}
