import { describe, it, expect, beforeEach } from 'vitest'
import { mount, shallowMount, flushPromises } from '@vue/test-utils'
import Vorstoesseliste from '../components/Vorstoesseliste.vue'
import { BESTAND_SCHLUESSEL, erzeugeBestand } from '../geschaefte-bestand.js'
import NotizenListe from '../components/NotizenListe.vue'
import axios from '@nextcloud/axios'

// Notizen bei Vorstössen + Verknüpfung mit einem Geschäft (Vorstufe → Geschäft),
// inkl. Titel-Ähnlichkeitssuche zum Finden des passenden Geschäfts.
describe('Vorstoesseliste — Notizen & Geschäfts-Verknüpfung', () => {
  beforeEach(() => {
    // Ziel-Container für die Filter-Teleports bereitstellen.
    document.body.innerHTML = '<div id="pw-search-slot"></div><div id="pw-filter-slot"></div>'
    axios.get.mockReset().mockResolvedValue({ data: [] })
  })

  const simple = () => shallowMount(Vorstoesseliste, { props: { mitglieder: [], fraktionen: [] } })

  // Voller Mount (rendert den Dialog-Teleport echt), damit die eingebettete
  // NotizenListe im Wrapper auffindbar ist. Schwere Fremd-Komponenten + die
  // NotizenListe selbst werden gestubbt.
  const mountFull = () => mount(Vorstoesseliste, {
    props: { mitglieder: [], fraktionen: [] },
    global: {
      stubs: {
        NotizenListe: true,
        PwWysiwyg: true,
        GeschaeftDokumente: true,
        BeschlussWidget: true,
        PwMultiSelect: true,
        NcSelect: true,
        NcTextField: true,
        NcButton: true,
        NcLoadingIcon: true,
      },
    },
  })

  // Notizen bei Vorstössen nutzen 100 % dieselbe Komponente wie bei Geschäften
  // (NotizenListe) — die Vorstoss-Ansicht verdrahtet nur basisUrl/Aktionen.
  it('bindet die geteilte NotizenListe mit der Vorstoss-basisUrl und den Aktionen ein', async () => {
    const wrapper = mountFull()
    const aktionen = [{ id: 1, aktionTyp: 'notiz', text: 'Alt', autorUid: 'u', geloescht: false }]
    wrapper.vm.bearbeiten({ id: 5, titel: 'X', aktionen })
    await wrapper.vm.$nextTick()
    const liste = wrapper.findComponent(NotizenListe)
    expect(liste.exists()).toBe(true)
    expect(liste.props('basisUrl')).toBe('vorstoesse/5')
    expect(liste.props('notizen')).toEqual(aktionen)
  })

  it('rendert die reale NotizenListe mit «+ Neue Notiz» im geöffneten Vorstoss-Dialog', async () => {
    // Wie e2e: echte NotizenListe (nur der Tiptap-Editor gestubbt), Dialog offen.
    const wrapper = mount(Vorstoesseliste, {
      props: { mitglieder: [], fraktionen: [] },
      global: {
        stubs: {
          PwWysiwyg: true, GeschaeftDokumente: true, BeschlussWidget: true,
          PwMultiSelect: true, NcSelect: true, NcTextField: true, NcButton: true, NcLoadingIcon: true,
        },
      },
    })
    wrapper.vm.bearbeiten({ id: 5, titel: 'X', herkunft: 'eigene', aktionen: [] })
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()
    expect(wrapper.findComponent(NotizenListe).exists()).toBe(true)
    // Der Dialog ist ein Teleport nach body — dort liegt die gerenderte NotizenListe.
    expect(document.querySelector('.pw-notizen-liste')).not.toBeNull()
    expect(document.body.innerHTML).toContain('+ Neue Notiz')
  })

  it('übernimmt die von NotizenListe gemeldete Liste in bearbeitung.aktionen', async () => {
    const wrapper = mountFull()
    wrapper.vm.bearbeiten({ id: 5, titel: 'X', aktionen: [] })
    await wrapper.vm.$nextTick()
    const neu = [{ id: 2, aktionTyp: 'notiz', text: 'Neu', autorUid: 'u', geloescht: false }]
    wrapper.findComponent(NotizenListe).vm.$emit('geaendert', neu)
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.bearbeitung.aktionen).toEqual(neu)
  })

  it('zeigt Änderungsaktionen in der Zeitleiste, erhält sie beim Notizspeichern und übernimmt neue Aktionen der PUT-Antwort (F68)', async () => {
    const wrapper = mountFull()
    const aenderung = { id: 10, aktionTyp: 'aenderung', aktionCode: 'angaben_geaendert', titel: 'Angaben geändert' }
    const notiz = { id: 11, aktionTyp: 'notiz', text: 'Bleibende Notiz', autorUid: 'u', geloescht: false }
    wrapper.vm.bearbeiten({ id: 5, titel: 'Vorher', aktionen: [aenderung, notiz] })
    await wrapper.vm.$nextTick()
    const liste = wrapper.findComponent(NotizenListe)
    expect(liste.props('notizen')).toEqual([notiz])
    const neu = { ...notiz, text: 'Bearbeitete Notiz' }
    liste.vm.$emit('geaendert', [neu])
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.bearbeitung.aktionen).toEqual([aenderung, neu])
    const zweite = { ...aenderung, id: 12, text: 'Titel geändert' }
    axios.put.mockResolvedValueOnce({ data: { id: 5, titel: 'Nachher', aktionen: [aenderung, neu, zweite] } })
    wrapper.vm.bearbeitung.titel = 'Nachher'
    await wrapper.vm.feldSpeichern()
    await flushPromises()
    expect(wrapper.vm.bearbeitung.aktionen).toEqual([aenderung, neu, zweite])
    expect(wrapper.findComponent({ name: 'Aktionszeitleiste' }).props('aktionen')).toEqual([aenderung, neu, zweite])
    expect(liste.props('notizen')).toEqual([neu])
    wrapper.unmount()
  })

  it('erhält nach zwei überlappenden PUTs den jüngsten Titel und beide Änderungsaktionen (F68)', async () => {
    const offen = []
    axios.put.mockImplementation((url, data) => new Promise(resolve => offen.push({ url, data, resolve })))
    const wrapper = mountFull()
    try {
      await flushPromises()
      wrapper.vm.vorstoesse = [{ id: 5, titel: 'Anfang', aktionen: [] }]
      wrapper.vm.bearbeiten(wrapper.vm.vorstoesse[0])
      wrapper.vm.bearbeitung.titel = 'Erste Änderung'
      const erste = wrapper.vm.feldSpeichern()
      wrapper.vm.bearbeitung.titel = 'Zweite Änderung'
      const zweite = wrapper.vm.feldSpeichern()
      expect(offen.map(a => [a.url, a.data.titel])).toEqual([
        ['/nc/apps/parlwin/vorstoesse/5', 'Erste Änderung'], ['/nc/apps/parlwin/vorstoesse/5', 'Zweite Änderung'],
      ])
      const a = { id: 10, aktionTyp: 'aenderung', text: 'Erste Änderung' }
      const b = { id: 11, aktionTyp: 'aenderung', text: 'Zweite Änderung' }
      offen[1].resolve({ data: { id: 5, titel: 'Zweite Änderung', aktionen: [a, b] } })
      await zweite
      offen[0].resolve({ data: { id: 5, titel: 'Erste Änderung', aktionen: [a] } })
      await erste
      expect(wrapper.vm.bearbeitung.titel).toBe('Zweite Änderung')
      expect(wrapper.vm.bearbeitung.aktionen).toEqual([a, b])
      expect(wrapper.vm.vorstoesse[0]).toMatchObject({ titel: 'Zweite Änderung', aktionen: [a, b] })
    } finally { wrapper.unmount() }
  })

  for (const geloescht of [false, true]) {
    it(`erhält eine inzwischen ${geloescht ? 'gelöschte' : 'bearbeitete'} Notiz nach einer verspäteten Feldantwort auch beim Wiederöffnen (F68)`, async () => {
      let antworten
      axios.put.mockImplementation(() => new Promise(resolve => { antworten = resolve }))
      const wrapper = mountFull()
      try {
        await flushPromises()
        const alt = { id: 10, aktionTyp: 'notiz', text: 'Vorher', geloescht: false }
        const aenderung = { id: 11, aktionTyp: 'aenderung', titel: 'Angaben geändert' }
        wrapper.vm.vorstoesse = [{ id: 5, titel: 'Anfang', aktionen: [alt] }]
        wrapper.vm.bearbeiten(wrapper.vm.vorstoesse[0])
        await wrapper.vm.$nextTick()
        wrapper.vm.bearbeitung.titel = 'Geändert'
        const speichern = wrapper.vm.feldSpeichern()
        const neu = { ...alt, text: 'Nachher', geloescht }
        const hinzu = { id: 12, aktionTyp: 'notiz', text: 'Weitere Notiz', geloescht: false }
        wrapper.findComponent(NotizenListe).vm.$emit('geaendert', [neu, hinzu])
        await wrapper.vm.$nextTick()
        antworten({ data: { id: 5, titel: 'Geändert', aktionen: [alt, aenderung] } })
        await speichern
        expect(wrapper.vm.bearbeitung.aktionen.filter(a => a.aktionTyp === 'notiz')).toEqual([neu, hinzu])
        expect(wrapper.vm.bearbeitung.aktionen).toContainEqual(aenderung)
        await wrapper.vm.schliessen()
        wrapper.vm.bearbeiten(wrapper.vm.vorstoesse[0])
        expect(wrapper.vm.bearbeitung.aktionen.filter(a => a.aktionTyp === 'notiz')).toEqual([neu, hinzu])
      } finally { wrapper.unmount() }
    })
  }

  it('bindet Schreibantworten und ihre Reihenfolge an die jeweilige Vorstoss-ID (F68)', async () => {
    const offen = []
    axios.put.mockImplementation((url, data) => new Promise(resolve => offen.push({ url, data, resolve })))
    const wrapper = mountFull()
    try {
      await flushPromises()
      wrapper.vm.vorstoesse = [{ id: 5, titel: 'A', aktionen: [] }, { id: 6, titel: 'B', aktionen: [] }]
      wrapper.vm.bearbeiten(wrapper.vm.vorstoesse[0])
      wrapper.vm.bearbeitung.titel = 'A geändert'
      const a = wrapper.vm.feldSpeichern()
      wrapper.vm.bearbeiten(wrapper.vm.vorstoesse[1])
      wrapper.vm.bearbeitung.titel = 'B geändert'
      const b = wrapper.vm.feldSpeichern()
      const aktionA = { id: 10, aktionTyp: 'aenderung', text: 'A geändert' }
      const aktionB = { id: 11, aktionTyp: 'aenderung', text: 'B geändert' }
      offen[1].resolve({ data: { id: 6, titel: 'B geändert', aktionen: [aktionB] } })
      await b
      offen[0].resolve({ data: { id: 5, titel: 'A geändert', aktionen: [aktionA] } })
      await a
      expect(wrapper.vm.bearbeitung).toMatchObject({ id: 6, titel: 'B geändert', aktionen: [aktionB] })
      expect(wrapper.vm.vorstoesse).toEqual([
        { id: 5, titel: 'A geändert', aktionen: [aktionA] }, { id: 6, titel: 'B geändert', aktionen: [aktionB] },
      ])
    } finally { wrapper.unmount() }
  })

  it('erhält einen inzwischen geöffneten neuen Entwurf nach einer älteren Schreibantwort (F68)', async () => {
    const offen = []
    axios.put.mockImplementation((url, data) => new Promise(resolve => offen.push({ url, data, resolve })))
    const wrapper = mountFull()
    try {
      await flushPromises()
      wrapper.vm.vorstoesse = [{ id: 5, titel: 'Anfang', aktionen: [] }]
      wrapper.vm.bearbeiten(wrapper.vm.vorstoesse[0])
      wrapper.vm.bearbeitung.titel = 'Erster Titel'
      const erste = wrapper.vm.feldSpeichern()
      wrapper.vm.bearbeitung.titel = 'Jüngster Titel'
      const zweite = wrapper.vm.feldSpeichern()
      offen[1].resolve({ data: { id: 5, titel: 'Jüngster Titel', aktionen: [] } })
      await zweite
      await wrapper.vm.schliessen()
      wrapper.vm.neuerVorstoss()
      wrapper.vm.bearbeitung.titel = 'Noch nicht gespeichert'
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.istEntwurf).toBe(true)
      offen[0].resolve({ data: { id: 5, titel: 'Erster Titel', aktionen: [] } })
      await erste
      expect(wrapper.vm.bearbeitung).toMatchObject({ id: 0, titel: 'Noch nicht gespeichert' })
      expect(wrapper.vm.istEntwurf, 'die ältere Antwort markiert einen anderen neuen Entwurf als gespeichert').toBe(true)
      expect(document.querySelector('.pw-modal-kopf h3').textContent).toBe('Neuer Vorstoss')
      expect(wrapper.vm.vorstoesse[0].titel).toBe('Jüngster Titel')
    } finally { wrapper.unmount() }
  })

  it('verknüpft den Vorstoss mit einem gewählten Geschäft', async () => {
    const wrapper = simple()
    wrapper.vm.bearbeiten({ id: 5, titel: 'X' })
    let gerufen = null
    axios.post = (url, body) => { gerufen = { url, body }; return Promise.resolve({ data: { geschaeftId: 42, status: 'erledigt' } }) }

    await wrapper.vm.verknuepfen({ id: 42, titel: 'Geschäft' })
    expect(gerufen.url).toContain('/apps/parlwin/vorstoesse/5/verknuepfen')
    expect(gerufen.body).toEqual({ geschaeftId: 42 })
    expect(wrapper.vm.bearbeitung.geschaeftId).toBe(42)
    expect(wrapper.vm.bearbeitung.status).toBe('erledigt')
  })

  // F150: Das eigene Ereignis lädt nichts; die Ansicht lädt das Geschäft, das
  // die Priorität des Vorstosses übernommen hat, in der geteilten Liste selbst nach.
  it('lädt nach dem Verknüpfen das Geschäft in der geteilten Liste nach', async () => {
    let server = { id: 42, titel: 'Geschäft', status: 'Pendent', datum: '2026-01-01', prioritaet: '' }
    const bestand = erzeugeBestand({ client: { get: () => Promise.resolve({ data: [{ ...server }] }) } })
    await bestand.laden()
    const wrapper = shallowMount(Vorstoesseliste, {
      props: { mitglieder: [], fraktionen: [] },
      global: { provide: { [BESTAND_SCHLUESSEL]: bestand } },
    })
    wrapper.vm.bearbeiten({ id: 5, titel: 'X', prioritaet: 'hoch' })
    axios.post = () => {
      server = { ...server, prioritaet: 'hoch' }
      return Promise.resolve({ data: { geschaeftId: 42, status: 'erledigt' } })
    }

    await wrapper.vm.verknuepfen({ id: 42, titel: 'Geschäft' })
    await flushPromises()
    expect(bestand.zustand.geschaefte[0].prioritaet, 'die geteilte Liste zeigt die alte Priorität').toBe('hoch')
  })

  // Die Ähnlichkeitssuche steckt jetzt im GETEILTEN Verknüpfen-Dialog (kein
  // Copy-Paste; genutzt von Vorstoss→Geschäft UND eigenes→offizielles Geschäft).
  it('der geteilte Verknüpfen-Dialog sortiert Geschäfte nach Titel-Ähnlichkeit, bei Gleichstand neueste zuerst', async () => {
    axios.get.mockResolvedValue({ data: [
      { id: 1, titel: 'Ganz anderes Thema', datum: '2026-05-01' },
      { id: 2, titel: 'Mehr Velowege bauen', datum: '2026-01-02' },
      { id: 3, titel: 'Noch etwas Anderes', datum: '2026-06-01' },
    ] })
    const { default: GeschaeftVerknuepfenDialog } = await import('../components/GeschaeftVerknuepfenDialog.vue')
    const dlg = shallowMount(GeschaeftVerknuepfenDialog, { props: { titel: 'Mehr Velowege in der Stadt' } })
    await Promise.resolve()
    await Promise.resolve()
    await dlg.vm.$nextTick()
    const ids = dlg.vm.aehnliche.map(g => g.id)
    expect(ids[0]).toBe(2) // höchste Titel-Ähnlichkeit («Velowege»/«Mehr»/«Stadt»)
  })

  it('der geteilte Dialog bietet mit nurOffizielle keine eigenen Geschäfte an und schliesst sich selbst nicht ein', async () => {
    axios.get.mockResolvedValue({ data: [
      { id: 10, titel: 'Offizielles A', externId: '2026.1', datum: '2026-05-01' },
      { id: 11, titel: 'Eigenes B', externId: 'eigen:xy', datum: '2026-05-02' },
      { id: 12, titel: 'Offizielles C (selbst)', externId: '2026.2', datum: '2026-05-03' },
    ] })
    const { default: GeschaeftVerknuepfenDialog } = await import('../components/GeschaeftVerknuepfenDialog.vue')
    const dlg = shallowMount(GeschaeftVerknuepfenDialog, { props: { titel: 'x', nurOffizielle: true, ausschlussId: 12 } })
    await Promise.resolve()
    await Promise.resolve()
    await dlg.vm.$nextTick()
    const ids = dlg.vm.aehnliche.map(g => g.id)
    expect(ids).toContain(10)
    expect(ids).not.toContain(11) // eigenes ausgeblendet
    expect(ids).not.toContain(12) // Selbst-Verknüpfung ausgeschlossen
  })
})
