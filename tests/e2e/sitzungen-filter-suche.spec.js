import { test, expect, sperreVorAllem } from './fixtures.js'
import { login } from './anmeldung.js'

// Die Sperre aus sperre.js steht vor jedem anderen `beforeAll` dieser Datei,
// weil schon ein `beforeAll` globale Einstellungen schreiben kann.
test.beforeAll(sperreVorAllem)

/**
 * Filter «Zuständigkeit» und Suche der Ansicht «Sitzungen» (F36) über den
 * echten Weg: Zuständigkeit über die Schnittstelle der Oberfläche setzen, die
 * Auswahl in der Seitenleiste bedienen und die gezeigten Sitzungen und
 * Traktanden mit dem vergleichen, was der Server liefert.
 */

const BASE_URL = process.env.PARLWIN_BASE_URL || 'http://nextcloud-nginx:8080'
const API = `${BASE_URL}/index.php/apps/parlwin`
const U1 = { name: process.env.PW_U1 || 'parlwin_praesidium', pass: process.env.PW_P1 || '' }
// Das Mitglied, das run-compose-e2e.sh dem Benutzer parlwin_praesidium zuordnet.
const ICH = { name: 'Paula Präsidium', externId: 'e2e-praesidium-mit' }

async function apiGet(page, pfad) {
  const antwort = await page.request.get(`${API}${pfad}`, { headers: { 'OCS-APIRequest': 'true' } })
  expect(antwort.ok(), `GET ${pfad} fehlgeschlagen (${antwort.status()})`).toBeTruthy()
  return antwort.json()
}

async function zustaendigkeitSetzen(page, geschaeftId, personen, hauptKey) {
  const token = await page.evaluate(() => (window.OC && window.OC.requestToken) || '')
  const antwort = await page.request.put(`${API}/geschaefte/${geschaeftId}`, {
    headers: { requesttoken: token, 'OCS-APIRequest': 'true' },
    data: { zustaendigkeiten: personen, haupt_person_key: hauptKey },
  })
  expect(antwort.ok(), `Zuständigkeit von ${geschaeftId} nicht gesetzt (${antwort.status()})`).toBeTruthy()
}

async function oeffneSitzungen(page) {
  await page.goto(`${API}/`)
  await page.waitForSelector('.pw-view-content', { timeout: 30_000 })
  await page.getByRole('link', { name: 'Sitzungen', exact: true }).click()
  await expect(page.locator('.pw-view-title')).toHaveText('Sitzungen', { timeout: 30_000 })
  // Alle Sitzungen, auch vergangene: Die Erwartung kommt aus allen Traktanden.
  const schalter = page.locator('#pw-filter-slot .checkbox-radio-switch', { hasText: 'Nur zukünftige Sitzungen' })
  await schalter.waitFor({ state: 'visible', timeout: 30_000 })
  if ((await schalter.getAttribute('class') || '').includes('checkbox-radio-switch--checked')) {
    await schalter.locator('.checkbox-radio-switch__text').click({ force: true })
    await expect(schalter).not.toHaveClass(/checkbox-radio-switch--checked/)
  }
}

async function sichtbareSitzungen(page) {
  const ids = await page.locator('.pw-sitzung-karte').evaluateAll(
    (karten) => karten.map((k) => Number(k.id.replace('pw-sitzung-', ''))),
  )
  return ids.sort((a, b) => a - b)
}

/** Bestand: Sitzungen, ihre Traktanden und die Geschäfte dazu, wie der Server sie liefert. */
async function bestand(page) {
  const sitzungen = await apiGet(page, '/sitzungen?limit=100')
  const index = await apiGet(page, '/sitzungen/traktanden')
  const geschaefte = await apiGet(page, '/geschaefte?show_erledigt=1&limit=2000')
  const sitzungIds = new Set(sitzungen.filter((s) => !s.geloescht).map((s) => s.id))
  return { index: index.filter((t) => sitzungIds.has(t.sitzungId)), geschaefte: new Map(geschaefte.map((g) => [g.id, g])), sitzungIds }
}

let jsFehler
test.beforeEach(({ page }) => {
  jsFehler = []
  page.on('pageerror', (e) => jsFehler.push(e.message))
})

