import { describe, it, expect, vi } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import { BUENDEL_MS } from '../nachladen'
import axios from '@nextcloud/axios'
import Kommissionsliste from '../components/Kommissionsliste.vue'

vi.mock('../realtime', () => ({
  subscribeRealtime: () => vi.fn(),
}))

function mountComponent(extraData = {}) {
  return shallowMount(Kommissionsliste, {
    data() {
      return {
        geschaefte: [],
        kommissionen: [],
        mitglieder: [],
        ausgewaehlteGeschaeftId: 99,
        laden: false,
        ...extraData,
      }
    },
    global: {
      stubs: {
        GeschaeftDetail: true,
        NcTextField: true,
        NcCheckboxRadioSwitch: true,
        NcLoadingIcon: true,
        NcEmptyContent: true,
        NcActions: true,
        NcActionButton: true,
        NcActionCaption: true,
        NcButton: true,
      },
    },
  })
}

describe('ladeGeschaefte', () => {
  it('lädt alle Geschäfte seitenweise, nicht nur die erste Seite', async () => {
    // Die Ansicht filtert die pendenten Geschäfte einer Kommission aus der
    // geladenen Liste. Bis zum Fix holte sie höchstens 1000 Stück — bei einem
    // grösseren Bestand fehlten pendente Geschäfte, ohne dass es jemand sah
    // (e2e-Befund 2026-08-29: 1000 geladen, das gesuchte war nicht dabei).
    const seite1 = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, status: 'Pendent: Stadtrat' }))
    const seite2 = [{ id: 1001, status: 'Pendent: Gemischte Kommission' }]
    axios.get.mockReset().mockImplementation((url, cfg) => {
      if (!String(url).includes('/geschaefte')) { return Promise.resolve({ data: [] }) }
      return Promise.resolve({ data: (cfg?.params?.offset || 0) === 0 ? seite1 : seite2 })
    })

    const wrapper = mountComponent()
    await wrapper.vm.ladeGeschaefte()

    expect(wrapper.vm.geschaefte).toHaveLength(1001)
    expect(wrapper.vm.geschaefte.some(g => String(g.status).includes('Gemischte'))).toBe(true)
  })

  it('hört auf zu blättern, sobald eine Seite nicht mehr voll ist', async () => {
    axios.get.mockReset().mockImplementation((url) => Promise.resolve({
      data: String(url).includes('/geschaefte') ? [{ id: 1, status: 'Pendent: Aufsichtskommission' }] : [],
    }))

    // Der Aufbau der Ansicht lädt die Liste; der zweite Aufruf nimmt dieselbe
    // Liste, ohne den Server noch einmal zu fragen (F150).
    const wrapper = mountComponent()
    await wrapper.vm.ladeGeschaefte()
    await wrapper.vm.ladeGeschaefte()

    const seiten = axios.get.mock.calls.filter(c => String(c[0]).includes('/geschaefte'))
    expect(seiten).toHaveLength(1)
    expect(wrapper.vm.geschaefte).toHaveLength(1)
  })
})

