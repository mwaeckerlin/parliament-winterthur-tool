import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { shallowMount, flushPromises } from '@vue/test-utils'
import axios from '@nextcloud/axios'
import Sitzungsliste from '../components/Sitzungsliste.vue'
import Geschaeftsliste from '../components/Geschaeftsliste.vue'
import { BESTAND_SCHLUESSEL, erzeugeBestand } from '../geschaefte-bestand.js'
import { BESCHLUSS_OFFEN, BESCHLUSS_NEU } from '../geschaeft-filter.js'

vi.mock('@nextcloud/auth', () => ({ getCurrentUser: () => ({ uid: 'bea', displayName: 'Bea Keller' }) }))

/**
 * Filter «Zuständigkeit» und Suche der Ansicht «Sitzungen»: Beide wirken über
 * alle Sitzungen, auch zugeklappte, über die Traktanden aller Sitzungen, die
 * der Server in knapper Form liefert, und über die geteilte Liste der Geschäfte.
 */
const MITGLIEDER = [
  { id: 1, vorname: 'Anna', name: 'Muster', aktiv: true, nextcloudUid: 'anna', externId: 'e1', partei: 'Grüne' },
  { id: 2, vorname: 'Bea', name: 'Keller', aktiv: true, nextcloudUid: 'bea' },
  { id: 3, vorname: 'Carl', name: 'Zuber', aktiv: true, nextcloudUid: 'carl' },
]
const GESCHAEFTE = [
  {
    id: 71, nummer: '2026.71', titel: 'Velowege', typ: 'Motion', prioritaet: 'hoch', hauptZustaendigePerson: 'Bea Keller', zustaendigkeiten: [{ personName: 'Bea Keller' }],
    einreicher: [{ name: 'Muster Anna', externId: 'e1' }], fraktionsstatus: 'entschieden', letzterBeschluss: { aktionCode: 'unterstuetzen', titel: 'Zustimmen' }, stadtratsantrag: false,
  },
  {
    id: 72, nummer: '2026.72', titel: 'Schulhaus', typ: 'Kreditantrag', prioritaet: '', hauptZustaendigePerson: 'Anna Muster', zustaendigkeiten: [{ personName: 'Anna Muster' }],
    einreicher: [], fraktionsstatus: 'neu_zu_entscheiden', letzterBeschluss: { aktionCode: 'ablehnen', titel: 'Ablehnen' }, stadtratsantrag: true,
  },
  {
    id: 73, nummer: '2026.73', titel: 'Budget', typ: 'Budget', prioritaet: 'tief', hauptZustaendigePerson: '', zustaendigkeiten: [],
    einreicher: [], fraktionsstatus: 'offen', letzterBeschluss: null, stadtratsantrag: true,
  },
  // Carl ist zuständig, aber für kein Geschäft, das auf einer künftigen Sitzung steht.
  {
    id: 74, nummer: '2026.74', titel: 'Parkplätze', typ: 'Postulat', prioritaet: '', hauptZustaendigePerson: 'Carl Zuber', zustaendigkeiten: [{ personName: 'Carl Zuber' }],
    einreicher: [], fraktionsstatus: 'offen', letzterBeschluss: null, stadtratsantrag: false,
  },
]
const SITZUNGEN = [
  { id: 5, datum: '2099-01-10', titel: 'Ratssitzung Januar', ort: 'Rathaus', typId: 0 },
  { id: 6, datum: '2099-02-10', titel: 'Ratssitzung Februar', ort: 'Rathaus', typId: 0 },
  { id: 7, datum: '2099-03-10', titel: 'Ratssitzung März', ort: 'Stadthaus', typId: 0 },
  { id: 8, datum: '2020-03-10', titel: 'Ratssitzung 2020', ort: 'Rathaus', typId: 0 },
]
const INDEX = [
  { id: 51, sitzungId: 5, geschaeftId: 71, nummer: 1, titel: 'Velowege', beschreibung: '', dokumentTitel: '' },
  { id: 52, sitzungId: 5, geschaeftId: 72, nummer: 2, titel: 'Schulhaus', beschreibung: '', dokumentTitel: '' },
  { id: 53, sitzungId: 5, geschaeftId: 0, nummer: 3, titel: 'Protokoll', beschreibung: '', dokumentTitel: '' },
  { id: 61, sitzungId: 6, geschaeftId: 72, nummer: 1, titel: 'Schulhaus', beschreibung: '', dokumentTitel: '' },
  { id: 71, sitzungId: 7, geschaeftId: 73, nummer: 1, titel: 'Budget', beschreibung: '', dokumentTitel: '' },
  { id: 81, sitzungId: 8, geschaeftId: 74, nummer: 1, titel: 'Parkplätze', beschreibung: '', dokumentTitel: '' },
]
const traktandenVon = (sid) => INDEX.filter((t) => t.sitzungId === sid)
  .map((t) => ({ ...t, notizen: '[]', geschaeft: GESCHAEFTE.find((g) => g.id === t.geschaeftId) || null }))

