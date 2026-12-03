import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import Geschaeftsliste from '../components/Geschaeftsliste.vue'
import axios from '@nextcloud/axios'
import { BUENDEL_MS } from '../nachladen'

describe('Dokumentsuche der Geschäftsliste: Reihenfolge der Antworten (F121, F150)', () => {
  let w
  let offen
  beforeEach(async () => {
    offen = []
    axios.get.mockReset().mockImplementation((url, config) => String(url).endsWith('/dokumentsuche')
      ? new Promise((resolve, reject) => offen.push({ config, resolve, reject }))
      : Promise.resolve({ data: [
        { id: 1, titel: 'Titel Eins', status: 'Pendent' },
        { id: 2, titel: 'Titel Zwei', status: 'Pendent' },
      ] }))
    w = shallowMount(Geschaeftsliste)
    await flushPromises()
  })
  afterEach(() => { w.unmount() })
  const suchen = async begriff => {
    w.vm.suche = begriff
    await w.vm.$nextTick()
  }

  it('erhält die Treffer des jüngsten Suchbegriffs trotz verspäteter älterer Antwort (F121)', async () => {
    await suchen('Unterlagenalpha')
    await suchen('Unterlagenbeta')
    expect(offen.map(a => a.config.params.begriff)).toEqual(['Unterlagenalpha', 'Unterlagenbeta'])
    offen[1].resolve({ data: [2] })
    await flushPromises()
    offen[0].resolve({ data: [1] })
    await flushPromises()
    expect(w.vm.dokumentTreffer).toEqual([2])
    expect(w.vm.gefilterteGeschaefte.map(g => g.id)).toEqual([2])
  })

  it('verwendet beim neuen Suchbegriff während der Anfrage keine PDF-Treffer des alten Begriffs (F121)', async () => {
    await suchen('Unterlagenalpha')
    offen[0].resolve({ data: [1] })
    await flushPromises()
    await suchen('Unterlagenbeta')
    expect(w.vm.dokumentTreffer).toEqual([])
    expect(w.vm.gefilterteGeschaefte).toEqual([])
    offen[1].resolve({ data: [2] })
    await flushPromises()
    expect(w.vm.gefilterteGeschaefte.map(g => g.id)).toEqual([2])
  })

  for (const begriff of ['', 'ab']) {
    it(`erhält nach ${begriff === '' ? 'Leeren der Suche' : 'einem Suchbegriff unter drei Zeichen'} die geleerten PDF-Treffer trotz alter Antwort (F121)`, async () => {
      await suchen('Unterlagenalpha')
      await suchen(begriff)
      offen[0].resolve({ data: [1] })
      await flushPromises()
      expect(offen).toHaveLength(1)
      expect(w.vm.dokumentTreffer).toEqual([])
    })
  }

  it('erhält aktuelle PDF-Treffer trotz später eintreffendem älterem Suchfehler (F121)', async () => {
    await suchen('Unterlagenalpha')
    await suchen('Unterlagenbeta')
    offen[1].resolve({ data: [2] })
    await flushPromises()
    offen[0].reject(new Error('Ältere Suchanfrage abgelehnt'))
    await flushPromises()
    expect(w.vm.dokumentTreffer).toEqual([2])
  })

  it('sucht nach einem aktuellen PDF-Suchfehler weiterhin in Nummer und Titel (F121)', async () => {
    await suchen('Eins')
    offen[0].reject(new Error('Aktuelle Suchanfrage abgelehnt'))
    await flushPromises()
    expect(w.vm.dokumentTreffer).toEqual([])
    expect(w.vm.gefilterteGeschaefte.map(g => g.id)).toEqual([1])
  })
})

