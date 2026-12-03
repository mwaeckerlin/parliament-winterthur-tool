import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { BUENDEL_MS, FENSTER, listeAbgleichen } from '@parlwin/nachladen.js'
import { erzeugeBestand, SEITE } from '@parlwin/geschaefte-bestand.js'

vi.mock('@nextcloud/auth', () => ({ getCurrentUser: () => ({ uid: 'store-pruefung' }) }))

describe('Listen mit mehrfach gelieferten Kennungen (F150)', () => {
  it('vereinigt doppelte neue IDs mit den letzten Werten in der zuerst gelieferten Reihenfolge', () => {
    const bestehend = { id: 1, titel: 'Eins alt' }
    const liste = [bestehend, { id: 2, titel: 'Zwei' }]
    expect(listeAbgleichen(liste, [
      { id: 3, titel: 'Drei zuerst' }, { id: 1, titel: 'Eins neu' }, { id: 3, titel: 'Drei zuletzt' },
    ])).toBe(liste)
    expect(liste.map(g => g.id)).toEqual([3, 1])
    expect(liste[0].titel).toBe('Drei zuletzt')
    expect(liste[1]).toBe(bestehend)
    expect(bestehend.titel).toBe('Eins neu')
  })

  it('entfernt bereits vorhandene doppelte IDs und erhält das erste bestehende Objekt', () => {
    const bestehend = { id: 1, titel: 'Eins zuerst' }
    const zwei = { id: 2, titel: 'Zwei' }
    const liste = [bestehend, { id: 1, titel: 'Eins doppelt' }, zwei]
    listeAbgleichen(liste, [{ id: 2, titel: 'Zwei neu' }, { id: 1, titel: 'Eins neu' }])
    expect(liste.map(g => g.id)).toEqual([2, 1])
    expect(liste[0]).toBe(zwei)
    expect(liste[1]).toBe(bestehend)
    expect(liste.map(g => g.titel)).toEqual(['Zwei neu', 'Eins neu'])
  })

  it('erhält eigene Schlüssel, Reihenfolge und Objektidentität beim normalen Abgleich', () => {
    const bestehend = { code: 'eins', titel: 'Alt' }
    const liste = [bestehend, { code: 'weg', titel: 'Entfernt' }]
    listeAbgleichen(liste, [{ code: 'zwei', titel: 'Neu' }, { code: 'eins', titel: 'Geändert' }], g => g.code)
    expect(liste.map(g => g.code)).toEqual(['zwei', 'eins'])
    expect(liste[1]).toBe(bestehend)
    expect(bestehend.titel).toBe('Geändert')
  })
})

