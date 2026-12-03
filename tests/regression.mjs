// Der Testlauf dieses Projekts (`npm test`).
//
// Er ruft jede Gruppe über tests/run-all.sh auf und die E2E-Gruppe über einen
// Stack für Chromium (tests/regression/stack.mjs). Einen zweiten Stack für
// Firefox baut er nur, wenn MemAvailable nach Abzug des gemessenen Bedarfs
// des ersten noch `RESERVE` übrig lässt (`stackErlaubt` in
// tests/regression/speicher.mjs); sonst laufen die Tests für Firefox auf dem
// ersten. Die Stacks bleiben über alle Phasen stehen. Das Journal
// (tests/.regression/journal.jsonl) hält jeden Test vor seinem Beginn und nach
// seinem Ende fest; ein unterbrochener Lauf setzt mit dem unterbrochenen Test
// fort und behält jeden grünen. Ein Lauf mit roten Tests wird zur Reparaturrunde: Der nächste Aufruf
// führt nur die roten und die nie grünen abhängigen aus. Sind alle grün, folgt
// im selben Aufruf eine vollständige Schlussregression. Ihr Urteil steht im
// Journal, bevor die Bilder des Design-Laufs auf demselben Stack entstehen; die
// Aufnahme ist der Fall `bild:aufnahme` des Inventars. Frei gibt nur ein Lauf,
// in dem jeder Test und die Aufnahme grün sind und dessen Quellstand am Ende
// derselbe ist wie am Anfang.
//
//   npm test [-- --list | --from <id|nr> | --to <id|nr> | --neu | --behalten | --bild <ziel> | --ohne-bild]
//   npm test -- --npnp <datei.json>
//
// --from/--to   grenzen die Ausführung ein (Kennung oder Nummer aus --list),
//               nie das Inventar; ein solcher Lauf gibt nicht frei
// --neu         beginnt einen neuen logischen Lauf, statt fortzusetzen
// --behalten    lässt die Stacks nach einem freigegebenen Lauf stehen
// --bild <ziel> Ziel der Bilder des Design-Laufs (Standard /tmp/parlwin-design)
// --ohne-bild   lässt die Bilder weg; ohne Aufnahme gibt der Lauf nicht frei
// --npnp        die Doppelprüfung eines Features oder einer Fehlerbehebung vor
//               der Regression: schaltet Zeilen eigener Quellkopien nach der
//               Datei um und prüft je Phase, welche Tests rot und welche grün
//               sind. Nur wenn jede Phase wie erwartet endet, folgen die
//               Schlussregression und die Bilder.
import fs from 'node:fs'
import path from 'node:path'
import { ABLAGE, LaufFehler, WURZEL, atomarSchreiben, ausfuehren, bilderEntfernen, dauerText, eigentuemer, istKopie, melden, ablagePruefen, testBilder } from './regression/hilfen.mjs'
import { letzterLauf, schreiben, sperreNehmen } from './regression/journal.mjs'
import { gruppenHash, quellIdentitaet, laufzeitIdentitaet } from './regression/hash.mjs'
import { Waechter, vorStart, LOKAL_BEDARF, memAvailable, RESERVE } from './regression/speicher.mjs'
import { buildBudget, stackBudget, phpBudget, nodeUmgebung } from './regression/ressourcen.mjs'
import * as stackModul from './regression/stack.mjs'
import { projektKopie, schalterAnwenden, kopiePruefen, dateiUnter } from './regression/kopie.mjs'
import { phpunitKennung } from './regression/phpunit.mjs'

const RUN_ALL = path.join(WURZEL, 'tests', 'run-all.sh')
const GRUEN = path.join(ABLAGE, 'gruppen-gruen.json')
// Die Images der privaten Varianten (Kopien), die dieser Lauf gebaut hat; er entfernt sie am Ende.
const kopienBilder = new Set()
// Das Image trägt den Hash des Checkouts (tests/docker-compose.php-test.yml).
const PHP_TEST_BILD = `parlwin-php-test:${eigentuemer()}`
export const BILD_ID = 'bild:aufnahme'

// Ohne E2E (GitHub-Runner): keine Stacks, keine Browser, keine Bilder.
const ohneE2e = () => process.env.PARLWIN_TESTS_OHNE_E2E === '1'
const direkteAbschnitte = () => process.env.PARLWIN_DIREKT_ABSCHNITTE ? JSON.parse(process.env.PARLWIN_DIREKT_ABSCHNITTE) : null
const direktePlaywrightArgumente = () => process.env.PARLWIN_DIREKT_PLAYWRIGHT ? JSON.parse(process.env.PARLWIN_DIREKT_PLAYWRIGHT) : []

// Die Gruppen in der Reihenfolge des Inventars. php-pdf läuft vom Beginn an neben allem anderen, in
// einem eigenen Container auf einer CPU (tests/run-all.sh, Gruppe php-pdf).
// Lint prüft die gleiche vollständige Quelle auch in der regulären Regression.
export const GRUPPEN = ['php-pdf', 'php-unit', 'lint', 'js', 'php-live', 'compose', 'audit', 'realtime-audit', 'composer-audit', 'image', 'quelle', 'e2e']
const LOKAL = ['php-unit', 'lint', 'js', 'php-live', 'compose', 'audit', 'realtime-audit', 'composer-audit']

// Diese Gruppen fragen Dienste ausserhalb des Projekts: php-live die Webseite
// des Parlaments, audit und composer-audit die Datenbanken der
// Sicherheitshinweise. Ihr Ergebnis ändert sich, ohne dass sich eine Datei
// ändert, und sie laufen darum jedes Mal, auch mit unverändertem Hash.
export const VON_AUSSEN = new Set(['php-live', 'audit', 'realtime-audit', 'composer-audit'])

/**
 * Was der Lauf von aussen braucht. Die Komponententests des Laufs
 * (parlwin/src/js/tests/regression-*.test.js) setzen hier ihre eigenen
 * Fassungen ein und lassen so Docker, Stacks und Gruppen weg.
 */
export const abh = {
  stack: stackModul,
  ausfuehren,
  gruppeAusfuehren: (...a) => gruppeAusfuehren(...a),
  gruppenHash,
  quellIdentitaet,
  phpTestBildBauen: async () => {
    await vorStart('Bau des PHP-Testimages', buildBudget())
    return ausfuehren('docker', ['compose', '--file', 'tests/docker-compose.php-test.yml', 'build', 'php-test'], { env: { E2E_OWNER: eigentuemer() } })
  },
  einzelInventar: () => einzelInventar(),
  laufzeitIdentitaet,
}

let phpBildBereit = false
let werkzeugAuswahl = null
let phpKennungen = new Map()