// Die Fälle zeichnen 500 Zeilen und Karten; gemessen brauchen sie 1,9 bis 4,4 Sekunden, bei Last darüber.
describe('Geschaeftsliste: Darstellung und stabile Auswahlwerte bei 500 Geschäften', { timeout: 20_000 }, () => {
  let breiteMelden
  let beobachter
  let wrapper
  let fenster
  let fensterMelden

  beforeEach(() => {
    axios.get.mockReset().mockResolvedValue({ data: [] })
    fenster = {
      matches: false,
      addEventListener: vi.fn((_name, callback) => { fensterMelden = callback }),
      removeEventListener: vi.fn(),
    }
    vi.stubGlobal('matchMedia', vi.fn((abfrage) => abfrage === 'print' ? { matches: false, addEventListener() {}, removeEventListener() {} } : fenster))
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback) { breiteMelden = callback; beobachter = this }
      observe = vi.fn()
      disconnect = vi.fn()
    })
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    vi.unstubAllGlobals()
  })

  const laden = async () => {
    wrapper = shallowMount(Geschaeftsliste, { attachTo: document.body })
    axios.get.mockResolvedValue({ data: Array.from({ length: 500 }, (_, i) => ({
      id: i + 1, nummer: `2026.${i + 1}`, titel: `Geschäft ${i + 1}`, datum: '2026-01-01', status: 'Pendent',
      prioritaet: 'mittel', erlaubteBeschluesse: [{ code: 'ja', label: 'Zustimmen' }],
      letzterBeschluss: { aktionCode: 'ja', titel: 'Zustimmen' },
      zustaendigkeiten: [{ personKey: 'anna', personName: 'Anna Müller' }],
      amtlicheDokumente: [{ id: i + 1, titel: 'Weisung' }],
    })) })
    await wrapper.vm.ladeGeschaefte()
    await wrapper.vm.$nextTick()
    wrapper.find('.pw-geschaefte').element.style.fontSize = '16px'
  }

  const breite = async (em) => {
    expect(breiteMelden, 'Die Ansicht beobachtet ihre Breite nicht').toBeTypeOf('function')
    breiteMelden([{ target: wrapper.find('.pw-geschaefte').element, contentRect: { width: em * 16 } }])
    await wrapper.vm.$nextTick()
  }

  it('erstellt für die aktuelle Breite genau eine Darstellung und erhält die Druckansicht', async () => {
    await laden()
    await breite(80)
    expect(wrapper.findAll('tbody > tr.pw-table-row-clickable')).toHaveLength(500)
    expect(wrapper.findAll('.pw-geschaeft-card')).toHaveLength(0)
    expect(wrapper.findAll('thead th').map((th) => th.text())).toEqual(['Nr.', 'Titel', 'Prio', 'Status', 'Zuständig', 'Beschluss'])
    await breite(60)
    expect(wrapper.findAll('tbody > tr.pw-table-row-clickable')).toHaveLength(0)
    expect(wrapper.findAll('.pw-geschaeft-card')).toHaveLength(500)
    expect(wrapper.find('.pw-geschaeft-card').text()).toContain('Geschäft 1')
    window.dispatchEvent(new Event('beforeprint'))
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('tbody > tr.pw-table-row-clickable')).toHaveLength(500)
    expect(wrapper.findAll('.pw-geschaeft-card')).toHaveLength(500)
    window.dispatchEvent(new Event('afterprint'))
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('tbody > tr.pw-table-row-clickable')).toHaveLength(0)
    expect(wrapper.findAll('.pw-geschaeft-card')).toHaveLength(500)
    wrapper.unmount()
    wrapper = null
    expect(beobachter.disconnect).toHaveBeenCalledOnce()
  })

  it('behält die Auswahlwerte unveränderter Geschäfte beim Öffnen und Ändern eines Geschäfts', async () => {
    await laden()
    const a = wrapper.vm.geschaefte[0]
    const b = wrapper.vm.geschaefte[1]
    const vorher = [wrapper.vm.zustaendigOptionenFuer(b), wrapper.vm.beschlussOptionenFuer(b), wrapper.vm.beschlussOptionFuer(b)]
    wrapper.vm.oeffneDetail(a.id)
    wrapper.vm.dokumenteUmschalten(a.id)
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.zustaendigOptionenFuer(b)).toBe(vorher[0])
    expect(wrapper.vm.beschlussOptionenFuer(b)).toBe(vorher[1])
    expect(wrapper.vm.beschlussOptionFuer(b)).toBe(vorher[2])
    a.letzterBeschluss = { aktionCode: '', text: 'Freier Beschluss' }
    expect(wrapper.vm.beschlussOptionFuer(a)).toEqual({ label: 'Freier Beschluss', value: '', freitext: true })
    expect(wrapper.vm.beschlussOptionFuer(b)).toBe(vorher[2])
    b.erlaubteBeschluesse.push({ code: 'nein', label: 'Ablehnen' })
    expect(wrapper.vm.beschlussOptionenFuer(b)).toEqual([{ label: 'Zustimmen', value: 'ja' }, { label: 'Ablehnen', value: 'nein' }])
    b.zustaendigkeiten[0].personName = 'Anna Neu'
    expect(wrapper.vm.zustaendigOptionenFuer(b)[0].label).toBe('Anna Neu')
  })

  it('erhält die Karten bei schmalem Fenster trotz breitem Container und entfernt den Fensterbeobachter', async () => {
    await laden()
    await breite(80)
    expect(wrapper.findAll('tbody > tr.pw-table-row-clickable')).toHaveLength(500)
    expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 60rem)')
    fenster.matches = true
    expect(fensterMelden).toBeTypeOf('function')
    fensterMelden({ matches: true })
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('.pw-geschaeft-card')).toHaveLength(500)
    expect(wrapper.findAll('tbody > tr.pw-table-row-clickable')).toHaveLength(0)
    fenster.matches = false
    fensterMelden({ matches: false })
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('tbody > tr.pw-table-row-clickable')).toHaveLength(500)
    expect(wrapper.findAll('.pw-geschaeft-card')).toHaveLength(0)
    wrapper.unmount()
    wrapper = null
    expect(fenster.removeEventListener).toHaveBeenCalledWith('change', fensterMelden)
  })
})