describe('Kommissionen nach Echtzeit-Ereignissen (F118, F147)', () => {
  it('bündelt Abschlussereignisse zu einer Anfrage und beendet die Beobachtung beim Schliessen', async () => {
    vi.useFakeTimers()
    axios.get.mockReset().mockImplementation(url => Promise.resolve({ data: String(url).endsWith('/kommissionen') ? [{ id: 1, name: 'Aufsichtskommission', aktiv: true }] : [] }))
    const w = mountComponent()
    try {
      await flushPromises()
      axios.get.mockClear()
      w.vm.handleRealtimeEvent({ type: 'sync.completed', payload: {} })
      w.vm.handleRealtimeEvent({ type: 'sync.completed', payload: {} })
      const anfragen = () => axios.get.mock.calls.filter(([url]) => String(url).endsWith('/kommissionen'))
      expect(anfragen(), 'die Kommissionen werden vor Ablauf der Sammelfrist mehrfach geladen').toHaveLength(0)
      await vi.advanceTimersByTimeAsync(BUENDEL_MS)
      await flushPromises()
      expect(anfragen()).toHaveLength(1)
      expect(w.find('h3').text()).toBe('Aufsichtskommission')
      w.vm.handleRealtimeEvent({ type: 'sync.completed', payload: {} })
      w.unmount()
      await vi.advanceTimersByTimeAsync(BUENDEL_MS)
      expect(anfragen()).toHaveLength(1)
    } finally {
      if (w.exists()) w.unmount()
      vi.useRealTimers()
    }
  })

  it('erhält die jüngste Kommissionsantwort auch wenn die erste Ladung zuletzt antwortet', async () => {
    vi.useFakeTimers()
    const offen = []
    axios.get.mockReset().mockImplementation(url => String(url).endsWith('/kommissionen')
      ? new Promise(resolve => { offen.push(resolve) }) : Promise.resolve({ data: [] }))
    const w = mountComponent()
    try {
      w.vm.handleRealtimeEvent({ type: 'sync.completed', payload: {} })
      await vi.advanceTimersByTimeAsync(BUENDEL_MS)
      expect(offen).toHaveLength(2)
      offen[1]({ data: [{ id: 1, name: 'Jüngster Stand', aktiv: true }] })
      await flushPromises()
      expect(w.find('h3').text()).toBe('Jüngster Stand')
      offen[0]({ data: [{ id: 1, name: 'Alter Stand', aktiv: true }] })
      await flushPromises()
      expect(w.find('h3').text(), 'die alte Antwort überschreibt die jüngste Kommission').toBe('Jüngster Stand')
    } finally {
      w.unmount()
      vi.useRealTimers()
    }
  })
})

describe('geschaefteFuer', () => {
  const ak = { id: 1, name: 'Aufsichtskommission', aktiv: true, mitglieder: '[]' }

  it('zeigt ein eigenes Geschäft, das der Kommission zugewiesen wurde', () => {
    // Der Weg aus der Fraktion: ein eigenes Geschäft anlegen und es im Feld
    // «Kommission» der AK zuweisen. Sein Status ist «Pendent» und nennt keine
    // Kommission — gesucht wurde bisher aber nur im Status, und deshalb erschien
    // das Geschäft in der Lasche «Kommissionen» nie bei seiner Kommission.
    const wrapper = mountComponent({
      kommissionen: [ak],
      geschaefte: [{ id: 7, titel: 'Antrag der Fraktion', status: 'Pendent', kommission: 'Aufsichtskommission' }],
    })

    expect(wrapper.vm.geschaefteFuer(ak).map(g => g.id)).toEqual([7])
  })

  for (const status of ['Erledigt', 'Abgeschlossen', 'Durch Rechtsmittelinstanz aufgehoben']) {
    it(`zeigt ein zugewiesenes eigenes Geschäft mit Status «${status}» nicht unter den pendenten Geschäften (F118, F150)`, async () => {
      axios.get.mockReset().mockImplementation(url => Promise.resolve({ data: String(url).endsWith('/kommissionen') ? [ak] : [
        { id: 7, titel: 'Erledigtes eigenes Geschäft', externId: 'eigen:7', status, kommission: ak.name },
        { id: 8, titel: 'Weiterhin pendientes Geschäft', externId: 'eigen:8', status: 'Pendent', kommission: ak.name },
      ] }))
      const w = mountComponent()
      try {
        await flushPromises()
        expect(w.vm.geschaefteFuer(ak).map(g => g.id)).toEqual([8])
        expect(w.find('.pw-kommission-geschaefte').text()).toContain('Weiterhin pendientes Geschäft')
        expect(w.find('.pw-kommission-geschaefte').text()).not.toContain('Erledigtes eigenes Geschäft')
      } finally { w.unmount() }
    })
  }

  it('zeigt weiterhin die Geschäfte, deren Status die Kommission nennt', () => {
    const wrapper = mountComponent({
      kommissionen: [ak],
      geschaefte: [{ id: 8, titel: 'Weisung', status: 'Bei Aufsichtskommission pendent' }],
    })

    expect(wrapper.vm.geschaefteFuer(ak).map(g => g.id)).toEqual([8])
  })

  it('zeigt ein Geschäft, das beiden Regeln entspricht, genau einmal', () => {
    const wrapper = mountComponent({
      kommissionen: [ak],
      geschaefte: [{
        id: 9,
        titel: 'Beides',
        status: 'Bei Aufsichtskommission pendent',
        kommission: 'Aufsichtskommission',
      }],
    })

    expect(wrapper.vm.geschaefteFuer(ak).map(g => g.id)).toEqual([9])
  })

  it('zeigt kein Geschäft, das einer anderen Kommission zugewiesen ist', () => {
    const wrapper = mountComponent({
      kommissionen: [ak],
      geschaefte: [{ id: 10, titel: 'Fremd', status: 'Pendent', kommission: 'Sachkommission Bau und Betriebe' }],
    })

    expect(wrapper.vm.geschaefteFuer(ak)).toEqual([])
  })
})