let serverTreffer
let modusAktiv = false
function antworten(url, konfig) {
  const u = String(url)
  if (u.endsWith('/sitzungen/suche')) {
    return Promise.resolve({ data: serverTreffer(konfig?.params?.begriff, konfig?.params?.sitzungen) })
  }
  if (u.endsWith('/settings/fraktionssitzung')) { return Promise.resolve({ data: { modusAktiv } }) }
  if (u.endsWith('/sitzungen/traktanden')) { return Promise.resolve({ data: INDEX.map((t) => ({ ...t })) }) }
  const traktandenDerSitzung = u.match(/\/sitzungen\/(\d+)\/traktanden$/)
  if (traktandenDerSitzung) { return Promise.resolve({ data: traktandenVon(Number(traktandenDerSitzung[1])) }) }
  if (u.endsWith('/sitzungen')) { return Promise.resolve({ data: SITZUNGEN.map((s) => ({ ...s })) }) }
  if (u.endsWith('/geschaefte')) { return Promise.resolve({ data: konfig?.params?.offset ? [] : GESCHAEFTE.map((g) => ({ ...g })) }) }
  return Promise.resolve({ data: [] })
}

async function sitzungsliste() {
  const w = shallowMount(Sitzungsliste, {
    props: { mitglieder: MITGLIEDER, fraktionen: [], kommissionen: [] },
    global: { provide: { [BESTAND_SCHLUESSEL]: erzeugeBestand() } },
  })
  await flushPromises()
  return w
}

const sichtbar = (w) => w.vm.gefilterteSitzungen.map((s) => s.id)

describe('Sitzungen: der Satz der Filter', () => {
  it('bietet genau Typ, Zuständigkeit, Beschluss, Priorität, Einreicher mit «Nur Ersteinreicher», Partei und «Nur zukünftige Sitzungen» an', () => {
    const quelle = readFileSync(resolve(process.cwd(), 'parlwin/src/js/components/Sitzungsliste.vue'), 'utf8')
    const panel = quelle.slice(quelle.indexOf('<FilterPanel'), quelle.indexOf('</FilterPanel>'))
    const felder = [...panel.matchAll(/input-label="([^"]+)"/g)].map((t) => t[1])
    expect(felder).toEqual(['Typ', 'Zuständigkeit', 'Beschluss', 'Priorität', 'Einreicher', 'Partei'])
    expect(panel).toContain('Nur Ersteinreicher')
    expect(panel).toContain('Nur zukünftige Sitzungen')
    for (const nichtErwuenscht of ['Status', 'Sitzungstyp', 'Zeitraum']) {
      expect(panel, `Filter «${nichtErwuenscht}» gibt es auf der Seite Sitzungen nicht`).not.toContain(`input-label="${nichtErwuenscht}"`)
    }
  })
})

