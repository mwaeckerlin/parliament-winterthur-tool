import { test, expect, sperreVorAllem } from './fixtures.js'
import { login } from './anmeldung.js'

// Die Sperre aus sperre.js steht vor jedem anderen `beforeAll` dieser Datei,
// weil schon ein `beforeAll` globale Einstellungen schreiben kann.
test.beforeAll(sperreVorAllem)

/**
 * E2E-Datenfluss der Vorstösse im echten Browser gegen das reale System
 * (Nextcloud + DB + API). Deckt genau die Fehlklasse ab, die ein isolierter
 * Unit-Test mit Mocks NICHT fing: ein gespeicherter Vorstoss gab beim Laden nur
 * die id zurück (Entity ohne JsonSerializable) → alle Felder leer.
 *
 * Geprüft über den GANZEN Pfad (Speichern → DB → API → Laden → Anzeige):
 *  - neuer Vorstoss mit Titel/Art wird gespeichert und in der Übersicht angezeigt,
 *  - beim erneuten Öffnen sind die Felder NICHT leer (kein Datenverlust),
 *  - eine Notiz lässt sich hinzufügen und erscheint,
 *  - der Vorstoss lässt sich mit einem Geschäft verknüpfen (Vorstufe → Geschäft).
 */

const BASE_URL = process.env.PARLWIN_BASE_URL || 'http://nextcloud-nginx:8080'
const USER = { name: process.env.PW_U1 || 'parlwin_praesidium', pass: process.env.PW_P1 || '' }
const stamp = Date.now()
const TITEL = `E2E-Vorstoss ${stamp}`
const NOTIZ = `E2E-Notiz ${stamp}`

async function oeffneVorstoesse(page) {
  await page.goto(`${BASE_URL}/index.php/apps/parlwin/`)
  await page.waitForLoadState('networkidle')
  await page.getByText('Vorstösse', { exact: true }).first().click()
  await page.getByRole('button', { name: /Neuer Vorstoss/ }).waitFor({ state: 'visible', timeout: 30_000 })
}

/**
 * Legt einen Vorstoss mit eindeutigem Titel an und lässt die Bearbeitung offen.
 * Jeder Test ist damit self-contained (kein test-übergreifender Zustand, der bei
 * Playwright-Parallelität/Retries — jeder Worker lädt das Modul neu — bricht).
 * @returns {Promise<string>} der verwendete Titel
 */
async function erstelleVorstossUndOeffne(page, name) {
  const titel = `E2E-Vorstoss ${name} ${Date.now()}`
  await oeffneVorstoesse(page)
  await page.getByRole('button', { name: /Neuer Vorstoss/ }).click()
  const modal = page.locator('.pw-modal').first()
  await modal.locator('input.pw-input').first().waitFor({ state: 'visible', timeout: 30_000 })
  await modal.locator('input.pw-input').first().fill(titel)
  // Die Neu-Maske sammelt nur die Eingaben — erst «Speichern» legt den Vorstoss
  // an und die Maske geht unmittelbar in die Bearbeitung über.
  await modal.locator('.pw-modal-footer').getByRole('button', { name: 'Speichern' }).click()
  await page.locator('.pw-modal h3', { hasText: 'Vorstoss bearbeiten' })
    .waitFor({ state: 'visible', timeout: 30_000 })
  return titel
}

/** Öffnet den «+ Neue Notiz»-Editor im offenen Vorstoss-Dialog und tippt Text. */
async function neueNotizTippen(page, text) {
  // Klassen-Locator: das teleportierte Modal wird von getByRole nicht immer
  // aufgelöst, das gerenderte Element aber sicher über seine Klasse gefunden.
  const neuKnopf = page.locator('.pw-notizen-liste .pw-btn-neue-notiz')
  await neuKnopf.waitFor({ state: 'visible', timeout: 30_000 })
  await neuKnopf.click()
  const editor = page.locator('.pw-notizen-liste .ProseMirror').first()
  await editor.waitFor({ state: 'visible', timeout: 30_000 })
  await editor.click()
  // ProseMirror/Tiptap braucht nach dem Klick einen Moment, bis der Fokus greift;
  // ohne Delay verschluckt keyboard.type führende Zeichen (Tipprace).
  await page.waitForTimeout(300)
  await editor.pressSequentially(text, { delay: 25 })
  // Speichern nur über das Häkchen — kein Blur-Save mehr.
  await page.locator('.pw-notizen-liste .pw-notiz-bearbeiten-aktionen button[title="Speichern"]').first().click()
}

