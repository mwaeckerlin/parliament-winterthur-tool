import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import Sitzungstypenliste from '../components/Sitzungstypenliste.vue'
import axios from '@nextcloud/axios'

// «+ Neuer Typ»: Der erfasste Zweck gehört zum Request, der den Sitzungstyp
// anlegt, und steht nach dem Speichern wieder in der Maske.
describe('Sitzungstypenliste: Neuer Sitzungstyp mit Zweck', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="pw-search-slot"></div><div id="pw-filter-slot"></div>'
    axios.get.mockReset().mockResolvedValue({ data: [] })
    // Der Server legt an, was er bekommt, und liefert es mit einer Nummer zurück.
    axios.post.mockReset().mockImplementation(async (_url, koerper) => ({ data: { id: 11, ...koerper } }))
    axios.put = vi.fn().mockResolvedValue({ data: {} })
  })

  const mountFn = () => mount(Sitzungstypenliste, {
    props: { mitglieder: [], fraktionen: [], kommissionen: [] },
    attachTo: document.body,
    global: { stubs: { NcTextField: true, NcButton: true, NcLoadingIcon: true, NcCheckboxRadioSwitch: true, PwMultiSelect: true } },
  })

  it('sendet beim Anlegen den eingegebenen Zweck und zeigt ihn danach in der Maske', async () => {
    const wrapper = mountFn()
    wrapper.vm.neuerTyp()
    await wrapper.vm.$nextTick()
    wrapper.vm.bearbeitung.name = 'Fraktionssitzung'
    const zweckFeld = document.body.querySelector('textarea.pw-textarea')
    zweckFeld.value = 'Vorbereitung der Ratssitzung'
    zweckFeld.dispatchEvent(new Event('input', { bubbles: true }))
    await wrapper.vm.$nextTick()

    await wrapper.vm.speichern()
    await flushPromises()

    expect(axios.post).toHaveBeenCalledTimes(1)
    const [url, koerper] = axios.post.mock.calls[0]
    expect(url).toContain('/apps/parlwin/sitzungstypen')
    expect(koerper.name).toBe('Fraktionssitzung')
    expect(koerper.zweck, 'der eingegebene Zweck fehlt im Request').toBe('Vorbereitung der Ratssitzung')
    expect(document.body.querySelector('textarea.pw-textarea').value, 'der Zweck steht nach dem Speichern nicht mehr in der Maske').toBe('Vorbereitung der Ratssitzung')
    wrapper.unmount()
  })

  it('sendet die übrigen Felder der Maske unverändert mit', async () => {
    const wrapper = mountFn()
    wrapper.vm.neuerTyp()
    await wrapper.vm.$nextTick()
    wrapper.vm.bearbeitung.name = 'Kommissionssitzung'
    wrapper.vm.bearbeitung.standardOrt = 'Rathaus'
    wrapper.vm.bearbeitung.standardZeitVon = '18:00'
    wrapper.vm.bearbeitung.standardZeitBis = '20:00'
    wrapper.vm.bearbeitung.kalenderAnlegen = false
    wrapper.vm.bearbeitung.traktanden = [{ titel: 'Begrüssung', beschreibung: '' }]
    await wrapper.vm.speichern()
    const koerper = axios.post.mock.calls[0][1]
    expect(koerper).toMatchObject({
      name: 'Kommissionssitzung', zweck: '', standardOrt: 'Rathaus', standardZeitVon: '18:00', standardZeitBis: '20:00',
      kalenderAnlegen: false, traktanden: [{ titel: 'Begrüssung', beschreibung: '' }],
    })
    wrapper.unmount()
  })
})
