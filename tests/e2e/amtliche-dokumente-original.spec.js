import crypto from 'node:crypto'
import { chromium, firefox } from '@playwright/test'
import { test, expect, sperreVorAllem } from './fixtures.js'
import { login } from './anmeldung.js'

// Die Sperre aus sperre.js steht vor jedem anderen `beforeAll` dieser Datei,
// weil schon ein `beforeAll` globale Einstellungen schreiben kann.
test.beforeAll(sperreVorAllem)

/**
 * Das Original-PDF der amtlichen Dokumente (F121): Die Synchronisation legt die
 * Datei der Quelle ab, die App liefert sie angemeldeten Benutzern als PDF aus,
 * und das aufgeklappte Dokument zeigt sie im Betrachter des Browsers.
 */

const BASE_URL = process.env.PARLWIN_BASE_URL || 'http://nextcloud-nginx:8080'
const API = `${BASE_URL}/index.php/apps/parlwin`
const U1 = { name: process.env.PW_U1 || 'parlwin_praesidium', pass: process.env.PW_P1 || '' }

const sha = (puffer) => crypto.createHash('sha256').update(puffer).digest('hex')

/** Ein Geschäft unter den 500 neuesten mit einem gespeicherten Original. */
async function geschaeftMitOriginal(page) {
  const antwort = await page.request.get(`${API}/geschaefte?show_erledigt=1&limit=2000`, { headers: { 'OCS-APIRequest': 'true' } })
  expect(antwort.ok()).toBeTruthy()
  const liste = await antwort.json()
  const geschaeft = liste.slice(0, 500).find((g) => g.nummer && (g.amtlicheDokumente || []).some((d) => d.hatOriginal))
  expect(geschaeft, 'kein Geschäft mit einem gespeicherten Original-PDF').toBeTruthy()
  return { geschaeft, dokument: geschaeft.amtlicheDokumente.find((d) => d.hatOriginal) }
}

