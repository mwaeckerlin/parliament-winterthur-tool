import { describe, it, expect, vi, beforeEach } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import { BESTAND_SCHLUESSEL, erzeugeBestand } from '../geschaefte-bestand.js'
import axios from '@nextcloud/axios'
import { titelAehnlichkeit } from '../utils'
import GeschaeftVerknuepfenDialog from '../components/GeschaeftVerknuepfenDialog.vue'

vi.mock('../utils', async (original) => {
  const echt = await original()
  return { ...echt, titelAehnlichkeit: vi.fn(echt.titelAehnlichkeit) }
})

/**
 * F33, F70, F150: Der Dialog «Mit Geschäft verknüpfen» nimmt die geteilte
 * Liste und zeichnet davon wie die Ansichten höchstens 500 Treffer, die
 * neuesten, geordnet nach der Ähnlichkeit zum Titel. Die Ähnlichkeit wird je
 * Geschäft einmal berechnet.
 */
const BESTAND = Array.from({ length: 1200 }, (_, i) => ({
  id: i + 1,
  nummer: `2020.${i + 1}`,
  titel: i === 3 ? 'Mehr Velowege in der Altstadt' : `Geschäft ${i + 1}`,
  status: 'Erledigt',
  datum: `2020-01-01T00:00:${String(i % 60).padStart(2, '0')}.${String(i).padStart(4, '0')}`,
}))

async function dialog(props = {}) {
  const bestand = { laden: () => Promise.resolve(BESTAND.map((g) => ({ ...g }))) }
  const w = shallowMount(GeschaeftVerknuepfenDialog, {
    props: { titel: 'Velowege', inklusiveErledigt: true, ...props },
    global: { provide: { [BESTAND_SCHLUESSEL]: bestand }, stubs: { teleport: true } },
  })
  await flushPromises()
  return w
}

describe('Dialog «Mit Geschäft verknüpfen» bei einem grossen Bestand', () => {
  beforeEach(() => { titelAehnlichkeit.mockClear() })

  it('zeichnet höchstens die neuesten 500 Geschäfte', async () => {
    const w = await dialog({ titel: 'Ohne Treffer' })
    const eintraege = w.findAll('.pw-verknuepfen-eintrag')
    expect(eintraege, 'der Dialog zeichnet mehr als 500 Geschäfte').toHaveLength(500)
    const neueste = [...BESTAND].sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 500).map((g) => g.id).sort((a, b) => a - b)
    expect(w.vm.aehnliche.map((g) => g.id).sort((a, b) => a - b)).toEqual(neueste)
  })

  it('berechnet die Ähnlichkeit je Geschäft einmal', async () => {
    const w = await dialog()
    titelAehnlichkeit.mockClear()
    // Ein Tastendruck in der Suche ordnet die Treffer neu.
    w.vm.suche = 'Geschäft'
    await w.vm.$nextTick()
    expect(w.vm.aehnliche.length).toBeGreaterThan(0)
    expect(titelAehnlichkeit.mock.calls.length, 'die Sortierung rechnet die Ähnlichkeit je Vergleich neu').toBeLessThanOrEqual(BESTAND.length)
  })

  it('findet über die Suche auch ein älteres Geschäft und stellt das ähnlichste zuoberst', async () => {
    const w = await dialog()
    w.vm.suche = 'Velowege'
    await w.vm.$nextTick()
    expect(w.vm.aehnliche.map((g) => g.id)).toEqual([4])
    w.vm.suche = ''
    await w.vm.$nextTick()
    expect(w.vm.aehnliche).toHaveLength(500)
  })
})

