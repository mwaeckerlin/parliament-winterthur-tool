import { test, expect, sperreVorAllem } from './fixtures.js'
import { login } from './anmeldung.js'

// Die Sperre aus sperre.js steht vor jedem anderen `beforeAll` dieser Datei,
// weil schon ein `beforeAll` globale Einstellungen schreiben kann.
test.beforeAll(sperreVorAllem)
test.use({ viewport: { width: 1600, height: 1000 }, timezoneId: 'Europe/Zurich' })

const BASE_URL = process.env.PARLWIN_BASE_URL || 'http://nextcloud-nginx:8080'
const APP_URL = `${BASE_URL}/index.php/apps/parlwin/`
const USER = { name: process.env.PW_U1 || 'parlwin_praesidium', pass: process.env.PW_P1 || '' }

async function api(page, method, pfad, form) {
  const token = await page.evaluate(() => window.OC?.requestToken || '')
  expect(token).not.toBe('')
  return page.request[method](`${BASE_URL}/index.php/apps/parlwin${pfad}`, {
    headers: { requesttoken: token, 'OCS-APIRequest': 'true' },
    ...(form ? { form } : {}),
  })
}

async function app(page) {
  await page.goto(APP_URL)
  await expect(page.locator('.pw-geschaefte')).toBeVisible()
  await expect(page.locator('#pw-search-slot input')).toBeVisible()
}

async function detail(page, titel) {
  await app(page)
  await page.locator('#pw-search-slot input').fill(titel)
  await page.locator('.pw-tabelle-geschaefte tbody tr .pw-col-titel', { hasText: titel }).click()
  await expect(page.locator('.pw-geschaeft-detail')).toBeVisible()
}

test('Gespeicherte UTC-Notiz erscheint lokal in Zürich und Los Angeles', async ({ page, browser }, testInfo) => {
  // Der beschreibende Ablauf gehört ausschliesslich zum vorhandenen Compose-Teststack.
  expect(new URL(BASE_URL).hostname).toBe('nextcloud-nginx')
  expect(USER.pass).not.toBe('')
  const fehler = []
  page.on('pageerror', error => fehler.push(error.message))
  await login(page, USER)
  await app(page)
  const titel = `E2E Zeitstempel ${Date.now()}-${testInfo.workerIndex}`
  const text = `${titel} Notiz`
  const erstellt = await api(page, 'post', '/geschaefte', { titel, typ: 'Eigenes Geschäft' })
  expect(erstellt.ok()).toBeTruthy()
  const id = (await erstellt.json()).id
  expect(Number(id)).toBeGreaterThan(0)
  let andererKontext
  try {
    const antwort = await api(page, 'post', `/geschaefte/${id}/notizen`, { text, kategorie: 'notiz' })
    expect(antwort.ok()).toBeTruthy()
    const notiz = await antwort.json()
    expect(notiz.erstelltAm).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    const gespeichert = await api(page, 'get', `/geschaefte/${id}/notizen`)
    expect(gespeichert.ok()).toBeTruthy()
    expect((await gespeichert.json()).find(n => n.id === notiz.id)?.erstelltAm).toBe(notiz.erstelltAm)
    await testInfo.attach('gespeicherter-zeitstempel', {
      body: JSON.stringify({ geschaeftId: id, notizId: notiz.id, erstelltAm: notiz.erstelltAm }),
      contentType: 'application/json',
    })

    for (const zone of ['Europe/Zurich', 'America/Los_Angeles']) {
      let ansicht = page
      if (zone === 'America/Los_Angeles') {
        andererKontext = await browser.newContext({
          storageState: await page.context().storageState(),
          viewport: { width: 1600, height: 1000 }, timezoneId: zone,
        })
        ansicht = await andererKontext.newPage()
        ansicht.on('pageerror', error => fehler.push(error.message))
      }
      await detail(ansicht, titel)
      const erwartet = await ansicht.evaluate(({ wert, zone }) => {
        if (Intl.DateTimeFormat().resolvedOptions().timeZone !== zone) throw new Error('Browserzeitzone stimmt nicht')
        const datum = new Date(wert.replace(' ', 'T') + 'Z')
        return `${datum.toLocaleDateString('de-CH')} ${datum.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })}`
      }, { wert: notiz.erstelltAm, zone })
      const eintrag = ansicht.locator('.pw-geschaeft-detail .pw-notiz-eintrag', { hasText: text })
      await expect(eintrag).toBeVisible()
      await expect(eintrag.locator('.pw-notiz-datum')).toHaveText(erwartet)
      await testInfo.attach(`notiz-${zone.replace('/', '-')}`, {
        body: await eintrag.screenshot(), contentType: 'image/png',
      })
    }
    expect(fehler).toEqual([])
  } finally {
    if (andererKontext) await andererKontext.close()
    const geloescht = await api(page, 'delete', `/geschaefte/${id}`)
    expect(geloescht.ok(), 'Eigenes Testgeschäft aufräumen').toBeTruthy()
  }
})