test.describe('Amtliche Dokumente: Original-PDF (F121)', () => {
  test.use({ viewport: { width: 1600, height: 1000 } })

  test('Das Original kommt als PDF der Quelle, inline, und ohne Anmeldung nicht', async ({ page, browser }) => {
    expect(U1.pass, `Passwort für ${U1.name} fehlt`).not.toBe('')
    await login(page, U1)
    await page.goto(`${API}/`)
    await page.waitForSelector('.pw-view-content', { timeout: 30_000 })
    const { geschaeft, dokument } = await geschaeftMitOriginal(page)
    const pfad = `/geschaefte/${geschaeft.id}/amtliche-dokumente/${dokument.id}/original`

    const antwort = await page.request.get(`${API}${pfad}`)
    expect(antwort.status()).toBe(200)
    expect(antwort.headers()['content-type']).toMatch(/^application\/pdf/)
    expect(antwort.headers()['content-disposition']).toMatch(/^inline;/)
    const pdf = await antwort.body()
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    // Dieselben Bytes wie die Quelle, von der die Synchronisation es geholt hat.
    const quelle = await page.request.get(dokument.url)
    expect(quelle.ok(), `die Quelle ${dokument.url} antwortet nicht`).toBeTruthy()
    expect(sha(pdf), 'das gespeicherte Original weicht von der Quelle ab').toBe(sha(await quelle.body()))

    // Über ein anderes Geschäft kommt das Dokument nicht.
    const fremd = await page.request.get(`${API}/geschaefte/${geschaeft.id + 1000000}/amtliche-dokumente/${dokument.id}/original`)
    expect(fremd.status()).toBe(404)

    // Ohne Anmeldung liefert Nextcloud kein PDF.
    const fremder = await browser.newContext()
    try {
      const ohne = await fremder.request.get(`${API}${pfad}`, { maxRedirects: 0 })
      expect(ohne.status(), 'ohne Anmeldung kommt das PDF').not.toBe(200)
      expect(ohne.headers()['content-type'] || '').not.toMatch(/application\/pdf/)
      expect((await ohne.body()).subarray(0, 5).toString('latin1')).not.toBe('%PDF-')
    } finally {
      await fremder.close()
    }
  })

  test('Das aufgeklappte Dokument zeigt das Original im Rahmen, ohne Verstoss gegen die Sicherheitsrichtlinie', async ({ page }) => {
    await login(page, U1)
    await page.addInitScript(() => {
      window.__cspVerstoesse = []
      document.addEventListener('securitypolicyviolation', (e) => window.__cspVerstoesse.push(`${e.violatedDirective} ${e.blockedURI}`))
    })
    await page.goto(`${API}/`)
    await page.waitForSelector('#pw-search-slot input', { timeout: 30_000 })
    const { geschaeft, dokument } = await geschaeftMitOriginal(page)

    await page.locator('#pw-filter-slot').getByText('Erledigte anzeigen').click()
    await page.fill('#pw-search-slot input', geschaeft.nummer)
    const zeile = page.locator('.pw-tabelle-geschaefte tbody')
      .getByRole('button', { name: `Geschäft ${geschaeft.nummer} öffnen`, exact: true })
      .filter({ hasText: geschaeft.titel })
    await zeile.waitFor({ state: 'visible', timeout: 30_000 })
    await zeile.locator('.pw-dokumente-schalter').click()
    const pdfAntwort = page.waitForResponse((r) => r.url().endsWith(`/amtliche-dokumente/${dokument.id}/original`), { timeout: 30_000 })
    await page.locator('.pw-tabelle-geschaefte .pw-dokument-kopf', { hasText: dokument.titel }).first().click()

    const rahmen = page.locator('.pw-dokument-inhalt iframe.pw-dokument-original').first()
    await expect(rahmen).toBeVisible({ timeout: 30_000 })
    expect(await rahmen.getAttribute('src')).toMatch(new RegExp(`/geschaefte/${geschaeft.id}/amtliche-dokumente/${dokument.id}/original$`))
    const antwort = await pdfAntwort
    expect(antwort.status()).toBe(200)
    expect(antwort.headers()['content-type']).toMatch(/^application\/pdf/)
    await expect(page.locator('.pw-dokument-inhalt .pw-markdown'), 'der gelesene Text steht statt des PDF da').toHaveCount(0)
    await expect(page.locator('.pw-dokument-inhalt a', { hasText: 'PDF in neuem Fenster öffnen' }).first()).toBeVisible()
    expect(await page.evaluate(() => window.__cspVerstoesse), 'die Sicherheitsrichtlinie sperrt den Rahmen').toEqual([])
  })

  // Der Betrachter fehlt im Chromium ohne Oberfläche, den Playwright sonst
  // startet, und im Firefox von Playwright ist pdf.js abgeschaltet. Gemessen
  // wird darum im vollständigen Chromium und im Firefox mit pdf.js.
  test('Der Betrachter des Browsers stellt das Original im Rahmen dar', async ({ page, browserName }) => {
    await login(page, U1)
    await page.goto(`${API}/`)
    await page.waitForSelector('#pw-search-slot input', { timeout: 30_000 })
    const { geschaeft, dokument } = await geschaeftMitOriginal(page)
    const zustand = await page.context().storageState()

    const betrachter = browserName === 'firefox'
      ? await firefox.launch({ firefoxUserPrefs: { 'pdfjs.disabled': false } })
      : await chromium.launch({ channel: 'chromium' })
    try {
      const kontext = await betrachter.newContext({ storageState: zustand, viewport: { width: 1600, height: 1000 } })
      const seite = await kontext.newPage()
      await seite.goto(`${API}/`)
      await seite.waitForSelector('#pw-search-slot input', { timeout: 30_000 })
      await seite.locator('#pw-filter-slot').getByText('Erledigte anzeigen').click()
      await seite.fill('#pw-search-slot input', geschaeft.nummer)
      const zeile = seite.locator('.pw-tabelle-geschaefte tbody')
        .getByRole('button', { name: `Geschäft ${geschaeft.nummer} öffnen`, exact: true })
        .filter({ hasText: geschaeft.titel })
      await zeile.waitFor({ state: 'visible', timeout: 30_000 })
      await zeile.locator('.pw-dokumente-schalter').click()
      await seite.locator('.pw-tabelle-geschaefte .pw-dokument-kopf', { hasText: dokument.titel }).first().click()
      const inhalt = seite.frameLocator('.pw-dokument-inhalt iframe.pw-dokument-original').first()
      if (browserName === 'firefox') {
        // pdf.js zeichnet jede Seite in ein eigenes Element.
        await expect(inhalt.locator('#viewer .page').first(), 'pdf.js zeigt keine Seite').toBeVisible({ timeout: 60_000 })
      } else {
        // Der Betrachter von Chromium steht als eingebettetes Plugin im Rahmen;
        // sein Typ heisst je nach Fassung «application/pdf» oder
        // «application/x-google-chrome-pdf», und beide tragen die Adresse des PDF.
        await expect(inhalt.locator('embed'), 'Chromium bettet kein PDF ein').toHaveCount(1, { timeout: 60_000 })
        expect(await inhalt.locator('embed').getAttribute('type'), 'der eingebettete Typ ist kein PDF').toMatch(/pdf/)
      }
      await kontext.close()
    } finally {
      await betrachter.close()
    }
  })
})
