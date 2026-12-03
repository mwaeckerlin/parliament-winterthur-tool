import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { beobachteZeitstempel, lokalisiereZeitstempel } from '../zeitstempel.js'
import Vorstoesseliste from '../components/Vorstoesseliste.vue'
import { mount } from '@vue/test-utils'
import Aktionszeitleiste from '../components/Aktionszeitleiste.vue'

const quelle = name => readFileSync(`parlwin/templates/${name}.php`, 'utf8')
const bereinigen = []

beforeEach(() => {
  vi.stubEnv('TZ', 'Europe/Zurich')
  document.body.replaceChildren()
})

afterEach(() => {
  for (const ende of bereinigen.splice(0)) ende()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

async function druckLaden(vorlage) {
  const callbacks = []
  const add = window.addEventListener.bind(window)
  vi.spyOn(window, 'addEventListener').mockImplementation((...argumente) => {
    callbacks.push(argumente)
    return add(...argumente)
  })
  bereinigen.push(() => callbacks.forEach(argumente => window.removeEventListener(...argumente)))
  const template = quelle(vorlage)
  if (template.includes("'js/druck.js'")) {
    vi.resetModules()
    await import('../druck.js')
  } else {
    const script = [...template.matchAll(/<script nonce="[^\n]*">([\s\S]*?)<\/script>/g)].at(-1)
    expect(script, 'Das tatsächlich eingebundene Druckscript fehlt').toBeTruthy()
    new Function(script[1])()
  }
}

function druckDom(wert) {
  document.body.innerHTML = '<button type="button" id="druck-knopf">Als PDF speichern / drucken</button><div id="stand"></div><footer id="fuss"></footer>'
  for (const id of ['stand', 'fuss']) {
    const el = document.getElementById(id)
    el.dataset.parlwinZeitpunkt = wert
    el.textContent = wert
  }
}

describe.each(['votum_pdf', 'budget_antraege_pdf'])('%s lokalisiert vor dem Druck', vorlage => {
  it.each([
    ['Winter', '2026-11-09 16:31:00', '17:31'],
    ['Sommer', '2026-07-09 16:31:00', '18:31'],
    ['Sommerzeitbeginn', '2026-03-29 01:00:00', '03:00'],
    ['Winterzeit', '2026-10-25 01:30:00', '02:30'],
  ])('der manuelle Druck erhält %s am Datum des gespeicherten Zeitpunkts', async (_name, wert, uhrzeit) => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T12:00:00Z'))
    druckDom(wert)
    const gesehen = []
    vi.spyOn(window, 'print').mockImplementation(() => gesehen.push(document.getElementById('stand').textContent))
    await druckLaden(vorlage)
    document.getElementById('druck-knopf').click()
    expect(gesehen).toHaveLength(1)
    expect(gesehen[0]).toContain(uhrzeit)
    expect(gesehen[0]).not.toBe(wert)
    expect(document.getElementById('stand').dataset.parlwinZeitpunkt).toBe(wert)
  })

  it('der automatische Druck formatiert bei ausbleibender Schriftantwort vor dem unveränderten Zeitlimit', async () => {
    vi.useFakeTimers()
    druckDom('2026-11-09 16:31:00')
    const vorher = Object.getOwnPropertyDescriptor(document, 'fonts')
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: new Promise(() => {}) } })
    bereinigen.push(() => vorher ? Object.defineProperty(document, 'fonts', vorher) : delete document.fonts)
    const gesehen = []
    vi.spyOn(window, 'print').mockImplementation(() => gesehen.push(document.getElementById('fuss').textContent))
    await druckLaden(vorlage)
    window.dispatchEvent(new Event('load'))
    await vi.advanceTimersByTimeAsync(500)
    expect(gesehen).toHaveLength(1)
    expect(gesehen[0]).toContain('17:31')
  })

  it('Schriftantwort und Zeitlimit öffnen den automatischen Druck zusammen genau einmal', async () => {
    vi.useFakeTimers()
    druckDom('2026-07-09 16:31:00')
    const vorher = Object.getOwnPropertyDescriptor(document, 'fonts')
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve() } })
    bereinigen.push(() => vorher ? Object.defineProperty(document, 'fonts', vorher) : delete document.fonts)
    const gesehen = []
    vi.spyOn(window, 'print').mockImplementation(() => gesehen.push(document.getElementById('fuss').textContent))
    await druckLaden(vorlage)
    window.dispatchEvent(new Event('load'))
    await vi.advanceTimersByTimeAsync(500)
    expect(gesehen).toHaveLength(1)
    expect(gesehen[0]).toContain('18:31')
  })

  it('der Druck in Los Angeles verwendet die dortige Zeitzone', async () => {
    vi.stubEnv('TZ', 'America/Los_Angeles')
    druckDom('2026-11-09 16:31:00')
    const gesehen = []
    vi.spyOn(window, 'print').mockImplementation(() => gesehen.push(document.getElementById('stand').textContent))
    await druckLaden(vorlage)
    document.getElementById('druck-knopf').click()
    expect(gesehen).toHaveLength(1)
    expect(gesehen[0]).toContain('08:31')
  })
})

