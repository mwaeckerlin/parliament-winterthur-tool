import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import axios from '@nextcloud/axios'
import { showError } from '@nextcloud/dialogs'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NotizenListe from '../components/NotizenListe.vue'
import Aktionszeitleiste from '../components/Aktionszeitleiste.vue'
import BudgetEbeneNotizen from '../components/BudgetEbeneNotizen.vue'
import Budgetliste from '../components/Budgetliste.vue'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }))
vi.mock('@nextcloud/dialogs', () => ({ showSuccess: vi.fn(), showError: vi.fn() }))
vi.mock('@nextcloud/auth', () => ({ getCurrentUser: () => ({ uid: 'testuser' }) }))
vi.mock('../realtime', () => ({ subscribeRealtime: () => () => {} }))
const wrappers = []
const notiz = (id, text) => ({ id, text, autorUid: 'testuser', aktionTyp: 'notiz', geloescht: false })
const offen = () => {
  let resolve, reject
  const promise = new Promise((ja, nein) => { resolve = ja; reject = nein })
  return { promise, resolve, reject }
}
function liste(props = {}, provide = {}) {
  const w = shallowMount(NotizenListe, { props: { basisUrl: 'geschaefte/1', notizen: [], aktuelleUid: 'testuser', ...props }, global: { provide } })
  wrappers.push(w)
  return w
}
function neu(w, text) { w.vm.notizNeuOeffnen(); w.vm.notizEingabe(text) }
beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  axios.get.mockResolvedValue({ data: [] })
  axios.post.mockImplementation((url, body) => Promise.resolve({ data: notiz(50, body?.text) }))
  axios.put.mockImplementation((url, body) => Promise.resolve({ data: notiz(Number(url.split('/').at(-1)), body.text) }))
  axios.delete.mockResolvedValue({ data: null })
})
afterEach(() => { for (const w of wrappers.splice(0)) if (!w.vm.$.isUnmounted) w.unmount(); vi.restoreAllMocks() })

