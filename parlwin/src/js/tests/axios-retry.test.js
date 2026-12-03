import { describe, it, expect, vi } from 'vitest'
import { istRetrybar, maxVersuche, wartezeit, installiereRetry } from '../axios-retry'

// Robustes Nachladen bei schlechter Leitung (F105): Lesen wird wiederholt, bis
// es klappt. Eine Änderung (POST, PUT, PATCH, DELETE), deren Antwort fehlt,
// wird nie blind noch einmal gesendet, denn der Server kann sie schon
// gespeichert haben.
describe('axios-retry', () => {
  it('wiederholt lesende Anfragen ohne Response (schlechte Leitung)', () => {
    for (const method of ['get', 'head', 'options']) {
      expect(istRetrybar({ config: { method } }), method).toBe(true)
    }
  })

  it('wiederholt eine Änderung ohne Response nie, denn der Server kann sie gespeichert haben', () => {
    for (const method of ['post', 'put', 'patch', 'delete']) {
      expect(istRetrybar({ config: { method } }), method).toBe(false)
      expect(maxVersuche({ method }), method).toBe(0)
    }
  })

  it('wiederholt Serverfehler (5xx) nur bei lesenden Anfragen', () => {
    expect(istRetrybar({ config: { method: 'get' }, response: { status: 503 } })).toBe(true)
    expect(istRetrybar({ config: { method: 'head' }, response: { status: 503 } })).toBe(true)
    expect(istRetrybar({ config: { method: 'post' }, response: { status: 503 } })).toBe(false)
  })

  it('wiederholt Client-Fehler (4xx) nie', () => {
    expect(istRetrybar({ config: { method: 'get' }, response: { status: 404 } })).toBe(false)
  })

  it('lädt unbegrenzt', () => {
    expect(maxVersuche({ method: 'get' })).toBe(Infinity)
    expect(maxVersuche({})).toBe(Infinity)
  })

  it('wachsende, gedeckelte Wartezeit', () => {
    expect(wartezeit(1)).toBeGreaterThan(0)
    expect(wartezeit(50)).toBeLessThanOrEqual(20000)
  })

  it('der Interceptor wartet und wiederholt eine fehlgeschlagene GET-Anfrage', async () => {
    vi.useFakeTimers()
    let errHandler
    const client = vi.fn().mockResolvedValue({ data: 'ok' })
    client.interceptors = { response: { use: (_ok, err) => { errHandler = err } } }
    installiereRetry(client)
    const config = { method: 'get' }
    const p = errHandler({ config })
    await vi.runAllTimersAsync()
    const res = await p
    expect(client).toHaveBeenCalledWith(config)
    expect(res.data).toBe('ok')
    vi.useRealTimers()
  })

  it('der Interceptor sendet eine Änderung mit verlorener Antwort nicht noch einmal und meldet, dass das Ergebnis unbekannt ist', async () => {
    const client = vi.fn()
    client.interceptors = { response: { use: (_ok, err) => { client._err = err } } }
    installiereRetry(client)
    const fehler = Object.assign(new Error('Network Error'), { config: { method: 'post', url: '/apps/parlwin/sitzungstypen' } })
    await expect(client._err(fehler)).rejects.toBe(fehler)
    expect(client).not.toHaveBeenCalled()
    expect(fehler.ergebnisUnbekannt).toBe(true)
    expect(fehler.message).toContain('Ergebnis')
  })

  it('der Interceptor lässt die Antwort einer abgelehnten Änderung unverändert durch', async () => {
    const client = vi.fn()
    client.interceptors = { response: { use: (_ok, err) => { client._err = err } } }
    installiereRetry(client)
    const fehler = Object.assign(new Error('Request failed'), { config: { method: 'post' }, response: { status: 422 } })
    await expect(client._err(fehler)).rejects.toBe(fehler)
    expect(fehler.ergebnisUnbekannt).toBeUndefined()
    expect(fehler.message).toBe('Request failed')
  })

  it('gibt einen 4xx-Fehler ohne Wiederholung weiter', async () => {
    const client = vi.fn()
    client.interceptors = { response: { use: (_ok, err) => { client._err = err } } }
    installiereRetry(client)
    await expect(client._err({ config: { method: 'get' }, response: { status: 404 } })).rejects.toBeDefined()
    expect(client).not.toHaveBeenCalled()
  })
})