describe('Sitzungen: gewählte Filterwerte, die nicht mehr angeboten werden', () => {
  beforeEach(() => {
    axios.get.mockReset().mockImplementation(antworten)
    serverTreffer = () => ({ sitzungIds: [], traktandumIds: [], geschaeftIds: [] })
    modusAktiv = false
  })

  it('fallen weg, wenn der Schalter «Nur zukünftige Sitzungen» sie aus dem Angebot nimmt; angebotene bleiben', async () => {
    const w = await sitzungsliste()
    w.vm.nurKuenftige = false
    await flushPromises()
    w.vm.filterTyp = ['Postulat', 'Motion']
    await flushPromises()
    expect(w.vm.filterTyp, 'mit vergangenen Sitzungen werden beide angeboten').toEqual(['Postulat', 'Motion'])
    w.vm.nurKuenftige = true
    await flushPromises()
    expect(w.vm.filterTyp, '«Postulat» steht nur auf einer vergangenen Sitzung').toEqual(['Motion'])
    expect(sichtbar(w), 'die verbleibende Wahl zeigt ihre Sitzung').toEqual([5])
  })

  it('bleiben unberührt, solange die Traktanden noch laden', async () => {
    axios.get.mockImplementation((url, konfig) => (String(url).endsWith('/sitzungen/traktanden') ? new Promise(() => {}) : antworten(url, konfig)))
    const w = await sitzungsliste()
    w.vm.filterTyp = ['Postulat']
    await flushPromises()
    expect(w.vm.filterTyp).toEqual(['Postulat'])
  })
})

describe('Sitzungen: Filter «Zuständigkeit»', () => {
  beforeEach(() => {
    serverTreffer = () => ({ sitzungIds: [], traktandumIds: [], geschaeftIds: [] })
    axios.get.mockReset().mockImplementation(antworten)
  })

  it('bietet die Hauptzuständigen der Traktanden an, den angemeldeten Benutzer zuoberst', async () => {
    const w = await sitzungsliste()
    expect(w.vm.zustaendigeOptionen.map((o) => o.label)).toEqual(['Bea Keller', 'Nicht zugewiesen', 'Anna Muster'])
  })

  it('bietet keine Person an, deren Geschäfte auf keiner Sitzung stehen', async () => {
    const w = await sitzungsliste()
    const werte = w.vm.zustaendigeOptionen.map((o) => o.value)
    expect(werte).toContain('Anna Muster')
    expect(werte).not.toContain('Carl Zuber')
  })

  it('zeigt mit «Bea Keller» genau die Sitzungen mit ihren Traktanden, und darin nur diese', async () => {
    const w = await sitzungsliste()
    w.vm.filterZustaendige = ['Bea Keller']
    await flushPromises()
    expect(sichtbar(w)).toEqual([5])
    w.vm.offeneSitzungen.push(5)
    await w.vm.ladeTraktandenFuerSitzung(5)
    await flushPromises()
    expect(w.vm.gefilterteTraktanden(5).map((t) => t.id)).toEqual([51])
    expect(w.findAll('#pw-sitzung-5 tr[aria-label^="Traktandum"]').map((z) => z.attributes('aria-label'))).toEqual(['Traktandum 1 öffnen'])
  })

  it('zeigt mit «Nicht zugewiesen» die Sitzung mit einem Geschäft ohne Hauptzuständigen', async () => {
    const w = await sitzungsliste()
    w.vm.filterZustaendige = ['']
    await flushPromises()
    expect(sichtbar(w)).toEqual([7])
  })

  it('zeigt ohne Filter alle Sitzungen und «Filter zurücksetzen» hebt ihn auf', async () => {
    const w = await sitzungsliste()
    expect(sichtbar(w)).toEqual([5, 6, 7])
    w.vm.filterZustaendige = ['Anna Muster']
    await flushPromises()
    expect(sichtbar(w)).toEqual([5, 6])
    w.vm.filterZuruecksetzen()
    await flushPromises()
    expect(sichtbar(w)).toEqual([5, 6, 7])
  })
})

