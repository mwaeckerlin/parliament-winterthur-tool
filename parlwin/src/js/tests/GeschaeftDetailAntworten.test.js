import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import axios from '@nextcloud/axios'
import GeschaeftDetail from '../components/GeschaeftDetail.vue'

vi.mock('../realtime', () => ({ subscribeRealtime: () => () => {} }))
const wrappers = []
const wege = ['_ladeAktionenNur', '_ladeZustaendigkeitenUndAktionen']
const geschaeft = (id, text) => ({ id, titel: `Geschäft ${id}`, aktionen: [{ id: id * 10, aktionTyp: 'notiz', text, geloescht: false }], zustaendigkeiten: [{ personKey: `person${id}`, istHaupt: true }] })
beforeEach(() => {
  axios.get.mockReset().mockImplementation(url => Promise.resolve({ data: /\/geschaefte\/\d+$/.test(String(url)) ? geschaeft(Number(String(url).split('/').at(-1)), 'Anfang') : [] }))
})
afterEach(() => { for (const wrapper of wrappers.splice(0)) if (wrapper.exists()) wrapper.unmount() })
async function ansicht() {
  const wrapper = shallowMount(GeschaeftDetail, { props: { geschaeftId: 1, mitglieder: [] } })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}
function halten() {
  const offen = []
  axios.get.mockImplementation(url => /\/geschaefte\/\d+$/.test(String(url))
    ? new Promise((resolve, reject) => offen.push({ url, resolve, reject })) : Promise.resolve({ data: [] }))
  return offen
}
describe('Geschäftdetail bindet Nachladeantworten an Geschäft und Anfrage', () => {
  for (const weg of wege) {
    it(`${weg} erhält nach tatsächlichem Propwechsel den Inhalt des neuen Geschäfts`, async () => {
      const wrapper = await ansicht()
      const offen = halten()
      const alt = wrapper.vm[weg]()
      await wrapper.setProps({ geschaeftId: 2 })
      offen[1].resolve({ data: geschaeft(2, 'Geschäft B') })
      await flushPromises()
      const eingabe = { label: 'Ungespeichert B', value: '', freitext: true }
      wrapper.vm.beschlussWert = eingabe
      offen[0].resolve({ data: geschaeft(1, 'Verspätet A') })
      await alt
      expect(wrapper.vm.geschaeft.id).toBe(2)
      expect(wrapper.findComponent({ name: 'NotizenListe' }).props('notizen')[0].text).toBe('Geschäft B')
      expect(wrapper.vm.ausgewaehltePersonKeys).toEqual(['person2'])
      expect(wrapper.vm.beschlussWert).toEqual(eingabe)
    })
    it(`${weg} ignoriert einen alten Fehler nach dem Geschäftswechsel`, async () => {
      const wrapper = await ansicht()
      const offen = halten()
      const alt = wrapper.vm[weg]()
      await wrapper.setProps({ geschaeftId: 2 })
      offen[1].resolve({ data: geschaeft(2, 'Geschäft B') })
      await flushPromises()
      const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        offen[0].reject(new Error('Überholte Anfrage A'))
        await alt
        expect(fehler).not.toHaveBeenCalled()
        expect(wrapper.vm.geschaeft.id).toBe(2)
      } finally { fehler.mockRestore() }
    })
  }
  for (const zuerst of wege) for (const zuletzt of wege) {
    it(`${zuerst} erhält die jüngste gemeinsame Antwort aus ${zuletzt}`, async () => {
      const wrapper = await ansicht()
      const offen = halten()
      const alt = wrapper.vm[zuerst]()
      const neu = wrapper.vm[zuletzt]()
      offen[1].resolve({ data: geschaeft(1, 'Jüngste Aktion') })
      await neu
      offen[0].resolve({ data: geschaeft(1, 'Überholte Aktion') })
      await alt
      await wrapper.vm.$nextTick()
      expect(wrapper.findComponent({ name: 'NotizenListe' }).props('notizen')[0].text).toBe('Jüngste Aktion')
    })
  }
  for (const weg of ['ladeDetail', 'ladeVerknuepfteVorstoesse', 'ladeVerknuepfteEigene']) {
    for (const wechsel of [false, true]) it(`${weg} erhält ${wechsel ? 'das neue Geschäft' : 'die jüngste Antwort desselben Geschäfts'}`, async () => {
      const wrapper = await ansicht()
      const offen = []
      const daten = (id, text) => weg === 'ladeDetail' ? geschaeft(id, text) : [{ id, titel: text }]
      const ziel = url => weg === 'ladeDetail' ? /\/geschaefte\/\d+$/.test(url)
        : weg === 'ladeVerknuepfteVorstoesse' ? /\/vorstoesse\/geschaeft\/\d+$/.test(url) : /\/verknuepfte-eigene$/.test(url)
      axios.get.mockImplementation(url => ziel(String(url)) ? new Promise(resolve => offen.push(resolve))
        : Promise.resolve({ data: /\/geschaefte\/\d+$/.test(String(url)) ? geschaeft(2, 'Geschäft B') : [] }))
      const alt = wrapper.vm[weg]()
      if (wechsel) {
        await wrapper.setProps({ geschaeftId: 2 })
        await flushPromises()
      }
      const neu = wechsel ? null : wrapper.vm[weg]()
      expect(offen).toHaveLength(2)
      offen[1]({ data: daten(wechsel ? 2 : 1, 'Jüngster Stand') })
      if (neu) await neu
      await flushPromises()
      offen[0]({ data: daten(1, 'Überholter Stand') })
      await alt
      if (weg === 'ladeDetail') {
        expect(wrapper.vm.geschaeft.id).toBe(wechsel ? 2 : 1)
        expect(wrapper.vm.geschaeft.aktionen[0].text).toBe('Jüngster Stand')
      } else {
        const liste = weg === 'ladeVerknuepfteVorstoesse' ? wrapper.vm.verknuepfteVorstoesse : wrapper.vm.verknuepfteEigene
        expect(liste).toEqual([{ id: wechsel ? 2 : 1, titel: 'Jüngster Stand' }])
      }
    })
  }
  for (const weg of wege) it(`eine alte vollständige Antwort erhält die neueren gemeinsamen Felder aus ${weg}`, async () => {
    const wrapper = await ansicht()
    const offen = halten()
    const alt = wrapper.vm.ladeDetail()
    const neu = wrapper.vm[weg]()
    offen[1].resolve({ data: geschaeft(1, 'Neuere Teilantwort') })
    await neu
    offen[0].resolve({ data: geschaeft(1, 'Alte vollständige Antwort') })
    await alt
    expect(wrapper.vm.geschaeft.aktionen[0].text).toBe('Neuere Teilantwort')
    expect(wrapper.vm.ausgewaehltePersonKeys).toEqual(['person1'])
  })
  it('eine vollständige Nachladung erhält ungespeicherten Beschluss und Votum desselben Geschäfts', async () => {
    const wrapper = await ansicht()
    const offen = halten()
    const lauf = wrapper.vm.ladeDetail()
    const beschluss = { label: 'Ungespeicherter Beschluss', value: '', freitext: true }
    wrapper.vm.beschlussWert = beschluss
    wrapper.vm.votumHtml = 'Noch nicht gespeichertes Votum'
    wrapper.vm.votumDirty = true
    offen[0].resolve({ data: geschaeft(1, 'Neu geladen') })
    await lauf
    expect(wrapper.vm.beschlussWert).toEqual(beschluss)
    expect(wrapper.vm.votumHtml).toBe('Noch nicht gespeichertes Votum')
    expect(wrapper.vm.votumDirty).toBe(true)
  })
})