describe('Notizen: Antworten bleiben beim bestätigten Editor und Ziel', () => {
  it('erhält einen inzwischen geöffneten neuen Editor nach der Antwort der ersten Bestätigung', async () => {
    const antwort = offen()
    axios.post.mockReturnValueOnce(antwort.promise)
    const w = liste()
    neu(w, 'A')
    const gespeichert = w.vm.notizBestaetigen()
    await flushPromises()
    neu(w, 'B')
    antwort.resolve({ data: notiz(50, 'A') })
    await gespeichert
    expect(w.vm.editorOffen).toBe(true)
    expect(w.vm.aktiveNotizId).toBe(null)
    expect(w.vm.aktiveNotizText).toBe('B')
    expect(w.vm.arbeitsNotizen).toEqual([notiz(50, 'A')])
  })

  it('friert die Texte zweier schneller Speicherungen ein und verwendet nach einem POST dieselbe ID im PUT', async () => {
    const antwort = offen()
    axios.post.mockReturnValueOnce(antwort.promise)
    const w = liste()
    neu(w, 'erste Fassung')
    const erste = w.vm.notizSpeichern()
    w.vm.notizEingabe('zweite Fassung')
    const zweite = w.vm.notizSpeichern()
    w.vm.notizEingabe('noch unbestätigt')
    await flushPromises()
    antwort.resolve({ data: notiz(50, 'erste Fassung') })
    await Promise.all([erste, zweite])
    expect(axios.post.mock.calls.map(c => c[1].text)).toEqual(['erste Fassung'])
    expect(axios.put.mock.calls).toEqual([[expect.stringContaining('/geschaefte/1/notizen/50'), { text: 'zweite Fassung', kategorie: 'notiz', schluessel: '' }]])
    expect(w.vm.aktiveNotizText).toBe('noch unbestätigt')
    expect(w.vm.hatUngespeicherteAenderungen()).toBe(true)
  })

  it('erhält neue Eingaben desselben Editors während der bestätigten Speicherung und speichert sie danach per PUT', async () => {
    const antwort = offen()
    axios.post.mockReturnValueOnce(antwort.promise)
    const w = liste()
    neu(w, 'bestätigt')
    const a = w.vm.notizBestaetigen()
    await flushPromises()
    w.vm.notizEingabe('danach eingegeben')
    antwort.resolve({ data: notiz(50, 'bestätigt') })
    await a
    expect(w.vm.editorOffen).toBe(true)
    expect(w.vm.aktiveNotizText).toBe('danach eingegeben')
    expect(w.vm.aktiveNotizId).toBe(50)
    await w.vm.notizBestaetigen()
    expect(axios.post).toHaveBeenCalledTimes(1)
    expect(axios.put.mock.calls[0]).toEqual([expect.stringContaining('/notizen/50'), { text: 'danach eingegeben', kategorie: 'notiz', schluessel: '' }])
    expect(w.vm.editorOffen).toBe(false)
  })

  it('fügt eine bereits nachgeladene neu angelegte Notiz beim verspäteten POST-Abschluss nicht doppelt hinzu', async () => {
    const antwort = offen()
    axios.post.mockReturnValueOnce(antwort.promise)
    const w = liste()
    neu(w, 'bestätigt')
    const a = w.vm.notizBestaetigen()
    await flushPromises()
    await w.setProps({ notizen: [notiz(50, 'bereits nachgeladen')] })
    antwort.resolve({ data: notiz(50, 'bestätigt') })
    await a
    expect(w.vm.arbeitsNotizen).toEqual([notiz(50, 'bereits nachgeladen')])
  })

  it.each([
    ['basisUrl', 'vorstoesse/2'], ['kategorie', 'sitzungsnotiz'], ['schluessel', 'Finanzen'],
  ])('bindet ein bestätigtes Schreiben vor seiner Ausführung an %s und erhält den A-Entwurf beim Zielwechsel', async (prop, value) => {
    const antwort = offen()
    axios.post.mockReturnValueOnce(antwort.promise)
    const w = liste()
    neu(w, 'A bestätigt')
    const gespeichert = w.vm.notizSpeichern()
    w.vm.notizEingabe('A noch unbestätigt')
    await w.setProps({ [prop]: value, notizen: [notiz(80, 'B gespeichert')] })
    neu(w, 'B Entwurf')
    await flushPromises()
    expect(axios.post.mock.calls[0]).toEqual([expect.stringContaining('/geschaefte/1/notizen'), { text: 'A bestätigt', kategorie: 'notiz', schluessel: '' }])
    antwort.resolve({ data: notiz(50, 'A bestätigt') })
    await gespeichert
    expect(w.vm.arbeitsNotizen).toEqual([notiz(80, 'B gespeichert')])
    expect(w.vm.aktiveNotizText).toBe('B Entwurf')
    expect(w.emitted('geaendert')).toBeUndefined()
    await w.setProps({ [prop]: prop === 'basisUrl' ? 'geschaefte/1' : prop === 'kategorie' ? 'notiz' : '', notizen: [notiz(50, 'A bestätigt')] })
    expect(w.vm.aktiveNotizText).toBe('A noch unbestätigt')
    expect(w.vm.aktiveNotizId).toBe(50)
    expect(w.vm.hatUngespeicherteAenderungen()).toBe(true)
  })

  it('erhält Text und Editor nach einer abgelehnten Speicherung und erlaubt einen weiteren Versuch', async () => {
    axios.post.mockRejectedValueOnce(Error('synthetischer Fehler'))
    const w = liste()
    neu(w, 'ungespeichert')
    await w.vm.notizBestaetigen()
    expect(w.vm.editorOffen).toBe(true)
    expect(w.vm.aktiveNotizText).toBe('ungespeichert')
    expect(showError).toHaveBeenCalled()
    await w.vm.notizBestaetigen()
    expect(axios.post).toHaveBeenCalledTimes(2)
    expect(w.vm.editorOffen).toBe(false)
  })

  it('speichert beide gewählten Restore-Fassungen am ursprünglichen Objekt und erhält Editor B', async () => {
    const antwort = offen()
    const w = liste({ notizen: [notiz(7, 'ursprünglich')] })
    await w.vm.notizBearbeitenStarten(notiz(7, 'ursprünglich'))
    w.vm.notizEingabe('Arbeitsstand A')
    w.vm.angezeigteVersion = 'alte Fassung A'
    axios.put.mockReturnValueOnce(antwort.promise)
    const gespeichert = w.vm.notizBestaetigen()
    await flushPromises()
    neu(w, 'B')
    antwort.resolve({ data: notiz(7, 'Arbeitsstand A') })
    await gespeichert
    expect(axios.put.mock.calls.map(c => [c[0], c[1].text])).toEqual([
      [expect.stringContaining('/geschaefte/1/notizen/7'), 'Arbeitsstand A'],
      [expect.stringContaining('/geschaefte/1/notizen/7'), 'alte Fassung A'],
    ])
    expect(axios.post).not.toHaveBeenCalled()
    expect(w.vm.aktiveNotizText).toBe('B')
    expect(w.vm.editorOffen).toBe(true)
  })

  it.each([false, true])('schliesst einen inzwischen ausgeblendeten unveränderten A-Entwurf nach erfolgreicher Bestätigung mit Restore=%j', async restore => {
    const antwort = offen()
    const w = liste({ notizen: [notiz(7, 'vorher')] })
    await w.vm.notizBearbeitenStarten(notiz(7, 'vorher'))
    w.vm.notizEingabe('Arbeitsstand A')
    if (restore) w.vm.angezeigteVersion = 'alte Fassung A'
    axios.put.mockReturnValueOnce(antwort.promise)
    const a = w.vm.notizBestaetigen()
    await flushPromises()
    await w.setProps({ basisUrl: 'geschaefte/2', notizen: [] })
    neu(w, 'B bleibt unbestätigt')
    antwort.resolve({ data: notiz(7, 'Arbeitsstand A') })
    await a
    expect(w.vm.aktiveNotizText).toBe('B bleibt unbestätigt')
    await w.setProps({ basisUrl: 'geschaefte/1', notizen: [notiz(7, restore ? 'alte Fassung A' : 'Arbeitsstand A')] })
    expect(w.vm.editorOffen).toBe(false)
    await w.setProps({ basisUrl: 'geschaefte/2', notizen: [] })
    expect(w.vm.editorOffen).toBe(true)
    expect(w.vm.aktiveNotizText).toBe('B bleibt unbestätigt')
  })

  it('erhält einen seit der Restore-Bestätigung weiterbearbeiteten ausgeblendeten A-Entwurf', async () => {
    const antwort = offen()
    const w = liste({ notizen: [notiz(7, 'vorher')] })
    await w.vm.notizBearbeitenStarten(notiz(7, 'vorher'))
    w.vm.notizEingabe('Arbeitsstand A')
    w.vm.angezeigteVersion = 'alte Fassung A'
    axios.put.mockReturnValueOnce(antwort.promise)
    const a = w.vm.notizBestaetigen()
    await flushPromises()
    w.vm.notizEingabe('späterer Entwurf A')
    await w.setProps({ basisUrl: 'geschaefte/2', notizen: [] })
    neu(w, 'B')
    antwort.resolve({ data: notiz(7, 'Arbeitsstand A') })
    await a
    await w.setProps({ basisUrl: 'geschaefte/1', notizen: [notiz(7, 'alte Fassung A')] })
    expect(w.vm.editorOffen).toBe(true)
    expect(w.vm.aktiveNotizText).toBe('späterer Entwurf A')
    expect(w.vm.hatUngespeicherteAenderungen()).toBe(true)
  })

  it('bricht Restore nach gescheitertem Sichern des Arbeitsstands ab und erhält die Auswahl', async () => {
    const w = liste({ notizen: [notiz(7, 'vorher')] })
    await w.vm.notizBearbeitenStarten(notiz(7, 'vorher'))
    w.vm.notizEingabe('Arbeitsstand')
    w.vm.angezeigteVersion = 'alt'
    axios.put.mockRejectedValueOnce(Error('synthetischer Fehler'))
    await w.vm.notizBestaetigen()
    expect(axios.put).toHaveBeenCalledTimes(1)
    expect(w.vm.editorOffen).toBe(true)
    expect(w.vm.aktiveNotizText).toBe('Arbeitsstand')
    expect(w.vm.angezeigteVersion).toBe('alt')
  })

  it('erhält eine nach gesichertem Arbeitsstand abgelehnte Restore-Auswahl als ungespeichert', async () => {
    const w = liste({ notizen: [notiz(7, 'vorher')] })
    await w.vm.notizBearbeitenStarten(notiz(7, 'vorher'))
    w.vm.notizEingabe('Arbeitsstand')
    w.vm.angezeigteVersion = 'alt'
    axios.put.mockResolvedValueOnce({ data: notiz(7, 'Arbeitsstand') }).mockRejectedValueOnce(Error('synthetischer Fehler'))
    await w.vm.notizBestaetigen()
    expect(w.vm.editorOffen).toBe(true)
    expect(w.vm.aktiveNotizText).toBe('Arbeitsstand')
    expect(w.vm.angezeigteVersion).toBe('alt')
    expect(w.vm.hatUngespeicherteAenderungen()).toBe(true)
  })

  it.each(['Antwort', 'Fehler'])('übernimmt eine verspätete Revisions-%s nicht in einen anderen Editor', async ergebnis => {
    const antwort = offen()
    axios.get.mockReturnValueOnce(antwort.promise)
    const w = liste({ notizen: [notiz(7, 'A'), notiz(8, 'B')] })
    const a = w.vm.notizBearbeitenStarten(notiz(7, 'A'))
    axios.get.mockResolvedValueOnce({ data: [{ id: 81, text: 'Revision B' }] })
    await w.vm.notizBearbeitenStarten(notiz(8, 'B'))
    if (ergebnis === 'Antwort') antwort.resolve({ data: [{ id: 71, text: 'Revision A' }] })
    else antwort.reject(Error('synthetischer Fehler'))
    await a
    expect(w.vm.aktiveNotizId).toBe(8)
    expect(w.vm.aktiveNotizRevisionen).toEqual([{ id: 81, text: 'Revision B' }])
  })

  it('markiert nach einem Zielwechsel keine gleich nummerierte B-Notiz als gelöscht', async () => {
    const antwort = offen()
    axios.delete.mockReturnValueOnce(antwort.promise)
    const w = liste({ notizen: [notiz(7, 'A')] })
    const a = w.vm.notizLoeschen(notiz(7, 'A'))
    await w.setProps({ basisUrl: 'geschaefte/2', notizen: [notiz(7, 'B')] })
    antwort.resolve({ data: null })
    await a
    expect(w.vm.arbeitsNotizen).toEqual([notiz(7, 'B')])
    expect(w.emitted('geaendert')).toBeUndefined()
  })

  it('meldet eine tatsächlich erfolgreiche A-Speicherung nach Unmount über die bestehende Maske', async () => {
    const antwort = offen()
    axios.post.mockReturnValueOnce(antwort.promise)
    const melden = vi.fn()
    const w = liste({}, { parlwinGeschaeftMaske: { melden } })
    neu(w, 'A')
    const a = w.vm.notizBestaetigen()
    await flushPromises()
    w.unmount()
    antwort.resolve({ data: notiz(50, 'A') })
    await a
    expect(melden).toHaveBeenCalledWith('gespeichert', 1)
  })

  it('meldet eine verspätete Wiederherstellung ausschliesslich für A über die bestehende Maske', async () => {
    const antwort = offen()
    axios.post.mockReturnValueOnce(antwort.promise)
    const melden = vi.fn()
    const w = shallowMount(Aktionszeitleiste, { props: { basisUrl: 'geschaefte/1', aktionen: [], aktuelleUid: 'testuser' }, global: { provide: { parlwinGeschaeftMaske: { melden } } } })
    wrappers.push(w)
    const a = w.vm.notizWiederherstellen(notiz(7, 'A'))
    await w.setProps({ basisUrl: 'geschaefte/2' })
    antwort.resolve({ data: notiz(7, 'A') })
    await a
    expect(w.emitted('notiz-wiederhergestellt')).toBeUndefined()
    expect(melden).toHaveBeenCalledWith('gespeichert', 1)
  })
})