// Die Maske meldet ein Speichern über GeschaeftMaske; der Test meldet es dort so,
// wie GeschaeftDetail es tut.
describe('Nach dem Speichern in der Maske', () => {
  const mitMaske = () => shallowMount(Kommissionsliste, {
    data() { return { geschaefte: [], kommissionen: [], ausgewaehlteGeschaeftId: 99, laden: false } },
    global: { stubs: { teleport: true, GeschaeftMaske: false } },
  })

  it('schliesst das Popup NICHT nach dem Speichern', async () => {
    const wrapper = mitMaske()
    await flushPromises()

    wrapper.findComponent({ name: 'GeschaeftMaske' }).vm.melden('gespeichert', 99)
    await flushPromises()

    expect(wrapper.vm.ausgewaehlteGeschaeftId).toBe(99)
  })

  // F150: Nach dem Speichern kommt nur das gespeicherte Geschäft neu.
  it('lädt nur das gespeicherte Geschäft nach', async () => {
    axios.get.mockReset().mockResolvedValue({ data: [{ id: 99, titel: 'Gespeichert', status: 'Pendent' }] })
    const wrapper = mitMaske()
    await wrapper.vm.ladeGeschaefte()
    axios.get.mockClear()

    wrapper.findComponent({ name: 'GeschaeftMaske' }).vm.melden('gespeichert', 99)
    await flushPromises()

    const anfragen = axios.get.mock.calls.filter(c => String(c[0]).includes('/geschaefte'))
    expect(anfragen.map(c => c[1]?.params)).toEqual([{ ids: '99' }])
  })

  it('emittiert aktualisiert', async () => {
    const wrapper = mitMaske()
    await flushPromises()

    wrapper.findComponent({ name: 'GeschaeftMaske' }).vm.melden('gespeichert', 99)
    await flushPromises()

    expect(wrapper.emitted('aktualisiert')).toBeTruthy()
  })
})

describe('schliesseDetail', () => {
  it('setzt ausgewaehlteGeschaeftId auf null', () => {
    const wrapper = mountComponent()
    wrapper.vm.schliesseDetail()
    expect(wrapper.vm.ausgewaehlteGeschaeftId).toBeNull()
  })
})