describe('Sitzungen: Suche über alles, was die Ansicht zeigt', () => {
  beforeEach(() => {
    serverTreffer = () => ({ sitzungIds: [], traktandumIds: [], geschaeftIds: [] })
    axios.get.mockReset().mockImplementation(antworten)
  })

  it('findet eine Sitzung über den Namen der zuständigen Person eines Traktandums', async () => {
    const w = await sitzungsliste()
    w.vm.suche = 'Keller'
    await flushPromises()
    expect(sichtbar(w)).toEqual([5])
  })

  it('findet eine Sitzung über den Namen eines Einreichers und über ihren Ort', async () => {
    const w = await sitzungsliste()
    w.vm.suche = 'Muster Anna'
    await flushPromises()
    expect(sichtbar(w)).toEqual([5])
    w.vm.suche = 'Stadthaus'
    await flushPromises()
    expect(sichtbar(w)).toEqual([7])
  })

  it('findet eine Sitzung über ein Wort, das nur im Dokument eines Geschäfts steht', async () => {
    serverTreffer = (begriff) => ({ sitzungIds: [], traktandumIds: [], geschaeftIds: begriff === 'Fahrradständer' ? [72] : [] })
    const w = await sitzungsliste()
    w.vm.suche = 'Fahrradständer'
    await flushPromises()
    expect(sichtbar(w)).toEqual([5, 6])
    const anfrage = axios.get.mock.calls.find(([url]) => String(url).endsWith('/sitzungen/suche'))
    expect(anfrage[1].params.begriff).toBe('Fahrradständer')
  })

  it('fragt den Server erst ab drei Zeichen und verwirft eine überholte Antwort', async () => {
    const offen = []
    axios.get.mockImplementation((url, konfig) => (String(url).endsWith('/sitzungen/suche')
      ? new Promise((weiter) => offen.push({ begriff: konfig.params.begriff, weiter }))
      : antworten(url, konfig)))
    const w = await sitzungsliste()
    w.vm.suche = 'Fa'
    await flushPromises()
    expect(offen).toHaveLength(0)
    w.vm.suche = 'Fahr'
    await flushPromises()
    w.vm.suche = 'Fahrrad'
    await flushPromises()
    offen[1].weiter({ data: { sitzungIds: [], traktandumIds: [], geschaeftIds: [72] } })
    await flushPromises()
    offen[0].weiter({ data: { sitzungIds: [7], traktandumIds: [], geschaeftIds: [] } })
    await flushPromises()
    expect(sichtbar(w), 'die ältere Antwort ersetzt die jüngere').toEqual([5, 6])
  })

  it('sendet die Serversuche mit Zeitgrenze und ohne Wiederholung, damit eine überholte Suche nicht im Hintergrund weiterläuft', async () => {
    const w = await sitzungsliste()
    w.vm.suche = 'Fahrrad'
    await flushPromises()
    const anfrage = axios.get.mock.calls.filter(([url]) => String(url).endsWith('/sitzungen/suche')).at(-1)
    expect(anfrage[1]._pwKeinRetry).toBe(true)
    expect(anfrage[1].timeout).toBeGreaterThan(0)
  })

  it('behält die bisherigen Servertreffer, bis die Antwort zum neuen Begriff da ist', async () => {
    const offen = []
    axios.get.mockImplementation((url, konfig) => (String(url).endsWith('/sitzungen/suche')
      ? new Promise((weiter) => offen.push({ weiter }))
      : antworten(url, konfig)))
    const w = await sitzungsliste()
    w.vm.suche = 'Fahrrad'
    await flushPromises()
    offen[0].weiter({ data: { sitzungIds: [], traktandumIds: [], geschaeftIds: [72] } })
    await flushPromises()
    expect(sichtbar(w)).toEqual([5, 6])
    w.vm.suche = 'Fahrradweg'
    await flushPromises()
    expect(sichtbar(w), 'die Liste schrumpft nicht, solange die neue Antwort aussteht').toEqual([5, 6])
    w.vm.suche = 'Fa'
    await flushPromises()
    expect(w.vm.serverTreffer.geschaeftIds, 'unter drei Zeichen fallen die Treffer weg').toEqual([])
  })

  it('meldet, wenn die Serversuche oder das Laden der Traktanden fehlschlägt, und bietet «Erneut versuchen» an', async () => {
    axios.get.mockImplementation((url, konfig) => (String(url).endsWith('/sitzungen/suche') || String(url).endsWith('/sitzungen/traktanden')
      ? Promise.reject(new Error('Netz weg'))
      : antworten(url, konfig)))
    const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const w = await sitzungsliste()
      expect(w.find('[data-traktanden-index-fehler]').exists()).toBe(true)
      w.vm.suche = 'Fahrrad'
      await flushPromises()
      expect(w.find('[data-server-suche-fehler]').exists()).toBe(true)
      axios.get.mockReset().mockImplementation(antworten)
      await w.find('[data-traktanden-index-fehler] button').trigger('click')
      await w.find('[data-server-suche-fehler] button').trigger('click')
      await flushPromises()
      expect(w.find('[data-traktanden-index-fehler]').exists()).toBe(false)
      expect(w.find('[data-server-suche-fehler]').exists()).toBe(false)
    } finally {
      protokoll.mockRestore()
    }
  })

  it('klappt höchstens so viele Sitzungen mit Treffern auf, wie der Betreiber erlaubt, und nennt die übrigen', async () => {
    const w = await sitzungsliste()
    w.vm.suche = 'Schulhaus'
    await flushPromises()
    expect(w.vm.offeneSitzungen.slice().sort(), 'ohne Einstellung gilt die hohe Standardgrenze: beide Sitzungen mit Treffern sind offen').toEqual([5, 6])
    expect(w.find('[data-automatisch-nicht-offen]').exists()).toBe(false)
    w.unmount()
    window.PARLWIN_CONFIG = { sitzungenAutomatischOffenMax: 1 }
    try {
      const begrenzt = await sitzungsliste()
      begrenzt.vm.suche = 'Schulhaus'
      await flushPromises()
      expect(begrenzt.vm.offeneSitzungen, 'nur die erste Sitzung klappt von selbst auf').toEqual([5])
      expect(begrenzt.find('[data-automatisch-nicht-offen]').text()).toContain('1 weitere Sitzungen')
      begrenzt.unmount()
    } finally { delete window.PARLWIN_CONFIG }
  })

  it('zeigt ohne Treffer keine Sitzung', async () => {
    const w = await sitzungsliste()
    w.vm.suche = 'zzz-nichts'
    await flushPromises()
    expect(sichtbar(w)).toEqual([])
    expect(w.find('.pw-leer').text()).toContain('Keine Sitzungen gefunden')
  })
})

