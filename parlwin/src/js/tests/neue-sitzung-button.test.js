import { describe, it, expect, vi, beforeEach } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import Sitzungsliste from '../components/Sitzungsliste.vue'
import axios from '@nextcloud/axios'

vi.mock('@nextcloud/dialogs', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
  showWarning: vi.fn(),
  showInfo: vi.fn(),
}))
vi.mock('@nextcloud/auth', () => ({ getCurrentUser: () => ({ uid: 'u', displayName: 'U' }) }))

const src = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '../components/Sitzungsliste.vue'),
  'utf8',
)

const mount = () => shallowMount(Sitzungsliste, { props: { mitglieder: [], fraktionen: [], kommissionen: [] } })

// Nextcloud-Standard für Neu-Aktionen: der Neu-Knopf öffnet ein Aktionsmenü mit
// je einem Eintrag pro Vorlage — genau wie «+ Neu» in der Dateien-App. Ein
// selbstgebauter Auswahl-Dialog davor ist eine Eigenkonstruktion und verboten.
describe('Neue-Sitzung-Auslöser folgt dem Nextcloud-Standard', () => {
  it('Header enthält ein NcActions-Menü «+ Neue Sitzung»', () => {
    const header = src.match(/<header class="pw-view-header">([\s\S]*?)<\/header>/)
    expect(header, 'pw-view-header nicht gefunden').toBeTruthy()
    expect(header[1], 'NcActions-Menü «+ Neue Sitzung» fehlt im Header')
      .toMatch(/<NcActions\b[^>]*menu-name="\+ Neue Sitzung"/)
  })

  it('bietet je einen Menüeintrag pro Sitzungstyp', () => {
    expect(src, 'Menüeintrag pro Sitzungstyp fehlt')
      .toMatch(/<NcActionButton[\s\S]*?v-for="typ in sitzungstypen"[\s\S]*?@click="waehleTypFuerNeueSitzung\(typ\)"/)
  })

  it('weist ohne Sitzungstyp im Menü darauf hin, statt es leer zu lassen', () => {
    expect(src).toMatch(/<NcActionButton v-if="sitzungstypen\.length === 0" :disabled="true">Kein Sitzungstyp definiert<\/NcActionButton>/)
  })

  it('hat keinen eigenen Auswahl-Dialog vor dem Formular', () => {
    expect(src, 'Selbstgebauter Typ-Wahl-Dialog ist wieder da').not.toMatch(/typWahlDialog/)
  })
})

