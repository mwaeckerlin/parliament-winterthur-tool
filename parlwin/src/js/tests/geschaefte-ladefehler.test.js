import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import axios from '@nextcloud/axios'
import Geschaeftsliste from '../components/Geschaeftsliste.vue'
import Kommissionsliste from '../components/Kommissionsliste.vue'
import Sitzungsliste from '../components/Sitzungsliste.vue'

const ansichten = [
  ['Geschäfte', Geschaeftsliste, 'geschaefte'],
  ['Kommissionen', Kommissionsliste, 'geschaefte'],
  ['Sitzungen', Sitzungsliste, 'geschaefteAlle'],
]
let protokoll
beforeEach(() => {
  document.body.innerHTML = '<div id="pw-search-slot"></div><div id="pw-filter-slot"></div>'
  protokoll = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { protokoll.mockRestore() })

describe('Geteilte Geschäftsliste: sichtbarer Ladefehler und erneuter Versuch (F105, F150)', () => {
  for (const [name, komponente, feld] of ansichten) for (const vorherGeladen of [false, true]) {
    it(`${name} zeigt ${vorherGeladen ? 'nach vorhandenem Bestand' : 'beim ersten Laden'} den tatsächlichen Fehler und lädt nach Erneut versuchen sichtbar neu (F150)`, async () => {
      const vorher = [{ id: 7, titel: 'Vorhandenes Geschäft', status: 'Pendent', kommission: 'Aufsichtskommission' }]
      const nachher = [{ ...vorher[0], titel: 'Nach erneutem Versuch geladen' }]
      let abgelehnt = !vorherGeladen
      let halten = false
      let freigeben
      let anfragen = 0
      const fehler = Object.assign(new Error('Zugriff abgelehnt'), { response: { status: 403 } })
      axios.get.mockReset().mockImplementation(url => {
        const u = String(url)
        if (u.endsWith('/geschaefte')) {
          anfragen++
          if (abgelehnt) return Promise.reject(fehler)
          return halten ? new Promise(resolve => { freigeben = () => resolve({ data: nachher }) }) : Promise.resolve({ data: vorher })
        }
        if (u.endsWith('/kommissionen')) return Promise.resolve({ data: [{ id: 1, name: 'Aufsichtskommission', aktiv: true, mitglieder: '[]' }] })
        if (u.endsWith('/sitzungen')) return Promise.resolve({ data: [{ id: 5, datum: '2099-01-01', titel: 'Fraktionssitzung' }] })
        return Promise.resolve({ data: [] })
      })
      const w = shallowMount(komponente)
      try {
        await flushPromises()
        if (name === 'Sitzungen') await w.vm.ladeGeschaefteAlle()
        if (vorherGeladen) {
          expect(w.vm[feld]).toEqual(vorher)
          abgelehnt = true
          await w.vm.bestand.laden({ neu: true })
          await flushPromises()
        }
        expect(protokoll).toHaveBeenCalledWith('Fehler beim Laden der Geschäfte:', fehler)
        expect(w.find('[role="alert"]').exists(), 'der Fehler des tatsächlichen Bestands bleibt unsichtbar').toBe(true)
        expect(w.find('[role="alert"]').text()).toContain('Die Geschäfte liessen sich nicht laden.')
        expect(w.vm[feld]).toEqual(vorherGeladen ? vorher : [])
        const wiederholen = w.findAll('button').find(b => b.text() === 'Erneut versuchen')
        expect(wiederholen, 'der tatsächliche Rückweg fehlt').toBeTruthy()
        const davor = anfragen
        abgelehnt = false
        halten = true
        await wiederholen.trigger('click')
        expect(anfragen).toBe(davor + 1)
        expect(wiederholen.attributes('disabled')).toBeDefined()
        freigeben()
        await flushPromises()
        expect(w.find('[role="alert"]').exists()).toBe(false)
        expect(w.vm[feld]).toEqual(nachher)
        if (name !== 'Sitzungen') expect(w.text()).toContain('Nach erneutem Versuch geladen')
      } finally {
        freigeben?.()
        w.unmount()
      }
    })
  }
})