// F118: Die pendenten Geschäfte sind das, wofür die Lasche geöffnet wird — sie
// stehen ohne Aufklappen da. Die Mitglieder füllen die Karte und stehen
// eingeklappt, mit einem Schalter, der sie zeigt.
describe('Kommissionskarte: Geschäfte offen, Mitglieder eingeklappt (F118)', () => {
  const ak = {
    id: 1,
    name: 'Aufsichtskommission',
    aktiv: true,
    mitglieder: '[]',
    mitgliederArray: [
      { label: 'Anna Beispiel', funktion: 'Präsidentin', partei: 'MPW', fraktion: 'MPW', email: 'anna@example.ch', aktiv: true },
      { label: 'Beat Muster', funktion: 'Mitglied', partei: 'BPW', fraktion: 'BPW', email: 'beat@example.ch', aktiv: true },
    ],
  }
  const geschaefte = [
    { id: 7, nummer: '2026.88', titel: 'Open-Source für die Stadt', status: 'Bei Aufsichtskommission pendent' },
  ]

  // Beim Einhängen lädt die Komponente Kommissionen und Geschäfte nach; die
  // leere Antwort des Mocks würde die feste Liste überschreiben. Darum wird sie
  // gesetzt, nachdem dieses Laden durch ist.
  async function karte() {
    const w = mountComponent()
    await flushPromises()
    await w.setData({ kommissionen: [ak], geschaefte, laden: false })
    return w
  }

  it('zeigt die pendenten Geschäfte ohne jedes Zutun', async () => {
    const w = await karte()
    expect(w.text()).toContain('Pendente Geschäfte (1)')
    expect(w.text()).toContain('2026.88')
    expect(w.text()).toContain('Open-Source für die Stadt')
  })

  it('zeigt die Mitglieder anfangs nicht', async () => {
    const w = await karte()
    expect(w.findAll('.pw-kommission-mitglied-karte')).toHaveLength(0)
    expect(w.text()).not.toContain('Anna Beispiel')
  })

  it('zeigt die Mitglieder, sobald man sie aufklappt', async () => {
    const w = await karte()
    await w.find('.pw-kommission-mitglieder-kopf').trigger('click')
    expect(w.findAll('.pw-kommission-mitglied-karte')).toHaveLength(2)
    expect(w.text()).toContain('Anna Beispiel')
    expect(w.text()).toContain('Beat Muster')
  })

  it('klappt die Mitglieder mit einem zweiten Klick wieder ein', async () => {
    const w = await karte()
    await w.find('.pw-kommission-mitglieder-kopf').trigger('click')
    await w.find('.pw-kommission-mitglieder-kopf').trigger('click')
    expect(w.findAll('.pw-kommission-mitglied-karte')).toHaveLength(0)
  })

  it('nennt die Zahl der Mitglieder auch im eingeklappten Zustand', async () => {
    const w = await karte()
    expect(w.text()).toContain('Mitglieder (2)')
  })

  it('klappt die Mitglieder auf, wenn die Suche einen von ihnen trifft', async () => {
    const w = await karte()
    await w.setData({ suche: 'Beat' })
    expect(w.text()).toContain('Beat Muster')
  })
})