describe('Budgetnotizen: bewusster Wechsel und Schliessen erhalten Entwürfe', () => {
  async function budgetMitNotiz(mitAntrag = false) {
    const ansicht = jahr => ({ jahr: { jahr, steuerfuss: 100 }, produktegruppen: mitAntrag
      ? [{ id: 1, code: '121', name: 'Gruppe', departement: 'A', globalkredit: { soll: 100, sollVorjahr: 100 }, stellen: { soll: 1 }, produkte: [] }] : [],
    investitionen: [], antraege: mitAntrag ? [{ id: 7, bereich: 'globalbudget', zielRef: '121', betragDelta: 1, phase: 'fraktion', aktionen: [] }] : [], departemente: [], summen: {}, kommissionZuordnung: [] })
    axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith('/budget/jahre')
      ? [{ jahr: 2027 }, { jahr: 2026 }] : /\/ebene\//.test(url) ? [] : /\/budget\/202[67]$/.test(url)
        ? ansicht(Number(url.split('/').at(-1))) : [] }))
    const w = shallowMount(Budgetliste, { global: { stubs: { teleport: true, FilterPanel: false, BudgetEbeneNotizen: false, NotizenListe: false } } })
    wrappers.push(w)
    await flushPromises()
    const ebene = w.findAllComponents(BudgetEbeneNotizen)[1]
    ebene.vm.aufgeklappt({ target: { open: true } })
    await flushPromises()
    const notizen = ebene.findComponent(NotizenListe)
    neu(notizen, 'Entwurf am Budgettab')
    await notizen.vm.$nextTick()
    return { w, ebene, notizen }
  }

  it('erhält nach abgelehntem tatsächlichem Tabklick den offenen Notizentwurf', async () => {
    const { w, notizen } = await budgetMitNotiz()
    window.confirm.mockReturnValue(false)
    await w.findAll('button[role="tab"]').find(t => t.text() === 'Personalbestand').trigger('click')
    expect(window.confirm).toHaveBeenCalled()
    expect(w.vm.aktiverTab).toBe('globalbudget')
    expect(notizen.vm.aktiveNotizText).toBe('Entwurf am Budgettab')
    expect(notizen.vm.$.isUnmounted).toBe(false)
    expect(axios.post).not.toHaveBeenCalled()
  })

  it('ändert nach abgelehnter tatsächlicher Jahresauswahl weder Jahr noch Notizentwurf', async () => {
    const { w, notizen } = await budgetMitNotiz()
    window.confirm.mockReturnValue(false)
    // Im Test ist NcSelect die gemeinsame Attrappe; das Feld erkennt man an seiner Beschriftung.
    const auswahl = w.findAllComponents(NcSelect).find(c => c.attributes('input-label') === 'Budgetjahr')
    auswahl.vm.$emit('update:modelValue', { value: 2026, label: '2026' })
    await flushPromises()
    expect(window.confirm).toHaveBeenCalled()
    expect(w.vm.jahrOption.value).toBe(2027)
    expect(notizen.vm.aktiveNotizText).toBe('Entwurf am Budgettab')
    expect(notizen.vm.$.isUnmounted).toBe(false)
  })

  it('erlaubt nach bestätigtem Verwerfen weiterhin jeden Tab und jedes vorhandene Jahr ohne Notizschreibzugriff', async () => {
    const { w } = await budgetMitNotiz()
    await w.findAll('button[role="tab"]').find(t => t.text() === 'Personalbestand').trigger('click')
    expect(window.confirm).toHaveBeenCalled()
    expect(w.vm.aktiverTab).toBe('personal')
    for (const tab of w.vm.tabs) { w.vm.tabWechseln(tab.key); expect(w.vm.aktiverTab).toBe(tab.key) }
    for (const jahr of w.vm.jahrOptionen) { w.vm.jahrGewechselt(jahr); await flushPromises(); expect(w.vm.jahrOption.value).toBe(jahr.value) }
    expect(axios.post).not.toHaveBeenCalled()
    expect(axios.put).not.toHaveBeenCalled()
  })

  it('erhält nach abgelehntem Zuklappen den echten Notizeditor der Budgetebene', async () => {
    const { ebene, notizen } = await budgetMitNotiz()
    window.confirm.mockReturnValue(false)
    const target = { open: false }
    ebene.vm.aufgeklappt({ target })
    await ebene.vm.$nextTick()
    expect(target.open).toBe(true)
    expect(ebene.vm.offen).toBe(true)
    expect(notizen.vm.aktiveNotizText).toBe('Entwurf am Budgettab')
    expect(notizen.vm.$.isUnmounted).toBe(false)
  })

  it('erhält nach abgelehntem Zuklappen die echte Antragsnotiz trotz Vue-Arrayref', async () => {
    const { w } = await budgetMitNotiz(true)
    w.vm.notizenToggle(7, { target: { open: true } })
    await w.vm.$nextTick()
    const notizen = w.findAllComponents(NotizenListe).find(n => n.props('basisUrl') === 'budget/antraege/7')
    neu(notizen, 'Antragsentwurf')
    window.confirm.mockReturnValue(false)
    const target = { open: false }
    w.vm.notizenToggle(7, { target })
    await w.vm.$nextTick()
    expect(window.confirm).toHaveBeenCalled()
    expect(target.open).toBe(true)
    expect(w.vm.offeneNotizen[7]).toBe(true)
    expect(notizen.vm.aktiveNotizText).toBe('Antragsentwurf')
    expect(notizen.vm.$.isUnmounted).toBe(false)
  })

  it('öffnet das Antragsformular erst nach bewusstem Verwerfen seiner ungespeicherten Notiz', async () => {
    const { w } = await budgetMitNotiz(true)
    w.vm.notizenToggle(7, { target: { open: true } })
    await w.vm.$nextTick()
    const notizen = w.findAllComponents(NotizenListe).find(n => n.props('basisUrl') === 'budget/antraege/7')
    neu(notizen, 'Antragsentwurf')
    window.confirm.mockReturnValue(false)
    w.vm.antragBearbeiten(w.vm.ansicht.antraege[0])
    await w.vm.$nextTick()
    expect(window.confirm).toHaveBeenCalled()
    expect(w.vm.bearbeiteterAntrag).toBe(null)
    expect(notizen.vm.$.isUnmounted).toBe(false)
    window.confirm.mockReturnValue(true)
    w.vm.antragBearbeiten(w.vm.ansicht.antraege[0])
    await w.vm.$nextTick()
    expect(w.vm.bearbeiteterAntrag).toBe(7)
    expect(axios.post).not.toHaveBeenCalled()
  })
})