// Die Geschäftsliste filtert nach Status, Typ, Zuständigkeit, Beschluss und
// Suche; erledigte sind standardmässig ausgeblendet; sortiert wird natürlich
// (2026.9 vor 2026.10). «Eigenes Geschäft erstellen» öffnet direkt das Detail.
describe('Geschaeftsliste — Filter, Sortierung, Eigenes Geschäft', () => {
  beforeEach(() => {
    axios.post.mockReset()
    axios.get.mockReset().mockResolvedValue({ data: [] })
  })

  const daten = [
    { id: 1, nummer: '2026.9', titel: 'Velowege', typ: 'Motion', status: 'Pendent', datum: '2026-01-01', hauptZustaendigePerson: 'Anna Müller', letzterBeschluss: { aktionCode: 'unterstuetzen' } },
    { id: 2, nummer: '2026.10', titel: 'Schulhaus', typ: 'Kreditantrag', status: 'Pendent', datum: '2026-01-02', hauptZustaendigePerson: 'Bob Meier' },
    { id: 3, nummer: '2025.5', titel: 'Altlast', typ: 'Motion', status: 'Erledigt', datum: '2025-01-01' },
  ]

  const mountMit = async (liste) => {
    const wrapper = shallowMount(Geschaeftsliste, { props: { mitglieder: [] } })
    axios.get.mockResolvedValue({ data: liste })
    await wrapper.vm.ladeGeschaefte()
    await wrapper.vm.$nextTick()
    return wrapper
  }

  it('blendet erledigte Geschäfte standardmässig aus (auch «abgeschlossen»/«aufgehoben»)', async () => {
    const wrapper = await mountMit([...daten, { id: 4, nummer: '2024.1', titel: 'Alt', status: 'Durch Rechtsmittelinstanz aufgehoben', datum: '2024-01-01' }])
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.id).sort()).toEqual([1, 2])
    axios.get.mockClear()
    wrapper.vm.zeigeErledigte = true
    // Die Ansicht zeichnet die neue Auswahl im nächsten Durchgang des Browsers;
    // wann dieser Durchgang kommt, hängt von der Last des Rechners ab.
    await vi.waitFor(() => expect(wrapper.vm.gefilterteGeschaefte).toHaveLength(4))
    // Der Schalter wählt aus der geteilten Liste aus, ohne den Server zu fragen (F150).
    expect(axios.get).not.toHaveBeenCalled()
  })

  it('filtert nach Status, Typ, Zuständigkeit und Beschluss (Mehrfachauswahl)', async () => {
    const wrapper = await mountMit(daten)

    wrapper.vm.filterStatus = [{ label: 'Pendent', value: 'Pendent' }]
    wrapper.vm.filterTyp = ['Motion']
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.id)).toEqual([1])

    wrapper.vm.filterStatus = []
    wrapper.vm.filterTyp = []
    wrapper.vm.filterZustaendige = ['Bob Meier']
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.id)).toEqual([2])

    wrapper.vm.filterZustaendige = []
    wrapper.vm.filterBeschluss = ['unterstuetzen']
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.id)).toEqual([1])
  })

  it('sucht über Nummer und Titel', async () => {
    const wrapper = await mountMit(daten)
    wrapper.vm.suche = 'schulh'
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.id)).toEqual([2])
    wrapper.vm.suche = '2026.9'
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.id)).toEqual([1])
  })

  // Fehler: Die Änderung eines anderen darf keinen Lade-Zustand auslösen (sonst
  // verschwindet die Liste kurz und Scrollbalken und Fokus springen bei allen).
  it('lädt bei einer Änderung in Echtzeit ohne Lade-Flackern (kein Springen von Bildlauf und Fokus)', async () => {
    const wrapper = await mountMit(daten)
    const ladeZustaende = []
    wrapper.vm.$watch('laden', (wert) => ladeZustaende.push(wert))
    axios.get.mockClear()
    vi.useFakeTimers()
    try {
      // Ein Ereignis ohne Geschäft lädt die ganze Liste neu.
      wrapper.vm.handleRealtimeEvent({ type: 'geschaefte.updated' })
      await vi.advanceTimersByTimeAsync(BUENDEL_MS)
      await flushPromises()
    } finally {
      vi.useRealTimers()
    }
    expect(axios.get.mock.calls.some(([url]) => String(url).includes('/apps/parlwin/geschaefte')),
      'das Ereignis hat kein Neuladen ausgelöst').toBe(true)
    expect(ladeZustaende, 'das Neuladen lief mit Lade-Zustand (verursacht das Springen des Bildlaufs)').toEqual([])
  })

  it('sortiert Nummern natürlich: 2026.9 vor 2026.10', async () => {
    const wrapper = await mountMit([daten[1], daten[0]])
    wrapper.vm.sortFeld = 'nummer'
    wrapper.vm.sortRichtung = 'asc'
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.nummer)).toEqual(['2026.9', '2026.10'])
    wrapper.vm.sortiereNach('nummer') // gleiches Feld erneut → Richtung dreht
    expect(wrapper.vm.sortRichtung).toBe('desc')
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.nummer)).toEqual(['2026.10', '2026.9'])
  })

  it('«+ Eigenes Geschäft» öffnet dieselbe Maske und legt noch nichts an', async () => {
    const wrapper = await mountMit([])
    axios.post.mockClear()

    wrapper.vm.neuesGeschaeftOeffnen()

    // Die Maske ist offen (ID 0 = Anlege-Modus), angelegt wurde noch nichts.
    expect(wrapper.vm.neuesGeschaeft).toBe(true)
    expect(wrapper.vm.ausgewaehlteGeschaeftId).toBe(0)
    expect(wrapper.vm.detailOffen).toBe(true)
    expect(
      axios.post.mock.calls.filter(c => String(c[0]).endsWith('/apps/parlwin/geschaefte')),
      'Es wurde angelegt, bevor gespeichert wurde',
    ).toHaveLength(0)
  })

  it('nach dem Speichern geht dieselbe Maske in die Bearbeitung über', async () => {
    const wrapper = await mountMit([])
    wrapper.vm.neuesGeschaeftOeffnen()

    await wrapper.vm.nachErstellen(77)

    expect(wrapper.vm.neuesGeschaeft).toBe(false)
    expect(wrapper.vm.ausgewaehlteGeschaeftId).toBe(77)
  })

  it('«Abbrechen» schliesst die Neu-Maske, ein Klick daneben nicht', async () => {
    // Die Maske selbst (GeschaeftMaske), ihr Inhalt als Attrappe.
    const wrapper = shallowMount(Geschaeftsliste, {
      props: { mitglieder: [] },
      global: { stubs: { teleport: true, GeschaeftMaske: false } },
    })
    await flushPromises()
    wrapper.vm.neuesGeschaeftOeffnen()
    await wrapper.vm.$nextTick()

    // Klick neben die Maske darf beim Erfassen nichts verwerfen.
    await wrapper.find('.pw-modal-overlay').trigger('click')
    expect(wrapper.vm.detailOffen, 'Ein Klick daneben hat die Neu-Maske geschlossen').toBe(true)
    expect(wrapper.find('.pw-btn-schliessen').exists(), 'Beim Anlegen steht ein ✕').toBe(false)

    wrapper.findComponent({ name: 'GeschaeftDetail' }).vm.$emit('abbrechen')
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.detailOffen).toBe(false)
    expect(wrapper.find('.pw-modal-overlay').exists()).toBe(false)
  })
})

