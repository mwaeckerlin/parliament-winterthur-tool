import { test, expect, sperreVorAllem } from './fixtures.js'
import { login } from './anmeldung.js'

// Die Sperre aus sperre.js steht vor jedem anderen `beforeAll` dieser Datei,
// weil schon ein `beforeAll` globale Einstellungen schreiben kann.
test.beforeAll(sperreVorAllem)

const BASE_URL = process.env.PARLWIN_BASE_URL || 'http://nextcloud-nginx:8080'
const USER = { name: process.env.PW_U1 || 'parlwin_praesidium', pass: process.env.PW_P1 || '' }

async function kommissionenOeffnen(page, breite) {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await login(page, USER)
  await page.goto(`${BASE_URL}/index.php/apps/parlwin/`)
  await page.getByRole('link', { name: 'Kommissionen', exact: true }).click()
  await expect(page.locator('.pw-kommission-karte').nth(2)).toBeVisible()
  await expect(page.locator('.pw-kommission-geschaeft-eintrag').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  // The 1024 viewport needs its available width for two minimum-width cards.
  // Operate the navigation toggle before measuring the same closed-navigation layout as the capture.
  if (breite === 1024) {
    const navigation = page.locator('#app-navigation-vue')
    if (await navigation.getAttribute('aria-hidden') === 'false') {
      await page.getByRole('button', { name: /navigation/i }).first().click()
    }
    await expect(navigation).toHaveAttribute('aria-hidden', 'true')
  }
  await page.setViewportSize({ width: breite, height: 900 })
}

async function kartenLesen(page, selector = '.pw-kommission-karte') {
  return page.locator(selector).evaluateAll(async (karten, frist) => {
    const lesen = () => karten.map(karte => {
      const r = karte.getBoundingClientRect()
      return { name: karte.querySelector('h3').textContent.trim(), links: r.left, oben: r.top, rechts: r.right, unten: r.bottom, hoehe: r.height, breite: r.width,
        rasterbreite: karte.closest('.pw-card-grid').getBoundingClientRect().width }
    })
    const ende = performance.now() + frist
    let vorher = null
    while (performance.now() < ende) {
      await new Promise(resolve => requestAnimationFrame(resolve))
      const jetzt = lesen()
      if (JSON.stringify(jetzt) === JSON.stringify(vorher)) return jetzt
      vorher = jetzt
    }
    throw new Error('Die Kartenpositionen blieben bis zum Ende der Testfrist in Bewegung.')
  }, test.info().timeout)
}

function dichtePruefen(karten) {
  const erste = karten[0]
  const daneben = karten.filter(k => k.links > erste.links && k.oben < erste.unten)
  const kurz = daneben.find(k => k.hoehe < erste.hoehe / 2)
  expect(kurz, 'Der tatsächliche Bestand enthält neben der langen Kommission keine kurze Karte.').toBeDefined()
  expect(karten.some(k => k !== kurz && Math.round(k.links) === Math.round(kurz.links)
    && k.oben >= kurz.unten && k.oben < erste.unten),
  'Die weiteren Kommissionen müssen den Platz unter einer kurzen Karte verwenden.').toBe(true)
}

function ueberdeckungPruefen(karten) {
  for (const [index, a] of karten.entries()) {
    for (const b of karten.slice(index + 1)) {
      expect(a.rechts <= b.links || b.rechts <= a.links || a.unten <= b.oben || b.unten <= a.oben,
        `Die Kommissionen «${a.name}» und «${b.name}» überdecken sich.`).toBe(true)
    }
  }
}

test.describe('Karten unterschiedlicher Höhe', () => {
  let jsFehler
  test.beforeEach(({ page }) => {
    jsFehler = []
    page.on('pageerror', e => jsFehler.push(e.message))
  })
  test.afterEach(() => { expect(jsFehler, jsFehler.join(', ')).toEqual([]) })

  for (const breite of [1024, 1920]) {
    test(`füllt die Spalte unter einer kurzen Kommission bei ${breite}`, async ({ page }) => {
      await kommissionenOeffnen(page, breite)
      const karten = await kartenLesen(page)
      dichtePruefen(karten)
      ueberdeckungPruefen(karten)
    })
  }

  test('ordnet die Karten nach dem Aufklappen der Mitglieder erneut ohne Überdeckung an', async ({ page }) => {
    await kommissionenOeffnen(page, 1024)
    const vorher = await kartenLesen(page)
    const karte = page.locator('.pw-kommission-karte').nth(1)
    const mitglieder = karte.locator('.pw-kommission-mitglieder-kopf')
    await expect(mitglieder).toHaveAttribute('aria-expanded', 'false')
    await mitglieder.click()
    await expect(mitglieder).toHaveAttribute('aria-expanded', 'true')
    await expect(karte.locator('.pw-kommission-mitglied-liste')).toBeVisible()
    const offen = await kartenLesen(page)
    expect(offen.map(k => k.name)).toEqual(vorher.map(k => k.name))
    expect(offen[1].hoehe).toBeGreaterThan(vorher[1].hoehe)
    ueberdeckungPruefen(offen)
    await mitglieder.click()
    await expect(mitglieder).toHaveAttribute('aria-expanded', 'false')
    await expect(karte.locator('.pw-kommission-mitglied-liste')).toHaveCount(0)
    const geschlossen = await kartenLesen(page)
    ueberdeckungPruefen(geschlossen)
    dichtePruefen(geschlossen)
  })

  test('erhält Reihenfolge und Bedienung nach Suche und Wechsel der Fensterbreite (F12, F118)', async ({ page }) => {
    await kommissionenOeffnen(page, 1920)
    const vorher = await kartenLesen(page)
    const suche = page.locator('#pw-search-slot input').first()
    await suche.fill('Bildung')
    await expect(page.locator('.pw-kommission-karte')).toHaveCount(1)
    const eine = await kartenLesen(page)
    expect(eine[0].name).toContain('Bildung')
    await suche.fill('')
    await expect(page.locator('.pw-kommission-karte')).toHaveCount(vorher.length)
    await page.setViewportSize({ width: 360, height: 640 })
    const schmal = await kartenLesen(page)
    expect(schmal.map(k => k.name)).toEqual(vorher.map(k => k.name))
    expect(new Set(schmal.map(k => Math.round(k.links))).size).toBe(1)
    ueberdeckungPruefen(schmal)
    await page.setViewportSize({ width: 1920, height: 1080 })
    const wieder = await kartenLesen(page)
    expect(wieder.map(k => k.name)).toEqual(vorher.map(k => k.name))
    ueberdeckungPruefen(wieder)
    dichtePruefen(wieder)
    const karte = page.locator('.pw-kommission-karte', { hasText: 'E2E Gemischte Kommission' }).first()
    await karte.getByRole('button', { name: 'Neues Geschäft', exact: true }).click()
    const detail = page.locator('.pw-modal-overlay .pw-geschaeft-detail')
    await expect(detail).toBeVisible()
    await expect(detail.locator('tr', { hasText: 'Kommission' }).locator('.vs__selected')).toContainText('E2E Gemischte Kommission')
    await detail.getByRole('button', { name: 'Abbrechen', exact: true }).click()
    await expect(detail).toBeHidden()
    await expect(karte.getByRole('button', { name: 'Neues Geschäft', exact: true })).toBeVisible()
  })

  test('druckt im normalen Fluss und erhält danach geöffnete Mitglieder sowie das Kartenraster (F12, F118)', async ({ page }) => {
    await kommissionenOeffnen(page, 1024)
    const schalter = page.locator('.pw-kommission-mitglieder-kopf')
    await schalter.first().click()
    await expect(schalter.first()).toHaveAttribute('aria-expanded', 'true')
    const vorher = await schalter.evaluateAll(elemente => elemente.map(el => el.getAttribute('aria-expanded')))
    try {
      await page.emulateMedia({ media: 'print' })
      await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
      for (const element of await schalter.all()) await expect(element).toHaveAttribute('aria-expanded', 'true')
      const karten = await kartenLesen(page)
      for (let index = 1; index < karten.length; index++) {
        expect(karten[index].oben, karten[index].name).toBeGreaterThanOrEqual(karten[index - 1].unten)
      }
      expect(await page.locator('.pw-kommission-karte').evaluateAll(elemente => elemente.every(el => getComputedStyle(el).position === 'static'))).toBe(true)
    } finally {
      await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
      await page.emulateMedia({ media: 'screen' })
    }
    await expect.poll(() => schalter.evaluateAll(elemente => elemente.map(el => el.getAttribute('aria-expanded')))).toEqual(vorher)
    const danach = await kartenLesen(page)
    ueberdeckungPruefen(danach)
    expect(danach.filter(k => k.links > danach[0].links).length).toBeGreaterThan(0)
  })

  test('erhält gleiche Kartenbreiten über Departemente mit unterschiedlich vielen Personalgruppen (F12, F80)', async ({ page }) => {
    await page.setViewportSize({ width: 3840, height: 2160 })
    await login(page, USER)
    await page.goto(`${BASE_URL}/index.php/apps/parlwin/`)
    await page.getByRole('link', { name: 'Budget', exact: true }).click()
    await expect(page.locator('.pw-budget-tabs')).toBeVisible()
    await page.locator('.pw-budget-tabs .pw-budget-tab', { hasText: 'Personalbestand' }).click()
    const raster = page.locator('.pw-budget-personal:visible .pw-card-grid')
    await expect(raster.nth(1)).toBeVisible()
    const anzahl = await raster.evaluateAll(elemente => elemente.map(el => [...el.children].filter(k => k.getClientRects().length > 0).length))
    expect(new Set(anzahl).size, 'Die tatsächlichen Departemente enthalten keine unterschiedlich grossen Gruppen.').toBeGreaterThan(1)
    await page.evaluate(() => document.fonts.ready)
    const karten = await kartenLesen(page, '.pw-budget-personal:visible .pw-data-card:visible')
    expect(karten.length).toBeGreaterThan(0)
    expect(new Set(karten.map(k => Math.round(k.rasterbreite))).size).toBe(1)
    expect(new Set(karten.map(k => Math.round(k.breite))).size,
      'Die Kartengrösse muss aus derselben verfügbaren Breite und derselben Mindestbreite folgen.').toBe(1)
    ueberdeckungPruefen(karten)
  })
})
