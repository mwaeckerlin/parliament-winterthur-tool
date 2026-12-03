import { describe, it, expect, vi, beforeEach } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import axios from '@nextcloud/axios'
import Mitgliederliste from '../components/Mitgliederliste.vue'
import Vorstoesseliste from '../components/Vorstoesseliste.vue'
import Stadtratsbeschluesseliste from '../components/Stadtratsbeschluesseliste.vue'
import Sitzungstypenliste from '../components/Sitzungstypenliste.vue'

vi.mock('../realtime', () => ({ subscribeRealtime: () => vi.fn() }))
vi.mock('@nextcloud/auth', () => ({ getCurrentUser: () => ({ uid: 'u', displayName: 'U' }) }))

/**
 * Die Suche jeder Ansicht greift in alles, was die Ansicht vom Eintrag zeigt,
 * nicht nur in Name oder Titel.
 */
function antwortenMit(daten) {
  axios.get.mockReset().mockImplementation((url) => {
    const u = String(url)
    const treffer = Object.keys(daten).find((ende) => u.endsWith(ende))
    return Promise.resolve({ data: treffer ? daten[treffer] : [] })
  })
}

describe('Suche über alles, was die Ansicht zeigt', () => {
  beforeEach(() => {
    window.PARLWIN_CONFIG = { statusKuerzel: [] }
    antwortenMit({})
  })

  it('Mitglieder: findet ein Mitglied über seine Kommission', async () => {
    const w = shallowMount(Mitgliederliste, {
      props: {
        mitglieder: [
          { id: 1, externId: 'e1', vorname: 'Anna', name: 'Muster', aktiv: true, partei: 'A', fraktion: 'A' },
          { id: 2, externId: 'e2', vorname: 'Bea', name: 'Keller', aktiv: true, partei: 'B', fraktion: 'B' },
        ],
        fraktionen: [],
        kommissionen: [{ id: 9, name: 'Aufsichtskommission', aktiv: true, mitglieder: JSON.stringify([{ externId: 'e2', funktion: 'Mitglied' }]) }],
      },
    })
    w.vm.suche = 'aufsicht'
    await flushPromises()
    expect(w.vm.gefilterteMitglieder.map((m) => m.id)).toEqual([2])
  })

  it('Vorstösse: findet einen fremden Vorstoss über seine Herkunftsfraktion und seine Haltung', async () => {
    antwortenMit({
      '/vorstoesse': [
        { id: 1, titel: 'Velo', art: 'Motion', herkunft: 'fremde', herkunftFraktion: 'Grüne Fraktion', beschluss: 'Unterstützen', status: 'neu', zustaendigkeit: '[]' },
        { id: 2, titel: 'Strasse', art: 'Motion', herkunft: 'eigene', herkunftFraktion: '', beschluss: '', status: 'neu', zustaendigkeit: '[]' },
      ],
    })
    const w = shallowMount(Vorstoesseliste, { props: { mitglieder: [], fraktionen: [] } })
    await flushPromises()
    w.vm.suche = 'grüne'
    await flushPromises()
    expect(w.vm.gefiltert.map((v) => v.id)).toEqual([1])
    w.vm.suche = 'unterstützen'
    await flushPromises()
    expect(w.vm.gefiltert.map((v) => v.id)).toEqual([1])
  })

  it('Vorstösse: findet einen Vorstoss über ein Wort, das nur in seiner Datei steht', async () => {
    antwortenMit({
      '/vorstoesse': [
        { id: 1, titel: 'Velo', art: 'Motion', herkunft: 'eigene', status: 'neu', zustaendigkeit: '[]' },
        { id: 2, titel: 'Strasse', art: 'Motion', herkunft: 'eigene', status: 'neu', zustaendigkeit: '[]' },
      ],
      '/vorstoesse/dokumentsuche': [2],
    })
    const w = shallowMount(Vorstoesseliste, { props: { mitglieder: [], fraktionen: [] } })
    await flushPromises()
    w.vm.suche = 'Lärmgutachten'
    await flushPromises()
    expect(w.vm.gefiltert.map((v) => v.id)).toEqual([2])
    const anfrage = axios.get.mock.calls.find(([url]) => String(url).endsWith('/vorstoesse/dokumentsuche'))
    expect(anfrage[1].params.begriff).toBe('Lärmgutachten')
  })

  it('Stadtratsbeschlüsse: findet einen Beschluss über den Titel seines Dokuments und seine Notiz', async () => {
    antwortenMit({
      '/stadtratsbeschluesse': [
        { id: 1, nummer: '2026/1', titel: 'Erster', departement: 'Bau', datum: '2026-01-05', dokumente: [{ titel: 'Weisung Schulhausplanung', url: 'https://example.org/a' }], aktionen: [] },
        { id: 2, nummer: '2026/2', titel: 'Zweiter', departement: 'Bau', datum: '2026-01-06', dokumente: [], aktionen: [{ id: 5, aktionTyp: 'notiz', text: 'Fraktion prüft Lärmschutz', geloescht: false }] },
      ],
    })
    const w = shallowMount(Stadtratsbeschluesseliste)
    await flushPromises()
    w.vm.suche = 'schulhausplanung'
    await flushPromises()
    expect(w.vm.gefilterte.map((b) => b.id)).toEqual([1])
    w.vm.suche = 'lärmschutz'
    await flushPromises()
    expect(w.vm.gefilterte.map((b) => b.id)).toEqual([2])
  })

  it('Kommissionen: findet eine Kommission über die zuständige Person eines pendenten Geschäfts', async () => {
    axios.get.mockReset().mockImplementation((url, konfig) => {
      const u = String(url)
      if (u.endsWith('/kommissionen')) {
        return Promise.resolve({ data: [
          { id: 1, name: 'Aufsichtskommission', aktiv: true, mitglieder: '[]' },
          { id: 2, name: 'Sachkommission Bildung', aktiv: true, mitglieder: '[]' },
        ] })
      }
      if (u.endsWith('/geschaefte')) {
        return Promise.resolve({ data: konfig?.params?.offset ? [] : [
          { id: 7, nummer: '2026.7', titel: 'Prüfbericht', status: 'Pendent: Aufsichtskommission', hauptZustaendigePerson: 'Bea Keller', zustaendigkeiten: [{ personName: 'Bea Keller' }] },
        ] })
      }
      return Promise.resolve({ data: [] })
    })
    const Kommissionsliste = (await import('../components/Kommissionsliste.vue')).default
    const w = shallowMount(Kommissionsliste, { props: { mitglieder: [] } })
    await flushPromises()
    w.vm.suche = 'Keller'
    await flushPromises()
    expect(w.vm.gefilterteKommissionen.map((k) => k.id)).toEqual([1])
  })

  it('Sitzungstypen: findet einen Typ über seinen Ort', async () => {
    antwortenMit({
      '/sitzungstypen': [
        { id: 1, name: 'Fraktionssitzung', zweck: '', standardOrt: 'Superblock', traktanden: [], teilnehmer: [] },
        { id: 2, name: 'Klausur', zweck: '', standardOrt: 'Stadthaus', traktanden: [], teilnehmer: [] },
      ],
    })
    const w = shallowMount(Sitzungstypenliste)
    await flushPromises()
    w.vm.suche = 'superblock'
    await flushPromises()
    expect(w.vm.gefiltert.map((t) => t.id)).toEqual([1])
  })
})