describe('Offener Verknüpfen-Dialog und geteilter Bestand (F33, F70, F150)', () => {
  it('übernimmt neue und entfernte Geschäfte aus dem tatsächlichen Bestand bei unveränderter Suche', async () => {
    axios.get.mockReset().mockResolvedValue({ data: [{ id: 1, titel: 'Ziel A' }] })
    const bestand = erzeugeBestand()
    const w = shallowMount(GeschaeftVerknuepfenDialog, {
      global: { provide: { [BESTAND_SCHLUESSEL]: bestand }, stubs: { teleport: true } },
    })
    try {
      await flushPromises()
      w.vm.suche = 'Ziel'
      await w.vm.$nextTick()
      expect(w.findAll('.pw-verknuepfen-eintrag').map(k => k.text())).toEqual(['— Ziel A'])
      axios.get.mockResolvedValue({ data: [{ id: 2, titel: 'Ziel B' }] })
      await bestand.laden({ neu: true })
      await flushPromises()
      expect(w.findAll('.pw-verknuepfen-eintrag').map(k => k.text())).toEqual(['— Ziel B'])
      expect(w.vm.suche).toBe('Ziel')
      await w.find('.pw-verknuepfen-eintrag').trigger('click')
      expect(w.emitted('verknuepfen')[0][0].id).toBe(2)
    } finally {
      w.unmount()
      bestand.abbrechen()
    }
  })
})

describe('Ladefehler im Dialog «Mit Geschäft verknüpfen» (F33, F70)', () => {
  it('lädt nach einem Fehler auch einen früher geladenen Bestand erneut und verwendet einen fehlerfreien Cache ohne weitere Anfrage', async () => {
    const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {})
    const bestand = erzeugeBestand()
    const komponenten = []
    axios.get.mockReset().mockResolvedValue({ data: [{ id: 1, titel: 'Vorher' }] })
    try {
      await bestand.laden()
      axios.get.mockRejectedValue(new Error('Verbindung unterbrochen'))
      await bestand.laden({ neu: true })
      expect(bestand.zustand.geladen).toBe(true)
      expect(bestand.zustand.fehler).toBe('Die Geschäfte liessen sich nicht laden.')
      axios.get.mockResolvedValue({ data: [{ id: 1, titel: 'Wieder erreichbar' }] })
      for (let i = 0; i < 2; i++) {
        const w = shallowMount(GeschaeftVerknuepfenDialog, {
          global: { provide: { [BESTAND_SCHLUESSEL]: bestand }, stubs: { teleport: true } },
        })
        komponenten.push(w)
        await flushPromises()
        expect(w.find('.pw-verknuepfen-eintrag').text()).toContain('Wieder erreichbar')
        expect(w.find('[role="alert"]').exists()).toBe(false)
        expect(axios.get).toHaveBeenCalledTimes(3)
        await w.find('.pw-btn-schliessen').trigger('click')
        expect(w.emitted('schliessen')).toHaveLength(1)
      }
    } finally {
      komponenten.forEach(w => w.unmount())
      bestand.abbrechen()
      protokoll.mockRestore()
    }
  })

  for (const geteilt of [false, true]) {
    it(`zeigt ${geteilt ? 'mit geteiltem Bestand' : 'beim eigenen Laden'} den Ladezustand und den wirklichen Ladefehler mit Rückweg`, async () => {
      let ablehnen
      axios.get.mockImplementation(() => new Promise((resolve, reject) => { ablehnen = reject }))
      const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {})
      const bestand = geteilt ? erzeugeBestand() : null
      const w = shallowMount(GeschaeftVerknuepfenDialog, {
        global: { provide: bestand ? { [BESTAND_SCHLUESSEL]: bestand } : {}, stubs: { teleport: true } },
      })
      try {
        expect(w.find('[role="status"]').text()).toContain('Geschäfte werden geladen')
        ablehnen(new Error('Verbindung unterbrochen'))
        await flushPromises()
        expect(w.find('[role="alert"]').text()).toContain('Die Geschäfte liessen sich nicht laden.')
        expect(w.find('[role="alert"]').text()).toContain('Schliesse den Dialog und versuche es erneut.')
        expect(w.text()).not.toContain('Keine Geschäfte gefunden.')
        await w.find('.pw-btn-schliessen').trigger('click')
        expect(w.emitted('schliessen')).toHaveLength(1)
      } finally {
        w.unmount()
        bestand?.abbrechen()
        protokoll.mockRestore()
      }
    })
  }
})
