import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import axios from '@nextcloud/axios'
import { showError } from '@nextcloud/dialogs'
import Budgetliste from '../components/Budgetliste.vue'
import BudgetAntraegeErfassen from '../components/BudgetAntraegeErfassen.vue'
import BudgetAntraegeUebernahme from '../components/BudgetAntraegeUebernahme.vue'

vi.mock('@nextcloud/axios')

/**
 * Viele Anträge anlegen (F126, F127): Eine Zeile verschwindet erst, wenn der
 * Server ihren Antrag bestätigt hat. Eine abgelehnte Zeile bleibt mit ihrem
 * Grund stehen, und die Meldung nennt die gespeicherten und die nicht
 * gespeicherten Anträge.
 */
const POSITIONEN = [
  { value: 'pg:121', nummer: '121', label: '121 Personalamt', basis: 4000000, bereich: 'globalbudget', zielTyp: 'produktegruppe', zielRef: '121' },
  { value: 'pg:142', nummer: '142', label: '142 Stadtentwicklung', basis: 6000000, bereich: 'globalbudget', zielTyp: 'produktegruppe', zielRef: '142' },
  { value: 'pg:150', nummer: '150', label: '150 Bau', basis: 1000000, bereich: 'globalbudget', zielTyp: 'produktegruppe', zielRef: '150' },
]

const erfassen = () => mount(BudgetAntraegeErfassen, {
  props: { positionOptionen: POSITIONEN, antragstellerOptionen: [], fraktionOptionen: [], letzterAntragsteller: 'Anna Muster' },
})

function drei(w) {
  w.vm.zeilen.splice(0, w.vm.zeilen.length,
    { position: 'pg:121', mehrausgabe: false, betrag: '1000', prozent: '', begruendung: 'eins', fehler: '', unbekannt: false },
    { position: 'pg:142', mehrausgabe: false, betrag: '2000', prozent: '', begruendung: 'zwei', fehler: '', unbekannt: false },
    { position: 'pg:150', mehrausgabe: true, betrag: '3000', prozent: '', begruendung: 'drei', fehler: '', unbekannt: false })
}