test.describe('Sitzungen: Filter «Zuständigkeit» und Suche (F36)', () => {
  test.use({ viewport: { width: 1600, height: 1000 } })

  test('«Zuständigkeit» mit der eigenen Person zeigt genau die Sitzungen und Traktanden ihrer Geschäfte', async ({ page }) => {
    expect(U1.pass, `Passwort für ${U1.name} fehlt`).not.toBe('')
    await login(page, U1)
    await page.goto(`${API}/`)
    await page.waitForSelector('.pw-view-content', { timeout: 30_000 })
    const vorher = await bestand(page)
    // Eine Sitzung mit zwei Traktanden verschiedener Geschäfte: Das erste wird
    // der eigenen Person zugewiesen, das zweite einer anderen.
    const jeSitzung = new Map()
    for (const t of vorher.index.filter((t) => t.geschaeftId > 0)) {
      if (!jeSitzung.has(t.sitzungId)) jeSitzung.set(t.sitzungId, [])
      jeSitzung.get(t.sitzungId).push(t)
    }
    const [sitzungId, traktanden] = [...jeSitzung.entries()]
      .find(([, liste]) => new Set(liste.map((t) => t.geschaeftId)).size >= 2) || []
    expect(sitzungId, 'keine Sitzung mit zwei Geschäften als Traktanden').toBeTruthy()
    const meins = traktanden[0]
    const fremd = traktanden.find((t) => t.geschaeftId !== meins.geschaeftId)
    const frueher = vorher.geschaefte.get(meins.geschaeftId)?.zustaendigkeiten || []
    const fremdFrueher = vorher.geschaefte.get(fremd.geschaeftId)?.zustaendigkeiten || []
    try {
      await zustaendigkeitSetzen(page, meins.geschaeftId, [{ mitgliedExternId: ICH.externId, personName: ICH.name }], `mitglied:${ICH.externId}`)
      // Das andere Geschäft darf nicht zufällig auch der eigenen Person gehören.
      if (fremdFrueher.some((z) => z.istHaupt && z.personName === ICH.name)) {
        await zustaendigkeitSetzen(page, fremd.geschaeftId, [], '')
      }
      const nachher = await bestand(page)
      const erwartet = [...new Set(nachher.index
        .filter((t) => nachher.geschaefte.get(t.geschaeftId)?.hauptZustaendigePerson === ICH.name)
        .map((t) => t.sitzungId))].sort((a, b) => a - b)
      expect(erwartet).toContain(sitzungId)

      await oeffneSitzungen(page)
      const feld = page.locator('#pw-filter-slot').getByLabel('Zuständigkeit', { exact: true })
      await feld.focus()
      await page.keyboard.press('ArrowDown')
      const optionen = page.locator('.vs__dropdown-menu li.vs__dropdown-option')
      await optionen.first().waitFor({ state: 'visible', timeout: 15_000 })
      await expect(optionen.first(), 'die eigene Person steht nicht zuoberst').toContainText(ICH.name)
      await optionen.first().click()
      await page.keyboard.press('Escape')

      await expect.poll(() => sichtbareSitzungen(page), { timeout: 30_000 }).toEqual(erwartet)
      await expect(page.locator('.pw-view-count')).toHaveText(String(erwartet.length))

      const karte = page.locator(`#pw-sitzung-${sitzungId}`)
      await karte.locator('.pw-sitzung-kopf').click()
      const zeilen = karte.locator('.pw-table-desktop tr[aria-label^="Traktandum "]')
      await expect(zeilen.first()).toBeVisible({ timeout: 30_000 })
      const meineNummern = nachher.index
        .filter((t) => t.sitzungId === sitzungId && nachher.geschaefte.get(t.geschaeftId)?.hauptZustaendigePerson === ICH.name)
        .map((t) => `Traktandum ${t.nummer} öffnen`)
      await expect(zeilen).toHaveCount(meineNummern.length)
      expect(await zeilen.evaluateAll((z) => z.map((e) => e.getAttribute('aria-label')))).toEqual(meineNummern)

      // «Filter zurücksetzen» leert die Wahl.
      await page.getByRole('button', { name: 'Filter zurücksetzen' }).click()
      await expect(page.locator('#pw-filter-slot .vs__selected')).toHaveCount(0)
    } finally {
      const zurueck = (liste) => liste.map((z) => ({ mitgliedExternId: z.mitgliedExternId || '', personName: z.personName || '' }))
      await zustaendigkeitSetzen(page, meins.geschaeftId, zurueck(frueher), frueher.find((z) => z.istHaupt)?.personKey || '')
      if (fremdFrueher.some((z) => z.istHaupt && z.personName === ICH.name)) {
        await zustaendigkeitSetzen(page, fremd.geschaeftId, zurueck(fremdFrueher), fremdFrueher.find((z) => z.istHaupt)?.personKey || '')
      }
    }
    expect(jsFehler, `JS-Fehler: ${jsFehler.join(' | ')}`).toEqual([])
  })

  test('Die Suche findet eine Sitzung über den Namen der zuständigen Person und über ein Wort, das nur im PDF eines Geschäfts steht', async ({ page }) => {
    await login(page, U1)
    await page.goto(`${API}/`)
    await page.waitForSelector('.pw-view-content', { timeout: 30_000 })
    // Ein Geschäft auf einem Traktandum bekommt die eigene Person als Zuständige;
    // am Ende steht die frühere Zuständigkeit wieder da.
    const vorher = await bestand(page)
    const ziel = vorher.index.find((t) => t.geschaeftId > 0)
    expect(ziel, 'kein Traktandum mit einem Geschäft').toBeTruthy()
    const frueher = vorher.geschaefte.get(ziel.geschaeftId)?.zustaendigkeiten || []
    await zustaendigkeitSetzen(page, ziel.geschaeftId, [{ mitgliedExternId: ICH.externId, personName: ICH.name }], `mitglied:${ICH.externId}`)
    try {
    const { index, geschaefte } = await bestand(page)

    // 1. Über den Namen der zuständigen Person eines Traktandums.
    const mitPerson = index.find((t) => t.geschaeftId === ziel.geschaeftId)
    expect(mitPerson, 'kein Traktandum mit einem zuständigen Mitglied').toBeTruthy()
    const person = geschaefte.get(mitPerson.geschaeftId).hauptZustaendigePerson
    await oeffneSitzungen(page)
    const suche = page.locator('#pw-search-slot input')
    await suche.fill(person)
    await expect(page.locator(`#pw-sitzung-${mitPerson.sitzungId}`)).toBeVisible({ timeout: 30_000 })

    // 2. Über ein Wort, das nur im PDF eines Geschäfts auf einem Traktandum steht.
    const kandidaten = index.filter((t) => (geschaefte.get(t.geschaeftId)?.amtlicheDokumente || []).some((d) => d.hatInhalt && !d.fehler))
    expect(kandidaten.length, 'kein Traktandum, dessen Geschäft ein gelesenes Dokument trägt').toBeGreaterThan(0)
    const sichtbarerText = (t) => {
      const g = geschaefte.get(t.geschaeftId) || {}
      return [t.titel, t.beschreibung, t.dokumentTitel, g.nummer, g.titel, g.typ, g.status, g.hauptZustaendigePerson,
        ...(g.zustaendigkeiten || []).map((z) => z.personName), ...(g.einreicher || []).map((e) => e.name),
        g.letzterBeschluss?.titel, g.letzterBeschluss?.text, ...(g.amtlicheDokumente || []).map((d) => d.titel)]
        .join(' ').toLowerCase()
    }
    const allesSichtbare = index.map(sichtbarerText).join(' ')
    let treffer = null
    for (const t of kandidaten) {
      const dokument = geschaefte.get(t.geschaeftId).amtlicheDokumente.find((d) => d.hatInhalt && !d.fehler)
      const voll = await apiGet(page, `/geschaefte/${t.geschaeftId}/amtliche-dokumente/${dokument.id}`)
      const wort = (String(voll.markdown || '').match(/[A-Za-zÄÖÜäöü]{10,}/g) || [])
        .find((w) => !allesSichtbare.includes(w.toLowerCase()))
      if (wort) { treffer = { t, wort }; break }
    }
    expect(treffer, 'kein Wort, das nur im Dokument steht').not.toBeNull()
    const beginn = Date.now()
    const server = await apiGet(page, `/sitzungen/suche?begriff=${encodeURIComponent(treffer.wort)}`)
    const sucheMs = Date.now() - beginn
    expect(server.geschaeftIds, 'der Server findet das Wort im Dokumenttext nicht').toContain(treffer.t.geschaeftId)
    // Messung für den Bericht: Kosten der Serversuche und der Traktanden aller Sitzungen.
    const indexBeginn = Date.now()
    const indexAntwort = await page.request.get(`${API}/sitzungen/traktanden`, { headers: { 'OCS-APIRequest': 'true' } })
    const indexBytes = (await indexAntwort.body()).length
    process.stdout.write(`##MESSUNG ${JSON.stringify({ sucheMs, traktanden: index.length, traktandenBytes: indexBytes, traktandenMs: Date.now() - indexBeginn })}\n`)

    await suche.fill(treffer.wort)
    await expect(page.locator(`#pw-sitzung-${treffer.t.sitzungId}`)).toBeVisible({ timeout: 30_000 })
    await expect(page.locator(`#pw-sitzung-${treffer.t.sitzungId} .pw-sitzung-details`), 'die Sitzung klappt zum Treffer nicht auf').toBeVisible({ timeout: 30_000 })

    // Ohne Treffer bleibt die Liste leer.
    await suche.fill(`zzz-nichts-${Date.now()}`)
    await expect(page.locator('.pw-leer', { hasText: 'Keine Sitzungen gefunden' })).toBeVisible({ timeout: 15_000 })
    expect(jsFehler, `JS-Fehler: ${jsFehler.join(' | ')}`).toEqual([])
    } finally {
      const zurueck = frueher.map((z) => ({ mitgliedExternId: z.mitgliedExternId || '', personName: z.personName || '' }))
      await zustaendigkeitSetzen(page, ziel.geschaeftId, zurueck, frueher.find((z) => z.istHaupt)?.personKey || '')
    }
  })

  test('Die Suche findet eine Sitzung über ihre Notiz und über die Notiz eines Traktandums', async ({ page }) => {
    await login(page, U1)
    await page.goto(`${API}/`)
    await page.waitForSelector('.pw-view-content', { timeout: 30_000 })
    const stempel = Date.now()
    const token = await page.evaluate(() => (window.OC && window.OC.requestToken) || '')
    const post = async (pfad, form) => {
      const antwort = await page.request.post(`${API}${pfad}`, { headers: { requesttoken: token, 'OCS-APIRequest': 'true' }, form })
      expect(antwort.ok(), `POST ${pfad} fehlgeschlagen (${antwort.status()})`).toBeTruthy()
      return antwort.json()
    }
    const typ = await post('/sitzungstypen', { name: `E2E-Notizsuche ${stempel}` })
    const datum = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)
    const sitzung = await post('/sitzungen', { typId: typ.id, datum, titel: `E2E-Notizsitzung ${stempel}`, traktanden: JSON.stringify([{ titel: `E2E-Notiztraktandum ${stempel}`, beschreibung: '' }]) })
    const traktanden = await apiGet(page, `/sitzungen/${sitzung.id}/traktanden`)
    const sitzungsWort = `Sitzungsnotizwort${stempel}`
    const traktandumWort = `Traktandumnotizwort${stempel}`
    await post(`/sitzungen/${sitzung.id}/notizen`, { text: `Vorbereitung: ${sitzungsWort}` })
    await post(`/sitzungen/${sitzung.id}/traktanden/${traktanden[0].id}/notizen`, { text: `Antrag: ${traktandumWort}` })

    const server = await apiGet(page, `/sitzungen/suche?begriff=${sitzungsWort}`)
    expect(server.sitzungIds).toContain(sitzung.id)
    expect((await apiGet(page, `/sitzungen/suche?begriff=${traktandumWort}`)).traktandumIds).toContain(traktanden[0].id)

    await oeffneSitzungen(page)
    const suche = page.locator('#pw-search-slot input')
    await suche.fill(sitzungsWort)
    await expect.poll(() => sichtbareSitzungen(page), { timeout: 30_000 }).toEqual([sitzung.id])
    await suche.fill(traktandumWort)
    await expect.poll(() => sichtbareSitzungen(page), { timeout: 30_000 }).toEqual([sitzung.id])
    await expect(page.locator(`#pw-sitzung-${sitzung.id} .pw-tabelle-intern`), 'die Sitzung klappt zum Traktandum nicht auf').toContainText(`E2E-Notiztraktandum ${stempel}`)

    // Ohne Treffer bleibt die Liste leer.
    await suche.fill(`zzz-nichts-${Date.now()}`)
    await expect(page.locator('.pw-leer', { hasText: 'Keine Sitzungen gefunden' })).toBeVisible({ timeout: 15_000 })
    expect(jsFehler, `JS-Fehler: ${jsFehler.join(' | ')}`).toEqual([])
  })

  test('Die Suche greift nur in die gezeigten Sitzungen: Ein Wort einer vergangenen Sitzung findet nichts, solange «Nur zukünftige Sitzungen» an ist', async ({ page }) => {
    await login(page, U1)
    await page.goto(`${API}/`)
    await page.waitForSelector('.pw-view-content', { timeout: 30_000 })
    const stempel = Date.now()
    const token = await page.evaluate(() => (window.OC && window.OC.requestToken) || '')
    const post = async (pfad, form) => {
      const antwort = await page.request.post(`${API}${pfad}`, { headers: { requesttoken: token, 'OCS-APIRequest': 'true' }, form })
      expect(antwort.ok(), `POST ${pfad} fehlgeschlagen (${antwort.status()})`).toBeTruthy()
      return antwort.json()
    }
    const typ = await post('/sitzungstypen', { name: `E2E-Suchbereich ${stempel}` })
    const datum = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10)
    const sitzung = await post('/sitzungen', { typId: typ.id, datum, titel: `E2E-Vergangen ${stempel}`, traktanden: JSON.stringify([]) })
    const wort = `Vergangenheitswort${stempel}`
    await post(`/sitzungen/${sitzung.id}/notizen`, { text: `Rückblick: ${wort}` })
    expect((await apiGet(page, `/sitzungen/suche?begriff=${wort}`)).sitzungIds, 'ohne Einschränkung findet der Server die Sitzung').toContain(sitzung.id)

    await page.getByRole('link', { name: 'Sitzungen', exact: true }).click()
    await expect(page.locator('.pw-view-title')).toHaveText('Sitzungen', { timeout: 30_000 })
    const schalter = page.locator('#pw-filter-slot .checkbox-radio-switch', { hasText: 'Nur zukünftige Sitzungen' })
    await expect(schalter).toHaveClass(/checkbox-radio-switch--checked/, { timeout: 30_000 })
    const anfrage = page.waitForRequest((r) => r.url().includes('/sitzungen/suche') && r.url().includes(wort), { timeout: 30_000 })
    await page.locator('#pw-search-slot input').fill(wort)
    const gesendet = new URL((await anfrage).url()).searchParams.get('sitzungen')
    expect(gesendet, 'die Suche nennt dem Server die gezeigten Sitzungen nicht').not.toBeNull()
    expect(gesendet.split(',').filter(Boolean).map(Number), 'die vergangene Sitzung gehört nicht in den Suchbereich').not.toContain(sitzung.id)
    await expect(page.locator('.pw-leer', { hasText: 'Keine Sitzungen gefunden' })).toBeVisible({ timeout: 15_000 })

    // Ausgeschaltet gehört die vergangene Sitzung zum Suchbereich und wird gefunden.
    await schalter.locator('.checkbox-radio-switch__text').click({ force: true })
    await expect.poll(() => sichtbareSitzungen(page), { timeout: 30_000 }).toEqual([sitzung.id])
    expect(jsFehler, `JS-Fehler: ${jsFehler.join(' | ')}`).toEqual([])
  })

  test('«Beschluss» mit «Offen (noch kein Beschluss)» und «Partei» mit «Stadtrat» zeigen genau die Sitzungen mit solchen Geschäften', async ({ page }) => {
    await login(page, U1)
    await page.goto(`${API}/`)
    await page.waitForSelector('.pw-view-content', { timeout: 30_000 })
    const { index, geschaefte } = await bestand(page)
    const sitzungenMit = (passt) => [...new Set(index.filter((t) => passt(geschaefte.get(t.geschaeftId))).map((t) => t.sitzungId))].sort((a, b) => a - b)
    const offen = sitzungenMit((g) => g?.fraktionsstatus === 'offen')
    const stadtrat = sitzungenMit((g) => g?.stadtratsantrag === true)
    expect(offen.length, 'keine Sitzung mit einem Geschäft ohne Fraktionsbeschluss').toBeGreaterThan(0)
    expect(stadtrat.length, 'keine Sitzung mit einem Antrag des Stadtrats').toBeGreaterThan(0)

    await oeffneSitzungen(page)
    const waehle = async (filter, wert) => {
      const feld = page.locator('#pw-filter-slot').getByLabel(filter, { exact: true })
      await feld.focus()
      await page.keyboard.press('ArrowDown')
      const option = page.locator('.vs__dropdown-menu li.vs__dropdown-option', { hasText: wert }).first()
      await option.waitFor({ state: 'visible', timeout: 15_000 })
      await option.click()
      await page.keyboard.press('Escape')
    }
    await waehle('Beschluss', 'Offen (noch kein Beschluss)')
    await expect.poll(() => sichtbareSitzungen(page), { timeout: 30_000 }).toEqual(offen)
    await page.getByRole('button', { name: 'Filter zurücksetzen' }).click()
    await expect(page.locator('#pw-filter-slot .vs__selected')).toHaveCount(0)

    // Zurücksetzen schaltet «Nur zukünftige Sitzungen» wieder ein; für alle Sitzungen wieder aus.
    await oeffneSitzungen(page)
    await waehle('Partei', 'Stadtrat')
    await expect.poll(() => sichtbareSitzungen(page), { timeout: 30_000 }).toEqual(stadtrat)
    expect(jsFehler, `JS-Fehler: ${jsFehler.join(' | ')}`).toEqual([])
  })
})