describe('Neue-Sitzung-Einstieg: Typwahl startet das Formular', () => {
  beforeEach(() => {
    axios.get.mockReset().mockResolvedValue({ data: [] })
    axios.post.mockReset()
  })

  it('ein Menüeintrag öffnet direkt das Formular für genau diesen Typ', async () => {
    const wrapper = mount()
    await flushPromises()
    const typ = { id: 7, name: 'Fraktion' }
    wrapper.vm.waehleTypFuerNeueSitzung(typ)
    expect(wrapper.vm.gewaehlterTyp).toStrictEqual(typ)
  })

  it('das Formular übernimmt die Vorgaben des gewählten Sitzungstyps', async () => {
    const wrapper = mount()
    await flushPromises()
    wrapper.vm.waehleTypFuerNeueSitzung({
      id: 3,
      name: 'Fraktionssitzung',
      standardOrt: 'Sitzungszimmer',
      standardZeitVon: '18:00',
      standardZeitBis: '20:00',
      zweck: 'Vorbereitung',
      traktanden: [{ titel: 'Begrüssung', beschreibung: '' }],
      teilnehmer: [],
    })
    expect(wrapper.vm.neueSitzungTitel).toBe('Fraktionssitzung')
    expect(wrapper.vm.neueSitzungOrt).toBe('Sitzungszimmer')
    expect(wrapper.vm.neueSitzungZeitVon).toBe('18:00')
    expect(wrapper.vm.neueSitzungZeitBis).toBe('20:00')
    expect(wrapper.vm.neueSitzungBemerkungen).toBe('Vorbereitung')
    expect(wrapper.vm.neueSitzungTraktanden).toHaveLength(1)
  })

  it('bewahrt Eingaben nach Aussenklick, Escape und Schliessen auch beim Wechsel des Sitzungstyps (F8)', async () => {
    const wrapper = shallowMount(Sitzungsliste, {
      props: { mitglieder: [], fraktionen: [], kommissionen: [] },
      global: { stubs: { Teleport: true, NcStub: { name: 'NcStub', template: '<button><slot /></button>' } } },
    })
    await flushPromises()
    const a = { id: 71, name: 'Typ A' }
    const b = { id: 72, name: 'Typ B' }
    wrapper.vm.waehleTypFuerNeueSitzung(a)
    await wrapper.vm.$nextTick()
    await wrapper.find('.pw-sitzung-titel-input').setValue('Entwurf A')
    await wrapper.find('.pw-neue-sitzung-overlay').trigger('click')
    expect(wrapper.find('.pw-sitzung-titel-input').exists(), 'Aussenklick verwirft das offene Formular').toBe(true)
    expect(wrapper.find('.pw-sitzung-titel-input').element.value).toBe('Entwurf A')
    await wrapper.find('.pw-sitzung-titel-input').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('.pw-sitzung-titel-input').element.value).toBe('Entwurf A')
    await wrapper.find('.pw-modal-kopf .pw-btn-schliessen').trigger('click')
    expect(wrapper.vm.gewaehlterTyp).toBe(null)
    wrapper.vm.waehleTypFuerNeueSitzung(b)
    await wrapper.vm.$nextTick()
    await wrapper.find('.pw-sitzung-titel-input').setValue('Entwurf B')
    await wrapper.find('.pw-modal-kopf .pw-btn-schliessen').trigger('click')
    wrapper.vm.waehleTypFuerNeueSitzung(a)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.pw-sitzung-titel-input').element.value).toBe('Entwurf A')
    const abbrechen = wrapper.find('.pw-neue-sitzung-aktionen').findAll('button').find(k => k.text() === 'Abbrechen')
    expect(abbrechen, 'Abbrechen fehlt').toBeTruthy()
    await abbrechen.trigger('click')
    wrapper.vm.waehleTypFuerNeueSitzung(a)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.pw-sitzung-titel-input').element.value).toBe('Typ A')
    await wrapper.find('.pw-modal-kopf .pw-btn-schliessen').trigger('click')
    wrapper.vm.waehleTypFuerNeueSitzung(b)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.pw-sitzung-titel-input').element.value).toBe('Entwurf B')
    expect(axios.post).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  for (const zielId of [91, null]) it(`verknüpft die gehaltene Sitzungsanlage nach Typwechsel weiterhin mit ${zielId ? 'dem beim Speichern gewählten Ziel' : 'keiner Sitzung'} (F8)`, async () => {
    let fertig
    axios.post.mockImplementation((url) => url.endsWith('/verknuepfen')
      ? Promise.resolve({ data: { id: 901, titel: 'Angelegte Sitzung A', datum: '2026-11-12' } })
      : new Promise(resolve => { fertig = resolve }))
    const wrapper = shallowMount(Sitzungsliste, {
      props: { mitglieder: [], fraktionen: [], kommissionen: [] },
      global: { stubs: { Teleport: true, NcStub: { name: 'NcStub', template: '<button><slot /></button>' } } },
    })
    try {
      await flushPromises()
      wrapper.vm.waehleTypFuerNeueSitzung({ id: 71, name: 'Typ A' })
      wrapper.vm.neueSitzungVerknuepfungId = zielId
      await wrapper.vm.$nextTick()
      await wrapper.find('.pw-neue-sitzung-aktionen').findAll('button').find(k => k.text() === 'Erstellen').trigger('click')
      expect(axios.post).toHaveBeenCalledTimes(1)
      await wrapper.find('.pw-modal-kopf .pw-btn-schliessen').trigger('click')
      wrapper.vm.waehleTypFuerNeueSitzung({ id: 72, name: 'Typ B' })
      wrapper.vm.neueSitzungVerknuepfungId = 92
      await wrapper.vm.$nextTick()
      fertig({ data: { id: 901, titel: 'Angelegte Sitzung A', datum: '2026-11-12' } })
      await flushPromises()
      const verknuepfungen = axios.post.mock.calls.filter(([url]) => url.endsWith('/verknuepfen'))
      expect(verknuepfungen.map(([, data]) => data), 'die Antwort für A verwendet die neue Verknüpfung aus B').toEqual(zielId ? [{ zielId }] : [])
      expect(wrapper.vm.gewaehlterTyp.id).toBe(72)
      expect(wrapper.vm.neueSitzungVerknuepfungId).toBe(92)
    } finally { wrapper.unmount() }
  })

  it('verwirft nach erfolgreicher Anlage nur den gespeicherten Entwurf und erhält einen inzwischen geöffneten anderen Typ (F8)', async () => {
    let fertig
    axios.post.mockImplementation(() => new Promise(resolve => { fertig = resolve }))
    const wrapper = shallowMount(Sitzungsliste, {
      props: { mitglieder: [], fraktionen: [], kommissionen: [] },
      global: { stubs: { Teleport: true, NcStub: { name: 'NcStub', template: '<button><slot /></button>' } } },
    })
    await flushPromises()
    const a = { id: 71, name: 'Typ A' }
    const b = { id: 72, name: 'Typ B' }
    wrapper.vm.waehleTypFuerNeueSitzung(a)
    await wrapper.vm.$nextTick()
    await wrapper.find('.pw-sitzung-titel-input').setValue('Angelegte Sitzung A')
    await wrapper.find('.pw-neue-sitzung-aktionen').findAll('button').find(k => k.text() === 'Erstellen').trigger('click')
    await wrapper.find('.pw-modal-kopf .pw-btn-schliessen').trigger('click')
    wrapper.vm.waehleTypFuerNeueSitzung(b)
    await wrapper.vm.$nextTick()
    await wrapper.find('.pw-sitzung-titel-input').setValue('Entwurf B')
    fertig({ data: { id: 901, titel: 'Angelegte Sitzung A', datum: '2026-11-12' } })
    await flushPromises()
    expect(wrapper.find('.pw-sitzung-titel-input').exists(), 'Antwort für A schliesst den offenen Entwurf B').toBe(true)
    expect(wrapper.find('.pw-sitzung-titel-input').element.value).toBe('Entwurf B')
    await wrapper.find('.pw-modal-kopf .pw-btn-schliessen').trigger('click')
    wrapper.vm.waehleTypFuerNeueSitzung(a)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.pw-sitzung-titel-input').element.value).toBe('Typ A')
    wrapper.unmount()
  })

  it('eine verspätete Ablehnung aus Typ A verändert weder Fehler noch Ladeanzeige der neuen Erstellung B (F8, F37)', async () => {
    const offen = []
    axios.post.mockImplementation((url, daten) => new Promise((resolve, reject) => offen.push({ url, daten, resolve, reject })))
    const wrapper = shallowMount(Sitzungsliste, {
      props: { mitglieder: [], fraktionen: [], kommissionen: [] },
      global: { stubs: { Teleport: true, NcStub: { name: 'NcStub', template: '<button><slot /></button>' } } },
    })
    const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await flushPromises()
      wrapper.vm.waehleTypFuerNeueSitzung({ id: 71, name: 'Typ A' })
      const erste = wrapper.vm.erstelleNeueSession()
      wrapper.vm.schliesseNeueSitzung()
      wrapper.vm.waehleTypFuerNeueSitzung({ id: 72, name: 'Typ B' })
      await wrapper.vm.$nextTick()
      await wrapper.find('.pw-sitzung-titel-input').setValue('Entwurf B')
      expect(wrapper.vm.neuerSitzungLaden, 'die alte Anfrage sperrt die neue Erfassung').toBe(false)
      const zweite = wrapper.vm.erstelleNeueSession()
      expect(offen).toHaveLength(2)
      const ablehnung = new Error('Erstellung A abgelehnt')
      offen[0].reject(ablehnung)
      await erste
      await wrapper.vm.$nextTick()
      // Die Ablehnung von A landet mit Stack im Browserprotokoll, wie jeder Fehler der Sitzungsliste.
      expect(protokoll).toHaveBeenCalledExactlyOnceWith('Fehler beim Erstellen der Sitzung:', ablehnung)
      expect(wrapper.vm.gewaehlterTyp.id).toBe(72)
      expect(wrapper.find('.pw-sitzung-titel-input').element.value).toBe('Entwurf B')
      expect(wrapper.find('.pw-neue-sitzung-fehler').exists()).toBe(false)
      expect(wrapper.vm.neuerSitzungLaden).toBe(true)
      expect(wrapper.find('.pw-neue-sitzung-aktionen').text()).toContain('Wird erstellt\u00a0…')
      offen[1].resolve({ data: { id: 902, titel: 'Entwurf B', datum: '2026-11-12' } })
      await zweite
      expect(wrapper.vm.neuerSitzungLaden).toBe(false)
      expect(wrapper.vm.sitzungen.some(s => s.id === 902)).toBe(true)
    } finally { protokoll.mockRestore(); wrapper.unmount() }
  })

  it('ein verspäteter Erfolg erhält den erneut geöffneten Entwurf desselben Sitzungstyps samt neuen Eingaben (F8, F37)', async () => {
    let fertig
    axios.post.mockImplementation(() => new Promise(resolve => { fertig = resolve }))
    const wrapper = shallowMount(Sitzungsliste, {
      props: { mitglieder: [], fraktionen: [], kommissionen: [] },
      global: { stubs: { Teleport: true, NcStub: { name: 'NcStub', template: '<button><slot /></button>' } } },
    })
    try {
      await flushPromises()
      const typ = { id: 71, name: 'Typ A' }
      wrapper.vm.waehleTypFuerNeueSitzung(typ)
      wrapper.vm.neueSitzungTitel = 'Gespeicherte Sitzung A'
      const erste = wrapper.vm.erstelleNeueSession()
      wrapper.vm.schliesseNeueSitzung()
      wrapper.vm.waehleTypFuerNeueSitzung(typ)
      await wrapper.vm.$nextTick()
      await wrapper.find('.pw-sitzung-titel-input').setValue('Neuer Entwurf A')
      fertig({ data: { id: 901, titel: 'Gespeicherte Sitzung A', datum: '2026-11-12' } })
      await erste
      await wrapper.vm.$nextTick()
      expect(wrapper.find('.pw-sitzung-titel-input').exists(), 'die alte Antwort schliesst die neue Erfassung desselben Typs').toBe(true)
      expect(wrapper.find('.pw-sitzung-titel-input').element.value).toBe('Neuer Entwurf A')
      expect(wrapper.vm.neuerSitzungLaden).toBe(false)
      expect(wrapper.vm.sitzungen.some(s => s.id === 901)).toBe(true)
      wrapper.vm.schliesseNeueSitzung()
      wrapper.vm.waehleTypFuerNeueSitzung(typ)
      expect(wrapper.vm.neueSitzungTitel).toBe('Neuer Entwurf A')
    } finally { wrapper.unmount() }
  })

})