describe('Geteilte Geschäftsliste nach Seitenverschiebung und Ladefehler (F150)', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const ereignis = async (bestand, type, payload = {}) => {
    bestand.ereignis({ type, payload })
    await vi.advanceTimersByTimeAsync(BUENDEL_MS)
    await flushPromises()
  }

  it('übernimmt verschobene Seiten genau einmal und holt währenddessen neu angelegte Geschäfte nach', async () => {
    let server = Array.from({ length: SEITE + 2 }, (_, i) => ({
      id: SEITE + 2 - i, titel: `Geschäft ${SEITE + 2 - i}`, datum: String(SEITE + 2 - i).padStart(6, '0'),
    }))
    let freigeben
    const warten = new Promise(resolve => { freigeben = resolve })
    const client = { get: vi.fn(async (_url, { params }) => {
      if (params.ids) return { data: server.filter(g => params.ids.split(',').map(Number).includes(g.id)).map(g => ({ ...g })) }
      const antwort = { data: server.slice(params.offset, params.offset + params.limit).map(g => ({ ...g })) }
      if (client.get.mock.calls.length === 1) await warten
      return antwort
    }) }
    const bestand = erzeugeBestand({ client })
    const laden = bestand.laden()
    await flushPromises()
    server.unshift({ id: SEITE + 3, titel: 'Neu zwischen den Seiten', datum: '999999' })
    server[SEITE].titel = 'Randgeschäft aktuell'
    await ereignis(bestand, 'geschaefte.updated', { id: SEITE + 3 })
    freigeben()
    await laden
    expect(bestand.zustand.geschaefte.map(g => g.id)).toEqual(server.map(g => g.id))
    expect(bestand.zustand.geschaefte.find(g => g.id === server[SEITE].id).titel).toBe('Randgeschäft aktuell')
    expect(client.get.mock.calls.map(([, { params }]) => params)).toEqual([
      { show_erledigt: 1, limit: SEITE, offset: 0 },
      { show_erledigt: 1, limit: SEITE, offset: SEITE },
      { ids: String(SEITE + 3) },
    ])
  })

  for (const [type, payload] of [
    ['geschaefte.updated', { id: 7 }], ['geschaefte.action', { id: 7, aktionTyp: 'notiz' }],
    ['sync.completed', { geschaeftIds: [7] }], ['sync.cancelled', {}], ['sync.failed', { geschaeftIds: null }],
    ['fraktionssitzung.updated', {}],
  ]) {
    it(`lädt nach endgültigem Erstladefehler bei ${type} erneut den vollständigen Bestand`, async () => {
      const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
      const client = { get: vi.fn()
        .mockRejectedValueOnce({ response: { status: 403 } })
        .mockResolvedValue({ data: [{ id: 7, titel: 'Wieder sichtbar' }, { id: 8, titel: 'Weiteres Geschäft' }] }) }
      const bestand = erzeugeBestand({ client })
      await bestand.laden()
      expect(bestand.zustand.geladen).toBe(false)
      expect(bestand.zustand.fehler).not.toBe('')
      expect(fehler).toHaveBeenCalledOnce()
      await ereignis(bestand, type, payload)
      expect(client.get).toHaveBeenCalledTimes(2)
      expect(client.get.mock.calls[1][1].params).toEqual({ show_erledigt: 1, limit: SEITE, offset: 0 })
      expect(bestand.zustand.geschaefte.map(g => g.id)).toEqual([7, 8])
      expect(bestand.zustand.geladen).toBe(true)
      expect(bestand.zustand.fehler).toBe('')
    })
  }

  it('fragt vor dem ersten angeforderten Laden trotz Geschäfts- und Syncereignissen nichts an', async () => {
    const client = { get: vi.fn().mockResolvedValue({ data: [] }) }
    const bestand = erzeugeBestand({ client })
    await ereignis(bestand, 'geschaefte.updated', { id: 7 })
    await ereignis(bestand, 'sync.completed')
    await ereignis(bestand, 'fraktionssitzung.updated')
    expect(client.get).not.toHaveBeenCalled()
  })

  it('behält nach einem Fehler ohne relevante oder mit eigenen Ereignissen den Fehler bis zum bewussten Versuch', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const client = { get: vi.fn().mockRejectedValueOnce({ response: { status: 403 } }).mockResolvedValue({ data: [{ id: 7 }] }) }
    const bestand = erzeugeBestand({ client })
    await bestand.laden()
    await ereignis(bestand, 'mitglieder.updated', { id: 7 })
    await ereignis(bestand, 'sync.completed', { geschaeftIds: [] })
    await ereignis(bestand, 'geschaefte.updated', { id: 7, _uid: 'store-pruefung', _fenster: FENSTER })
    expect(client.get).toHaveBeenCalledOnce()
    expect(bestand.zustand.fehler).not.toBe('')
    await bestand.laden({ neu: true })
    expect(client.get).toHaveBeenCalledTimes(2)
    expect(bestand.zustand.geschaefte.map(g => g.id)).toEqual([7])
    expect(bestand.zustand.fehler).toBe('')
  })

  it('behält bestehende Objekte bei einem fehlgeschlagenen vollständigen Neuladen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const client = { get: vi.fn().mockResolvedValueOnce({ data: [{ id: 7, titel: 'Erhalten' }] })
      .mockRejectedValueOnce({ response: { status: 403 } }).mockResolvedValue({ data: [{ id: 7, titel: 'Aktuell' }] }) }
    const bestand = erzeugeBestand({ client })
    await bestand.laden()
    const vorher = bestand.zustand.geschaefte[0]
    await bestand.laden({ neu: true })
    expect(bestand.zustand.geschaefte).toEqual([{ id: 7, titel: 'Erhalten' }])
    expect(bestand.zustand.geschaefte[0]).toBe(vorher)
    expect(bestand.zustand.fehler).not.toBe('')
    await bestand.laden({ neu: true })
    expect(bestand.zustand.geschaefte[0]).toBe(vorher)
    expect(vorher.titel).toBe('Aktuell')
    expect(bestand.zustand.fehler).toBe('')
  })
})