// F71: Filter nach Einreicher (Person, mit Toggle «Nur Ersteinreicher») und nach Partei.
describe('Geschaeftsliste — Filter nach Einreicher und Partei', () => {
  beforeEach(() => {
    axios.post.mockReset()
    axios.get.mockReset().mockResolvedValue({ data: [] })
  })

  const mitglieder = [
    { name: 'Anna Müller', partei: 'MPW', externId: '10' },
    { name: 'Bob Meier', partei: 'BPW', externId: '20' },
    { name: 'Clara Weiss', partei: 'MPW', externId: '30' },
  ]
  const daten = [
    { id: 1, nummer: '2026.1', titel: 'A', status: 'Pendent', datum: '2026-01-01', einreicher: [{ name: 'Anna Müller', rolle: 'Erstunterzeichner', externId: '10' }, { name: 'Bob Meier', rolle: 'Mitunterzeichner', externId: '20' }] },
    { id: 2, nummer: '2026.2', titel: 'B', status: 'Pendent', datum: '2026-01-02', einreicher: [{ name: 'Bob Meier', rolle: 'Erstunterzeichner', externId: '20' }] },
    { id: 3, nummer: '2026.3', titel: 'C', status: 'Pendent', datum: '2026-01-03', einreicher: [{ name: 'Clara Weiss', rolle: 'Erstunterzeichner', externId: '30' }] },
  ]

  const mount = async () => {
    const wrapper = shallowMount(Geschaeftsliste, { props: { mitglieder } })
    axios.get.mockResolvedValue({ data: daten })
    await wrapper.vm.ladeGeschaefte()
    await wrapper.vm.$nextTick()
    return wrapper
  }

  it('bietet die Einreicher-Namen und die vorkommenden Parteien zur Auswahl', async () => {
    const wrapper = await mount()
    expect(wrapper.vm.einreicherOptionen).toEqual(['Anna Müller', 'Bob Meier', 'Clara Weiss'])
    expect(wrapper.vm.parteiOptionen).toEqual(['BPW', 'MPW'])
  })

  it('filtert nach Einreicher-Person: standardmässig zählt jeder Einreicher', async () => {
    const wrapper = await mount()
    wrapper.vm.filterEinreicher = ['Bob Meier']
    // Bob ist Erst- (2) und Mitunterzeichner (1).
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.id).sort()).toEqual([1, 2])
  })

  it('«Nur Ersteinreicher» beschränkt den Person-Filter auf den Erstunterzeichner', async () => {
    const wrapper = await mount()
    wrapper.vm.filterEinreicher = ['Bob Meier']
    wrapper.vm.nurErsteinreicher = true
    // Nur Geschäft 2 hat Bob als Erstunterzeichner (bei 1 ist Anna die erste).
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.id)).toEqual([2])
  })

  it('filtert nach Partei über die Einreicher (via Mitglieder aufgelöst)', async () => {
    const wrapper = await mount()
    wrapper.vm.filterPartei = ['MPW']
    // MPW-Einreicher: Anna (1) und Clara (3); Geschäft 2 nur BPW.
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.id).sort()).toEqual([1, 3])
  })

  it('«Filter zurücksetzen» leert Einreicher, Partei und den Ersteinreicher-Schalter', async () => {
    const wrapper = await mount()
    wrapper.vm.filterEinreicher = ['Bob Meier']
    wrapper.vm.filterPartei = ['MPW']
    wrapper.vm.nurErsteinreicher = true
    wrapper.vm.resetFilter()
    expect(wrapper.vm.filterEinreicher).toEqual([])
    expect(wrapper.vm.filterPartei).toEqual([])
    expect(wrapper.vm.nurErsteinreicher).toBe(false)
  })
})

