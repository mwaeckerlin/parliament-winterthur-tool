import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import axios from '@nextcloud/axios'
import GeschaeftDetail from '../components/GeschaeftDetail.vue'

vi.mock('../realtime', () => ({ subscribeRealtime: () => () => {} }))
const wrappers = []
const daten = id => ({ id, externId: `eigen:${id}`, titel: `Geschäft ${id}`, prioritaet: '', aktionen: [], zustaendigkeiten: [], aktuellesVotum: { id: 200 + id, text: `Votum ${id}` } })
beforeEach(() => {
  axios.get.mockReset().mockImplementation(url => Promise.resolve({ data: /\/geschaefte\/\d+$/.test(String(url)) ? daten(Number(String(url).split('/').at(-1))) : [] }))
  for (const verb of ['post', 'put', 'delete']) axios[verb].mockReset().mockResolvedValue({ data: { id: 10 } })
})
afterEach(() => {
  for (const wrapper of wrappers.splice(0)) if (wrapper.exists()) wrapper.unmount()
  vi.useRealTimers()
})
async function ansicht(id = 1) {
  const wrapper = shallowMount(GeschaeftDetail, { props: { geschaeftId: id, mitglieder: [] } })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}
function halten(verb) {
  const offen = []
  axios[verb].mockImplementation((url, body) => new Promise((resolve, reject) => offen.push({ url, body, resolve, reject })))
  return offen
}
const gemeldeteIds = wrapper => (wrapper.emitted('gespeichert') || []).map(([id]) => id)