describe('Kommissionskarte: Hinweise und unveränderte Bedienung (F118, F141)', () => {
  const mitglied = { externId: 'beispiel', label: 'Viktor Muster', funktion: 'Präsident', aktiv: true }
  const kommission = { id: 31, name: 'Sachkommission Bildung, Sport und Kultur', aktiv: true, mitglieder: JSON.stringify([mitglied]) }

  async function karte({ eintrag = kommission, geschaefte = [] } = {}) {
    axios.get.mockReset().mockImplementation(url => Promise.resolve({
      data: String(url).endsWith('/kommissionen') ? [eintrag] : String(url).includes('/geschaefte') ? geschaefte : [],
    }))
    const wrapper = mountComponent({ ausgewaehlteGeschaeftId: null })
    await flushPromises()
    return wrapper
  }

  const geschaeftshinweis = wrapper => wrapper.findAll('.pw-hinweis').find(p => p.text().startsWith('Keine Geschäfte mit Status'))

  it('zeigt den Hinweis zu fehlenden pendenten Geschäften vor dem Mitgliederschalter (F118)', async () => {
    const wrapper = await karte()
    try {
      const hinweis = geschaeftshinweis(wrapper)
      expect(hinweis).toBeDefined()
      const kopf = wrapper.find('.pw-kommission-mitglieder-kopf')
      expect(kopf.text()).toContain('Mitglieder (1)')
      expect(hinweis.element.compareDocumentPosition(kopf.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      window.dispatchEvent(new Event('beforeprint'))
      await wrapper.vm.$nextTick()
      expect(wrapper.find('.pw-kommission-mitglied-kopf strong').text()).toBe(mitglied.label)
      expect(hinweis.element.compareDocumentPosition(kopf.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      window.dispatchEvent(new Event('afterprint'))
      await wrapper.vm.$nextTick()
      expect(kopf.attributes('aria-expanded')).toBe('false')
    } finally { wrapper.unmount() }
  })

  it('verwendet im Geschäftshinweis den gekürzten Namen und innere Guillemets (F118)', async () => {
    const vorher = window.PARLWIN_CONFIG
    const name = 'Spezialkommission «Richtplan»'
    window.PARLWIN_CONFIG = { ...vorher, statusKuerzel: [{ suche: name, kuerzel: 'SK «Richtplan»' }] }
    const wrapper = await karte({ eintrag: { ...kommission, name } })
    try {
      expect(wrapper.find('h3').text()).toBe('SK «Richtplan»')
      expect(geschaeftshinweis(wrapper).text().replace(/\s+/g, ' ').trim()).toBe('Keine Geschäfte mit Status ‹Bei SK «Richtplan» pendent› und keines, das dieser Kommission zugewiesen ist.')
      expect(wrapper.vm.kommissionen[0].name).toBe(name)
    } finally {
      wrapper.unmount()
      if (vorher === undefined) delete window.PARLWIN_CONFIG
      else window.PARLWIN_CONFIG = vorher
    }
  })

  it('zeigt bei fehlenden Geschäften und Mitgliedern beide Hinweise in ihrer fachlichen Reihenfolge (F118)', async () => {
    const wrapper = await karte({ eintrag: { ...kommission, mitglieder: '[]' } })
    try {
      const geschaefte = geschaeftshinweis(wrapper)
      const mitglieder = wrapper.findAll('.pw-hinweis').find(p => p.text() === 'Keine Mitglieder für diese Auswahl vorhanden.')
      expect(geschaefte).toBeDefined()
      expect(mitglieder).toBeDefined()
      expect(geschaefte.element.compareDocumentPosition(mitglieder.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    } finally { wrapper.unmount() }
  })

  it('erhält den Mitgliederschalter und das ursprüngliche Verknüpfungsziel von «Neues Geschäft» (F118, F141)', async () => {
    const wrapper = await karte()
    try {
      await wrapper.find('.pw-kommission-mitglieder-kopf').trigger('keydown', { key: 'Enter' })
      expect(wrapper.find('.pw-kommission-mitglied-kopf strong').text()).toBe(mitglied.label)
      expect(wrapper.find('.pw-kommission-mitglieder-kopf').attributes('aria-expanded')).toBe('true')
      await wrapper.find('.pw-kommission-mitglieder-kopf').trigger('keydown', { key: ' ' })
      expect(wrapper.find('.pw-kommission-mitglieder-kopf').attributes('aria-expanded')).toBe('false')
      await wrapper.find('.pw-kommission-neues-geschaeft').trigger('click')
      expect(wrapper.vm.ausgewaehlteGeschaeftId).toBe(0)
      expect(wrapper.vm.neueGeschaeftKommission).toBe(kommission.name)
    } finally { wrapper.unmount() }
  })

  it('erhält die zugeordneten Geschäftseinträge samt externem Verweis und Tastaturbedienung (F118)', async () => {
    const geschaeft = { id: 73, nummer: '2026.73', titel: 'Ein Antrag für Bildung und Kultur', status: 'Pendent', kommission: kommission.name, url: 'https://parlament.example/geschaeft/73' }
    const wrapper = await karte({ geschaefte: [geschaeft] })
    try {
      const eintrag = wrapper.find('.pw-kommission-geschaeft-eintrag')
      expect(eintrag.text()).toContain(geschaeft.nummer)
      expect(eintrag.text()).toContain(geschaeft.titel)
      const link = eintrag.find('a')
      expect(link.attributes('href')).toBe(geschaeft.url)
      expect(link.attributes('target')).toBe('_blank')
      expect(link.attributes('title')).toBe('Extern öffnen')
      const klick = new MouseEvent('click', { bubbles: true, cancelable: true })
      klick.preventDefault()
      link.element.dispatchEvent(klick)
      expect(wrapper.vm.ausgewaehlteGeschaeftId).toBeNull()
      await eintrag.trigger('keydown', { key: 'Enter' })
      expect(wrapper.vm.ausgewaehlteGeschaeftId).toBe(geschaeft.id)
    } finally { wrapper.unmount() }
  })
})