test.describe('Vorstösse: Datenfluss end-to-end (kein Datenverlust)', () => {
  // JavaScript-Fehler der Seite sammeln — ein Fehler beim Erstellen/Speichern
  // würde sonst nur als späterer, irreführender Timeout sichtbar.
  let jsFehler
  test.beforeEach(({ page }) => {
    jsFehler = []
    page.on('pageerror', (e) => jsFehler.push(e.message))
  })

  test.beforeAll(() => {
    expect(USER.pass, `Passwort für ${USER.name} fehlt`).not.toBe('')
  })

  test('Neuer Vorstoss: die volle Maske öffnet sofort, Titel bleibt nach Schliessen und erneutem Öffnen erhalten', async ({ page }) => {
    await login(page, USER)
    await oeffneVorstoesse(page)

    // «+ Neuer Vorstoss» öffnet direkt die vollständige Maske. Sie legt noch
    // nichts an, sondern sammelt die Eingaben und bietet unten «Speichern» und
    // «Abbrechen»; ein ✕ gibt es im Neu-Modus nicht.
    await page.getByRole('button', { name: /Neuer Vorstoss/ }).click()
    const modal = page.locator('.pw-modal').first()
    await modal.locator('input.pw-input').first().waitFor({ state: 'visible', timeout: 30_000 })
    const fuss = modal.locator('.pw-modal-footer')
    await expect(fuss.getByRole('button', { name: 'Speichern' })).toBeVisible()
    await expect(fuss.getByRole('button', { name: 'Abbrechen' })).toBeVisible()
    await expect(modal.locator('.pw-btn-schliessen'), 'Im Neu-Modus darf es kein ✕ geben').toHaveCount(0)
    await modal.locator('input.pw-input').first().fill(TITEL)
    await fuss.getByRole('button', { name: 'Speichern' }).click()

    // Danach ist die Bearbeitung offen (jede Eingabe speichert sofort) —
    // es gibt KEINE Abbrechen/Speichern-Buttons mehr, dafür wieder das ✕.
    await expect(
      page.locator('.pw-modal h3', { hasText: 'Vorstoss bearbeiten' }),
      `Nach dem Erstellen öffnet die Bearbeitung nicht (JS-Fehler: ${jsFehler.join(' | ') || 'keine'})`,
    ).toBeVisible({ timeout: 15_000 })
    await expect(
      page.locator('.pw-modal input.pw-input').first(),
      'Die Bearbeitung zeigt den Titel nicht',
    ).toHaveValue(TITEL, { timeout: 15_000 })
    await expect(page.locator('.pw-modal .pw-modal-footer')).toHaveCount(0)
    await expect(page.locator('.pw-modal .pw-btn-schliessen')).toBeVisible()
    expect(jsFehler, `JavaScript-Fehler auf der Seite: ${jsFehler.join(' | ')}`).toEqual([])

    // Schliessen über ✕ — der Vorstoss ist gespeichert und erscheint in der Übersicht.
    await page.locator('.pw-modal .pw-btn-schliessen').click()
    // Seit F119 steht der Vorstoss breit in einer Tabellenzeile, schmal in
    // einer Karte — gesucht wird, was sichtbar ist.
    const karte = page
      .locator('.pw-vorstoesse .pw-tabelle-vorstoesse tbody tr, .pw-vorstoesse .pw-data-card')
      .filter({ hasText: TITEL })
      .locator('visible=true')
      .first()
    await expect(karte, 'Vorstoss erscheint nicht in der Übersicht').toBeVisible({ timeout: 30_000 })

    // Der eigentliche Datenverlust-Bug: erneut öffnen – der Titel darf NICHT leer sein.
    // In der Tabellenzeile steht mittig eine Auswahlliste; geklickt wird in den
    // freien Bereich der Titelzelle (F119).
    const zielzelle = karte.locator('.pw-col-titel')
    await (await zielzelle.count() > 0 ? zielzelle.first() : karte).click()
    await expect(
      page.locator('.pw-modal input.pw-input').first(),
      'Beim Öffnen ist der Titel leer – Datenverlust',
    ).toHaveValue(TITEL, { timeout: 15_000 })
  })

  test('Notiz speichert über das Häkchen und erscheint im Vorstoss', async ({ page }) => {
    await login(page, USER)
    await erstelleVorstossUndOeffne(page, 'Notiz')

    // Geteilte Notizen-Komponente (wie beim Geschäft): erst «+ Neue Notiz», dann
    // im geöffneten Editor tippen, danach speichert das Häkchen (kein Blur, kein Autosave).
    await neueNotizTippen(page, NOTIZ)

    await expect(
      page.locator('.pw-notizen-liste .pw-notiz-eintrag').getByText(NOTIZ, { exact: false }).first(),
      'Notiz erscheint nach dem Speichern nicht',
    ).toBeVisible({ timeout: 15_000 })
    expect(jsFehler, `JavaScript-Fehler: ${jsFehler.join(' | ')}`).toEqual([])
  })

  test('Vorstoss: Feldänderung bleibt mit Autor und Werten im Verlauf, vorhandene Notizen bleiben erhalten', async ({ page }) => {
    await login(page, USER)
    const erstellt = page.waitForResponse(r => r.request().method() === 'POST' && /\/vorstoesse\/?$/.test(new URL(r.url()).pathname))
    const alt = await erstelleVorstossUndOeffne(page, 'Verlauf')
    const anlegen = await erstellt
    expect(anlegen.ok()).toBeTruthy()
    const id = Number((await anlegen.json()).id)
    expect(id).toBeGreaterThan(0)
    try {
      const notiz = `Erhaltene Notiz ${id}`
      await neueNotizTippen(page, notiz)
      const neu = `${alt} geändert`
      const modal = page.locator('.pw-modal').first()
      const gespeichert = page.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith(`/vorstoesse/${id}`))
      await modal.locator('input.pw-input').first().fill(neu)
      await modal.locator('h3').first().click()
      expect((await gespeichert).ok()).toBeTruthy()
      const verlauf = modal.locator('.pw-timeline-eintrag').filter({ hasText: 'Angaben geändert' })
      await expect(verlauf).toHaveCount(1)
      await expect(verlauf).toContainText(`Titel: «${alt}» → «${neu}»`)
      await expect(verlauf.locator('.pw-timeline-autor')).not.toHaveText('unbekannt')
      await expect(modal.locator('.pw-notizen-liste .pw-notiz-eintrag')).toContainText(notiz)
      await expect(modal.locator('.pw-notizen-liste')).not.toContainText('Angaben geändert')

      await page.evaluate(() => {
        window.__vorstossVerlaufFehlte = false
        const modal = document.querySelector('.pw-modal')
        window.__vorstossVerlaufObserver = new MutationObserver(() => {
          if (![...modal.querySelectorAll('.pw-timeline-eintrag')].some(e => e.textContent.includes('Angaben geändert'))) window.__vorstossVerlaufFehlte = true
        })
        window.__vorstossVerlaufObserver.observe(modal, { childList: true, subtree: true })
      })
      const notizBearbeitet = `${notiz} bearbeitet`
      const eintrag = modal.locator('.pw-notizen-liste .pw-notiz-eintrag').filter({ hasText: notiz })
      await eintrag.locator('.pw-notiz-inhalt').click()
      const editor = eintrag.locator('.ProseMirror')
      await editor.fill(notizBearbeitet)
      const notizGespeichert = page.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.includes(`/vorstoesse/${id}/notizen/`))
      await eintrag.locator('.pw-notiz-bearbeiten-aktionen button[title="Speichern"]').click()
      expect((await notizGespeichert).ok()).toBeTruthy()
      await expect(modal.locator('.pw-notizen-liste .pw-notiz-eintrag')).toContainText(notizBearbeitet)
      await expect(verlauf).toHaveCount(1)
      expect(await page.evaluate(() => {
        window.__vorstossVerlaufObserver.disconnect()
        return window.__vorstossVerlaufFehlte
      })).toBe(false)

      await oeffneVorstoesse(page)
      const karte = page.locator('.pw-vorstoesse .pw-tabelle-vorstoesse tbody tr, .pw-vorstoesse .pw-data-card')
        .filter({ hasText: neu }).locator('visible=true').first()
      const titelzelle = karte.locator('.pw-col-titel')
      await (await titelzelle.count() > 0 ? titelzelle.first() : karte).click()
      await expect(page.locator('.pw-modal input.pw-input').first()).toHaveValue(neu)
      await expect(page.locator('.pw-modal .pw-timeline-eintrag').filter({ hasText: 'Angaben geändert' })).toContainText(`Titel: «${alt}» → «${neu}»`)
      await expect(page.locator('.pw-modal .pw-notizen-liste .pw-notiz-eintrag')).toContainText(notizBearbeitet)

      const token = await page.evaluate(() => window.OC?.requestToken || '')
      const antwort = await page.request.get(`${BASE_URL}/index.php/apps/parlwin/vorstoesse`, { headers: { requesttoken: token } })
      expect(antwort.ok()).toBeTruthy()
      const daten = (await antwort.json()).find(v => Number(v.id) === id)
      const aenderungen = daten.aktionen.filter(a => a.aktionTyp === 'aenderung')
      expect(aenderungen).toHaveLength(1)
      expect(aenderungen[0]).toMatchObject({ aktionCode: 'angaben_geaendert', autorUid: USER.name, titel: 'Angaben geändert' })
      const notizen = daten.aktionen.filter(a => a.aktionTyp === 'notiz')
      expect(notizen).toHaveLength(1)
      expect(notizen[0].text).toContain(notizBearbeitet)
      expect(jsFehler).toEqual([])
    } finally {
      const token = await page.evaluate(() => window.OC?.requestToken || '')
      const geloescht = await page.request.delete(`${BASE_URL}/index.php/apps/parlwin/vorstoesse/${id}`, { headers: { requesttoken: token } })
      expect(geloescht.ok()).toBeTruthy()
    }
  })

  test('Notiz bearbeiten, löschen und wiederherstellen — identisch zum Geschäft', async ({ page }) => {
    const bearbeitet = `${NOTIZ} bearbeitet`
    await login(page, USER)
    await erstelleVorstossUndOeffne(page, 'NotizEdit')
    await neueNotizTippen(page, NOTIZ)

    const liste = page.locator('.pw-notizen-liste')
    const eintrag = liste.locator('.pw-notiz-eintrag', { hasText: NOTIZ }).first()
    await eintrag.waitFor({ state: 'visible', timeout: 30_000 })

    // Bearbeiten: Klick auf den Notiztext öffnet den Inline-Editor; Text ergänzen, das Häkchen speichert (Version).
    await eintrag.locator('.pw-notiz-inhalt').click()
    const editEditor = eintrag.locator('.ProseMirror').first()
    await editEditor.waitFor({ state: 'visible', timeout: 15_000 })
    await editEditor.click()
    await page.waitForTimeout(300)
    await page.keyboard.press('Control+End') // ans Textende, damit angehängt statt vorangestellt wird
    await editEditor.pressSequentially(' bearbeitet', { delay: 25 })
    await eintrag.locator('.pw-notiz-bearbeiten-aktionen button[title="Speichern"]').first().click()
    await expect(
      liste.getByText(bearbeitet, { exact: false }).first(),
      'Bearbeitete Notiz erscheint nicht',
    ).toBeVisible({ timeout: 15_000 })

    // Löschen (Soft-Delete): erscheint als Vermerk mit Wiederherstellen in der
    // Aktionszeitleiste, nicht mehr in der Notizenliste.
    const zeitleiste = page.locator('.pw-detail-abschnitt', { hasText: 'Aktionszeitleiste' })
    await liste.locator('.pw-notiz-eintrag', { hasText: bearbeitet }).first()
      .locator('.pw-notiz-loeschen').click()
    await expect(
      zeitleiste.getByText('hat seine Notiz gelöscht', { exact: false }).first(),
      'Gelöschte Notiz erscheint nicht als Vermerk in der Aktionszeitleiste',
    ).toBeVisible({ timeout: 15_000 })
    await expect(
      liste.locator('.pw-notiz-eintrag', { hasText: bearbeitet }),
      'Gelöschte Notiz steht noch in der Notizenliste',
    ).toHaveCount(0)

    // Wiederherstellen (Undo) über die Aktionszeitleiste: der Text kommt in die Liste zurück.
    await zeitleiste.locator('button[title="Löschen rückgängig machen"]').first().click()
    await expect(
      liste.getByText(bearbeitet, { exact: false }).first(),
      'Wiederhergestellte Notiz erscheint nicht',
    ).toBeVisible({ timeout: 15_000 })
  })

  test('Vorstoss mit einem Geschäft verknüpfen schliesst ihn ab', async ({ page }) => {
    await login(page, USER)
    await erstelleVorstossUndOeffne(page, 'Verknuepfen')

    const verknuepfenBtn = page.locator('.pw-modal button', { hasText: 'Mit Geschäft verknüpfen' })
    await verknuepfenBtn.waitFor({ state: 'visible', timeout: 30_000 })
    await verknuepfenBtn.click()
    // Auswahl-Dialog: erstes vorgeschlagenes Geschäft wählen.
    const ersterVorschlag = page.locator('.pw-verknuepfen-liste .pw-verknuepfen-eintrag').first()
    await ersterVorschlag.waitFor({ state: 'visible', timeout: 30_000 })
    await ersterVorschlag.click()

    // Zurück im Vorstoss-Dialog: der Vorstoss ist als verknüpft/abgeschlossen markiert.
    await expect(
      page.locator('.pw-modal').getByText(/verknüpft/i).first(),
      'Verknüpfung wird nicht bestätigt',
    ).toBeVisible({ timeout: 15_000 })
  })
})