function verwaltung() {
  const template = quelle('admin')
  const beginn = template.indexOf('const renderBereichsFehler =')
  const ende = template.indexOf('const pollSyncStatus =', beginn)
  document.body.innerHTML = '<ul id="fehler" hidden></ul><progress id="fortschritt" max="100" value="0"></progress><span id="prozent"></span><span id="status"></span><span id="details"></span><button id="start"></button><button id="abbruch"></button>'
  const elemente = ['fehler', 'fortschritt', 'prozent', 'status', 'details', 'start', 'abbruch'].map(id => document.getElementById(id))
  const antwortZeile = template.match(/(?:syncStatus\.textContent = t\('parlwin', 'Synchronisation abgeschlossen: \{time\}', \{ time: data\.zeitpunkt \}\);|zeigeAbschlussZeit\(data\.zeitpunkt\);)/)?.[0]
  expect(antwortZeile, 'Die tatsächliche Ausgabe von data.zeitpunkt fehlt').toBeTruthy()
  const code = template.slice(beginn, ende) + '\nreturn { rendern: renderProgress, antwort: data => { ' + antwortZeile + ' } }'
  const funktionen = new Function('syncFehler', 'syncProgress', 'syncPercent', 'syncStatus', 'syncDetails', 'btnSync', 'btnSyncCancel', 'syncRequestInFlight', 'startBeantwortetUm', 'abbruchAngefordert', 't', 'computeGlobalProgress', code)(
    ...elemente, false, 0, false,
    (_app, text, werte = {}) => text.replace(/\{(\w+)\}/g, (_m, name) => werte[name] ?? ''),
    () => ({ percent: 100, processed: 1, total: 1 }),
  )
  bereinigen.push(beobachteZeitstempel())
  return { ...funktionen, status: document.getElementById('status') }
}