describe('Erfassungstabelle meldet das Ergebnis je Zeile', () => {
  it('lässt alle Zeilen stehen, bis das Ergebnis da ist, und räumt dann nur die gespeicherten ab', async () => {
    const w = erfassen()
    drei(w)
    w.vm.alleSpeichern()
    const [[antraege, rueckmeldung]] = w.emitted('anlegen')
    expect(antraege).toHaveLength(3)
    expect(w.vm.zeilen, 'die Zeilen verschwanden vor der Antwort des Servers').toHaveLength(3)
    expect(w.vm.meldung, 'eine Erfolgsmeldung vor der Antwort des Servers').toBe('')
    rueckmeldung([{ ok: true }, { ok: false, grund: 'Der Betrag ist zu gross.' }, { ok: true }])
    await w.vm.$nextTick()
    expect(w.vm.zeilen).toHaveLength(1)
    expect(w.vm.zeilen[0].position).toBe('pg:142')
    expect(w.vm.zeilen[0].betrag).toBe('2000')
    expect(w.vm.zeilen[0].fehler).toBe('Der Betrag ist zu gross.')
    expect(w.text()).toContain('Der Betrag ist zu gross.')
    expect(w.vm.meldung).toBe('2 Anträge gespeichert, 1 nicht gespeichert (Grund in der Zeile).')
  })

  it('räumt bei lauter Erfolg alles ab und meldet die Zahl', async () => {
    const w = erfassen()
    drei(w)
    w.vm.alleSpeichern()
    w.emitted('anlegen')[0][1]([{ ok: true }, { ok: true }, { ok: true }])
    await w.vm.$nextTick()
    expect(w.vm.zeilen).toHaveLength(1)
    expect(w.vm.zeilen[0].position).toBe('')
    expect(w.vm.meldung).toBe('3 Anträge gespeichert.')
  })

  it('behandelt eine fehlende Antwort zu einer Zeile als Ergebnis unbekannt', async () => {
    const w = erfassen()
    drei(w)
    w.vm.alleSpeichern()
    w.emitted('anlegen')[0][1]([{ ok: true }])
    await w.vm.$nextTick()
    expect(w.vm.zeilen.map(z => z.position)).toEqual(['pg:142', 'pg:150'])
    expect(w.vm.meldung).toBe('1 Antrag gespeichert, 2 Ergebnis unbekannt (Zeile prüfen).')
  })

  it('behält eine Zeile, die der Benutzer während der Anfrage weiter bearbeitet hat, mit ihrer neuen Eingabe', async () => {
    const w = erfassen()
    drei(w)
    w.vm.alleSpeichern()
    const rueckmeldung = w.emitted('anlegen')[0][1]
    // Während die Anfragen laufen, ändert der Benutzer Betrag und Begründung der ersten Zeile.
    w.vm.zeilen[0].betrag = '4444'
    w.vm.zeilen[0].begruendung = 'später eingegeben'
    rueckmeldung([{ ok: true }, { ok: true }, { ok: true }])
    await w.vm.$nextTick()
    expect(w.vm.zeilen, 'die weiter bearbeitete Zeile ging verloren').toHaveLength(1)
    expect(w.vm.zeilen[0].betrag).toBe('4444')
    expect(w.vm.zeilen[0].begruendung).toBe('später eingegeben')
    expect(w.vm.meldung).toBe('3 Anträge gespeichert.')
  })

  it('trennt abgelehnt von unbekannt, zählt beide und sendet eine Zeile mit unbekanntem Ergebnis nicht noch einmal', async () => {
    const w = erfassen()
    drei(w)
    w.vm.alleSpeichern()
    w.emitted('anlegen')[0][1]([
      { ok: false, grund: 'Der Betrag ist zu gross.' },
      { ok: false, unbekannt: true, grund: 'Ergebnis unbekannt: Der Server hat den Antrag möglicherweise gespeichert.' },
      { ok: true },
    ])
    await w.vm.$nextTick()
    expect(w.vm.meldung).toBe('1 Antrag gespeichert, 1 nicht gespeichert (Grund in der Zeile), 1 Ergebnis unbekannt (Zeile prüfen).')
    expect(w.vm.zeilen.map(z => [z.position, z.unbekannt])).toEqual([['pg:121', false], ['pg:142', true]])
    expect(w.text()).toContain('Ergebnis unbekannt: Der Server hat den Antrag möglicherweise gespeichert.')
    // Nur die abgelehnte Zeile geht noch einmal hinaus; die mit unbekanntem Ergebnis bleibt zurück.
    expect(w.vm.speicherbareZeilen.map(z => z.position)).toEqual(['pg:121'])
    w.vm.alleSpeichern()
    expect(w.emitted('anlegen')[1][0]).toHaveLength(1)
    // Nach der Prüfung gibt der Benutzer die Zeile frei.
    w.vm.erneutFreigeben(w.vm.zeilen[1])
    expect(w.vm.speicherbareZeilen.map(z => z.position)).toEqual(['pg:121', 'pg:142'])
  })

  it('sendet während des Speicherns nicht noch einmal', () => {
    const w = erfassen()
    drei(w)
    w.vm.alleSpeichern()
    w.vm.alleSpeichern()
    expect(w.emitted('anlegen')).toHaveLength(1)
  })
})

