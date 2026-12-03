import { expect, test } from './fixtures.js'

export function druckMitschreiben() {
  window.__pwDruckAufrufe = 0
  window.__pwDruckZeitpunkte = []
  window.__pwDruckFehler = []
  window.addEventListener('error', event => window.__pwDruckFehler.push(event.message))
  window.addEventListener('unhandledrejection', event => window.__pwDruckFehler.push(String(event.reason)))
  document.addEventListener('securitypolicyviolation', event => window.__pwDruckFehler.push(event.violatedDirective))
  window.print = () => {
    window.__pwDruckAufrufe += 1
    window.__pwDruckZeitpunkte.push([...document.querySelectorAll('[data-parlwin-zeitpunkt]')].map(element => {
      const roh = element.dataset.parlwinZeitpunkt
      const iso = roh.includes('T') ? roh : roh.replace(' ', 'T') + 'Z'
      return {
        roh, text: element.textContent,
        erwartet: new Date(iso).toLocaleString('de-CH'),
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }
    }))
  }
}

export async function pruefeDruckZeitpunkte(page, anzahl, artefaktname) {
  await expect.poll(() => page.evaluate(() => window.__pwDruckAufrufe || 0), { timeout: 20_000 }).toBe(1)
  const pruefen = async () => {
    const aufrufe = await page.evaluate(() => window.__pwDruckZeitpunkte)
    expect(aufrufe.length).toBeGreaterThan(0)
    for (const aufruf of aufrufe) {
      expect(aufruf, 'Dem Druckbeginn fehlen die tatsächlich dargestellten Zeitstempel').toHaveLength(anzahl)
      for (const wert of aufruf) {
        expect(wert.roh).toMatch(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/)
        expect(wert.text).toBe(wert.erwartet)
        expect(wert.text).not.toBe(wert.roh)
      }
    }
    return aufrufe
  }
  const automatisch = await pruefen()
  await page.getByRole('button', { name: 'Als PDF speichern / drucken', exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.__pwDruckAufrufe), { timeout: 20_000 }).toBe(2)
  const manuell = await pruefen()
  expect(manuell[1].map(wert => wert.roh)).toEqual(automatisch[0].map(wert => wert.roh))
  expect(await page.evaluate(() => window.__pwDruckFehler)).toEqual([])
  if (page.context().browser().browserType().name() === 'chromium') {
    const datei = test.info().outputPath(artefaktname + '.pdf')
    await page.pdf({ path: datei, preferCSSPageSize: true, printBackground: true })
    await test.info().attach(artefaktname, { path: datei, contentType: 'application/pdf' })
    expect(await page.evaluate(() => window.__pwDruckFehler)).toEqual([])
  }
  return manuell
}