/** Ermittelt Fälle aus den tatsächlich gesammelten Definitionen vor ihrem ersten Lauf. */
export async function einzelInventar() {
  const ids = []
  phpKennungen = new Map()
  const bau = await abh.phpTestBildBauen()
  if (bau?.code !== 0) throw new LaufFehler('Das PHP-Testimage für das Inventar konnte nicht gebaut werden')
  phpBildBereit = true
  const direkt = process.env.PARLWIN_TEST_WERKZEUG ? JSON.parse(process.env.PARLWIN_TEST_WERKZEUG).filter((a) => a !== '--list-tests') : []
  const direktGruppen = (process.env.PARLWIN_DIREKT_GRUPPEN || '').split(',')
  werkzeugAuswahl = direkt.length ? new Map() : null
  for (const gruppe of ['php-pdf', 'php-unit', 'php-live']) {
    const sammeln = async (argumente) => {
      const gefunden = []
      const diagnostik = []
      await vorStart(`Inventar ${gruppe}`, phpBudget())
      const r = await abh.ausfuehren('bash', [RUN_ALL, gruppe, '--', '--list-tests', ...argumente], {
        env: { PARLWIN_PHP_TEST_GEBAUT: '1', PARLWIN_REGRESSION_INTERN: '1', PARLWIN_PHP_AUSWAHL_DATEI: '' }, still: true,
        zeile: (z) => {
          if (diagnostik.length < 80) diagnostik.push(z)
          const treffer = z.match(/^\s+- (.+)::(.+)$/)
          if (treffer) {
            const name = treffer[2].includes(' with data set ') ? treffer[2] : treffer[2].replace(/^([^#"]+)(#\d+|".*")$/, '$1 with data set $2')
            const id = `${gruppe}:${treffer[1].split('\\').pop()}::${name}`
            gefunden.push(id)
            phpKennungen.set(id, phpunitKennung(treffer[1], name))
          }
        },
      })
      if (r.code !== 0 || !gefunden.length) throw new LaufFehler(`${gruppe}: Inventar fehlt oder endete mit ${r.code}`, { ausgabe: diagnostik })
      return gefunden
    }
    const gefunden = await sammeln([])
    ids.push(...gefunden)
    if (direkt.length && direktGruppen.includes(gruppe)) werkzeugAuswahl.set(gruppe, new Set(await sammeln(direkt)))
  }
  const datei = path.join(ABLAGE, 'vitest-inventar.json')
  fs.rmSync(datei, { force: true })
  await vorStart('Vitest-Inventar', LOKAL_BEDARF, { lokal: true })
  const r = await abh.ausfuehren(process.execPath, [path.join(WURZEL, 'tests', 'regression', 'vitest.mjs'), 'list', `--json=${datei}`], { still: true, env: nodeUmgebung({ PARLWIN_REGRESSION_INTERN: '1', PARLWIN_VITEST_AUSWAHL: '[]', PARLWIN_VITEST_AUSWAHL_DATEI: '' }) })
  if (r.code !== 0 || !fs.existsSync(datei)) throw new LaufFehler(`JavaScript-Inventar fehlt oder endete mit ${r.code}`)
  const js = JSON.parse(fs.readFileSync(datei, 'utf8'))
  if (!Array.isArray(js) || !js.length) throw new LaufFehler('Das JavaScript-Inventar ist leer')
  for (const t of js) ids.push(`js:${path.relative(WURZEL, t.file)}::${t.name}`)
  if (direkt.length && direktGruppen.includes('js')) {
    const auswahlDatei = path.join(ABLAGE, 'vitest-auswahl.json')
    fs.rmSync(auswahlDatei, { force: true })
    await vorStart('Vitest-Auswahl', LOKAL_BEDARF, { lokal: true })
    const auswahl = await abh.ausfuehren(process.execPath, [path.join(WURZEL, 'tests', 'regression', 'vitest.mjs'), 'list', `--json=${auswahlDatei}`, ...direkt], { still: true, env: nodeUmgebung({ PARLWIN_REGRESSION_INTERN: '1', PARLWIN_VITEST_AUSWAHL: '[]', PARLWIN_VITEST_AUSWAHL_DATEI: '' }) })
    if (auswahl.code !== 0 || !fs.existsSync(auswahlDatei)) throw new LaufFehler('Vitest konnte die direkte Auswahl nicht sammeln')
    const gewaehlt = JSON.parse(fs.readFileSync(auswahlDatei, 'utf8'))
    if (!gewaehlt.length) throw new LaufFehler('Die direkte JavaScript-Auswahl ist leer')
    werkzeugAuswahl.set('js', new Set(gewaehlt.map((t) => `js:${path.relative(WURZEL, t.file)}::${t.name}`)))
  }
  if (new Set(ids).size !== ids.length) throw new LaufFehler('Das Inventar enthält doppelte Kennungen')
  return ids
}

function option(name) {
  const at = process.argv.indexOf(name)
  if (at === -1) return undefined
  const wert = process.argv[at + 1]
  if (wert === undefined || wert.startsWith('--')) throw new LaufFehler(`${name} braucht einen Wert`)
  return wert
}
const schalter = (name) => process.argv.includes(name)

// ------------------------------------------------------------ Ergebnisse ---

class Lauf {
  constructor(kopf) {
    this.kopf = kopf
    this.ergebnisse = new Map()
  }

  beginn(id, beleg = {}) {
    schreiben({ ereignis: 'beginn', lauf: this.kopf.lauf, runde: this.kopf.runde, phase: this.kopf.phase, id, ...beleg })
  }

  ende(id, ergebnis, beleg = {}) {
    this.ergebnisse.set(id, { ergebnis, ...beleg })
    schreiben({ ereignis: 'ende', lauf: this.kopf.lauf, runde: this.kopf.runde, phase: this.kopf.phase, id, ergebnis, ...beleg })
  }

  /** Hält den Hash der Eingaben fest, mit denen der Fall `id` lief. */
  hashFesthalten(id, hash) {
    if (!hash) return
    const e = this.ergebnisse.get(id)
    if (e) e.hash = hash
    schreiben({ ereignis: 'hash', lauf: this.kopf.lauf, runde: this.kopf.runde, id, hash })
  }

  phase(name, art, dauer_ms = undefined) {
    schreiben({ ereignis: 'phase', lauf: this.kopf.lauf, runde: this.kopf.runde, name, art, dauer_ms })
    if (art === 'ende') {
      OFFENE_PHASEN.delete(name)
      melden(`[phase] ${name} beendet nach ${dauerText(dauer_ms)}`)
    } else {
      OFFENE_PHASEN.set(name, Date.now())
      melden(`[phase] ${name} beginnt`)
    }
  }
}

// Die Phasen, die gerade laufen, mit ihrem Beginn. Alle fünf Minuten nennt das
// Protokoll sie, damit eine lange Phase wie php-pdf darin sichtbar bleibt.
const OFFENE_PHASEN = new Map()
function offenePhasenMelden() {
  if (!OFFENE_PHASEN.size) return
  melden(`[lauf] läuft noch: ${[...OFFENE_PHASEN].map(([name, beginn]) => `${name} (seit ${dauerText(Date.now() - beginn)})`).join(', ')}`)
}

async function zeitnehmen(lauf, name, arbeit) {
  const beginn = Date.now()
  lauf.phase(name, 'beginn')
  try {
    return await arbeit()
  } finally {
    lauf.phase(name, 'ende', Date.now() - beginn)
  }
}

// ---------------------------------------------------- Gruppen über run-all ---

const muster = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function phpunitFilter(ids) {
  return '~(?:^|\\\\)(?:' + ids.map((id) => muster(id.slice(id.indexOf(':') + 1)).replaceAll('~', '\\~')).join('|') + ')$~u'
}

function teamcityWert(zeile, schluessel) {
  const m = zeile.match(new RegExp(`${schluessel}='((?:\\|.|[^'|])*)'`))
  return m ? m[1].replace(/\|n/g, '\n').replace(/\|r/g, '\r').replace(/\|([|'[\]])/g, '$1') : ''
}

/**
 * Datei und Name eines vitest-Falls aus seiner Kennung
 * `js:<datei>::<voller Name>`. Der Reporter trennt die Namen mit « > »;
 * Vitest filtert die describe- und Testnamen ohne Dateinamen.
 */
export function vitestKennung(id) {
  const rest = id.slice('js:'.length)
  const at = rest.indexOf('::')
  return { datei: rest.slice(0, at), name: rest.slice(at + 2) }
}

function ohneNamensfilter(gruppe, argumente) {
  const namen = gruppe.startsWith('php-') ? ['--filter', '--test-id-filter-file'] : gruppe === 'js' ? ['-t', '--testNamePattern'] : []
  const behalten = []
  for (let i = 0; i < argumente.length; i++) {
    if (namen.includes(argumente[i])) i += 1
    else if (!namen.some((name) => argumente[i].startsWith(name + '='))) behalten.push(argumente[i])
  }
  return behalten
}

/**
 * Eine Gruppe über tests/run-all.sh. `filter` sind die Kennungen, auf die eine
 * Reparaturrunde sie eingrenzt (leer: die ganze Gruppe).
 */
export async function gruppeAusfuehren(lauf, gruppe, { filter = [], werkzeug = [], env = {}, wurzel = aktiveKopie?.wurzel || WURZEL } = {}) {
  if (aktiveKopie) kopiePruefen(aktiveKopie.manifest)
  if (wurzel !== WURZEL) env = { PARLWIN_REGRESSION_ABLAGE: path.join(wurzel, 'tests', '.regression'), ...env }
  const args = [path.join(wurzel, 'tests', 'run-all.sh'), gruppe]
  const extra = filter.length ? ohneNamensfilter(gruppe, werkzeug) : [...werkzeug]
  const php = gruppe.startsWith('php-')
  const startBudget = php ? phpBudget({ ...process.env, ...env }) : ['image', 'quelle', 'composer-audit'].includes(gruppe) ? buildBudget({ ...process.env, ...env }) : LOKAL_BEDARF
  await vorStart(`Gruppe ${gruppe}`, startBudget, { lokal: !php })
  if (php) {
    env = { ...env, PARLWIN_PHP_AUSWAHL_DATEI: '' }
    // Ein eigener Logger erhält die Fallereignisse auch bei --debug oder --testdox.
    extra.push('--log-teamcity', 'php://stderr')
    if (filter.length) {
      const kennungen = filter.map((id) => {
        if (!phpKennungen.has(id)) throw new LaufFehler(`Die native PHPUnit-Kennung fehlt im gesammelten Inventar: ${id}`)
        return phpKennungen.get(id)
      })
      const ablage = ablagePruefen(env.PARLWIN_REGRESSION_ABLAGE || ABLAGE)
      fs.mkdirSync(ablage, { recursive: true })
      const verzeichnis = fs.mkdtempSync(path.join(ablage, 'php-auswahl-'))
      const datei = path.join(verzeichnis, 'kennungen.txt')
      atomarSchreiben(datei, kennungen.join('\n') + '\n')
      fs.chmodSync(datei, 0o444)
      env.PARLWIN_PHP_AUSWAHL_DATEI = datei
      extra.push('--test-id-filter-file', '/test/phpunit-auswahl.txt')
    }
  }
  if (gruppe === 'js') {
    let auswahlDatei = ''
    if (filter.length) {
      const ablage = ablagePruefen(env.PARLWIN_REGRESSION_ABLAGE || process.env.PARLWIN_REGRESSION_ABLAGE || path.join(wurzel, 'tests', '.regression'))
      fs.mkdirSync(ablage, { recursive: true })
      auswahlDatei = ablagePruefen(path.join(fs.mkdtempSync(path.join(ablage, 'js-auswahl-')), 'auswahl.json'))
      atomarSchreiben(auswahlDatei, JSON.stringify(filter))
    }
    env = { ...env, PARLWIN_VITEST_AUSWAHL: '[]', PARLWIN_VITEST_AUSWAHL_DATEI: auswahlDatei }
    extra.push('--reporter=./tests/regression/vitest-reporter.mjs')
  }
  const nameAt = extra.findIndex((a) => a === '-t' || a === '--testNamePattern')
  const namenFilter = nameAt >= 0 ? new RegExp(extra[nameAt + 1]) : null
  if (extra.length) args.push('--', ...extra)
  const einzeln = !php && gruppe !== 'js'
  const id1 = `${gruppe}:gruppe`
  if (php && env.PARLWIN_PHP_TEST_GEBAUT === '0') {
    await vorStart('Bau der privaten PHP-Variante', buildBudget({ ...process.env, ...env }))
    const bau = await abh.ausfuehren('docker', ['compose', '--file', 'tests/docker-compose.php-test.yml', 'build', 'php-test'], { cwd: wurzel, env: { E2E_OWNER: eigentuemer(wurzel) } })
    if (istKopie(wurzel)) kopienBilder.add(`parlwin-php-test:${eigentuemer(wurzel)}`)
    if (bau.code !== 0) {
      lauf.beginn(id1)
      lauf.ende(id1, 'rot', { fehler: `Bau des PHP-Testimages endete mit ${bau.code}` })
      return bau.code
    }
    env = { ...env, PARLWIN_PHP_TEST_GEBAUT: '1' }
  }
  const laufzeit = abh.laufzeitIdentitaet(gruppe)
  lauf.beginn(id1, { laufzeit })
  const beginn = Date.now()
  let laufend = null
  let fehlgeschlagen = false
  let auswahlFehler = 0
  const ungewaehltBereit = new Set()
  const gesehen = new Set()
  const phpHinweise = new Set()
  const r = await abh.ausfuehren('bash', args, {
    env: nodeUmgebung({ PARLWIN_PHP_TEST_GEBAUT: '1', PARLWIN_REGRESSION_INTERN: '1', ...env }),
    cwd: wurzel,
    protokoll: path.join(ABLAGE, `gruppe-${gruppe}.log`),
    zeile: (z) => {
      if (php) {
        const hinweis = z.match(/^\*\s+(?:[A-Za-z0-9_]+\\)*([A-Za-z0-9_]+)::(test.+)$/)
        if (hinweis) {
          const id = `${gruppe}:${hinweis[1]}::${hinweis[2]}`
          phpHinweise.add(id)
          if (gesehen.has(id)) lauf.ende(id, 'rot', { fehler: `PHPUnit-Hinweis zu ${hinweis[1]}::${hinweis[2]}`, beleg: `tests/.regression/gruppe-${gruppe}.log` })
        }
      }
      if (php && z.startsWith('##teamcity[')) {
        const art = z.slice(11, z.indexOf(' '))
        if (art === 'testStarted') {
          const ort = teamcityWert(z, 'locationHint').split('::')
          const klasse = (ort[ort.length - 2] || '').split('\\').pop()
          laufend = { id: `${gruppe}:${klasse}::${teamcityWert(z, 'name')}`, beginn: Date.now() }
          fehlgeschlagen = false
          lauf.beginn(laufend.id)
        } else if ((art === 'testFailed' || art === 'testIgnored') && laufend) {
          fehlgeschlagen = true
          laufend.fehler = teamcityWert(z, 'message').split('\n')[0]
        } else if (art === 'testFinished' && laufend) {
          gesehen.add(laufend.id)
          lauf.ende(laufend.id, fehlgeschlagen || phpHinweise.has(laufend.id) ? 'rot' : 'bestanden', { dauer_ms: Date.now() - laufend.beginn, fehler: laufend.fehler })
          laufend = null
        }
      } else if (gruppe === 'js' && z.startsWith('##VTJ ')) {
        const e = JSON.parse(z.slice(6))
        const gewaehlt = filter.length ? filter.includes(e.id) : !namenFilter || namenFilter.test(vitestKennung(e.id).name.replaceAll(' > ', ' '))
        if (!gewaehlt && e.ereignis === 'beginn') {
          ungewaehltBereit.add(e.id)
          return
        }
        if (!gewaehlt && e.ergebnis === 'uebersprungen') {
          ungewaehltBereit.delete(e.id)
          return
        }
        if (e.ereignis === 'beginn') {
          lauf.beginn(e.id)
        } else {
          if (!gewaehlt) {
            auswahlFehler += 1
            if (ungewaehltBereit.delete(e.id)) lauf.beginn(e.id, { auswahlabweichung: true })
          }
          gesehen.add(e.id)
          lauf.ende(e.id, e.ergebnis === 'bestanden' ? 'bestanden' : 'rot', { dauer_ms: e.dauer_ms, fehler: e.fehler?.[0], ...(!gewaehlt ? { auswahlabweichung: true } : {}) })
        }
      } else if (gruppe === 'js' && z.startsWith('##VTL ')) {
        schreiben({ ereignis: 'laufzeit-js', lauf: lauf.kopf?.lauf, runde: lauf.kopf?.runde, ...JSON.parse(z.slice(6)) })
      }
    },
  })
  if (laufend) lauf.ende(laufend.id, 'unterbrochen', { fehler: `Gruppe endete mit ${r.code}` })
  // Der Fall «<gruppe>:gruppe» steht für den Rückgabewert der ganzen Gruppe:
  // Eine Gruppe, die abstürzt oder keinen einzigen Test meldet, geht so nicht
  // als grün durch, auch wenn jeder gemeldete Test grün ist.
  const grund = r.code !== 0 ? `Gruppe endete mit ${r.code}` : auswahlFehler ? `${auswahlFehler} ungewählte Fälle wurden ausgeführt` : abh.laufzeitIdentitaet(gruppe) !== laufzeit ? 'Die Laufzeit änderte sich während der Gruppe' : !einzeln && gesehen.size === 0 ? 'Gruppe meldete keinen einzigen Test' : undefined
  lauf.ende(id1, grund ? 'rot' : 'bestanden', { dauer_ms: Date.now() - beginn, beleg: `tests/.regression/gruppe-${gruppe}.log`, fehler: grund })
  return grund ? r.code || 1 : 0
}

// ------------------------------------------------------------ E2E-Teil ---

export function e2eProjekte(zweiStacks) {
  return zweiStacks ? { chromium: ['chromium', 'iphone'], firefox: ['firefox'] } : { chromium: ['chromium', 'firefox', 'iphone'] }
}

/** Die Kennung des Falls, der für den Rückgabewert von Playwright auf einem Stack steht. */
export const pwLaufId = (browser) => `pw:${browser}:lauf`
const PW_LAUF = /^pw:[^:]+:lauf$/

function pwEreignis(lauf) {
  return (e) => {
    if (e.ereignis === 'beginn') lauf.beginn(e.id, { worker: e.worker })
    else if (e.ereignis === 'ende') lauf.ende(e.id, e.ergebnis, { dauer_ms: e.dauer_ms, fehler: e.fehler?.[0] })
  }
}

/**
 * Ein Playwright-Lauf auf dem Stack `browser`. Neben den Tests hält er den
 * Fall `pw:<browser>:lauf` fest, so wie `<gruppe>:gruppe` bei den Gruppen: rot,
 * wenn Playwright nicht mit 0 endet oder keinen einzigen Test meldet. Dazu
 * steht die Zahl der roten Tests, mit der die Doppelprüfung den Rückgabewert
 * gegen die Tests prüft.
 */
async function playwrightLauf(lauf, browser, optionen) {
  const id = pwLaufId(browser)
  const zahl = { tests: 0, rot: 0 }
  const weiter = optionen.ereignis
  lauf.beginn(id)
  const beginn = Date.now()
  const r = await abh.stack.playwright(browser, {
    ...optionen,
    ereignis: (e) => {
      if (e.ereignis === 'ende') {
        zahl.tests += 1
        if (e.ergebnis !== 'bestanden') zahl.rot += 1
      }
      weiter(e)
    },
  })
  const grund = r.code !== 0 ? `Playwright endete mit ${r.code}` : zahl.tests === 0 ? 'Playwright meldete keinen einzigen Test' : undefined
  lauf.ende(id, grund ? 'rot' : 'bestanden', { dauer_ms: Date.now() - beginn, fehler: grund, tests: zahl.tests, rot_tests: zahl.rot, beleg: `tests/.regression/${abh.stack.projektName(browser)}/playwright-${optionen.phase}.log` })
  return r
}

function intEreignis(lauf) {
  return (e) => {
    const id = e.id.startsWith('aufbau:') ? e.id : `int:${e.id.replace(/^int:/, '')}`
    if (e.ereignis === 'beginn') lauf.beginn(id)
    else lauf.ende(id, e.ergebnis, { dauer_ms: (e.sekunden ?? 0) * 1000, fehler: e.wegen ? `gesperrt: ${e.wegen} nicht bestanden` : undefined })
  }
}

/** Abschnitte in der Reihenfolge des vollen Laufs, geteilt vor und nach Playwright. */
function intFolge(liste, auswahl) {
  const S0 = new Set(['aufbau:start', 'aufbau:nextcloud', 'aufbau:app', 'aufbau:benutzer', 'aufbau:abgleich', 'aufbau:budget'])
  const imGesamtlauf = liste.filter((a) => a.gesamtlauf && !S0.has(a.id))
  const pw = imGesamtlauf.findIndex((a) => a.id === 'int:playwright')
  const vor = imGesamtlauf.slice(0, pw).map((a) => a.id)
  const nach = imGesamtlauf.slice(pw + 1).map((a) => a.id)
  if (!auswahl) return { vor, nach, erweitert: [] }
  // Nach dem Zurückspielen von s0 fehlt der Zustand, den ein Abschnitt für
  // seinen Nachfolger hinterlässt (Notizen, Aktionen, Rollen). Jede gewählte
  // Prüfung nimmt darum ihre Vorgänger unter den Prüfungen mit.
  const nach_id = new Map(liste.map((a) => [a.id, a]))
  const mit = new Set()
  const hinzu = (id) => { if (mit.has(id) || S0.has(id)) return; mit.add(id); for (const r of nach_id.get(id)?.requires || []) hinzu(r) }
  for (const id of auswahl) hinzu(id)
  const erweitert = [...mit].filter((id) => !auswahl.includes(id))
  return { vor: vor.filter((id) => mit.has(id)), nach: nach.filter((id) => mit.has(id)), erweitert }
}

/** Die gewählten Playwright-Tests samt ihren Voraussetzungen, in der Reihenfolge des Stacks. */
function vorgaengerMitnehmen(vomStack, gewaehlt) {
  const nachId = new Map(vomStack.map((t) => [t.id, t]))
  const mit = new Set()
  const hinzu = (t) => { if (!t || mit.has(t.id)) return; mit.add(t.id); for (const r of t.requires || []) hinzu(nachId.get(r)) }
  for (const t of gewaehlt) hinzu(t)
  return vomStack.filter((t) => mit.has(t.id))
}

/** Meldet einen Aufbau-Abschnitt, der in der Folge nicht bestand, als Fehler des Laufs. */
function aufbauPruefen(lauf, r) {
  for (const [id, e] of Object.entries(r.ergebnisse || {})) {
    if (id.startsWith('aufbau:') && e.ergebnis !== 'bestanden') {
      melden(`[e2e] FEHLER DES LAUFS: ${id} ist ${e.ergebnis}; die Tests danach laufen ohne diese Vorbereitung`)
      lauf.laufFehler = (lauf.laufFehler || 0) + 1
    }
  }
}

async function e2eStack(lauf, browser, { projekte, intAuswahl, pwAuswahl, mitInt, phase, aufbauErfasst = new Set() }) {
  const liste = abh.stack.abschnittListe()
  const pwOptionen = { projekte, auswahl: pwAuswahl, phase, ereignis: pwEreignis(lauf), argumente: direktePlaywrightArgumente() }
  if (mitInt && !intAuswahl) {
    // Der volle Lauf in der Reihenfolge von run-compose-e2e.sh: Prüfungen am
    // System ab s0 (darin Fraktionsraum, Testdaten und aufbau:modus-aus nach
    // int:rechte-sitzungsmodus), Playwright, dann Hintergrundauftrag und Zeitplan.
    await abh.stack.zustandHerstellen(browser, 's0')
    const folge = intFolge(liste, null)
    aufbauPruefen(lauf, await zeitnehmen(lauf, `${phase} ${browser} Prüfungen am System`, () => abh.stack.abschnitte(browser, folge.vor, intEreignis(lauf))))
    if (projekte.length) {
      await zeitnehmen(lauf, `${phase} ${browser} Playwright`, () => playwrightLauf(lauf, browser, pwOptionen))
    }
    if (folge.nach.length) await zeitnehmen(lauf, `${phase} ${browser} Prüfungen nach Playwright`, () => abh.stack.abschnitte(browser, folge.nach, intEreignis(lauf)))
  } else if (mitInt) {
    // Reparaturrunde: die gewählten Prüfungen samt Vorgängern ab s0, danach
    // Playwright auf s1, wo Fraktionsraum und Testdaten stehen.
    await abh.stack.zustandHerstellen(browser, 's0')
    const hilfsabschnitte = (intAuswahl || []).filter((id) => id.startsWith('aufbau:') && !aufbauErfasst.has(id))
    if (hilfsabschnitte.length) {
      const r = await abh.stack.abschnitte(browser, hilfsabschnitte, intEreignis(lauf), { PARLWIN_STACK_VORHANDEN: '1' })
      aufbauPruefen(lauf, r)
      for (const id of hilfsabschnitte) aufbauErfasst.add(id)
    }
    const folge = intFolge(liste, intAuswahl)
    if (folge.erweitert.length) melden(`[e2e] Vorgänger mitgenommen (ihr Zustand fehlt nach s0): ${folge.erweitert.join(', ')}`)
    await zeitnehmen(lauf, `${phase} ${browser} Prüfungen am System`, () => abh.stack.abschnitte(browser, [...folge.vor, ...folge.nach].filter((id) => !aufbauErfasst.has(id)), intEreignis(lauf)))
    if (projekte.length) {
      await abh.stack.zustandHerstellen(browser, 's1')
      const abschnitt = intAuswahl.includes('int:playwright')
      if (abschnitt) lauf.beginn('int:playwright')
      const r = await zeitnehmen(lauf, `${phase} ${browser} Playwright`, () => playwrightLauf(lauf, browser, pwOptionen))
      if (abschnitt) lauf.ende('int:playwright', r.code === 0 && lauf.ergebnisse.get(pwLaufId(browser))?.ergebnis === 'bestanden' ? 'bestanden' : 'rot')
    }
  } else if (projekte.length) {
    await abh.stack.zustandHerstellen(browser, 's1')
    await zeitnehmen(lauf, `${phase} ${browser} Playwright`, () => playwrightLauf(lauf, browser, pwOptionen))
  }
}

// ------------------------------------------------------------- Inventar ---

/**
 * Das Inventar: je Gruppe ihr Gesamtfall, die Fälle von PHPUnit und vitest, die
 * dieser logische Lauf schon kennt, die Prüfungen am System, jeder
 * Playwright-Test aller drei Projekte (über `--list`, ohne Browser), je Stack
 * der Fall `pw:<browser>:lauf` und zuletzt die Aufnahme der Bilder. Für die
 * Liste von Playwright steht der Chromium-Stack; der Aufbau ist damit
 * erledigt, und nach seinem gemessenen Bedarf entscheidet der Wächter hier, ob
 * Firefox einen eigenen Stack bekommt.
 */
async function inventarBestimmen(waechter, bekannt, { von, bis, gruppen } = {}) {
  const ids = []
  const einzelne = await abh.einzelInventar()
  let zweiStacks = false
  for (const g of GRUPPEN.filter((x) => x !== 'e2e')) {
    ids.push({ id: `${g}:gruppe`, gruppe: g, requires: [] })
    for (const id of einzelne.filter((k) => k.startsWith(`${g}:`)).sort()) ids.push({ id, gruppe: g, requires: [] })
  }
  if (!ohneE2e()) {
    for (const a of abh.stack.abschnittListe().filter((x) => x.gesamtlauf)) {
      const hilfsabschnitt = a.id.startsWith('aufbau:') || a.id === 'int:playwright'
      ids.push({ id: a.id, gruppe: a.id.startsWith('aufbau:') ? 'aufbau' : 'int', requires: a.requires.filter((r) => r.startsWith('int:')), ...(hilfsabschnitt ? { hilfsabschnitt: true } : {}) })
    }
    const position = (wert) => /^\d+$/.test(wert || '') ? Number(wert) - 1 : ids.findIndex((t) => t.id === wert)
    const erste = position(von)
    const letzte = position(bis)
    const lokal = (g) => g === 'php-pdf' || g === 'lint' || LOKAL.includes(g)
    const ohneStack = direkteAbschnitte() ? true : gruppen?.length ? gruppen.every(lokal) : erste >= 0 && letzte >= erste && letzte < ids.length
      && ids.slice(erste, letzte + 1).every((t) => lokal(t.gruppe))
    if (!ohneStack) {
      await abh.stack.aufbauen('chromium', waechter)
      const erlaubt = waechter.stackErlaubt()
      melden(`[speicher] zweiter Stack: ${erlaubt.erlaubt ? 'erlaubt' : 'nicht erlaubt'} (${erlaubt.grund})`)
      zweiStacks = erlaubt.erlaubt
    }
    for (const t of await abh.stack.playwrightInventar('chromium', ['chromium', 'firefox', 'iphone'], { ohneStack })) ids.push({ id: t.id, gruppe: 'pw', projekt: t.projekt, pfad: t.pfad, requires: t.requires || [] })
    const argumente = direktePlaywrightArgumente()
    if (argumente.length) {
      const gewaehlt = await abh.stack.playwrightInventar('chromium', ['chromium', 'firefox', 'iphone'], { ohneStack, argumente })
      werkzeugAuswahl ||= new Map()
      werkzeugAuswahl.set('pw', new Set(gewaehlt.map((t) => t.id)))
    }
    for (const browser of Object.keys(e2eProjekte(zweiStacks))) ids.push({ id: pwLaufId(browser), gruppe: 'pwlauf', browser, requires: [] })
    ids.push({ id: BILD_ID, gruppe: 'bild', requires: [] })
  }
  return { inventar: ids, zweiStacks }
}

// ----------------------------------------------------------- Ausführung ---

/**
 * Führt die Auswahl aus. `auswahl` ist null (alles) oder eine Menge von
 * Kennungen. Unabhängige Teile laufen gleichzeitig.
 */
async function ausfuehrenAuswahl(lauf, inventar, auswahl, waechter, { zweiStacks = false } = {}) {
  const gewaehlt = (id) => !auswahl || auswahl.has(id)
  const gruppenIds = (g) => inventar.filter((t) => t.gruppe === g).map((t) => t.id)
  const gruppeGewaehlt = (g) => !auswahl || [...auswahl].some((id) => id.startsWith(`${g}:`))
  const filterFuer = (g) => {
    if (!auswahl) return []
    const ids = [...auswahl].filter((id) => id.startsWith(`${g}:`) && id !== `${g}:gruppe`)
    return ids
  }
  const gruen = fs.existsSync(GRUEN) ? JSON.parse(fs.readFileSync(GRUEN, 'utf8')) : {}
  const unveraendert = (g, h) => (!VON_AUSSEN.has(g) && h && gruen[g]?.hash === h ? gruen[g] : null)

  // Das PHP-Testimage einmal für alle drei PHP-Gruppen.
  if (!phpBildBereit && ['php-pdf', 'php-unit', 'php-live'].some(gruppeGewaehlt)) {
    await zeitnehmen(lauf, 'Bau PHP-Testimage', () => abh.phpTestBildBauen())
  }

  const arbeiten = []
  // Der Hash einer Gruppe misst ihre Eingaben unmittelbar vor ihrem Start; mit
  // ihm hält die Freigabe fest, welchen Stand die Gruppe geprüft hat.
  const gruppeLauf = (g, optionen = {}) => {
    if (!gruppeGewaehlt(g)) return null
    const hash = abh.gruppenHash(g, { phpTestBild: PHP_TEST_BILD })
    const alt = !auswahl && unveraendert(g, hash)
    if (alt) {
      melden(`[gruppe] ${g}: Eingaben unverändert seit dem grünen Lauf vom ${alt.zeit}, nicht erneut`)
      for (const id of gruppenIds(g)) lauf.ende(id, 'bestanden', { beleg: `unverändert seit ${alt.zeit}`, ...(id === `${g}:gruppe` ? { hash } : {}) })
      return null
    }
    return zeitnehmen(lauf, `Gruppe ${g}`, async () => {
      const direkt = process.env.PARLWIN_TEST_WERKZEUG ? JSON.parse(process.env.PARLWIN_TEST_WERKZEUG) : []
      const code = await abh.gruppeAusfuehren(lauf, g, { filter: filterFuer(g), ...optionen, werkzeug: [...(optionen.werkzeug || []), ...direkt] })
      lauf.hashFesthalten(`${g}:gruppe`, hash)
      return code
    })
  }

  const parallelBudget = Math.max(stackBudget(), buildBudget()) + phpBudget() + Math.max(LOKAL_BEDARF, phpBudget(), buildBudget())
  const parallel = !process.env.PACTA_LOCK_HOLDER_MACHINE || new Waechter().startErlaubt(parallelBudget, { lokal: true }).erlaubt
  if (!parallel) melden('[speicher] PHP-, lokale und Stackarbeit laufen nacheinander; das gemeinsame Startbudget lässt keine parallelen Starts zu')
  const pdf = gruppeLauf('php-pdf')
  if (pdf) {
    if (parallel) arbeiten.push(pdf)
    else await pdf
  }

  // Stacks: Chromium zuerst; Firefox, wenn das Inventar einen zweiten erlaubt hat.
  const e2eGewaehlt = !ohneE2e() && (gruppeGewaehlt('int') || gruppeGewaehlt('aufbau') || gruppeGewaehlt('pw') || gruppeGewaehlt('quelle') || gruppeGewaehlt('image'))
  const lokal = (async () => {
    for (const g of LOKAL) {
      // Die nächste Gruppe verlangt ihren Bedarf und die frei bleibende Reserve.
      await vorStart(`Lokale Gruppe ${g}`, LOKAL_BEDARF, { lokal: true })
      await gruppeLauf(g)
    }
  })()
  if (parallel) arbeiten.push(lokal)
  else await lokal

  if (e2eGewaehlt) {
    const aufbauErfasst = new Set()
    await zeitnehmen(lauf, 'Aufbau chromium', () => abh.stack.aufbauen('chromium', waechter, (e) => {
      if (e.id?.startsWith('aufbau:') && gewaehlt(e.id)) {
        intEreignis(lauf)(e)
        if (e.ereignis === 'ende') aufbauErfasst.add(e.id)
      }
    }))
    const firefoxAufbau = zweiStacks ? zeitnehmen(lauf, 'Aufbau firefox', () => abh.stack.aufbauen('firefox', waechter)) : Promise.resolve()
    const marken = abh.stack.markenBestimmen()
    if (gruppeGewaehlt('image')) arbeiten.push(gruppeLauf('image', { werkzeug: [marken['nextcloud-nginx'], marken['nextcloud-php-fpm'], marken['parlwin-realtime']] }))
    if (gruppeGewaehlt('quelle')) arbeiten.push(gruppeLauf('quelle', { env: { PARLWIN_QUELLE_PROJEKT: abh.stack.projektName('chromium') } }))

    const projekte = e2eProjekte(zweiStacks)
    const pwAuswahl = (browser) => {
      const vomStack = inventar.filter((t) => t.gruppe === 'pw' && projekte[browser].includes(t.projekt))
      let ids = vomStack.filter((t) => gewaehlt(t.id))
      if (!ids.length && auswahl?.has(pwLaufId(browser)) && vomStack.length) {
        // Nur der Rückgabewert dieses Stacks ist offen: Ein einzelner Test
        // misst ihn, mit Start, globaler Anmeldung, Berichten und Ende.
        ids = [vomStack[0]]
        melden(`[e2e] ${pwLaufId(browser)} offen ohne einen Test des Stacks: mitgenommen ${vomStack[0].id}`)
      }
      // Ein gewählter Test nimmt seine Voraussetzungen mit: Sie legen an, was er liest.
      const mit = vorgaengerMitnehmen(vomStack, ids)
      if (mit.length > ids.length) melden(`[e2e] Vorgänger mitgenommen: ${mit.filter((t) => !ids.includes(t)).map((t) => t.id).join(', ')}`)
      ids = mit
      if (!ids.length) return { liste: [], projekte: [] }
      return { liste: ids.length === vomStack.length ? null : ids.map((t) => t.pfad), projekte: [...new Set(ids.map((t) => t.projekt))] }
    }
    const intGewaehlt = auswahl ? inventar.filter((t) => ['int', 'aufbau'].includes(t.gruppe) && auswahl.has(t.id)).map((t) => t.id) : null
    const mitInt = !auswahl || intGewaehlt.length > 0
    const c = pwAuswahl('chromium')
    arbeiten.push(e2eStack(lauf, 'chromium', { projekte: c.projekte, pwAuswahl: c.liste, intAuswahl: intGewaehlt, mitInt, phase: `runde${lauf.kopf.runde}`, aufbauErfasst }))
    if (zweiStacks) {
      arbeiten.push(firefoxAufbau.then(() => {
        const f = pwAuswahl('firefox')
        return e2eStack(lauf, 'firefox', { projekte: f.projekte, pwAuswahl: f.liste, intAuswahl: null, mitInt: false, phase: `runde${lauf.kopf.runde}` })
      }))
    }
  } else if (ohneE2e()) {
    if (gruppeGewaehlt('image')) arbeiten.push(gruppeLauf('image'))
    if (gruppeGewaehlt('quelle')) arbeiten.push(gruppeLauf('quelle'))
    melden('[e2e] Nicht gelaufen: PARLWIN_TESTS_OHNE_E2E=1; die e2e-Tests laufen auf dem Rechner vor dem Commit, siehe README.')
  }

  const ergebnisse = await Promise.allSettled(arbeiten)
  for (const e of ergebnisse.filter((x) => x.status === 'rejected')) {
    melden(`[lauf] FEHLER DES LAUFS: ${e.reason?.message || e.reason}`)
    lauf.laufFehler = (lauf.laufFehler || 0) + 1
  }
}

/** Das Urteil über die Aufnahme: rot, wenn Playwright nicht mit 0 endet oder kein Bild entsteht. */
export function bildUrteil(r) {
  if (r.code !== 0) return { ergebnis: 'rot', fehler: `Aufnahme endete mit ${r.code}`, bilder: r.bilder }
  if (!r.bilder) return { ergebnis: 'rot', fehler: 'Aufnahme lieferte kein Bild', bilder: 0 }
  return { ergebnis: 'bestanden', bilder: r.bilder }
}

/** Nimmt die Bilder auf dem Chromium-Stack auf und hält das Ergebnis als Fall BILD_ID fest. */
async function bildAufnehmen(lauf, tests, ziel) {
  await zeitnehmen(lauf, 'Design-Aufnahme', async () => {
    lauf.beginn(BILD_ID)
    const beginn = Date.now()
    let urteil
    try {
      urteil = bildUrteil(await abh.stack.bild(ziel))
    } catch (fehler) {
      urteil = { ergebnis: 'rot', fehler: `Aufnahme abgebrochen: ${fehler.message}` }
    }
    lauf.ende(BILD_ID, urteil.ergebnis, { dauer_ms: Date.now() - beginn, fehler: urteil.fehler, bilder: urteil.bilder, beleg: path.join(ziel, 'out') })
  })
  const t = tests.get(BILD_ID) || { versuche: [] }
  const e = lauf.ergebnisse.get(BILD_ID)
  t.versuche.push({ runde: lauf.kopf.runde, ergebnis: e.ergebnis, quelle: lauf.kopf.quelle })
  t.bestanden = e.ergebnis === 'bestanden' ? { runde: lauf.kopf.runde, quelle: lauf.kopf.quelle } : null
  t.laeuft = null
  tests.set(BILD_ID, t)
}

// --------------------------------------------------------- Auswertung ---

export function zaehlen(inventar, ergebnisse, auswahl) {
  const zahlen = { ausgewaehlt: 0, bestanden: 0, rot: 0, unterbrochen: 0, gesperrt: 0, offen: 0 }
  for (const t of inventar) {
    if (auswahl && !auswahl.has(t.id)) continue
    zahlen.ausgewaehlt += 1
    const e = ergebnisse.get(t.id)?.ergebnis
    if (e === 'bestanden') zahlen.bestanden += 1
    else if (e === 'rot' || e === 'uebersprungen') zahlen.rot += 1
    else if (e === 'unterbrochen') zahlen.unterbrochen += 1
    else if (e === 'gesperrt') zahlen.gesperrt += 1
    else zahlen.offen += 1
  }
  return zahlen
}

function bericht(zahlen) {
  const p = (n) => `${zahlen.ausgewaehlt ? ((100 * n) / zahlen.ausgewaehlt).toFixed(1) : '0.0'}%`
  return `ausgewählt ${zahlen.ausgewaehlt}, bestanden ${zahlen.bestanden} (${p(zahlen.bestanden)}), rot ${zahlen.rot} (${p(zahlen.rot)}), unterbrochen ${zahlen.unterbrochen} (${p(zahlen.unterbrochen)}), gesperrt ${zahlen.gesperrt} (${p(zahlen.gesperrt)}), offen ${zahlen.offen} (${p(zahlen.offen)})`
}

/** Je Test sein letzter Versuch in der Runde `runde`. */
function ergebnisseDerRunde(tests, runde) {
  const m = new Map()
  for (const [id, t] of tests) {
    const v = (t.versuche || []).filter((x) => x.runde === runde).at(-1)
    if (v) m.set(id, v)
  }
  return m
}

// ------------------------------------------------------ Doppelprüfung ---

let aktiveKopie = null

function schalterZuruecklegen() {
  if (!aktiveKopie) return
  const { wurzel } = aktiveKopie
  aktiveKopie = null
  fs.rmSync(wurzel, { recursive: true, force: true })
}

function schalterPruefen(schalterListe) {
  for (const [kennung, datei, zeile, alt] of schalterListe) {
    const zeilen = fs.readFileSync(dateiUnter(WURZEL, datei), 'utf8').split('\n')
    if (!zeilen[zeile - 1]?.includes(alt)) throw new LaufFehler(`Schalter ${kennung}: ${datei}:${zeile} trägt «${alt}» nicht; die Datei hat sich bewegt`)
  }
}

/** Jede Variante hat einen eigenen Index ohne Konfiguration des Benutzerkontos. */
async function eigeneGitWurzel(wurzel, manifest) {
  const env = {
    ...Object.fromEntries(Object.keys(process.env).filter(name => name.startsWith('GIT_')).map(name => [name, undefined])),
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_SYSTEM: '/dev/null', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_COUNT: '0', GIT_ATTR_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
  }
  const config = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.attributesFile=/dev/null', '-c', 'core.fileMode=true', '-c', 'core.autocrlf=false']
  for (const args of [['init', '--quiet', '--template='], ['add', '--force', '--', ...manifest.map(d => d.datei)]]) {
    const r = await abh.ausfuehren('git', [...config, ...args], { cwd: wurzel, env, still: true })
    if (r.code !== 0) throw new LaufFehler(`Die eigene Git-Wurzel der Beweisphase konnte nicht angelegt werden (${r.code})`)
    if (args[0] === 'init') {
      const info = path.join(wurzel, '.git', 'info')
      fs.mkdirSync(info, { recursive: true })
      fs.writeFileSync(path.join(info, 'exclude'), '/node_modules\n')
      // Die Indexdaten erhalten dieselben Bytes wie die erfassten Quelldateien.
      fs.writeFileSync(path.join(info, 'attributes'), '* -text -filter -ident -eol\n')
    }
  }
  kopiePruefen(manifest)
}

async function schalten(schalterListe) {
  const wurzel = fs.mkdtempSync(path.join(ABLAGE, 'variante-'))
  aktiveKopie = { wurzel, manifest: [] }
  aktiveKopie.manifest = projektKopie(wurzel)
  schalterAnwenden(wurzel, schalterListe, aktiveKopie.manifest)
  kopiePruefen(aktiveKopie.manifest)
  await eigeneGitWurzel(wurzel, aktiveKopie.manifest)
  schreiben({ ereignis: 'variante', wurzel, dateien: aktiveKopie.manifest, schalter: schalterListe.map((s) => s[0]), node_modules: fs.realpathSync(path.join(wurzel, 'node_modules')) })
}

function passt(id, namen) {
  return namen.some((n) => id.includes(n))
}

/** Prüft den echten Einzelaufruf in einer eigenen Git-Wurzel mit dauerhaftem Journal. */
async function direktePhpPhase(lauf, phase) {
  const { wurzel, manifest } = aktiveKopie
  kopiePruefen(manifest)
  const ablage = path.join(wurzel, 'tests', '.regression', 'direkt')
  const belegAblage = path.join(ABLAGE, 'direkt-' + lauf.kopf.lauf + '-' + phase.name.replace(/[^a-z0-9_-]/gi, '_'))
  const argumente = ['--prefix', wurzel, 'run', 'test:unit', '--', '--filter', phase.php.filter, ...(phase.php.argumente || [])]
  const r = await abh.ausfuehren('npm', argumente, { cwd: wurzel, env: { PARLWIN_REGRESSION_ABLAGE: ablage, PARLWIN_TESTS_OHNE_E2E: '1', PARLWIN_REGRESSION_INTERN: '0' }, protokoll: path.join(ABLAGE, 'direkt-' + phase.name.replace(/[^a-z0-9_-]/gi, '_') + '.log') })
  ablagePruefen(path.join(ablage, 'journal.jsonl'))
  if (!fs.existsSync(path.join(ablage, 'journal.jsonl'))) throw new LaufFehler('Der Einzelaufruf hat kein Journal hinterlassen')
  ablagePruefen(belegAblage)
  fs.cpSync(ablage, belegAblage, { recursive: true })
  const journalDatei = path.join(belegAblage, 'journal.jsonl')
  const ereignisse = fs.readFileSync(journalDatei, 'utf8').split('\n').filter(Boolean).map((z) => JSON.parse(z))
  const urteil = ereignisse.findLast((e) => e.ereignis === 'fertig')
  if (!urteil) throw new LaufFehler('Der Einzelaufruf hat kein abschliessendes Urteil hinterlassen')
  if (r.code === 0 && (urteil.zahlen.rot || urteil.zahlen.offen || urteil.laufFehler)) throw new LaufFehler('Der Einzelaufruf gab trotz Fehler oder offener Pflicht Erfolg zurück')
  for (const e of ereignisse.filter((e) => e.lauf === urteil.lauf && e.runde === urteil.runde)) {
    if (e.ereignis === 'beginn') lauf.beginn(e.id, { beleg: journalDatei, beobachtetAm: e.zeit })
    if (e.ereignis === 'ende') lauf.ende(e.id, e.ergebnis, { dauer_ms: e.dauer_ms, fehler: e.fehler, beleg: journalDatei, beobachtetAm: e.zeit })
  }
}

/**
 * Der PHP-Schritt einer Phase der Doppelprüfung. PHPUnit läuft im Image
 * parlwin-php-test, das das Projekt beim Bau hineinkopiert; ohne neuen Bau
 * sähen die Tests die Dateien von vor dem Umschalten. Darum baut dieser
 * Schritt das Image in jeder Phase neu, auch in der Phase ohne Schalter.
 */
export function doppelpruefungPhpOptionen(filter) {
  return { werkzeug: ['--filter', filter], env: { PARLWIN_PHP_TEST_GEBAUT: '0' } }
}

/**
 * Prüft die Erwartung einer Phase an den Ergebnissen. Der Fall
 * `pw:<browser>:lauf` braucht keinen Eintrag in der Datei: Er muss genau dann
 * rot sein, wenn in seinem Lauf ein Test rot war.
 */
export function erwartungPruefen(phase, ergebnisse) {
  const befunde = []
  const ids = [...ergebnisse.keys()].filter((id) => !PW_LAUF.test(id))
  for (const name of phase.rot || []) {
    const treffer = ids.filter((id) => id.includes(name))
    if (!treffer.length) befunde.push(`erwartet rot, aber kein Test lief: «${name}»`)
    for (const id of treffer.filter((i) => ergebnisse.get(i).ergebnis !== 'rot')) befunde.push(`erwartet rot, ist ${ergebnisse.get(id).ergebnis}: ${id}`)
  }
  for (const name of phase.gruen || []) {
    const treffer = ids.filter((id) => id.includes(name))
    if (!treffer.length) befunde.push(`erwartet grün, aber kein Test lief: «${name}»`)
    for (const id of treffer.filter((i) => ergebnisse.get(i).ergebnis !== 'bestanden')) befunde.push(`erwartet grün, ist ${ergebnisse.get(id).ergebnis}: ${id}`)
  }
  if ((phase.uebrige || 'gruen') === 'gruen') {
    for (const id of ids.filter((i) => !passt(i, phase.rot || []) && ergebnisse.get(i).ergebnis !== 'bestanden')) befunde.push(`nicht genannt, also grün erwartet, ist ${ergebnisse.get(id).ergebnis}: ${id}`)
  }
  for (const [id, e] of [...ergebnisse].filter(([i]) => PW_LAUF.test(i))) {
    const rotErwartet = (e.rot_tests || 0) > 0
    if ((e.ergebnis === 'rot') !== rotErwartet) befunde.push(`${id} ist ${e.ergebnis}${e.fehler ? ` (${e.fehler})` : ''} bei ${e.rot_tests || 0} roten von ${e.tests || 0} Tests`)
  }
  return befunde
}

export async function doppelpruefung(datei, waechter, kopfBasis) {
  const plan = JSON.parse(fs.readFileSync(datei, 'utf8'))
  const standDatei = path.join(ABLAGE, 'doppelpruefung-ergebnis.json')
  ablagePruefen(standDatei)
  const alterStand = fs.existsSync(standDatei) ? JSON.parse(fs.readFileSync(standDatei, 'utf8')) : null
  const fortsetzen = alterStand?.quelle === kopfBasis.quelle && JSON.stringify(alterStand?.planInhalt) === JSON.stringify(plan)
  const nach = new Map(plan.schalter.map((s) => [s[0], s]))
  schalterPruefen(plan.schalter)
  const lauf = new Lauf({ ...kopfBasis, lauf: `doppelpruefung-${Date.now()}`, phase: 'doppelpruefung', runde: 1 })
  schreiben({ ereignis: 'lauf', ...lauf.kopf, doppelpruefung: plan.name })
  const mitE2e = plan.phasen.some((p) => p.e2e)
  const mitInt = plan.phasen.some((p) => p.int)
  const realtimeQuelle = plan.schalter.some((s) => s[1] === 'realtime-server/server.js')
  const integrationsQuelle = plan.schalter.some((s) => s[1] === 'tests/e2e/run-compose-e2e.sh')
  let projekte = {}
  let inventar = []
  let browserVorbereitung = null
  const browserVorbereiten = () => {
    if (!browserVorbereitung) {
      // Auch ein fehlgeschlagener Aufbau bleibt für diesen Lauf gespeichert.
      browserVorbereitung = (async () => {
        if (mitE2e || mitInt) {
          await zeitnehmen(lauf, 'Aufbau chromium', () => abh.stack.aufbauen('chromium', waechter))
        }
        if (mitE2e) {
          const erlaubt = waechter.stackErlaubt()
          melden(`[speicher] zweiter Stack: ${erlaubt.erlaubt ? 'erlaubt' : 'nicht erlaubt'} (${erlaubt.grund})`)
          if (erlaubt.erlaubt) await zeitnehmen(lauf, 'Aufbau firefox', () => abh.stack.aufbauen('firefox', waechter))
          projekte = e2eProjekte(erlaubt.erlaubt)
          inventar = await abh.stack.playwrightInventar('chromium', Object.values(projekte).flat())
        }
      })()
    }
    return browserVorbereitung
  }
  const ergebnisseJePhase = []
  let sauber = true
  for (const phase of plan.phasen) {
    if (abh.quellIdentitaet() !== kopfBasis.quelle) throw new LaufFehler('Der Ausgangsstand der Doppelprüfung änderte sich vor der nächsten Phase')
    const belegt = fortsetzen && alterStand.phasen.find((p) => p.phase === phase.name && !p.befunde.length)
    if (belegt) {
      ergebnisseJePhase.push({ ...belegt, wiederverwendet: true })
      melden(`[doppelprüfung] Phase ${phase.name} bereits auf demselben Quellstand belegt`)
      continue
    }
    const beginnPhase = Date.now()
    lauf.kopf.runde = ergebnisseJePhase.length + 1
    const ergebnisse = new Map()
    const ende = lauf.ende.bind(lauf)
    lauf.ende = (id, ergebnis, beleg = {}) => { ergebnisse.set(id, { ergebnis, ...beleg }); ende(id, ergebnis, beleg) }
    lauf.phase(`Doppelprüfung ${phase.name}`, 'beginn')
    const aktiv = (arten) => (phase.schalter || []).map((k) => nach.get(k)).filter((s) => arten.includes(s[5]))
    let phaseFehler = null
    try {
      if (phase.vitest) {
        await schalten(aktiv(['alle', 'vitest']))
        try { await gruppeAusfuehren(lauf, 'js', { werkzeug: [...(phase.vitest.dateien || []), ...(phase.vitest.t ? ['-t', phase.vitest.t] : [])] }) } finally { schalterZuruecklegen() }
      }
      if (phase.php) {
        await schalten(aktiv(['alle', 'php']))
        try {
          if (phase.php.direkt) await direktePhpPhase(lauf, phase)
          else await gruppeAusfuehren(lauf, 'php-unit', doppelpruefungPhpOptionen(phase.php.filter))
        } finally { schalterZuruecklegen() }
      }
      if (phase.compose) {
        await schalten(aktiv(['alle']))
        try { await gruppeAusfuehren(lauf, 'compose') } finally { schalterZuruecklegen() }
      }
      if (phase.lint) {
        await schalten(aktiv(['alle']))
        try { await gruppeAusfuehren(lauf, 'lint') } finally { schalterZuruecklegen() }
      }
      if (phase.e2e || phase.int) {
        await browserVorbereiten()
        const tausch = []
        const alle = aktiv(['alle'])
        await schalten(alle)
        try {
          const bau = path.join(ABLAGE, `bau-${phase.name}`)
          fs.rmSync(bau, { recursive: true, force: true })
          if (alle.some((s) => s[1].startsWith('parlwin/src/'))) {
            await zeitnehmen(lauf, `Bau Oberfläche ${phase.name}`, () => abh.stack.oberflaecheBauen('chromium', path.join(bau, 'oberflaeche'), aktiveKopie.wurzel))
            tausch.push({ ziel: 'js', quelle: path.join(bau, 'oberflaeche', 'js') }, { ziel: 'css', quelle: path.join(bau, 'oberflaeche', 'css') })
          }
          const dateien = [...new Set([...alle.map((s) => s[1]), ...(realtimeQuelle ? ['realtime-server/server.js'] : [])])]
          for (const d of dateien) {
            if (d.startsWith('parlwin/src/')) continue
            if (phase.int && d === 'tests/e2e/run-compose-e2e.sh') continue
            if (!d.startsWith('parlwin/') && d !== 'realtime-server/server.js') { melden(`[schalter] ${d} liegt ausserhalb der App und wirkt im Stack nicht`); continue }
            const kopie = path.join(bau, 'dateien', d)
            fs.mkdirSync(path.dirname(kopie), { recursive: true })
            kopiePruefen(aktiveKopie.manifest)
            fs.copyFileSync(path.join(aktiveKopie.wurzel, d), kopie)
            tausch.push(d === 'realtime-server/server.js'
              ? { dienst: 'parlwin-realtime', ziel: 'server.js', quelle: kopie }
              : { ziel: d.slice('parlwin/'.length), quelle: kopie })
          }
        } finally {
          if (!phase.int || !integrationsQuelle) schalterZuruecklegen()
        }
        if (phase.int) {
          const vorhanden = new Set(abh.stack.abschnittListe().map((a) => a.id))
          if (!Array.isArray(phase.int) || !phase.int.length || phase.int.some((id) => !id.startsWith('int:') || !vorhanden.has(id))) throw new LaufFehler('Die Doppelprüfung nennt keine gültige Auswahl von Integrationsabschnitten')
          await abh.stack.zustandHerstellen('chromium', 's1', tausch)
          const r = await zeitnehmen(lauf, `Doppelprüfung ${phase.name} Integrationsabschnitte`, () => abh.stack.abschnitte('chromium', phase.int, intEreignis(lauf), {}, integrationsQuelle ? aktiveKopie : null))
          if (phase.int.some((id) => !ergebnisse.has(id))) throw new LaufFehler('Die Integrationsauswahl meldete nicht jeden ausgewählten Abschnitt')
          if (r.code !== 0 && phase.int.every((id) => ergebnisse.get(id)?.ergebnis === 'bestanden')) throw new LaufFehler(`Die Integrationsauswahl endete trotz grüner Abschnitte mit ${r.code}`)
          schalterZuruecklegen()
        }
        const muster_ = phase.e2e?.grep ? new RegExp(phase.e2e.grep) : null
        const gewaehlt = phase.e2e ? inventar.filter((t) => (!phase.e2e.dateien?.length || phase.e2e.dateien.includes(t.pfad[0])) && (!muster_ || muster_.test(t.pfad.join(' ')))) : []
        await Promise.all(Object.entries(projekte).map(async ([browser, projekteDesStacks]) => {
          const hier = gewaehlt.filter((t) => projekteDesStacks.includes(t.projekt))
          if (!hier.length) return
          await abh.stack.zustandHerstellen(browser, 's1', tausch)
          await zeitnehmen(lauf, `Doppelprüfung ${phase.name} ${browser} Playwright`, () => playwrightLauf(lauf, browser, {
            projekte: [...new Set(hier.map((t) => t.projekt))], auswahl: [...new Set(hier.map((t) => JSON.stringify(t.pfad)))].map((p) => JSON.parse(p)), phase: phase.name, ereignis: pwEreignis(lauf),
          }))
          const begonnen = hier.filter((t) => ergebnisse.has(t.id)).length
          if (begonnen !== hier.length) melden(`[messung] Auswahl ${browser}: ${hier.length} gewählt, ${begonnen} gelaufen${begonnen === hier.length ? '' : ' — die Auswahl über grep trifft nicht genau'}`)
        }))
      }
    } catch (e) {
      phaseFehler = e.message
    } finally {
      lauf.ende = ende
      schalterZuruecklegen()
    }
    const befunde = erwartungPruefen(phase, ergebnisse)
    if (!ergebnisse.size) befunde.push('Beweisphase meldete keinen Test')
    if (phaseFehler) befunde.push(`Fehler der Beweisphase: ${phaseFehler}`)
    const dauer = Date.now() - beginnPhase
    lauf.phase(`Doppelprüfung ${phase.name}`, 'ende', dauer)
    ergebnisseJePhase.push({ phase: phase.name, dauer_ms: dauer, befunde, rot: [...ergebnisse].filter(([, e]) => e.ergebnis !== 'bestanden').map(([id]) => id) })
    schreiben({ ereignis: 'doppelpruefung', lauf: lauf.kopf.lauf, phase: phase.name, dauer_ms: dauer, befunde })
    atomarSchreiben(standDatei, JSON.stringify({ plan: plan.name, planInhalt: plan, quelle: kopfBasis.quelle, sauber: false, abgeschlossen: false, phasen: ergebnisseJePhase }, null, 2))
    if (befunde.length) {
      sauber = false
      melden(`[doppelprüfung] Phase ${phase.name} NICHT wie erwartet:\n  ${befunde.join('\n  ')}`)
    } else {
      melden(`[doppelprüfung] Phase ${phase.name} wie erwartet (${ergebnisse.size} Fälle, ${dauerText(dauer)})`)
    }
  }
  const quelleGleich = abh.quellIdentitaet() === kopfBasis.quelle
  if (!quelleGleich) {
    sauber = false
    melden('[doppelprüfung] Der gemeinsame Quellstand änderte sich während der Beweisphasen')
  }
  atomarSchreiben(standDatei, JSON.stringify({ plan: plan.name, planInhalt: plan, quelle: kopfBasis.quelle, quelle_gleich: quelleGleich, sauber, abgeschlossen: true, phasen: ergebnisseJePhase }, null, 2))
  return sauber
}

// ------------------------------------------------------------- Haupt ---

export async function schlussregression(waechter, quelle, { von, bis, neu, bildZiel, match, gruppen }) {
  let { kopf, tests } = letzterLauf()
  // Ein freigegebener Lauf beginnt keinen neuen vollständigen Lauf: Mit
  // unverändertem Quellstand ist nichts zu tun, mit geändertem laufen nur die
  // Tests ohne Bestanden-Ergebnis auf dem neuen Stand (Nachlauf).
  if (!kopf || neu || kopf.phase === 'doppelpruefung') {
    kopf = { lauf: `lauf-${Date.now()}`, quelle, phase: 'final', runde: 1 }
    tests = new Map()
    schreiben({ ereignis: 'lauf', ...kopf })
  } else if (kopf.quelle !== quelle) {
    // Geänderte Dateien: eine Schlussregression gilt nicht mehr; die grünen
    // Tests behalten ihr Ergebnis für die Reparaturrunde.
    melden('[lauf] Der Quellstand hat sich geändert; Reparaturrunde über die nicht grünen Tests')
    kopf = { ...kopf, quelle, phase: kopf.phase === 'final' ? 'reparatur' : kopf.phase, runde: kopf.runde + 1 }
    schreiben({ ereignis: 'runde', lauf: kopf.lauf, phase: kopf.phase, runde: kopf.runde, quelle })
  }
  const { inventar, zweiStacks } = await inventarBestimmen(waechter, tests, { von, bis, gruppen })
  schreiben({ ereignis: 'inventar', lauf: kopf.lauf, ids: inventar.map((t) => ({ id: t.id, requires: t.requires })) })
  atomarSchreiben(path.join(ABLAGE, 'inventar.json'), JSON.stringify(inventar.map((t, i) => ({ nr: i + 1, id: t.id, requires: t.requires })), null, 2))
  const ids = inventar.map((t) => t.id)
  const position = (wert, standard) => {
    if (wert === undefined) return standard
    if (ids.includes(wert)) return ids.indexOf(wert)
    if (/^\d+$/.test(wert) && Number(wert) >= 1 && Number(wert) <= ids.length) return Number(wert) - 1
    throw new LaufFehler(`unbekannte Kennung oder Nummer «${wert}»; tests/.regression/inventar.json nennt alle`)
  }
  const erste = position(von, 0)
  const letzte = position(bis, ids.length - 1)
  if (erste > letzte) throw new LaufFehler('--from liegt hinter --to')
  const teil = Boolean(match || gruppen?.length) || erste !== 0 || letzte !== ids.length - 1
  const musterAuswahl = match ? new RegExp(match) : null
  const abschnitte = direkteAbschnitte()
  if (abschnitte?.some((id) => !ids.includes(id))) throw new LaufFehler('Unbekannter Abschnitt in --nur; --liste nennt alle Kennungen')
  const direktGewaehlt = (t) => {
    if (abschnitte && !abschnitte.includes(t.id) && !(abschnitte.includes('int:playwright') && ['pw', 'pwlauf'].includes(t.gruppe))) return false
    if (!abschnitte && t.hilfsabschnitt && von === undefined && bis === undefined) return false
    return !werkzeugAuswahl?.has(t.gruppe) || t.id === `${t.gruppe}:gruppe` || werkzeugAuswahl.get(t.gruppe).has(t.id)
  }
  const pwMuster = process.env.PW_GREP ? new RegExp(process.env.PW_GREP) : null
  const bereich = new Set(inventar.slice(erste, letzte + 1).filter((t) => (!gruppen?.length || gruppen.includes(t.gruppe)) && (!musterAuswahl || musterAuswahl.test(t.id)) && direktGewaehlt(t) && (t.gruppe !== 'pw' || !pwMuster || pwMuster.test(t.id))).map((t) => t.id))
  if (!bereich.size) throw new LaufFehler('Die Auswahl ist leer')
  // Die Aufnahme läuft nicht mit den Tests, sondern nach ihrem Urteil.
  const testBereich = [...bereich].filter((id) => id !== BILD_ID)

  // Ein Test zählt für den Schluss, sobald er auf dem jetzigen Quellstand bestanden hat,
  // in welcher Runde auch immer.
  const gruenAufStand = (t) => Boolean(t?.bestanden && t.bestanden.quelle === kopf.quelle)
  const runde = async () => {
    const lauf = new Lauf(kopf)
    const offen = new Set()
    for (const id of testBereich) {
      const t = tests.get(id)
      if (t?.laeuft) melden(`[lauf] fortgesetzt: «${id}» wurde unterbrochen`)
      if (kopf.phase === 'final' ? !gruenAufStand(t) || t?.laeuft : !t?.bestanden) offen.add(id)
    }
    const alle = offen.size === testBereich.length && !teil
    melden(`[lauf] ${kopf.phase === 'final' ? 'Schlussregression' : 'Reparaturrunde'} ${kopf.runde}: ${offen.size} von ${testBereich.length} Tests`)
    if (offen.size) await ausfuehrenAuswahl(lauf, inventar, alle ? null : offen, waechter, { zweiStacks })
    for (const [id, e] of lauf.ergebnisse) {
      const t = tests.get(id) || { versuche: [] }
      t.versuche.push({ runde: kopf.runde, ergebnis: e.ergebnis, hash: e.hash, quelle: kopf.quelle })
      t.bestanden = e.ergebnis === 'bestanden' ? { runde: kopf.runde, quelle: kopf.quelle } : null
      t.laeuft = null
      tests.set(id, t)
    }
    return lauf
  }

  let lauf = await runde()
  const gruenInRunde = (id) => gruenAufStand(tests.get(id))
  const pflichtInventar = inventar.filter((t) => !t.hilfsabschnitt)
  const testIds = pflichtInventar.map((t) => t.id).filter((id) => id !== BILD_ID)
  let testsGruen = false
  if (!teil && !lauf.laufFehler) {
    if (kopf.phase === 'final' && testIds.every(gruenInRunde)) {
      testsGruen = true
    } else if (kopf.phase !== 'final' && testIds.every((id) => tests.get(id)?.bestanden)) {
      // Jeder Test hat einmal bestanden. Der Nachlauf führt nur die Tests aus,
      // die auf dem jetzigen Quellstand noch nicht bestanden haben, und keine
      // vollständige Schlussregression: Ein Test mit grünem Ergebnis auf diesem
      // Stand läuft nicht noch einmal.
      kopf = { ...kopf, phase: 'final', runde: kopf.runde + 1 }
      schreiben({ ereignis: 'runde', lauf: kopf.lauf, phase: 'final', runde: kopf.runde })
      melden('[lauf] Jeder Test ist grün; der Nachlauf führt die Tests aus, die auf dem jetzigen Quellstand noch nicht bestanden haben')
      lauf = await runde()
      testsGruen = !lauf.laufFehler && testIds.every(gruenInRunde)
    }
  }
  const laufFehler = lauf.laufFehler || 0
  // Das Urteil über die Tests steht im Journal, bevor die Aufnahme beginnt: Ein
  // Abbruch in der Aufnahme lässt es stehen, und der nächste Aufruf setzt mit
  // der Aufnahme fort.
  const ergebnisse = ergebnisseDerRunde(tests, kopf.runde)
  if (teil && kopf.phase === 'reparatur') {
    for (const id of bereich) {
      if (!ergebnisse.has(id) && tests.get(id)?.bestanden) ergebnisse.set(id, { ergebnis: 'bestanden', beleg: 'Ergebnis einer früheren Reparaturrunde' })
    }
  }
  // Im Nachlauf stehen die Tests, die auf diesem Stand schon bestanden haben und
  // darum nicht noch einmal liefen, mit ihrem früheren Ergebnis im Urteil.
  const ergebnisseAufStand = () => {
    const m = ergebnisseDerRunde(tests, kopf.runde)
    if (kopf.phase === 'final') {
      for (const [id, t] of tests) if (!m.has(id) && gruenAufStand(t)) m.set(id, { ergebnis: 'bestanden', beleg: `bestanden in Runde ${t.bestanden.runde} auf demselben Quellstand` })
    }
    return m
  }
  if (!teil) { for (const [id, e] of ergebnisseAufStand()) if (!ergebnisse.has(id)) ergebnisse.set(id, e) }
  const zahlenTests = zaehlen((teil ? inventar : pflichtInventar).filter((t) => t.id !== BILD_ID), ergebnisse, teil ? bereich : null)
  const ausstehend = zahlenTests.offen + zahlenTests.gesperrt + zahlenTests.unterbrochen
  schreiben({ ereignis: 'urteil', lauf: kopf.lauf, runde: kopf.runde, phase: kopf.phase, tests_gruen: testsGruen, teil, zahlen: zahlenTests, laufFehler })
  const bildNoetig = ids.includes(BILD_ID)
  // Eine Aufnahme, die auf diesem Quellstand schon grün ist, läuft nicht noch einmal.
  if (bildNoetig && bereich.has(BILD_ID) && (testsGruen || teil) && !laufFehler && !(gruenAufStand(tests.get(BILD_ID)) && !teil)) {
    if (bildZiel) await bildAufnehmen(lauf, tests, bildZiel)
    else melden('[lauf] --ohne-bild: keine Aufnahme; ohne sie gibt der Lauf nicht frei')
  }
  const bildGruen = !bildNoetig || gruenInRunde(BILD_ID)
  const quelleGleich = abh.quellIdentitaet() === kopf.quelle
  if (!quelleGleich) melden('[lauf] Der Quellstand hat sich während des Laufs geändert; der Lauf gibt nicht frei')
  const freigegeben = !teil && !laufFehler && testsGruen && bildGruen && quelleGleich
  const rundeDesUrteils = kopf.runde
  const zahlen = zaehlen(teil ? inventar : pflichtInventar, teil ? ergebnisse : ergebnisseAufStand(), teil ? bereich : null)
  schreiben({ ereignis: 'fertig', lauf: kopf.lauf, runde: rundeDesUrteils, freigegeben, teil, zahlen, laufFehler, bild: bildGruen, quelle_gleich: quelleGleich })
  if (!teil && !laufFehler && !freigegeben) {
    kopf = { ...kopf, phase: 'reparatur', runde: kopf.runde + 1 }
    schreiben({ ereignis: 'runde', lauf: kopf.lauf, phase: 'reparatur', runde: kopf.runde })
  }
  if (freigegeben) {
    // Die Hashes, mit denen jede Gruppe in dieser Schlussregression lief.
    const gruen = {}
    for (const g of GRUPPEN) {
      const v = tests.get(`${g}:gruppe`)?.versuche?.filter((x) => x.quelle === kopf.quelle && x.ergebnis === 'bestanden').at(-1)
      if (v?.hash) gruen[g] = { hash: v.hash, zeit: new Date().toISOString() }
    }
    atomarSchreiben(GRUEN, JSON.stringify(gruen, null, 2))
  }
  const rot = [...lauf.ergebnisse].filter(([, e]) => e.ergebnis !== 'bestanden')
  if (rot.length) {
    melden('[lauf] Nicht bestanden:')
    for (const [id, e] of rot) melden(`  ✗ [${e.ergebnis}] ${id}${e.fehler ? `\n      ${e.fehler}` : ''}`)
  }
  melden(`[lauf] ${bericht(zahlen)}`)
  const einzeln = [...lauf.ergebnisse.values()]
  melden(`[lauf] In diesem Aufruf gemeldete Fälle, einschliesslich der Einzelfälle von PHPUnit und vitest: ${einzeln.length}, davon nicht bestanden ${einzeln.filter((e) => e.ergebnis !== 'bestanden').length}`)
  melden(freigegeben ? '[lauf] FREIGEGEBEN: jeder Test und die Aufnahme grün in einer vollständigen Schlussregression' : teil ? '[lauf] Teillauf, keine Freigabe' : `[lauf] NICHT freigegeben; der nächste Aufruf ist Reparaturrunde ${kopf.runde}`)
  return { freigegeben, teil, rot: rot.length, laufFehler, ausstehend }
}

/**
 * Bei einem Abbruch durch ein Signal: Der Playwright-Lauf im Container der
 * Tests endet mit seinem Container. Die übrigen Prozesse des Laufs stehen in
 * seiner Prozessgruppe; ein Signal an die Gruppe, wie es die Warteschlange der
 * Maschine schickt, erreicht sie selbst.
 */
export function abbrechen() {
  abh.stack.abbrechen()
}

async function haupt() {
  // Varianten gehören ausschliesslich diesem Prozess.
  schalterZuruecklegen()
  const freigeben = await sperreNehmen()
  const beenden = (signal, code) => () => { abbrechen(); schalterZuruecklegen(); freigeben(); melden(`[lauf] beendet durch ${signal}`); process.exit(code) }
  process.on('SIGINT', beenden('SIGINT', 130))
  process.on('SIGTERM', beenden('SIGTERM', 143))
  process.on('SIGHUP', beenden('SIGHUP', 129))
  const waechter = new Waechter()
  waechter.starten()
  setInterval(offenePhasenMelden, 300_000).unref()
  const beginn = Date.now()
  let bilderFehler = []
  try {
    const quelle = abh.quellIdentitaet()
    const gruppen = option('--groups')?.split(',')
    if (gruppen?.some((g) => ![...GRUPPEN, 'lint', 'int', 'aufbau', 'pw', 'pwlauf'].includes(g))) throw new LaufFehler('Unbekannte Testgruppe')
    if (schalter('--list')) {
      const { inventar } = await inventarBestimmen(waechter, new Map(), { gruppen: gruppen || LOKAL })
      if (abh.quellIdentitaet() !== quelle) throw new LaufFehler('Der Quellstand änderte sich beim Ermitteln des Inventars')
      atomarSchreiben(path.join(ABLAGE, 'inventar.json'), JSON.stringify(inventar.map((t, i) => ({ nr: i + 1, ...t })), null, 2))
      for (const [i, t] of inventar.entries()) {
        if (gruppen?.length && !gruppen.includes(t.gruppe)) continue
        if (werkzeugAuswahl?.has(t.gruppe) && !werkzeugAuswahl.get(t.gruppe).has(t.id)) continue
        console.log(`${i + 1} ${t.id}${t.requires.length ? ` (braucht ${t.requires.join(', ')})` : ''}`)
      }
      return 0
    }
    const plan = option('--npnp')
    if (plan) {
      const sauber = await doppelpruefung(path.resolve(plan), waechter, { quelle })
      melden(sauber ? '[doppelprüfung] SAUBER: jede Phase wie erwartet' + (schalter('--npnp-only') ? '' : '; die Schlussregression folgt') : '[doppelprüfung] NICHT SAUBER; die Schlussregression startet nicht')
      if (!sauber) return 1
      if (schalter('--npnp-only')) return 0
    }
    const bildZiel = schalter('--ohne-bild') ? null : option('--bild') || '/tmp/parlwin-design'
    const r = await schlussregression(waechter, quelle, { von: option('--from'), bis: option('--to'), neu: schalter('--neu') || Boolean(plan), bildZiel, match: option('--match'), gruppen })
    if (r.freigegeben && !schalter('--behalten') && !ohneE2e()) {
      for (const b of ['chromium', 'firefox']) await abh.stack.abbauen(b)
    } else if (!ohneE2e()) {
      melden('[stack] Die Stacks bleiben für die nächste Runde stehen; abbauen mit: npm run test:stack -- ab')
    }
    return r.freigegeben || (r.teil && r.rot === 0 && r.laufFehler === 0 && r.ausstehend === 0) ? 0 : 1
  } finally {
    melden(`[lauf] Dauer ${dauerText(Date.now() - beginn)}`)
    waechter.anhalten()
    schalterZuruecklegen()
    // Ein Lauf in einer Kopie oder einem Worktree lässt seine Images nicht zurück; im
    // Haupt-Checkout bleiben sie als Cache. Die Images privater Varianten entfernt jeder Lauf.
    const bilder = new Set(kopienBilder)
    if (istKopie()) for (const bild of testBilder()) bilder.add(bild)
    bilderFehler = bilder.size ? bilderEntfernen([...bilder]) : []
    await freigeben()
    // Ein Entfernen, das fehlschlägt, lässt den Lauf fehlschlagen, auch wenn er sonst grün endet.
    if (bilderFehler.length) throw new LaufFehler(`Die Images des Laufs blieben stehen: ${bilderFehler.join('; ')}`)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  haupt().then((code) => process.exit(code)).catch((e) => {
    schalterZuruecklegen()
    console.error(`regression: ${e.message}`)
    if (e.details) console.error(JSON.stringify(e.details, null, 2))
    process.exit(2)
  })
}