describe('Übernahme aus einer Datei meldet das Ergebnis je Zeile', () => {
  const zeilen = () => [
    { zeile: 2, position: '121', betrag: '1000', begruendung: '', fehler: '', antrag: { position: 'pg:121', betragDelta: -1000 } },
    { zeile: 3, position: '142', betrag: '2000', begruendung: '', fehler: '', antrag: { position: 'pg:142', betragDelta: -2000 } },
    { zeile: 4, position: '999', betrag: '1', begruendung: '', fehler: 'Position unbekannt', antrag: null },
  ]

  it('lässt die Vorschau stehen, bis das Ergebnis da ist, und behält abgelehnte Zeilen mit ihrem Grund', async () => {
    const w = mount(BudgetAntraegeUebernahme, { props: { positionOptionen: POSITIONEN } })
    await w.setData({ geprueft: zeilen() })
    w.vm.uebernehmen()
    const [[antraege, rueckmeldung]] = w.emitted('anlegen')
    expect(antraege).toHaveLength(2)
    expect(w.vm.geprueft, 'die Vorschau verschwand vor der Antwort des Servers').toHaveLength(3)
    expect(w.vm.meldung).toBe('')
    rueckmeldung([{ ok: true }, { ok: false, grund: 'Antrag abgelehnt.' }])
    await w.vm.$nextTick()
    expect(w.vm.geprueft.map(z => z.zeile)).toEqual([3, 4])
    expect(w.text()).toContain('nicht gespeichert: Antrag abgelehnt.')
    expect(w.vm.meldung).toBe('1 Antrag gespeichert, 1 nicht gespeichert (Grund in der Vorschau).')
    // Die abgelehnte Zeile lässt sich noch einmal übernehmen.
    expect(w.vm.uebernehmbare.map(z => z.zeile)).toEqual([3])
  })

  it('lässt eine Zeile ohne Antwort als «Ergebnis unbekannt» stehen, zählt sie getrennt und übernimmt sie nicht noch einmal ohne Freigabe', async () => {
    const w = mount(BudgetAntraegeUebernahme, { props: { positionOptionen: POSITIONEN } })
    await w.setData({ geprueft: zeilen() })
    w.vm.uebernehmen()
    w.emitted('anlegen')[0][1]([{ ok: true }, { ok: false, unbekannt: true, grund: 'Ergebnis unbekannt: Der Server hat den Antrag möglicherweise gespeichert.' }])
    await w.vm.$nextTick()
    expect(w.vm.meldung).toBe('1 Antrag gespeichert, 1 Ergebnis unbekannt (Zeile prüfen).')
    expect(w.text()).toContain('Ergebnis unbekannt: Der Server hat den Antrag möglicherweise gespeichert.')
    expect(w.text()).not.toContain('nicht gespeichert: Ergebnis unbekannt')
    expect(w.vm.uebernehmbare, 'die Zeile ohne Antwort würde noch einmal gesendet').toEqual([])
    w.vm.erneutFreigeben(w.vm.geprueft.find(z => z.zeile === 3))
    expect(w.vm.uebernehmbare.map(z => z.zeile)).toEqual([3])
  })
})