describe('Geschäfte: dieselbe Zuständigkeit und Suche', () => {
  beforeEach(() => {
    axios.get.mockReset().mockImplementation(antworten)
  })

  async function geschaeftsliste() {
    const w = shallowMount(Geschaeftsliste, {
      props: { mitglieder: MITGLIEDER },
      global: { provide: { [BESTAND_SCHLUESSEL]: erzeugeBestand() } },
    })
    await flushPromises()
    return w
  }

  it('bietet den angemeldeten Benutzer zuoberst an', async () => {
    const w = await geschaeftsliste()
    expect(w.vm.zustaendigeOptionen.map((o) => o.label)).toEqual(['Bea Keller', 'Nicht zugewiesen', 'Anna Muster', 'Carl Zuber'])
  })

  it('findet ein Geschäft über den Namen eines Einreichers und einer zuständigen Person', async () => {
    const w = await geschaeftsliste()
    w.vm.suche = 'Muster Anna'
    await flushPromises()
    expect(w.vm.gefilterteGeschaefte.map((g) => g.id)).toEqual([71])
    w.vm.suche = 'Zuber'
    await flushPromises()
    expect(w.vm.gefilterteGeschaefte.map((g) => g.id)).toEqual([74])
  })

  it('beginnt den Filter «Beschluss» mit dem Entscheidungsbedarf und wählt «Offen» aus', async () => {
    const w = await geschaeftsliste()
    expect(w.vm.alleBeschluesse.map((o) => o.label)).toEqual(['Offen (noch kein Beschluss)', 'Neu zu entscheiden', 'Ablehnen', 'Zustimmen'])
    w.vm.filterBeschluss = [BESCHLUSS_OFFEN]
    await flushPromises()
    expect(w.vm.gefilterteGeschaefte.map((g) => g.id).sort()).toEqual([73, 74])
  })

  it('wählt im Sitzungsmodus beim Öffnen beide Werte des Entscheidungsbedarfs vor', async () => {
    modusAktiv = true
    try {
      const w = await geschaeftsliste()
      expect(w.vm.filterBeschluss).toEqual([BESCHLUSS_OFFEN, BESCHLUSS_NEU])
      expect(w.vm.gefilterteGeschaefte.map((g) => g.id).sort()).toEqual([72, 73, 74])
    } finally {
      modusAktiv = false
    }
  })

  it('bietet in «Partei» den Stadtrat für seine Vorlagen an', async () => {
    const w = await geschaeftsliste()
    expect(w.vm.parteiOptionen).toEqual(['Grüne', 'Stadtrat'])
    w.vm.filterPartei = ['Stadtrat']
    await flushPromises()
    expect(w.vm.gefilterteGeschaefte.map((g) => g.id).sort()).toEqual([72, 73])
  })
})