describe('Verwaltung lokalisiert die tatsächlichen Abschlussausgaben', () => {
  it.each([
    ['Letzte Synchronisation: {time}', '2026-11-09 16:31:00', '17:31'],
    ['Letzte Synchronisation: {time}', '2026-07-09T16:31:00Z', '18:31'],
  ])('der tatsächliche Adminentry lokalisiert %s aus %s', async (vorlage, wert, uhrzeit) => {
    document.body.innerHTML = '<p id="anfang"></p>'
    const element = document.getElementById('anfang')
    element.dataset.parlwinZeitpunkt = wert
    element.dataset.parlwinZeitpunktVorlage = vorlage
    element.textContent = vorlage.replace('{time}', wert)
    const Observer = globalThis.MutationObserver
    vi.spyOn(globalThis, 'MutationObserver').mockImplementation(function (callback) {
      const observer = new Observer(callback)
      bereinigen.push(() => observer.disconnect())
      return observer
    })
    const callbacks = []
    const add = document.addEventListener.bind(document)
    vi.spyOn(document, 'addEventListener').mockImplementation((...argumente) => {
      callbacks.push(argumente)
      return add(...argumente)
    })
    bereinigen.push(() => callbacks.forEach(argumente => document.removeEventListener(...argumente)))
    vi.resetModules()
    await import('../admin.js')
    await Promise.resolve()
    expect(element.textContent).toContain(uhrzeit)
    expect(element.textContent).not.toBe(vorlage.replace('{time}', wert))
    expect(element.dataset.parlwinZeitpunkt).toBe(wert)
  })

  it('die eigene Versionsnummer bleibt als Version erkennbar und wird nicht als Datum interpretiert', () => {
    const vorlage = quelle('admin')
    const block = vorlage.match(/<\?php if \(!empty\(\$_\['build_time'\]\)\): \?>([\s\S]*?)<\?php endif; \?>/)?.[1]
    expect(block, 'Die bestehende Versionsanzeige fehlt').toBeTruthy()
    expect(block).toContain('Parlament Winterthur Tool, Version: %s')
    expect(block).not.toContain('data-parlwin-zeitpunkt')
    document.body.innerHTML = '<p id="version">Parlament Winterthur Tool, Version: 1.10.2</p>'
    lokalisiereZeitstempel()
    expect(document.getElementById('version').textContent).toBe('Parlament Winterthur Tool, Version: 1.10.2')
  })

  it('finishedAt zeigt die lokale Winterzeit', async () => {
    const { rendern, status } = verwaltung()
    rendern({ running: false, phase: 'abgeschlossen', finishedAt: '2026-11-09T16:31:00+00:00' }, 1)
    await Promise.resolve()
    expect(status.textContent).toContain('17:31')
  })

  it('updatedAt zeigt die Sommerzeit seines historischen Datums', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-01T12:00:00Z'))
    const { rendern, status } = verwaltung()
    rendern({ running: false, phase: 'abgeschlossen', updatedAt: '2026-07-09T16:31:00Z' }, 1)
    await Promise.resolve()
    expect(status.textContent).toContain('18:31')
  })

  it('data.zeitpunkt aus der Startantwort zeigt die lokale Uhrzeit', async () => {
    const { antwort, status } = verwaltung()
    antwort({ zeitpunkt: '2026-11-09 16:31:00' })
    await Promise.resolve()
    expect(status.textContent).toContain('17:31')
  })

  it('eine spätere Fehlermeldung bleibt nach einem Abschluss erhalten', async () => {
    const { rendern, status } = verwaltung()
    rendern({ running: false, phase: 'abgeschlossen', finishedAt: '2026-11-09T16:31:00Z' }, 1)
    await Promise.resolve()
    rendern({ running: false, phase: 'fehler', error: 'Tatsächlicher Quellenfehler' }, 2)
    await Promise.resolve()
    expect(status.textContent).toBe('Fehler: Tatsächlicher Quellenfehler')
  })

  it('der DOM-Helfer bewahrt Zeitstempel und setzt fremden Text als Text', () => {
    document.body.innerHTML = '<p id="zeit"></p>'
    const element = document.getElementById('zeit')
    element.dataset.parlwinZeitpunkt = '<img src=x onerror=alert(1)>'
    element.dataset.parlwinZeitpunktVorlage = 'Stand: {time}'
    lokalisiereZeitstempel()
    expect(element.textContent).toBe('Stand: <img src=x onerror=alert(1)>')
    expect(element.children).toHaveLength(0)
    expect(element.dataset.parlwinZeitpunkt).toBe('<img src=x onerror=alert(1)>')
  })
})

describe('Vorstossdatum am lokalen Kalendertag', () => {
  it.each([
    ['Europe/Zurich', '2026-11-09 23:30:00', '10.11.26'],
    ['Europe/Zurich', '2026-07-09 22:30:00', '10.07.26'],
    ['America/Los_Angeles', '2026-11-09 01:30:00', '08.11.26'],
    ['America/Los_Angeles', '2026-11-09', '09.11.26'],
  ])('%s zeigt %s als %s', (zone, wert, datum) => {
    vi.stubEnv('TZ', zone)
    expect(Vorstoesseliste.methods.formatieredatumKurz(wert)).toBe(datum)
  })
})

describe('Gespeicherte Traktandumsnotizen im bisherigen Datumsformat', () => {
  it.each([
    ['Winter', '09.11.2026 16:31', '9.11.2026', '17:31'],
    ['Sommer', '09.07.2026 16:31', '9.7.2026', '18:31'],
    ['Tageswechsel', '09.11.2026 23:30', '10.11.2026', '00:30'],
    ['Tag über zwölf', '24.05.2026 10:00', '24.5.2026', '12:00'],
  ])('die tatsächliche Aktionszeitleiste lokalisiert %s ohne Änderung der gespeicherten Notiz', (_name, wert, datum, zeit) => {
    const notiz = { text: 'Bestehende Notiz', datum: wert, uid: 'autor', displayName: 'Autor' }
    const ansicht = mount(Aktionszeitleiste, { props: { aktionen: [], traktandumKontext: { notizen: [notiz], sitzungId: 7 } } })
    bereinigen.push(() => ansicht.unmount())
    expect(ansicht.get('.pw-timeline-datum-tag').text()).toBe(datum)
    expect(ansicht.get('.pw-timeline-datum-uhrzeit').text()).toBe(zeit)
    expect(notiz.datum).toBe(wert)
  })
})