describe('Budgetliste speichert Anträge einzeln und meldet jedes Ergebnis', () => {
  beforeEach(() => {
    axios.post.mockReset()
    showError.mockReset?.()
  })

  function kontext() {
    return {
      positionOptionen: POSITIONEN,
      jahrOption: { value: 2027 },
      letzterAntragsteller: '',
      aktivePhase: 'fraktion',
      ladeAnsicht: vi.fn().mockResolvedValue(undefined),
      fehlerGrund: Budgetliste.methods.fehlerGrund,
      meldeFehler: Budgetliste.methods.meldeFehler,
    }
  }
  const antrag = (position, delta) => ({ position, betragDelta: delta, herkunft: 'eigene', antragsteller: 'Anna Muster', unterstuetzer: [], begruendung: '' })

  it('gibt je Antrag das bestätigte Speichern oder den Grund der Ablehnung zurück, bevor die Aufrufer aufräumen', async () => {
    const k = kontext()
    axios.post
      .mockResolvedValueOnce({ data: {} })
      .mockRejectedValueOnce({ response: { status: 422, data: { fehler: 'Der Betrag überschreitet die Basis.' } } })
      .mockResolvedValueOnce({ data: {} })
    const rueckmeldung = vi.fn()
    const ergebnisse = await Budgetliste.methods.antraegeAnlegen.call(k, [antrag('pg:121', -1000), antrag('pg:142', -999999999), antrag('pg:150', 500), antrag('pg:unbekannt', 1)], rueckmeldung)
    expect(ergebnisse).toEqual([
      { ok: true },
      { ok: false, grund: 'Der Betrag überschreitet die Basis.' },
      { ok: true },
      { ok: false, grund: 'Die Position gibt es in diesem Budgetjahr nicht.' },
    ])
    expect(rueckmeldung).toHaveBeenCalledWith(ergebnisse)
    expect(k.ladeAnsicht, 'die Ansicht wird einmal am Ende neu geladen').toHaveBeenCalledTimes(1)
    expect(axios.post).toHaveBeenCalledTimes(3)
  })

  it('trennt eine Ablehnung mit Antwort von einer verlorenen Antwort und nennt für die verlorene kein «nicht gespeichert»', async () => {
    const k = kontext()
    axios.post
      .mockRejectedValueOnce({ response: { status: 400, data: { fehler: 'Auf eine künstliche Produktegruppe sind keine Anträge möglich' } } })
      .mockRejectedValueOnce(Object.assign(new Error('Network Error'), { ergebnisUnbekannt: true }))
      .mockRejectedValueOnce({ response: { status: 500, data: {} } })
    const ergebnisse = await Budgetliste.methods.antraegeAnlegen.call(k, [antrag('pg:121', -1), antrag('pg:142', -2), antrag('pg:150', -3)])
    expect(ergebnisse[0]).toEqual({ ok: false, grund: 'Auf eine künstliche Produktegruppe sind keine Anträge möglich' })
    expect(ergebnisse[1].ok).toBe(false)
    expect(ergebnisse[1].unbekannt).toBe(true)
    expect(ergebnisse[1].grund).toContain('Ergebnis unbekannt')
    expect(ergebnisse[1].grund).not.toContain('nicht gespeichert')
    // Ein Serverfehler (Status 500) ist keine Ablehnung: Der Server kann gespeichert haben.
    expect(ergebnisse[2].ok).toBe(false)
    expect(ergebnisse[2].unbekannt).toBe(true)
    expect(ergebnisse[2].grund).toContain('Ergebnis unbekannt')
  })

  it('meldet jeder Zeile «nichts gesendet», wenn das Budgetjahr nicht geladen ist, und ruft die Rückmeldung trotzdem auf', async () => {
    const k = { ...kontext(), jahrOption: null }
    const rueckmeldung = vi.fn()
    const ergebnisse = await Budgetliste.methods.antraegeAnlegen.call(k, [antrag('pg:121', -1), antrag('pg:142', -2)], rueckmeldung)
    expect(ergebnisse).toHaveLength(2)
    expect(ergebnisse.every(e => e.ok === false && !e.unbekannt && e.grund.includes('nichts gesendet'))).toBe(true)
    expect(rueckmeldung).toHaveBeenCalledWith(ergebnisse)
    expect(axios.post).not.toHaveBeenCalled()
  })

  it('behandelt eine abgebrochene Anfrage ohne Antwort als Ergebnis unbekannt, denn der Server kann den Antrag schon gespeichert haben', async () => {
    const k = kontext()
    axios.post.mockRejectedValueOnce(Object.assign(new Error('canceled'), { code: 'ERR_CANCELED' }))
    const [ergebnis] = await Budgetliste.methods.antraegeAnlegen.call(k, [antrag('pg:121', -1000)])
    expect(ergebnis.ok).toBe(false)
    expect(ergebnis.unbekannt, 'ein Abbruch ohne Antwort ist kein bewiesenes Nichtspeichern').toBe(true)
    expect(ergebnis.grund).toContain('Ergebnis unbekannt')
    expect(ergebnis.grund).not.toContain('nicht gespeichert')
  })

  it('bindet jeden Antrag an Jahr, Position und Phase beim Aufruf, auch wenn der Benutzer während der ersten Anfrage wechselt', async () => {
    const k = kontext()
    axios.post.mockImplementation(async () => {
      // Der Benutzer wechselt Budgetjahr, Phase und Auswahl, während die erste Anfrage läuft.
      k.jahrOption = { value: 2030 }
      k.aktivePhase = 'sitzung'
      k.positionOptionen = []
      k.letzterAntragsteller = 'Jemand Anderes'
      return { data: {} }
    })
    const ergebnisse = await Budgetliste.methods.antraegeAnlegen.call(k, [antrag('pg:121', -1000), antrag('pg:142', -2000)])
    expect(ergebnisse).toEqual([{ ok: true }, { ok: true }])
    expect(axios.post).toHaveBeenCalledTimes(2)
    for (const [url, daten] of axios.post.mock.calls) {
      expect(url, 'ein Antrag ging in ein anderes Jahr').toContain('/budget/2027/antraege')
      expect(daten.phase, 'ein Antrag bekam eine andere Phase').toBe('fraktion')
    }
    expect(axios.post.mock.calls.map(([, d]) => d.zielRef)).toEqual(['121', '142'])
    expect(axios.post.mock.calls.map(([, d]) => d.betragDelta)).toEqual([-1000, -2000])
  })

  it('meldet das Ergebnis auch, wenn das Neuladen der Ansicht scheitert', async () => {
    const k = kontext()
    k.ladeAnsicht = vi.fn().mockRejectedValue(new Error('offline'))
    axios.post.mockResolvedValue({ data: {} })
    const rueckmeldung = vi.fn()
    await expect(Budgetliste.methods.antraegeAnlegen.call(k, [antrag('pg:121', -1)], rueckmeldung)).rejects.toThrow('offline')
    expect(rueckmeldung).toHaveBeenCalledWith([{ ok: true }])
  })
})