describe('Schreibaufträge des Geschäftdetails bleiben beim ursprünglichen Geschäft', () => {
  it('archiviert ein bereits gespeichertes Votum ohne neuen Schreibauftrag weiterhin', async () => {
    const wrapper = await ansicht()
    axios.get.mockImplementation(url => Promise.resolve({ data: /\/geschaefte\/1$/.test(String(url)) ? { ...daten(1), aktuellesVotum: null } : [] }))
    await wrapper.vm.votumArchivieren()
    expect(axios.post).toHaveBeenCalledWith('/nc/apps/parlwin/geschaefte/1/votum/archivieren')
    expect(wrapper.vm.votumHtml).toBe('')
    expect(wrapper.vm.votumAktionId).toBeNull()
  })
  it('erhält die jüngste Prioritätswahl nach zwei überholten PUT-Antworten desselben Geschäfts', async () => {
    const wrapper = await ansicht()
    const offen = halten('put')
    const feld = wrapper.findComponent({ name: 'PwPrioritaetSelect' })
    feld.vm.$emit('update:modelValue', 'hoch')
    feld.vm.$emit('update:modelValue', 'tief')
    expect(offen).toHaveLength(2)
    offen[1].resolve({ data: {} })
    await flushPromises()
    expect(feld.props('modelValue')).toBe('tief')
    offen[0].resolve({ data: {} })
    await flushPromises()
    expect(feld.props('modelValue')).toBe('tief')
  })
  it('erhält die jüngste Zuständigkeitswahl vor einer alten Nachladung während PUT und einer späteren alten PUT-Antwort', async () => {
    const wrapper = await ansicht()
    await wrapper.setProps({ mitglieder: [
      { externId: 'A', vorname: 'Person', name: 'A', nextcloudUid: 'a' },
      { externId: 'B', vorname: 'Person', name: 'B', nextcloudUid: 'b' },
    ] })
    const offen = halten('put')
    const a = wrapper.vm.zustaendigOptionen.find(o => o.key === 'mitglied:A')
    const b = wrapper.vm.zustaendigOptionen.find(o => o.key === 'mitglied:B')
    const feld = wrapper.findComponent({ name: 'PwMultiSelect' })
    feld.vm.$emit('update:modelValue', [a])
    feld.vm.$emit('update:modelValue', [b])
    expect(offen).toHaveLength(2)
    let lesen
    axios.get.mockReturnValueOnce(new Promise(resolve => { lesen = resolve }))
    const nachladen = wrapper.vm._ladeZustaendigkeitenUndAktionen()
    lesen({ data: { ...daten(1), zustaendigkeiten: [{ personKey: a.key, istHaupt: true }] } })
    await nachladen
    expect(wrapper.vm.ausgewaehltePersonKeys).toEqual([b.key])
    expect(feld.props('modelValue')).toEqual([b])
    offen[1].resolve({ data: { zustaendigkeiten: [{ personKey: b.key, istHaupt: true }] } })
    await flushPromises()
    offen[0].resolve({ data: { zustaendigkeiten: [{ personKey: a.key, istHaupt: true }] } })
    await flushPromises()
    expect(wrapper.vm.ausgewaehltePersonKeys).toEqual([b.key])
    expect(wrapper.vm.geschaeft.zustaendigkeiten).toEqual([{ personKey: b.key, istHaupt: true }])
    expect(feld.props('modelValue')).toEqual([b])
  })
  it('erhält eine bestätigte Prioritätswahl vor einer bereits während ihres PUT gestarteten vollständigen Antwort', async () => {
    const wrapper = await ansicht()
    const put = halten('put')
    const get = halten('get')
    const speichern = wrapper.vm.prioritaetGewaehlt('hoch')
    const nachladen = wrapper.vm.ladeDetail()
    put[0].resolve({ data: {} })
    await speichern
    get[0].resolve({ data: { ...daten(1), prioritaet: 'tief' } })
    await nachladen
    expect(wrapper.findComponent({ name: 'PwPrioritaetSelect' }).props('modelValue')).toBe('hoch')
  })
  for (const weg of ['prioritaetGewaehlt', 'speichereZustaendigkeiten', 'stammdatenSpeichern', 'verknuepfen', 'beschlussZuruecknehmen']) {
    it(`${weg} erhält nach Wechsel Anzeige B und meldet die gespeicherte ursprüngliche ID A`, async () => {
      const wrapper = await ansicht()
      const verb = weg === 'verknuepfen' ? 'post' : weg === 'beschlussZuruecknehmen' ? 'delete' : 'put'
      const offen = halten(verb)
      const lauf = wrapper.vm[weg](weg === 'verknuepfen' ? { id: 99, titel: 'Ziel' } : 'hoch')
      await flushPromises()
      expect(offen).toHaveLength(1)
      expect(offen[0].url).toContain('/geschaefte/1')
      await wrapper.setProps({ geschaeftId: 2 })
      await flushPromises()
      const vorher = JSON.stringify(wrapper.vm.geschaeft)
      const zust = [...wrapper.vm.ausgewaehltePersonKeys]
      offen[0].resolve({ data: { id: 11, zustaendigkeiten: [{ personKey: 'personA' }], verknuepftGeschaeftId: 99, status: 'erledigt' } })
      await lauf
      expect(JSON.stringify(wrapper.vm.geschaeft)).toBe(vorher)
      expect(wrapper.vm.ausgewaehltePersonKeys).toEqual(zust)
      expect(gemeldeteIds(wrapper)).toEqual([1])
    })
  }
  it('zwei serialisierte Beschlüsse für A bleiben nach Wechsel bei A und aktualisieren dieselbe angelegte Aktion', async () => {
    const wrapper = await ansicht()
    const post = halten('post')
    const put = halten('put')
    wrapper.vm.beschlussWert = { label: 'Erster A', value: '', freitext: true }
    const erste = wrapper.vm.beschlussSpeichern()
    await flushPromises()
    wrapper.vm.beschlussWert = { label: 'Zweiter A', value: '', freitext: true }
    const zweite = wrapper.vm.beschlussSpeichern()
    await wrapper.setProps({ geschaeftId: 2 })
    await flushPromises()
    post[0].resolve({ data: { id: 41, text: 'Erster A' } })
    await erste
    await flushPromises()
    expect(post).toHaveLength(1)
    expect(put).toHaveLength(1)
    expect(put[0]).toMatchObject({ url: '/nc/apps/parlwin/geschaefte/1/beschluesse/41', body: { code: '', text: 'Zweiter A' } })
    put[0].resolve({ data: { id: 41, text: 'Zweiter A' } })
    await zweite
    expect(wrapper.vm.geschaeft.id).toBe(2)
    expect(wrapper.vm.geschaeft.aktionen).toEqual([])
    expect(wrapper.vm.beschlussAktionId).toBeNull()
    expect(gemeldeteIds(wrapper)).toEqual([1, 1])
  })
  it.each(['Neuer Beschluss C', 'Bisheriger Beschluss'])('erhält die neue Widgetwahl %s während einer gehaltenen Rücknahme und schreibt sie anschliessend', async label => {
    const wrapper = await ansicht()
    wrapper.vm.geschaeft.fraktionssitzung = { beschlussSchreibbar: true }
    wrapper.vm.geschaeft.erlaubteBeschluesse = [{ code: 'c', label: 'Beschluss C' }]
    wrapper.vm.beschlussWert = { label: 'Bisheriger Beschluss', value: '', freitext: true }
    wrapper.vm.beschlussZuletztGespeichert = '\nBisheriger Beschluss'
    await wrapper.vm.$nextTick()
    const widget = wrapper.findAllComponents({ name: 'BeschlussWidget' }).find(c => c.props('options').some(o => o.value === 'c'))
    expect(widget.props('disabled')).toBe(false)
    const entfernen = halten('delete')
    const schreiben = halten('post')
    widget.vm.$emit('update:modelValue', null)
    const ruecknahme = wrapper.vm._beschlussKette
    await flushPromises()
    expect(entfernen).toHaveLength(1)
    const wahl = { label, value: '', freitext: true }
    widget.vm.$emit('update:modelValue', wahl)
    const speichern = wrapper.vm._beschlussKette
    expect(schreiben).toHaveLength(0)
    entfernen[0].resolve({ data: { id: 40, aktionTyp: 'beschluss_zurueckgenommen' } })
    await ruecknahme
    await flushPromises()
    expect(wrapper.vm.beschlussWert).toEqual(wahl)
    expect(widget.props('modelValue')).toEqual(wahl)
    expect(schreiben).toHaveLength(1)
    expect(schreiben[0]).toMatchObject({ url: '/nc/apps/parlwin/geschaefte/1/beschluesse', body: { code: '', text: label } })
    schreiben[0].resolve({ data: { id: 41, text: label } })
    await speichern
    await wrapper.vm.$nextTick()
    expect(widget.props('modelValue')).toEqual(wahl)
    expect(wrapper.vm.beschlussAktionId).toBe(41)
    expect(wrapper.vm.geschaeft.letzterBeschluss.text).toBe(label)
  })
  it.each(['vor', 'nach'])('das Ende der Eingabesession A löscht %s dem Wechsel nach Warten keine Aktions-ID in B', async zeit => {
    const wrapper = await ansicht()
    const offen = halten('post')
    wrapper.vm.beschlussWert = { label: 'A', value: '', freitext: true }
    const speichern = wrapper.vm.beschlussSpeichern()
    await flushPromises()
    let beenden = zeit === 'vor' ? wrapper.vm.beschlussSessionBeenden() : null
    await wrapper.setProps({ geschaeftId: 2 })
    await flushPromises()
    wrapper.vm.beschlussAktionId = 202
    if (!beenden) beenden = wrapper.vm.beschlussSessionBeenden()
    offen[0].resolve({ data: { id: 41 } })
    await speichern
    await beenden
    expect(wrapper.vm.beschlussAktionId).toBe(202)
  })
  it('ein Votum-Timer speichert nach dem Geschäftswechsel den zuvor eingegebenen Text ausschliesslich für A', async () => {
    const wrapper = await ansicht()
    vi.useFakeTimers()
    wrapper.vm.votumGeaendert('Neuer Text für A')
    await wrapper.setProps({ geschaeftId: 2 })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(800)
    expect(axios.put.mock.calls.filter(([url]) => String(url).endsWith('/votum'))).toEqual([['/nc/apps/parlwin/geschaefte/1/votum', { text: 'Neuer Text für A' }]])
    expect(wrapper.vm.votumHtml).toBe('Votum 2')
    expect(wrapper.vm.votumStatus).not.toBe('Gespeichert')
    expect(gemeldeteIds(wrapper)).toEqual([1])
  })
  for (const fehler of [false, true]) it(`eine verspätete Votumantwort A erhält den Editorstatus B bei ${fehler ? 'Fehler' : 'Erfolg'}`, async () => {
    const wrapper = await ansicht()
    const offen = halten('put')
    wrapper.vm.votumGeaendert('Text A')
    const speichern = wrapper.vm.votumSofortSpeichern()
    await flushPromises()
    await wrapper.setProps({ geschaeftId: 2 })
    await flushPromises()
    wrapper.vm.votumStatus = 'Status B'
    if (fehler) offen[0].reject(new Error('Speichern A abgelehnt'))
    else offen[0].resolve({ data: { id: 41 } })
    await speichern
    expect(wrapper.vm.votumHtml).toBe('Votum 2')
    expect(wrapper.vm.votumAktionId).toBe(202)
    expect(wrapper.vm.votumStatus).toBe('Status B')
    expect(wrapper.vm.votumDirty).toBe(false)
    expect(gemeldeteIds(wrapper)).toEqual(fehler ? [] : [1])
  })
  it('Archivieren bleibt nach Warten auf das Votumspeichern beim ursprünglichen A', async () => {
    const wrapper = await ansicht()
    const put = halten('put')
    const post = halten('post')
    wrapper.vm.votumGeaendert('Text A')
    const archivieren = wrapper.vm.votumArchivieren()
    await flushPromises()
    await wrapper.setProps({ geschaeftId: 2 })
    await flushPromises()
    put[0].resolve({ data: { id: 41 } })
    await flushPromises()
    expect(post[0].url).toBe('/nc/apps/parlwin/geschaefte/1/votum/archivieren')
    post[0].resolve({ data: {} })
    await archivieren
    expect(wrapper.vm.votumHtml).toBe('Votum 2')
    expect(wrapper.vm.votumAktionId).toBe(202)
    expect(gemeldeteIds(wrapper)).toEqual([1, 1])
  })
  it('eine vollständige Detailantwort erhält den noch offenen Votum-Schreibauftrag desselben Geschäfts', async () => {
    const wrapper = await ansicht()
    const put = halten('put')
    wrapper.vm.votumGeaendert('Noch offener neuer Text')
    const speichern = wrapper.vm.votumSofortSpeichern()
    await flushPromises()
    await wrapper.vm.ladeDetail()
    expect(wrapper.vm.votumHtml).toBe('Noch offener neuer Text')
    put[0].resolve({ data: { id: 41 } })
    await speichern
  })
  it('Archivieren steht vor einem später eingegebenen Votum und erhält diesen Text bis zur Bestätigung', async () => {
    const wrapper = await ansicht()
    const put = halten('put')
    const post = halten('post')
    wrapper.vm.votumGeaendert('Zu archivierender Text')
    const archivieren = wrapper.vm.votumArchivieren()
    await flushPromises()
    wrapper.vm.votumGeaendert('Neuer Text nach Archivauftrag')
    const neu = wrapper.vm.votumSofortSpeichern()
    put[0].resolve({ data: { id: 41 } })
    await flushPromises()
    expect(post).toHaveLength(1)
    expect(put).toHaveLength(1)
    post[0].resolve({ data: {} })
    await archivieren
    await flushPromises()
    expect(wrapper.vm.votumHtml).toBe('Neuer Text nach Archivauftrag')
    expect(put).toHaveLength(2)
    expect(put[1].body.text).toBe('Neuer Text nach Archivauftrag')
    put[1].resolve({ data: { id: 42 } })
    await neu
    expect(wrapper.vm.votumHtml).toBe('Neuer Text nach Archivauftrag')
    expect(wrapper.vm.votumAktionId).toBe(42)
  })
  it('ein gescheitertes Votumspeichern verhindert den Archiv-POST und erhält den Entwurf', async () => {
    const wrapper = await ansicht()
    axios.put.mockRejectedValue(new Error('Tatsächlicher Speicherausfall'))
    wrapper.vm.votumGeaendert('Noch nicht gespeicherter Text')
    await wrapper.vm.votumArchivieren()
    expect(axios.post).not.toHaveBeenCalled()
    expect(wrapper.vm.votumHtml).toBe('Noch nicht gespeicherter Text')
    expect(wrapper.vm.votumDirty).toBe(true)
    expect(wrapper.vm.votumStatus).toBe('Speichern fehlgeschlagen')
  })
  it('eine abgeschlossene Neuanlage erhält ihre ursprüngliche Zuständigkeit und öffnet keinen inzwischen gewechselten Dialog erneut', async () => {
    const wrapper = await ansicht(0)
    await wrapper.setProps({ mitglieder: [{ externId: 'autorA', vorname: 'Autor', name: 'A' }] })
    const post = halten('post')
    wrapper.vm.geschaeft.titel = 'Neues Geschäft A'
    wrapper.vm.ausgewaehltePersonKeys = ['mitglied:autorA']
    const lauf = wrapper.vm.neuesGeschaeftSpeichern()
    await flushPromises()
    await wrapper.setProps({ geschaeftId: 2 })
    await flushPromises()
    post[0].resolve({ data: { id: 99 } })
    await lauf
    expect(axios.put.mock.calls[0][0]).toBe('/nc/apps/parlwin/geschaefte/99')
    expect(axios.put.mock.calls[0][1].zustaendigkeiten[0].personName).toBe('Autor A')
    expect(wrapper.emitted('erstellt')).toBeUndefined()
    expect(gemeldeteIds(wrapper)).toEqual([99])
    expect(wrapper.vm.geschaeft.id).toBe(2)
  })
  it('eine verspätete Aktion setzt nach dem Geschäftswechsel die Scrollposition des neuen Details nicht zurück', async () => {
    const wrapper = await ansicht()
    let fertig
    const scrollen = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    try {
      const lauf = wrapper.vm._mitScrollSchutz(() => new Promise(resolve => { fertig = resolve }))
      await wrapper.setProps({ geschaeftId: 2 })
      await flushPromises()
      fertig()
      await lauf
      expect(scrollen).not.toHaveBeenCalled()
    } finally { scrollen.mockRestore() }
  })
  for (const zeit of ['vor', 'während']) for (const art of ['Votum', 'Beschluss']) {
    it(`eine ${zeit} dem ${art}-Schreiben erfasste Detailantwort erhält den bereits bestätigten neuen Text`, async () => {
      const wrapper = await ansicht()
      const get = halten('get')
      const schreib = halten(art === 'Votum' ? 'put' : 'post')
      let laden
      if (zeit === 'vor') laden = wrapper.vm.ladeDetail()
      let speichern
      if (art === 'Votum') {
        wrapper.vm.votumGeaendert('Bestätigter neuer Text')
        speichern = wrapper.vm.votumSofortSpeichern()
      } else {
        wrapper.vm.beschlussWert = { value: '', label: 'Bestätigter neuer Text', freitext: true }
        speichern = wrapper.vm.beschlussSpeichern()
      }
      await flushPromises()
      if (zeit === 'während') laden = wrapper.vm.ladeDetail()
      schreib[0].resolve({ data: { id: 41, text: 'Bestätigter neuer Text' } })
      await speichern
      get[0].resolve({ data: daten(1) })
      await laden
      if (art === 'Votum') expect(wrapper.vm.votumHtml).toBe('Bestätigter neuer Text')
      else {
        expect(wrapper.vm.beschlussWert.label).toBe('Bestätigter neuer Text')
        expect(wrapper.vm.beschlussAktionId).toBe(41)
        expect(wrapper.vm.geschaeft.aktionen.some(a => a.id === 41)).toBe(true)
        expect(wrapper.vm.geschaeft.fraktionsstatus).toBe('entschieden')
      }
    })
  }
})