// Grundprinzip: ein Filter bietet GENAU die Werte an, die in den Daten tatsächlich
// vorkommen — nicht die ganze Domäne. Alles andere ist unnützer Ballast und führt
// zu leeren Filtertreffern.
describe('Geschaeftsliste — Filter bieten nur tatsächlich vorkommende Werte', () => {
  beforeEach(() => {
    axios.post.mockReset()
    axios.get.mockReset().mockResolvedValue({ data: [] })
  })

  const mitglieder = [
    { name: 'Anna Müller', aktiv: true },
    { name: 'Bob Meier', aktiv: true },
    { name: 'Nie Zugewiesen', aktiv: true },
  ]

  const mountMit = async (liste, mgl = mitglieder) => {
    const wrapper = shallowMount(Geschaeftsliste, { props: { mitglieder: mgl } })
    axios.get.mockResolvedValue({ data: liste })
    await wrapper.vm.ladeGeschaefte()
    await wrapper.vm.$nextTick()
    return wrapper
  }

  it('Zuständigkeitsfilter: zugewiesene Personen plus «Nicht zugewiesen», kein unzugewiesenes Mitglied', async () => {
    const wrapper = await mountMit([
      { id: 1, nummer: '2026.1', titel: 'A', status: 'Pendent', datum: '2026-01-01', hauptZustaendigePerson: 'Anna Müller' },
      { id: 2, nummer: '2026.2', titel: 'B', status: 'Pendent', datum: '2026-01-02', hauptZustaendigePerson: 'Bob Meier' },
      { id: 3, nummer: '2026.3', titel: 'C', status: 'Pendent', datum: '2026-01-03', hauptZustaendigePerson: '' },
    ])
    const werte = wrapper.vm.zustaendigeOptionen.map(o => o.value)
    const labels = wrapper.vm.zustaendigeOptionen.map(o => o.label)
    // Zugewiesene Personen UND «Nicht zugewiesen» (leerer Wert = value '') — der
    // leere Wert kommt in den Daten vor (id 3) und ist ein echter Filterwert.
    expect(werte).toEqual(['', 'Anna Müller', 'Bob Meier'])
    expect(labels).toContain('Nicht zugewiesen')
    // «Nie Zugewiesen» ist Mitglied, aber an keinem Geschäft zuständig → NICHT im Filter.
    expect(labels).not.toContain('Nie Zugewiesen')
  })

  it('Zuständigkeitsfilter «Nicht zugewiesen» trifft genau die Geschäfte ohne Zuständige', async () => {
    const wrapper = await mountMit([
      { id: 1, nummer: '2026.1', titel: 'A', status: 'Pendent', datum: '2026-01-01', hauptZustaendigePerson: 'Anna Müller' },
      { id: 2, nummer: '2026.2', titel: 'B', status: 'Pendent', datum: '2026-01-02', hauptZustaendigePerson: '' },
    ])
    wrapper.vm.filterZustaendige = ['']
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.id)).toEqual([2])
  })

  it('Zuständigkeitsfilter bietet KEIN «Nicht zugewiesen», wenn alle Geschäfte zugewiesen sind', async () => {
    const wrapper = await mountMit([
      { id: 1, nummer: '2026.1', titel: 'A', status: 'Pendent', datum: '2026-01-01', hauptZustaendigePerson: 'Anna Müller' },
    ])
    expect(wrapper.vm.zustaendigeOptionen.map(o => o.value)).toEqual(['Anna Müller'])
  })

  it('Prioritätsfilter: vorkommende Stufen plus «Undefiniert» für Geschäfte ohne Priorität', async () => {
    const wrapper = await mountMit([
      { id: 1, nummer: '2026.1', titel: 'A', status: 'Pendent', datum: '2026-01-01' }, // keine Priorität
      { id: 2, nummer: '2026.2', titel: 'B', status: 'Pendent', datum: '2026-01-02', prioritaet: 'hoch' },
    ])
    // «Undefiniert» (value '') + «hoch»; «mittel»/«tief» kommen nicht vor.
    expect(wrapper.vm.prioritaetOptionen.map(o => o.value)).toEqual(['', 'hoch'])
    expect(wrapper.vm.prioritaetOptionen.map(o => o.label)).toContain('Undefiniert')
    expect(wrapper.vm.prioritaetOptionen.map(o => o.value)).not.toContain('tief')
    // «Undefiniert» trifft genau das Geschäft ohne gesetzte Priorität.
    wrapper.vm.filterPrioritaet = ['']
    expect(wrapper.vm.gefilterteGeschaefte.map(g => g.id)).toEqual([1])
  })

  it('Prioritätsfilter bietet KEIN «Undefiniert», wenn alle Geschäfte eine Priorität haben', async () => {
    const wrapper = await mountMit([
      { id: 1, nummer: '2026.1', titel: 'A', status: 'Pendent', datum: '2026-01-01', prioritaet: 'hoch' },
      { id: 2, nummer: '2026.2', titel: 'B', status: 'Pendent', datum: '2026-01-02', prioritaet: 'tief' },
    ])
    expect(wrapper.vm.prioritaetOptionen.map(o => o.value)).toEqual(['hoch', 'tief'])
  })
})
