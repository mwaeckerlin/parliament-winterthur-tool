import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import NotizenListe from '../components/NotizenListe.vue'
import Aktionszeitleiste from '../components/Aktionszeitleiste.vue'
import GeschaeftDetail from '../components/GeschaeftDetail.vue'
import Geschaeftsliste from '../components/Geschaeftsliste.vue'
import Sitzungsliste from '../components/Sitzungsliste.vue'
import PwAmtlicheDokumente from '../components/PwAmtlicheDokumente.vue'

const wrappers = []
afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

function zeitzone(zone) {
  vi.stubEnv('TZ', zone)
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone)
}

function anzeigen(wert, datum, uhrzeit) {
  const notizen = mount(NotizenListe, {
    props: {
      basisUrl: 'geschaefte/1', readonly: true,
      notizen: [{ id: 1, erstelltAm: wert, text: 'Notiz', autorName: 'Autor', geloescht: false }],
    },
  })
  wrappers.push(notizen)
  expect(notizen.get('.pw-notiz-datum').text()).toBe(`${datum} ${uhrzeit}`)
  const aktionen = mount(Aktionszeitleiste, {
    props: { aktionen: [{ id: 1, aktionTyp: 'aenderung', erstelltAm: wert, titel: 'Angaben geändert' }] },
  })
  wrappers.push(aktionen)
  expect(aktionen.get('.pw-timeline-datum-tag').text()).toBe(datum)
  expect(aktionen.get('.pw-timeline-datum-uhrzeit').text()).toBe(uhrzeit)
  const detail = GeschaeftDetail.methods.formatiereZeitpunkt(wert)
  expect(detail).toContain(datum)
  expect(detail).toContain(uhrzeit)
}

describe('Zeitstempel lokal anzeigen', () => {
  it.each([
    ['Winter', '2026-11-09 16:31:00', '9.11.2026', '17:31'],
    ['Sommer', '2026-07-09 16:31:00', '9.7.2026', '18:31'],
    ['vor Sommerzeitbeginn', '2026-03-29 00:59:00', '29.3.2026', '01:59'],
    ['nach Sommerzeitbeginn', '2026-03-29 01:00:00', '29.3.2026', '03:00'],
    ['vor Sommerzeitende', '2026-10-25 00:30:00', '25.10.2026', '02:30'],
    ['nach Sommerzeitende', '2026-10-25 01:30:00', '25.10.2026', '02:30'],
    ['Tageswechsel Winter', '2026-11-09 23:30:00', '10.11.2026', '00:30'],
    ['Tageswechsel Sommer', '2026-07-09 22:30:00', '10.7.2026', '00:30'],
  ])('%s verwendet die Zeitzone des Zeitpunkts', (_, wert, datum, uhrzeit) => {
    zeitzone('Europe/Zurich')
    anzeigen(wert, datum, uhrzeit)
  })

  it.each([
    ['2026-07-01T12:00:00Z', '2025-01-09 16:31:00', '9.1.2025', '17:31'],
    ['2026-01-01T12:00:00Z', '2025-07-09 16:31:00', '9.7.2025', '18:31'],
  ])('historischer Zeitpunkt %s beeinflusst den aktuellen Offset nicht', (jetzt, wert, datum, uhrzeit) => {
    zeitzone('Europe/Zurich')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(jetzt))
    anzeigen(wert, datum, uhrzeit)
  })

  it.each([
    ['2026-11-09T16:31:00Z', '9.11.2026', '17:31'],
    ['2026-11-09T17:31:00+01:00', '9.11.2026', '17:31'],
    ['2026-07-09T18:31:00+02:00', '9.7.2026', '18:31'],
    ['2026-07-09T12:31:00-04:00', '9.7.2026', '18:31'],
    ['2026-11-09T22:01:00+05:30', '9.11.2026', '17:31'],
    ['2026-11-09T16:31:00+00:00', '9.11.2026', '17:31'],
  ])('expliziter Offset bleibt erhalten: %s', (wert, datum, uhrzeit) => {
    zeitzone('Europe/Zurich')
    anzeigen(wert, datum, uhrzeit)
  })

  it('verwendet die lokale Browserzeitzone auch ausserhalb der Schweiz', () => {
    zeitzone('America/Los_Angeles')
    anzeigen('2026-11-09 16:31:00', '9.11.2026', '08:31')
  })

  it('reine Datumswerte behalten den Kalendertag in allen betroffenen Anzeigen', () => {
    zeitzone('America/Los_Angeles')
    const datum = '2026-11-09'
    for (const component of [NotizenListe, Aktionszeitleiste, GeschaeftDetail, Geschaeftsliste]) {
      expect(component.methods.formatieredatum(datum)).toBe('9.11.2026')
    }
    expect(PwAmtlicheDokumente.methods.formatiereDatum(datum)).toBe('9.11.2026')
    expect(Sitzungsliste.methods.formatieredatum(datum)).toBe('Montag, 9. November 2026')
    expect(Sitzungsliste.methods.formatieredatumKurz(datum)).toBe('09.11.26')
    expect(Geschaeftsliste.methods.formatieredatumKurz(datum)).toBe('09.11.26')
  })
})