describe('Budgetnotizen: Laden bleibt beim Ziel und der jüngsten Anfrage', () => {
  function budget() {
    const w = shallowMount(BudgetEbeneNotizen, { props: { ebene: 'budget_departement', jahr: 2027, schluessel: 'A' } })
    wrappers.push(w)
    return w
  }
  it.each(['Antwort', 'Fehler'])('erhält die jüngsten Notizen nach einer verspäteten %s derselben Ebene', async ergebnis => {
    const antwort = offen()
    axios.get.mockReturnValueOnce(antwort.promise)
    const w = budget()
    const a = w.vm.laden()
    axios.get.mockResolvedValueOnce({ data: [notiz(8, 'jüngste')] })
    await w.vm.laden()
    if (ergebnis === 'Antwort') antwort.resolve({ data: [notiz(7, 'alt')] })
    else antwort.reject(Error('synthetischer Fehler'))
    await a
    expect(w.vm.notizen).toEqual([notiz(8, 'jüngste')])
  })
  it('übernimmt eine Antwort nach einem Schlüsselwechsel nicht ins neue Ziel', async () => {
    const antwort = offen()
    axios.get.mockReturnValueOnce(antwort.promise)
    const w = budget()
    const a = w.vm.laden()
    await w.setProps({ schluessel: 'B' })
    w.vm.notizen = [notiz(8, 'B')]
    antwort.resolve({ data: [notiz(7, 'A')] })
    await a
    expect(w.vm.notizen).toEqual([notiz(8, 'B')])
  })
  it('verändert nach Unmount keine Notizen mehr', async () => {
    const antwort = offen()
    axios.get.mockReturnValueOnce(antwort.promise)
    const w = budget()
    const vm = w.vm
    const a = vm.laden()
    w.unmount()
    antwort.resolve({ data: [notiz(7, 'A')] })
    await a
    expect(vm.notizen).toEqual([])
  })
})
