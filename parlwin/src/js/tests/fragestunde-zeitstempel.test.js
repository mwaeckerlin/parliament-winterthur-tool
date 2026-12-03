import { afterEach, expect, it, vi } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import axios from '@nextcloud/axios'
import Fragestunde from '../components/Fragestunde.vue'

vi.mock('../realtime', () => ({ subscribeRealtime: () => () => {} }))
const wrappers = []
afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  vi.unstubAllEnvs()
})

it.each([
  ['Europe/Zurich', '2026-11-09 23:30:00', '10. November 2026'],
  ['Europe/Zurich', '2026-07-09 22:30:00', '10. Juli 2026'],
  ['America/Los_Angeles', '2026-11-09 00:30:00', '8. November 2026'],
])('Fragestunde zeigt den lokalen Tag für %s %s', async (zone, erstelltAm, erwartet) => {
  vi.stubEnv('TZ', zone)
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone)
  axios.get.mockResolvedValue({ data: {
    fragestunden: [],
    fragen: [{ id: 1, erstelltAm, frage: 'Frage', status: 'neu', zeichen: 5,
      urheber: { name: 'Autor' }, einreicher: { name: '' } }],
  } })
  const wrapper = shallowMount(Fragestunde)
  wrappers.push(wrapper)
  await flushPromises()
  const eingetragen = wrapper.get('.pw-frage').findAll('.pw-data-pair').find(pair => pair.find('span').text() === 'Eingetragen')
  expect(eingetragen.get('strong').text()).toBe(erwartet)
})

it('Fragestunde behält reine Sitzungstage und Fristen unverändert', () => {
  vi.stubEnv('TZ', 'America/Los_Angeles')
  expect(Fragestunde.methods.datumLang('2026-11-09')).toBe('9. November 2026')
  expect(Fragestunde.methods.datumLang('2026-07-09')).toBe('9. Juli 2026')
  expect(Fragestunde.methods.datumLang('')).toBe('—')
})