describe('Sitzungen: die Filter der Geschäfte', () => {
  beforeEach(() => {
    serverTreffer = () => ({ sitzungIds: [], traktandumIds: [], geschaeftIds: [] })
    axios.get.mockReset().mockImplementation(antworten)
  })

  async function gefiltert(w, feld, werte) {
    w.vm[feld] = werte
    await flushPromises()
    return sichtbar(w)
  }

  it('bieten nur Werte der Traktanden der gezeigten Sitzungen an', async () => {
    const w = await sitzungsliste()
    expect(w.vm.typOptionen).toEqual(['Budget', 'Kreditantrag', 'Motion'])
    expect(w.vm.beschlussOptionen.map((o) => o.label)).toEqual(['Offen (noch kein Beschluss)', 'Neu zu entscheiden', 'Ablehnen', 'Zustimmen'])
    expect(w.vm.prioritaetOptionen.map((o) => o.label)).toEqual(['Undefiniert', 'Hoch', 'Tief'])
    expect(w.vm.einreicherOptionen).toEqual(['Muster Anna'])
    expect(w.vm.parteiOptionen).toEqual(['Grüne', 'Stadtrat'])
  })

  it('zeigen nur die Sitzungen mit einem passenden Traktandum', async () => {
    const w = await sitzungsliste()
    expect(await gefiltert(w, 'filterTyp', ['Motion'])).toEqual([5])
    expect(await gefiltert(w, 'filterTyp', [])).toEqual([5, 6, 7])
    expect(await gefiltert(w, 'filterBeschluss', [BESCHLUSS_NEU])).toEqual([5, 6])
    expect(await gefiltert(w, 'filterBeschluss', [BESCHLUSS_OFFEN])).toEqual([7])
    expect(await gefiltert(w, 'filterBeschluss', [])).toEqual([5, 6, 7])
    expect(await gefiltert(w, 'filterPrioritaet', ['hoch'])).toEqual([5])
    expect(await gefiltert(w, 'filterPrioritaet', [])).toEqual([5, 6, 7])
    expect(await gefiltert(w, 'filterEinreicher', ['Muster Anna'])).toEqual([5])
    expect(await gefiltert(w, 'filterEinreicher', [])).toEqual([5, 6, 7])
    expect(await gefiltert(w, 'filterPartei', ['Stadtrat'])).toEqual([5, 6, 7])
    expect(await gefiltert(w, 'filterPartei', ['Grüne'])).toEqual([5])
  })

  it('sucht nur in den gezeigten Sitzungen, auch auf dem Server', async () => {
    serverTreffer = (begriff, sitzungen) => ({
      sitzungIds: begriff === 'Altwort' && String(sitzungen).split(',').includes('8') ? [8] : [],
      traktandumIds: [],
      geschaeftIds: [],
    })
    const w = await sitzungsliste()
    w.vm.suche = 'Altwort'
    await flushPromises()
    expect(sichtbar(w), 'ein Wort einer vergangenen Sitzung findet sie trotz «Nur zukünftige Sitzungen»').toEqual([])
    const anfrage = axios.get.mock.calls.filter(([url]) => String(url).endsWith('/sitzungen/suche')).at(-1)
    expect(anfrage[1].params.sitzungen).toBe('5,6,7')
    w.vm.nurKuenftige = false
    await flushPromises()
    expect(sichtbar(w)).toEqual([8])
  })
})
