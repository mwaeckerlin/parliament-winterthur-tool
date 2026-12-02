// Nimmt die Ansichten von parlwin über alle Formate auf, für die Beurteilung
// am Bild (Skill `design-test`).
//
// Warum nicht der webdesign-scanner: Dessen Ablauf kommt an der Anmeldung von
// Nextcloud nicht vorbei — gemessen am 2026-10-16 über sieben Läufe. Das Konto
// gilt (an der Schnittstelle der Instanz geprüft), das Kennwort kommt im Feld
// Zeichen für Zeichen richtig an (im sichtbaren Feld gelesen), und die Seite
// antwortet trotzdem «Wrong login or password». Die Browsertests des Projekts
// melden sich in derselben Instanz zuverlässig an, darum nehmen sie die Bilder
// auf; der Skill lässt das ausdrücklich zu.
//
// Jedes Format bekommt einen eigenen Kontext und eine eigene Seite: Über eine
// einzige Seite brach der Lauf am 2026-10-16 nach 51 Bildern mit «Target page,
// context or browser has been closed» ab, und die Telefonformate und das
// Papier fehlten. Die Anmeldung läuft einmal und wird als Sitzungsstand
// weitergereicht.
//
// Diese Datei gehört NICHT in die Suite: Sie läuft in einem eigenen Image,
// gebaut aus dem Playwright-Image des Projekts (.claude/design-scan.sh).

import { test, expect, request } from '@playwright/test'
import { mkdirSync, existsSync, lstatSync } from 'node:fs'
import { dirname, relative, isAbsolute } from 'node:path'

const BASE_URL = process.env.PARLWIN_BASE_URL || 'http://nextcloud-nginx:8080'
const AUS = process.env.PW_DESIGN_OUT || '/work/bilder'
const NUTZER = process.env.PW_DESIGN_USER || 'design-review'
const KENNWORT = process.env.PW_DESIGN_PASS || ''
// Die Sitzung mit ihren Cookies liegt ausserhalb von AUS: tests/regression/stack.mjs
// und .claude/design-scan.sh kopieren AUS mit den Bildern auf den Rechner.
const SITZUNG = process.env.PW_DESIGN_SITZUNG || '/work/.anmeldung/design-review.json'

async function designArtefakt(page, art, optionen) {
  const datei = relative(AUS, optionen.path)
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*\.(?:png|pdf)$/.test(datei)
    || datei.includes('..') || isAbsolute(datei) || (art !== 'screenshot' && art !== 'pdf')) {
    throw new Error('Ungültiger Dateiname der Aufnahme')
  }
  await page[art](optionen)
  const stand = lstatSync(optionen.path)
  if (!stand.isFile() || stand.isSymbolicLink() || stand.size < 1) throw new Error('Die Aufnahme wurde nicht als Datei geschrieben')
  process.stdout.write('\nPARLWIN_DESIGN_ARTEFAKT ' + JSON.stringify({ datei, writtenAt: new Date().toISOString() }) + '\n')
}

// Der Katalog des webdesign-scanner, dazu die Teilbreiten, an denen ein
// Layout zuerst bricht.
const FORMATE = [
  ['desktop-4-3', 1024, 768],
  ['hd', 1280, 720],
  ['desktop-16-10', 1440, 900],
  ['desktop-16-9', 1600, 900],
  ['full-hd', 1920, 1080],
  ['full-hd-half', 960, 1080],
  ['desktop-21-9-fhd', 2560, 1080],
  ['desktop-21-9', 3440, 1440],
  ['desktop-21-9-third', 1146, 1440],
  ['desktop-21-9-half', 1720, 1440],
  ['uhd', 3840, 2160],
  ['tablet-portrait', 768, 1024],
  ['tablet-landscape', 1024, 768],
  ['phone-small', 360, 640],
  ['phone-medium', 390, 844],
  ['phone-large', 430, 932],
  ['phone-landscape', 844, 390],
  ['desktop-4-3-half', 512, 768],
  ['hd-half', 640, 720],
  ['desktop-16-10-half', 720, 900],
  ['desktop-16-9-half', 800, 900],
  ['desktop-21-9-fhd-third', 853, 1080],
  ['desktop-21-9-fhd-half', 1280, 1080],
  ['desktop-21-9-fhd-two-thirds', 1706, 1080],
  ['desktop-21-9-two-thirds', 2293, 1440],
  ['uhd-half', 1920, 2160],
]

// Die Ansichten, um die es in den Befunden geht: der Name des Eintrags in der
// Seitenleiste und ein Element, das nur diese Ansicht hat.
const ANSICHTEN = [
  ['geschaefte', 'Geschäfte', '.pw-geschaefte'],
  // F36: die Sitzungen mit ihren Filtern und der Suche.
  ['sitzungen', 'Sitzungen', '.pw-sitzungen'],
  ['vorstoesse', 'Vorstösse', '.pw-vorstoesse'],
  ['kommissionen', 'Kommissionen', '.pw-kommissionen'],
  // F144: die Beschlüsse des Stadtrats, als Karten mit Dokumenten und Notizen.
  ['stadtratsbeschluesse', 'Stadtratsbeschlüsse', '.pw-srb-karte'],
  ['mitglieder', 'Mitglieder', '.pw-mitglieder'],
  // F123: die Grafik in beiden Massen. Der vierte Eintrag sagt, was nach dem
  // Öffnen der Ansicht noch zu tun ist.
  ['budget-grafik', 'Budget', '.pw-budget-grafik', async (page) => {
    await page.getByRole('tab', { name: 'Grafik' }).click()
    await page.waitForTimeout(2500)
  }],
  ['budget-stellen', 'Budget', '.pw-budget-grafik', async (page) => {
    await page.getByRole('tab', { name: 'Grafik' }).click()
    await page.locator('.pw-grafik-mass button', { hasText: 'Stellen' }).click()
    await page.waitForTimeout(2500)
  }],
  // F138: der Tab «Anträge» mit seiner Kopfzeile — der PDF-Knopf und die
  // beiden Wege der Tabelle («Excel in die Dateien», «Excel herunterladen»).
  // Der Tab heisst nach der Zahl der Anträge, darum über das Muster.
  //
  // Eine leere Liste zeigt nichts: Die Instanz des Laufs hat keine Anträge, und
  // das Bild davon beantwortet keine Frage über ihre Darstellung. Der Lauf legt
  // deshalb zwei Anträge an — einen mit Betrag und einen auf Zielwerte, der
  // keinen trägt und den Zielwert in der Betragsspalte zeigt (F109).
  ['budget-antraege', 'Budget', '.pw-antraege-kopf', async (page) => {
    await antraegeAnlegen(page)
    await page.getByRole('tab', { name: /Anträge$/ }).click()
    await page.waitForTimeout(1200)
  }],
  // F129: der Tab «Personalbestand» trägt seit dem 26.10.2026 die Seite im
  // Budgetbuch, wie die Karte im Globalbudget.
  ['budget-personal', 'Budget', '.pw-budget-personal .pw-data-card', async (page) => {
    await page.getByRole('tab', { name: 'Personalbestand' }).click()
    await page.waitForTimeout(1200)
  }],
  // F87: die Karten der Investitionsrechnung mit «Summe der Jahre» und
  // «Bewilligter Kredit», und das Detail eines Vorhabens mit der Jahresreihe
  // und der Kontotabelle samt Total.
  // Die Tabs liegen alle im Dokument und werden nur ein- und ausgeblendet, also
  // trifft «.pw-data-card» 669 Karten, davon die erste unsichtbar. Gewartet wird
  // auf eine Karte DIESES Tabs.
  ['budget-investition', 'Budget', '.pw-budget-investitionen .pw-data-card', async (page) => {
    await page.getByRole('tab', { name: 'Investitionsrechnung' }).click()
    await page.waitForTimeout(1200)
  }],
  // Befund von Marc am 24.10.2026: Das Antragsformular läuft rechts aus dem
  // Bild, «Betrag CHF» ist abgeschnitten. Ein Zustand, der sich öffnen lässt,
  // wird nur gemessen, wenn der Lauf ihn öffnet — die Messung vom 20.10.2026
  // fand nichts, weil sie das Formular nie aufmachte.
  ['budget-antragsform', 'Budget', '.pw-antrag-form', async (page) => {
    await page.locator('.pw-budget-card-aktionen button', { hasText: '+ Antrag' }).first().click()
    await page.waitForTimeout(800)
  }],
  ['budget-antragsform-ziele', 'Budget', '.pw-antrag-ziele[open]', async (page) => {
    await page.locator('.pw-budget-card-aktionen button', { hasText: '+ Antrag' }).first().click()
    await page.waitForTimeout(800)
    await page.locator('.pw-antrag-ziele > summary').first().click()
    await page.waitForTimeout(500)
  }],
  ['budget-investition-detail', 'Budget', '.pw-pg-detail', async (page) => {
    await page.getByRole('tab', { name: 'Investitionsrechnung' }).click()
    await page.waitForTimeout(1200)
    await page.locator('.pw-budget-investitionen .pw-pg-detail-knopf').first().click()
    await page.waitForTimeout(800)
  }],
]

// Beide Aufnahme-Anträge werden anhand ihrer Begründung wiederverwendet.
async function antraegeAnlegen(page) {
  const jahre = await (await designApi(page, 'get', '/budget/jahre')).json()
  expect(jahre.length, 'Budgetjahr für die Aufnahme fehlt').toBeGreaterThan(0)
  const stand = await (await designApi(page, 'get', `/budget/${jahre[0].jahr}`)).json()
  expect(Array.isArray(stand.antraege)).toBe(true)
  const betragText = `${DESIGN_KENNUNG}: Verzicht auf den Ausbau der Architektur, solange die Sicherheit gedeckt bleibt.`
  const zielText = `${DESIGN_KENNUNG}: Die bisherigen Zielwerte liegen deutlich unter den tatsächlich erzielten Nettorenditen.`
  const finde = text => stand.antraege.find(a => String(a.begruendung).includes(text))
  const vorhandenBetrag = finde(betragText)
  const vorhandenZiel = finde(zielText)
  for (const a of [vorhandenBetrag, vorhandenZiel].filter(Boolean)) designAntraege.add(a.id)
  if (vorhandenBetrag && vorhandenZiel) return
  const karten = page.locator('.pw-budget-global .pw-data-card:has(.pw-budget-card-aktionen)')
  await expect(karten.first()).toBeVisible({ timeout: 30_000 })
  expect(await karten.count()).toBeGreaterThanOrEqual(2)
  const speichern = async (formular, text) => {
    await formular.locator('[aria-label="Begründung"]').fill(text)
    const antwort = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/budget/${jahre[0].jahr}/antraege`))
    await formular.getByRole('button', { name: 'Antrag', exact: true }).click()
    const ergebnis = await antwort
    expect(ergebnis.ok()).toBe(true)
    const antrag = await ergebnis.json()
    expect(antrag.id).toBeGreaterThan(0)
    designAntraege.add(antrag.id)
    await expect(formular).toBeHidden()
  }
  if (!vorhandenBetrag) {
    const karte = karten.nth(0)
    await karte.locator('.pw-budget-card-aktionen button', { hasText: '+ Antrag' }).click()
    const formular = karte.locator('.pw-antrag-form')
    await formular.locator('input[type="number"]').first().fill('-250000')
    await speichern(formular, betragText)
  }
  if (!vorhandenZiel) {
    const karte = karten.nth(1)
    await karte.locator('.pw-budget-card-aktionen button', { hasText: '+ Antrag' }).click()
    const ziele = karte.locator('.pw-antrag-ziele')
    await expect(ziele).toHaveCount(1)
    await ziele.locator('summary').click()
    await karte.locator('.pw-antrag-ziel-eingabe input').first().fill('4')
    await speichern(karte.locator('.pw-antrag-form'), zielText)
  }
}

const PAPIERE = [['A4', false], ['A4-quer', true], ['A3', false], ['A5', false], ['Letter', false], ['A3-quer', true], ['A5-quer', true], ['Letter-quer', true]]

async function anmelden(page) {
  await page.goto(`${BASE_URL}/index.php/login`)
  await page.waitForSelector('input[name="user"]', { state: 'visible', timeout: 30_000 })
  await page.fill('input[name="user"]', NUTZER)
  await page.fill('input[name="password"]', KENNWORT)
  for (let versuch = 0; versuch < 3; versuch++) {
    void page.click('button[type="submit"], input[type="submit"]', { noWaitAfter: true }).catch(() => {})
    try {
      await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 12_000, waitUntil: 'commit' })
      await page.waitForLoadState('domcontentloaded').catch(() => {})
      return
    } catch { /* nächster Versuch */ }
  }
  throw new Error('Anmeldung nicht möglich')
}

/**
 * Klappt die Navigationsleiste zu, solange sie über dem Inhalt liegt.
 *
 * Nextcloud legt sie auf schmalen Fenstern über den Inhalt und lässt ihn
 * durchscheinen; wer die Ansicht gewählt hat, sieht dann beides übereinander.
 * Gemessen wird die Überdeckung selbst, damit kein Grenzwert geraten wird.
 * Der Griff heisst «Open navigation», also klein geschrieben.
 */
async function navigationSchliessen(page) {
  const ueberdeckung = () => page.evaluate(() => {
    const nav = document.querySelector('#app-navigation, #app-navigation-vue, .app-navigation')
    const inhalt = document.querySelector('#app-content, #app-content-vue, .app-content')
    if (!nav || !inhalt) return false
    const n = nav.getBoundingClientRect()
    const i = inhalt.getBoundingClientRect()
    return n.width > 0 && n.right > i.left + 1
  })
  // Der Klick geht direkt an den Knopf: Playwright wartet sonst auf
  // Sichtbarkeit und Ruhe, und die Leiste bewegt sich gerade — drei Versuche
  // mal fünf Sekunden Wartezeit je Ansicht brachten die Aufnahme über ihre
  // Zeit (gemessen am 24.10.2026).
  for (let versuch = 0; versuch < 3; versuch++) {
    if (!(await ueberdeckung())) { return }
    await page.evaluate(() => {
      const knopf = [...document.querySelectorAll('button')]
        .find((b) => /navigation/i.test(b.getAttribute('aria-label') || ''))
      if (knopf) { knopf.click() }
    })
    await page.waitForTimeout(400)
  }
}

async function ansichtOeffnen(page, eintrag, warten, danach) {
  // Die Anwendung wechselt die Ansicht über die Seitenleiste; eine Adresse mit
  // Anker ist kein Weg dorthin. Am 2026-10-16 zeigten darum alle 51 Bilder
  // eines Laufs die Geschäfte, auch die unter dem Namen «kommissionen». Die
  // Browsertests des Projekts klicken den Eintrag, und das tut dieser Lauf
  // auch. Auf schmalen Formaten liegt die Seitenleiste hinter ihrem Knopf.
  await page.goto(`${BASE_URL}/index.php/apps/parlwin/`)
  await page.waitForLoadState('networkidle').catch(() => {})
  const link = page.getByRole('link', { name: eintrag, exact: true })
  // Derselbe Griff, den die Browsertests des Projekts nehmen: Nextcloud nennt
  // ihn «Open navigation» — klein geschrieben, darum ohne Rücksicht auf Gross
  // und Klein. Mit dem alten Treffer auf «Navigation» traf der Klick nichts,
  // die Leiste blieb über dem Inhalt, und die Aufnahme lief in ihre Zeit
  // (gemessen am 24.10.2026).
  const schalter = page.getByRole('button', { name: /navigation/i }).first()
  if (!(await link.isVisible().catch(() => false))) {
    await schalter.click().catch(() => {})
  }
  await link.click()
  await navigationSchliessen(page)
  if (danach) {
    await danach(page)
  }
  // Ohne Auffangen: Ein Bild der falschen Ansicht ist schlimmer als ein
  // abgebrochener Lauf, weil es wie ein Befund aussieht.
  await page.waitForSelector(warten, { state: 'visible', timeout: 30_000 })
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(600)
}

test.describe.configure({ mode: 'default' })

test('anmelden', async ({ browser }) => {
  test.setTimeout(120_000)
  mkdirSync(AUS, { recursive: true })
  mkdirSync(dirname(SITZUNG), { recursive: true })
  const kontext = await browser.newContext()
  const page = await kontext.newPage()
  await anmelden(page)
  await kontext.storageState({ path: SITZUNG })
  await kontext.close()
})

// Die Ansicht wird breit geöffnet und erst danach auf das Format verkleinert.
// Auf schmalen Formaten liegt die Navigationsleiste von Nextcloud über dem
// Inhalt; jeder Klick darin ging an die Leiste, und die Aufnahme lief in ihre
// Zeit, statt Bilder zu liefern (gemessen am 24.10.2026). Fotografiert wird
// derselbe Zustand: Die Seite rechnet ihre Aufteilung beim Verkleinern neu,
// und die Leiste steht dann so, wie sie der Anwender nach seiner Wahl sieht.
const BREIT = { width: 1920, height: 1080 }

for (const [format, breite, hoehe] of FORMATE) {
  test(`Format ${format}`, async ({ browser }) => {
    // Neun Ansichten, jede einmal breit geöffnet und einmal verkleinert: Mit
    // drei Minuten je Format lief die Aufnahme am 24.10.2026 in ihre Zeit.
    test.setTimeout(300_000)
    const kontext = await designKontext(browser, { viewport: BREIT })
    const page = await kontext.newPage()
    const fehler = []
    for (const [name, eintrag, warten, danach] of ANSICHTEN) {
      await designVersuch(fehler, `${format} ${name}`, async () => {
      await page.setViewportSize(BREIT)
      await ansichtOeffnen(page, eintrag, warten, danach)
      await page.setViewportSize({ width: breite, height: hoehe })
      await page.waitForTimeout(800)
      // Beim Verkleinern legt Nextcloud die Leiste über den Inhalt, ohne sie
      // zuzuklappen: Das Bild zeigte beides übereinander (24.10.2026).
      await navigationSchliessen(page)
      await designArtefakt(page, 'screenshot', { path: `${AUS}/${format}--${name}.png`, fullPage: true })
      })
    }
    await kontext.close()
    designAbschluss(fehler)
  })
}

/**
 * Die Kästen der Seitenaufteilung, Format für Format: Wo steht die
 * Navigationsleiste, wo der Inhalt, wie breit ist jeder. Am 24.10.2026 war der
 * Inhalt bei 1024×768 ein Drittel breit und lag unter der Navigationsleiste;
 * am Bild war die Ursache nicht zu sehen, an diesen Zahlen schon.
 */
test('Kästen messen', async ({ browser }) => {
  test.setTimeout(600_000)
  const WAHL = ['desktop-4-3', 'hd', 'full-hd', 'tablet-landscape']
  for (const [format, breite, hoehe] of FORMATE.filter(f => WAHL.includes(f[0]))) {
    const kontext = await designKontext(browser, { viewport: { width: breite, height: hoehe } })
    const page = await kontext.newPage()
    await ansichtOeffnen(page, ...ANSICHTEN[0].slice(1))
    const kaesten = await page.evaluate(() => {
      const wahl = ['#header', '#content-vue', '#content', '#app-navigation-vue', '#app-navigation',
        '#app-content-vue', '#app-content', '.pw-view', '.pw-geschaefte', '.pw-table-wrap',
        // Der Griff von Nextcloud und unser Vollbild-Knopf daneben: Beide
        // müssen in Grösse, Fläche und Lage dasselbe sein (Marc, 24.10.2026).
        '.app-navigation-toggle', 'button[aria-label="Open navigation"]',
        '.pw-vollbild-knopf', '.pw-view-header']
      const aus = []
      for (const auswahl of wahl) {
        const el = document.querySelector(auswahl)
        if (!el) { aus.push(`${auswahl}: fehlt`); continue }
        const r = el.getBoundingClientRect()
        const s = getComputedStyle(el)
        aus.push(`${auswahl}: x=${Math.round(r.x)} y=${Math.round(r.y)} b=${Math.round(r.width)} h=${Math.round(r.height)}`
          + ` display=${s.display} position=${s.position} margin=${s.margin} width=${s.width}`)
      }
      aus.push('--body-container-margin=' + getComputedStyle(document.body).getPropertyValue('--body-container-margin'))
      return aus
    })
    process.stderr.write(`[kasten] ===== ${format} ${breite}×${hoehe} =====\n`)
    for (const zeile of kaesten) { process.stderr.write(`[kasten] ${zeile}\n`) }
    await kontext.close()
  }
  expect(true).toBe(true)
})

/**
 * Die offene Liste des Filters «Departement», in jedem Format und in drei
 * Zuständen: geöffnet mit geladenen Einträgen, geöffnet bevor die Einträge
 * ankamen (die Antwort des Servers wird bis dahin zurückgehalten), und mit
 * der Fläche, die eine Bildschirmtastatur übrig lässt. Fotografiert wird das
 * Fenster, weil die Liste fest im Fenster steht.
 */
test('Filterliste aufnehmen', async ({ browser }) => {
  test.setTimeout(1_800_000)
  const budgetAnsicht = (url) => /\/apps\/parlwin\/budget\/\d{4}$/.test(new URL(url).pathname)
  const ruhig = async (menu) => {
    let vorher = ''
    let gleich = 0
    await expect.poll(async () => {
      const jetzt = JSON.stringify(await menu.boundingBox())
      gleich = jetzt === vorher ? gleich + 1 : 0
      vorher = jetzt
      return gleich
    }, { timeout: 10_000, intervals: [100] }).toBeGreaterThanOrEqual(3)
  }
  const sichtbarX = async (link) => ((await link.boundingBox().catch(() => null)) || { x: -1 }).x
  const fehler = []
  for (const [format, breite, hoehe] of FORMATE) {
    for (const zustand of ['geladen', 'spaet', 'tastatur']) {
      await designVersuch(fehler, `${format} Filterliste ${zustand}`, async () => {
      const kontext = await designKontext(browser, { viewport: { width: breite, height: hoehe } })
      const page = await kontext.newPage()
      let freigeben = () => {}
      try {
      if (zustand === 'spaet') {
        const freigabe = new Promise((weiter) => { freigeben = weiter })
        await page.route((url) => budgetAnsicht(url.href), async (route) => {
          await freigabe
          await route.continue()
        })
      }
      await page.goto(`${BASE_URL}/index.php/apps/parlwin/`)
      await page.waitForSelector('.pw-view-content', { timeout: 30_000 })
      const schalter = page.getByRole('button', { name: /navigation/i }).first()
      const budget = page.getByRole('link', { name: 'Budget', exact: true })
      if ((await sichtbarX(budget)) < 0) { await schalter.click() }
      await budget.click()
      await expect(page.locator('.pw-view-title')).toHaveText('Budget', { timeout: 20_000 })
      if (zustand !== 'spaet') {
        await page.waitForLoadState('networkidle').catch(() => {})
      }
      if ((await sichtbarX(budget)) < 0) {
        await schalter.click()
        await expect.poll(() => sichtbarX(budget)).toBeGreaterThanOrEqual(0)
      }
      const beschriftung = page.locator('#pw-filter-slot label', { hasText: /^\s*Departement\s*$/ }).first()
      await beschriftung.scrollIntoViewIfNeeded()
      await beschriftung.locator('xpath=ancestor::*[.//div[contains(@class,"v-select")]][1]')
        .locator('.v-select .vs__dropdown-toggle').first().click()
      const menu = page.locator('.vs__dropdown-menu').first()
      await menu.waitFor({ state: 'visible', timeout: 10_000 })
      if (zustand === 'spaet') {
        freigeben()
        await menu.locator('.vs__dropdown-option').first().waitFor({ state: 'visible', timeout: 30_000 })
      }
      if (zustand === 'tastatur') {
        await page.setViewportSize({ width: breite, height: Math.round(hoehe * 0.52) })
      }
      await ruhig(menu)
      await designArtefakt(page, 'screenshot', { path: `${AUS}/${format}--filterliste-${zustand}.png` })
      } finally {
        freigeben()
        await page.unrouteAll({ behavior: 'wait' })
        await kontext.close()
      }
      })
    }
  }
  designAbschluss(fehler)
})

/**
 * Wo die beiden Griffe liegen: der Behälter, die Navigationsleiste und der
 * Inhaltsbereich, offen und zugeklappt. Marc am 26.10.2026: beide Knöpfe ganz
 * in die Leiste, rechts an deren Rand; zugeklappt beide nach links, bis der
 * linke am linken Rand steht.
 */
test('Griffe messen', async ({ browser }) => {
  test.setTimeout(300_000)
  const kontext = await designKontext(browser, { viewport: BREIT })
  const page = await kontext.newPage()
  await ansichtOeffnen(page, 'Budget', '.pw-budget-tabpanel')
  for (const zustand of ['offen', 'zu']) {
    if (zustand === 'zu') {
      await page.evaluate(() => {
        const knopf = [...document.querySelectorAll('button')]
          .find((b) => /navigation/i.test(b.getAttribute('aria-label') || ''))
        if (knopf) { knopf.click() }
      })
      await page.waitForTimeout(800)
    }
    const mass = await page.evaluate(() => {
      const kasten = (wahl) => {
        const el = document.querySelector(wahl)
        if (!el) { return wahl + ': fehlt' }
        const r = el.getBoundingClientRect()
        const s = getComputedStyle(el)
        return `${wahl}: x=${Math.round(r.x)} rechts=${Math.round(r.right)} breite=${Math.round(r.width)}`
          + ` y=${Math.round(r.y)} unten=${Math.round(r.bottom)} hoehe=${Math.round(r.height)}`
          + ` position=${s.position} margin-left=${s.marginLeft}`
      }
      const nav = document.querySelector('#app-navigation-vue, #app-navigation, .app-navigation')
      const wrap = document.querySelector('.app-navigation-toggle-wrapper')
      return [
        'nav-klassen: ' + (nav ? nav.className : 'fehlt'),
        'body-klassen: ' + document.body.className,
        'wrapper-klassen: ' + (wrap ? wrap.className : 'fehlt'),
        'wrapper-inset: ' + (wrap ? getComputedStyle(wrap).insetInlineStart : 'fehlt'),
        'wrapper-eltern: ' + (wrap && wrap.offsetParent ? wrap.offsetParent.id + '.' + wrap.offsetParent.className : 'fehlt'),
        kasten('#app-navigation-vue, #app-navigation, .app-navigation'),
        kasten('#app-content-vue, #app-content, .app-content'),
        kasten('.app-navigation-toggle-wrapper'),
        kasten('.app-navigation-toggle-wrapper > *:first-child'),
        kasten('.pw-vollbild-knopf'),
        kasten('#pw-search-slot'),
        kasten('#pw-search-slot button'),
        kasten('#pw-filter-slot'),
        kasten('.app-navigation__content, .app-navigation-list'),
      ].join('\n')
    })
    console.log(`[griffe ${zustand}]\n${mass}`)
  }
  await kontext.close()
})

test('Überlauf messen', async ({ browser }) => {
  // Marcs Regel vom 20.10.2026: Nichts geht über den Bildschirm hinaus. Was
  // breiter ist als sein Platz, wird hier genannt — Element, Ansicht, Format
  // und die beiden Breiten, damit die Ursache ohne Raten zu finden ist.
  // Die schmalen Formate entscheiden es; ein Element, das auf 1920 hinausläuft,
  // läuft auf 360 erst recht hinaus. Der Lauf über alle 18 Formate brauchte
  // länger als seine zehn Minuten und gab darum gar nichts aus (2026-10-20).
  const ENG = new Set(['phone-small', 'phone-medium', 'phone-large', 'phone-landscape', 'tablet-portrait', 'tablet-landscape', 'desktop-4-3', 'full-hd-half', 'full-hd'])
  test.setTimeout(1_800_000)
  const befunde = []
  for (const [format, breite, hoehe] of FORMATE.filter(f => ENG.has(f[0]))) {
    const kontext = await designKontext(browser, { viewport: BREIT })
    const page = await kontext.newPage()
    for (const [name, eintrag, warten, danach] of ANSICHTEN) {
      // Breit öffnen, schmal messen: siehe den Kommentar bei den Formaten.
      await page.setViewportSize(BREIT)
      await ansichtOeffnen(page, eintrag, warten, danach)
      await page.setViewportSize({ width: breite, height: hoehe })
      await page.waitForTimeout(800)
      await navigationSchliessen(page)
      const treffer = await page.evaluate((sicht) => {
        const raus = []
        if (document.documentElement.scrollWidth > sicht + 1) {
          raus.push(`DOKUMENT scrollWidth=${document.documentElement.scrollWidth} sichtbar=${sicht}`)
        }
        for (const el of document.querySelectorAll('body *')) {
          const r = el.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) { continue }
          // Was links neben dem Bild geparkt ist, läuft nicht hinaus: die
          // unsichtbaren Beschriftungen von Nextcloud und die zugeklappte
          // Navigation. Sie füllten die erste Messung (2026-10-20).
          if (r.right <= 0) { continue }
          // Ein seitwärts scrollender Behälter IST der Fehler, den Marc am
          // 20.10.2026 verboten hat — gleich ob er `auto` oder `scroll` sagt.
          const eigen = el.scrollWidth > el.clientWidth + 1
          const breiter = r.right > sicht + 1
          // Ein Element, das über SEINEN BEHÄLTER hinausragt, läuft ebenso
          // hinaus — im Kartenraster sieht man es aber nur in der rechten
          // Spalte am Bildrand. Marcs Bild vom 24.10.2026 zeigt genau das:
          // Die Karte mit dem offenen Antragsformular ist breiter als ihre
          // Spalte, und in der letzten Spalte ist «Betrag CHF» abgeschnitten.
          // Die Messung vom 20.10.2026 prüfte nur den Bildrand und fand
          // dieselbe Karte in der linken Spalte darum in Ordnung.
          const eltern = el.parentElement
          const pr = eltern ? eltern.getBoundingClientRect() : null
          const ueberEltern = pr !== null && pr.width > 0
            && (r.right > pr.right + 1 || r.left < pr.left - 1)
            && eltern.scrollWidth <= eltern.clientWidth + 1
          if (!eigen && !breiter && !ueberEltern) { continue }
          const kenn = `${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ').slice(0, 2).join('.')}`
          const behaelter = pr !== null ? ` in [${Math.round(pr.left)}..${Math.round(pr.right)}]` : ''
          raus.push(`${kenn} [${Math.round(r.left)}..${Math.round(r.right)}]${behaelter} scroll=${el.scrollWidth}/${el.clientWidth}`)
        }
        return raus.slice(0, 20)
      }, breite)
      for (const t of treffer) { befunde.push(`${format} ${name}: ${t}`) }
      // Je Ansicht ausgeben: Bricht der Lauf ab, steht das Gemessene trotzdem da.
      // eslint-disable-next-line no-console
      console.log(`[ueberlauf] ${format} ${name}: ${treffer.length ? '\n  ' + treffer.join('\n  ') : 'nichts'}`)
    }
    await kontext.close()
  }
  // eslint-disable-next-line no-console
  console.log('[ueberlauf]\n' + (befunde.join('\n') || 'nichts läuft über'))
})

test('Druck messen', async ({ browser }) => {
  // Was im Druck wirklich gilt, steht hier: Ohne diese Messung kostet jede
  // Vermutung über eine Regel einen ganzen Lauf.
  test.setTimeout(120_000)
  const kontext = await designKontext(browser, { viewport: { width: 1920, height: 1080 } })
  const page = await kontext.newPage()
  await ansichtOeffnen(page, 'Geschäfte', '.pw-geschaefte')
  await page.emulateMedia({ media: 'print' })
  const messung = await page.evaluate(() => {
    const lies = (el, felder) => {
      if (!el) return null
      const s = getComputedStyle(el)
      return Object.fromEntries(felder.map(f => [f, s[f]]))
    }
    const kasten = ['borderTopWidth', 'borderTopStyle', 'borderTopColor', 'backgroundColor', 'minHeight', 'boxShadow']
    const fluss = ['display', 'overflow', 'breakInside']
    return {
      toggle: lies(document.querySelector('.pw-card-prio .vs__dropdown-toggle'), kasten),
      vselect: lies(document.querySelector('.pw-card-prio .v-select'), kasten),
      kartePrio: lies(document.querySelector('.pw-card-prio'), kasten),
      karte: lies(document.querySelector('.pw-data-card'), fluss),
      raster: lies(document.querySelector('.pw-card-grid'), fluss),
      inhalt: lies(document.querySelector('.pw-view-content'), fluss),
      appContent: lies(document.querySelector('#app-content-vue, #app-content'), fluss),
      content: lies(document.querySelector('#content-vue, #content'), fluss),
      body: lies(document.body, fluss),
      // Wer zeichnet den Strich am rechten Blattrand? Alles, was im Druck
      // rechts aussen eine Farbe oder einen Rahmen hat, nennt sich hier.
      rechterRand: [...document.querySelectorAll('*')].filter((el) => {
        const r = el.getBoundingClientRect()
        if (r.right < window.innerWidth - 60 || r.width === 0) return false
        const s = getComputedStyle(el)
        const farbig = s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent'
        const rahmen = parseFloat(s.borderRightWidth) > 0 || parseFloat(s.borderLeftWidth) > 0
        return farbig || rahmen || s.boxShadow !== 'none'
      }).slice(0, 12).map((el) => {
        const s = getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return `${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ').slice(0, 2).join('.')} [${Math.round(r.left)}..${Math.round(r.right)}] bg=${s.backgroundColor} br=${s.borderRightWidth} ${s.borderRightColor} shadow=${s.boxShadow.slice(0, 40)}`
      }),
      // Was die Lücke unter «PRIORITÄT» hoch macht.
      prioHoehe: (() => {
        const el = document.querySelector('.pw-card-prio')
        if (!el) return null
        return [...el.querySelectorAll('*')].slice(0, 8).map((k) => {
          const s = getComputedStyle(k)
          return `${k.tagName.toLowerCase()}.${(k.className || '').toString().split(' ')[0]} h=${Math.round(k.getBoundingClientRect().height)} minH=${s.minHeight} pad=${s.padding}`
        })
      })(),
      kartenhoehen: [...document.querySelectorAll('.pw-data-card')].slice(0, 4).map(k => Math.round(k.getBoundingClientRect().height)),
      vorfahren: (() => {
        const kette = []
        let el = document.querySelector('.pw-data-card')
        while (el && el !== document.documentElement) {
          const s = getComputedStyle(el)
          kette.push(`${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ')[0]}: ${s.display}/${s.overflow}/${s.position}/${s.contain}`)
          el = el.parentElement
        }
        return kette
      })(),
    }
  })
  await page.emulateMedia({ media: null })
  // eslint-disable-next-line no-console
  console.log('[messung]', JSON.stringify(messung, null, 1))
  await kontext.close()
})

test('Papier', async ({ browser }) => {
  test.setTimeout(300_000 * PAPIERE.length / 5)
  const kontext = await designKontext(browser, {
    viewport: { width: 1920, height: 1080 },
  })
  const page = await kontext.newPage()
  const fehler = []
  for (const [name, eintrag, warten, danach] of ANSICHTEN) {
    await designVersuch(fehler, `Papier ${name}`, async () => {
    await ansichtOeffnen(page, eintrag, warten, danach)
    for (const [papier, quer] of PAPIERE) {
      await designVersuch(fehler, `${papier} ${name}`, async () => {
      await designArtefakt(page, 'pdf', {
        path: `${AUS}/papier-${papier}--${name}.pdf`,
        format: papier.replace('-quer', ''),
        landscape: quer,
        printBackground: true,
        margin: { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' },
      })
      })
    }
    })
  }
  await kontext.close()
  designAbschluss(fehler)
})

// Ergänzt dieselben Formate und Papierformate um die neuen Bedienzustände.
const DESIGN_KENNUNG = process.env.PW_DESIGN_FIXTURE || 'parlwin-design-aufnahme'
const DESIGN_APP = `${BASE_URL}/index.php/apps/parlwin`
const designTypen = new Set()
const designVorstoesse = new Set()
const designAntraege = new Set()

async function designApi(page, methode, pfad, data) {
  const requesttoken = await page.evaluate(() => window.OC?.requestToken || '')
  const antwort = await page.request[methode](`${DESIGN_APP}${pfad}`, {
    headers: { requesttoken, 'OCS-APIRequest': 'true' }, data,
  })
  expect(antwort.ok(), `${methode} ${pfad}: HTTP ${antwort.status()}`).toBe(true)
  return antwort
}

function designFreigabe() {
  let weiter
  const warten = new Promise(resolve => { weiter = resolve })
  return { warten, weiter }
}

async function designTyp(page, name) {
  const typen = await (await designApi(page, 'get', '/sitzungstypen')).json()
  let typ = typen.find(t => t.name === name)
  if (!typ) typ = await (await designApi(page, 'post', '/sitzungstypen', { name })).json()
  designTypen.add(typ.id)
  return typ
}

async function designSitzungen(page, aufnehmen, ziel) {
  await ansichtOeffnen(page, 'Sitzungen', '.pw-sitzungen')
  const a = await designTyp(page, `${DESIGN_KENNUNG}: Fraktionssitzung`)
  const b = await designTyp(page, `${DESIGN_KENNUNG}: Vorbereitung der Kommissionssitzung`)
  await ansichtOeffnen(page, 'Sitzungen', '.pw-sitzungen')
  const oeffnen = async name => {
    await page.getByRole('button', { name: /Neue Sitzung/ }).click()
    await page.locator('.v-popper__popper:visible').getByRole('menuitem', { name, exact: true }).click()
    await expect(page.locator('.pw-neue-sitzung-form')).toBeVisible()
  }
  const maske = page.locator('.pw-neue-sitzung-form')
  const titel = maske.locator('.pw-sitzung-titel-input')
  const text = 'Vorbereitung der Fraktionssitzung zur Beratung von Budget und Investitionsplanung'
  await oeffnen(a.name)
  await titel.fill(text)
  await aufnehmen('sitzung-neu')
  if (ziel === 'sitzung-neu') return
  await page.locator('.pw-neue-sitzung-overlay').click({ position: { x: 2, y: 2 } })
  await titel.press('Escape')
  await expect(titel).toHaveValue(text)
  await maske.getByRole('button', { name: 'Dialog schliessen' }).click()
  await oeffnen(b.name)
  await titel.fill('Vorbereitung der Sachkommission Bildung, Sport und Kultur')
  await maske.getByRole('button', { name: 'Dialog schliessen' }).click()
  await oeffnen(a.name)
  await expect(titel).toHaveValue(text)
  await aufnehmen('sitzung-entwurf')
  await maske.getByRole('button', { name: 'Abbrechen', exact: true }).click()
  await oeffnen(a.name)
  await expect(titel).toHaveValue(a.name)
  await maske.getByRole('button', { name: 'Abbrechen', exact: true }).click()
}

async function designBeschluesse(page, aufnehmen, ziel) {
  await page.goto(`${DESIGN_APP}/`)
  await expect(page.locator('.pw-view-title')).toBeVisible()
  const vorhanden = await (await designApi(page, 'get', '/stadtratsbeschluesse')).json()
  expect(vorhanden.length).toBeGreaterThan(0)
  const notizenVorher = await (await designApi(page, 'get', `/stadtratsbeschluesse/${vorhanden[0].id}/notizen`)).json()
  for (const notiz of notizenVorher.filter(n => n.text === `${DESIGN_KENNUNG}: Beratung in der nächsten Fraktionssitzung vorbereiten.`)) {
    await designApi(page, 'delete', `/stadtratsbeschluesse/${vorhanden[0].id}/notizen/${notiz.id}`)
  }
  const verbunden = designFreigabe()
  const websocket = socket => socket.on('framereceived', frame => {
    if (String(frame.payload).includes('realtime.connected')) verbunden.weiter()
  })
  page.on('websocket', websocket)
  const antworten = []
  const route = '**/apps/parlwin/stadtratsbeschluesse'
  let notizId = 0
  let beschlussId = 0
  await page.route(route, async anfrage => {
    const antwort = await anfrage.fetch()
    expect(antwort.ok()).toBe(true)
    const frei = designFreigabe()
    antworten.push({ antwort, ...frei })
    await frei.warten
    await anfrage.fulfill({ response: antwort })
  })
  try {
    await page.goto(`${DESIGN_APP}/#stadtratsbeschluesse`)
    await expect(page.locator('.pw-view-title')).toHaveText('Stadtratsbeschlüsse')
    await verbunden.warten
    await expect.poll(() => antworten.length).toBe(1)
    const daten = await antworten[0].antwort.json()
    expect(daten.length).toBeGreaterThan(0)
    beschlussId = daten[0].id
    notizId = (await (await designApi(page, 'post', `/stadtratsbeschluesse/${beschlussId}/notizen`, {
      text: `${DESIGN_KENNUNG}: Beratung in der nächsten Fraktionssitzung vorbereiten.`,
    })).json()).id
    await expect.poll(() => antworten.length, { timeout: 30_000 }).toBe(2)
    const erste = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/apps/parlwin/stadtratsbeschluesse'))
    antworten[0].weiter()
    await (await erste).finished()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await expect(page.locator('.pw-stadtratsbeschluesse .pw-laden')).toBeVisible()
    await navigationSchliessen(page)
    await aufnehmen('stadtratsbeschluesse-erstladung')
    if (ziel === 'stadtratsbeschluesse-erstladung') return
    antworten[1].weiter()
    const karte = page.locator('.pw-srb-karte').first()
    await expect(karte.locator('h3')).toHaveText(daten[0].titel)
    await karte.locator('.pw-srb-notizen-kopf').click()
    await expect(karte.getByText(`${DESIGN_KENNUNG}: Beratung in der nächsten Fraktionssitzung vorbereiten.`, { exact: true })).toBeVisible()
    await aufnehmen('stadtratsbeschluesse-geladen')
  } finally {
    for (const antwort of antworten) antwort.weiter()
    await page.unrouteAll({ behavior: 'wait' })
    page.off('websocket', websocket)
    if (notizId) await designApi(page, 'delete', `/stadtratsbeschluesse/${beschlussId}/notizen/${notizId}`)
  }
}

async function designVerknuepfen(page, aufnehmen, zielZustand) {
  await page.goto(`${DESIGN_APP}/`)
  await expect(page.locator('.pw-view-title')).toBeVisible()
  const frei = designFreigabe()
  const route = '**/apps/parlwin/geschaefte?*'
  let vorstossId = 0
  let offen = false
  const name = `${DESIGN_KENNUNG}: Finanzierung und Umsetzung der Investitionsplanung`
  const vorher = await (await designApi(page, 'get', '/vorstoesse')).json()
  for (const eintrag of vorher.filter(v => v.titel === name)) {
    await designApi(page, 'delete', `/vorstoesse/${eintrag.id}`)
    designVorstoesse.delete(eintrag.id)
  }
  await page.route(route, async anfrage => {
    await frei.warten
    const anonym = await request.newContext()
    try {
      const antwort = await anonym.get(anfrage.request().url(), { headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, maxRedirects: 0 })
      expect(antwort.status()).toBe(401)
      const headers = { ...antwort.headers() }
      delete headers['set-cookie']
      await anfrage.fulfill({ response: antwort, headers })
    } finally {
      await anonym.dispose()
    }
  })
  try {
    // Der gemeinsame Bestand beginnt seinen Abruf beim Öffnen der App.
    await page.goto(`${DESIGN_APP}/#vorstoesse`)
    await expect(page.locator('.pw-view-title')).toHaveText('Vorstösse')
    await navigationSchliessen(page)
    await page.getByRole('button', { name: /Neuer Vorstoss/ }).click()
    const modal = page.locator('.pw-modal').first()
    await modal.locator('input.pw-input').first().fill(name)
    const gespeichert = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/vorstoesse'))
    await modal.getByRole('button', { name: 'Speichern', exact: true }).click()
    vorstossId = (await (await gespeichert).json()).id
    designVorstoesse.add(vorstossId)
    await expect(modal.locator('h3')).toHaveText('Vorstoss bearbeiten')
    const verknuepfen = modal.locator('button', { hasText: 'Mit Geschäft verknüpfen' })
    await verknuepfen.click()
    offen = true
    const dialog = page.locator('.pw-modal', { has: page.locator('.pw-verknuepfen-liste') })
    await expect(dialog.getByRole('status')).toContainText('Geschäfte werden geladen')
    await aufnehmen('verknuepfen-laden')
    if (zielZustand === 'verknuepfen-laden') return
    frei.weiter()
    await expect(dialog.getByRole('alert')).toHaveText('Die Geschäfte liessen sich nicht laden. Schliesse den Dialog und versuche es erneut.', { timeout: 30_000 })
    await aufnehmen('verknuepfen-fehler')
    if (zielZustand === 'verknuepfen-fehler') return
    await dialog.getByRole('button', { name: 'Dialog schliessen' }).click()
    offen = false
    await page.unrouteAll({ behavior: 'wait' })
    await verknuepfen.click()
    offen = true
    const ziel = dialog.locator('.pw-verknuepfen-eintrag').first()
    await expect(ziel).toBeVisible()
    await aufnehmen('verknuepfen-auswahl')
    if (zielZustand === 'verknuepfen-auswahl') return
    await ziel.click()
    offen = false
    await expect(modal.getByText(/verknüpft/i).first()).toBeVisible()
    const stand = await (await designApi(page, 'get', `/vorstoesse/${vorstossId}`)).json()
    expect(stand.geschaeftId).toBeGreaterThan(0)
    await aufnehmen('verknuepfen-erfolg')
  } finally {
    frei.weiter()
    await page.unrouteAll({ behavior: 'wait' })
    if (offen) await page.locator('.pw-modal', { has: page.locator('.pw-verknuepfen-liste') }).getByRole('button', { name: 'Dialog schliessen' }).click()
    if (vorstossId) {
      await designApi(page, 'delete', `/vorstoesse/${vorstossId}`)
      designVorstoesse.delete(vorstossId)
    }
  }
}

async function designVorstossAenderungen(page, aufnehmen) {
  await ansichtOeffnen(page, 'Vorstösse', '.pw-vorstoesse')
  const marker = DESIGN_KENNUNG + ': Änderungsverlauf des Vorstosses'
  const vorher = await (await designApi(page, 'get', '/vorstoesse')).json()
  for (const v of vorher.filter(v => String(v.titel).startsWith(marker))) {
    await designApi(page, 'delete', '/vorstoesse/' + v.id)
    designVorstoesse.delete(v.id)
  }
  const titel = marker + ' zur Finanzierung der Investitionsplanung'
  const nachher = marker + ' nach Beratung in der Fraktion'
  const notiz = DESIGN_KENNUNG + ': Die finanziellen Auswirkungen der Investitionsplanung prüfen.'
  let id = 0
  try {
    const v = await (await designApi(page, 'post', '/vorstoesse', { titel, herkunft: 'eigene' })).json()
    id = v.id
    expect(id).toBeGreaterThan(0)
    designVorstoesse.add(id)
    await designApi(page, 'post', '/vorstoesse/' + id + '/notizen', { text: notiz })
    await ansichtOeffnen(page, 'Vorstösse', '.pw-vorstoesse')
    await page.locator('#pw-search-slot input').fill(titel)
    await page.getByText(titel, { exact: true }).first().click()
    const maske = page.locator('.pw-modal').first()
    await expect(maske.locator('h3')).toHaveText('Vorstoss bearbeiten')
    const gespeichert = page.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith('/vorstoesse/' + id))
    const feld = maske.locator('input.pw-input').first()
    await feld.fill(nachher)
    await feld.press('Tab')
    const antwort = await gespeichert
    expect(antwort.ok()).toBe(true)
    const daten = await antwort.json()
    expect(daten.aktionen.some(a => a.aktionTyp === 'aenderung' && a.aktionCode === 'angaben_geaendert' && a.titel === 'Angaben geändert')).toBe(true)
    await expect(maske.locator('.pw-notizen-liste')).toContainText(notiz)
    const zeitleiste = maske.locator('.pw-detail-abschnitt', { has: page.getByRole('heading', { name: 'Aktionszeitleiste', exact: true }) })
    await expect(zeitleiste.getByText('Angaben geändert', { exact: true })).toBeVisible()
    await expect(zeitleiste).toContainText(nachher)
    await zeitleiste.scrollIntoViewIfNeeded()
    await aufnehmen('vorstoss-aenderungsverlauf')
  } finally {
    if (id) {
      await designApi(page, 'delete', '/vorstoesse/' + id)
      designVorstoesse.delete(id)
    }
  }
}

async function designGeschaefteLadefehler(page, aufnehmen, ziel) {
  const name = ziel === 'geschaefte-ladefehler' ? 'Geschäfte' : ziel === 'kommissionen-ladefehler' ? 'Kommissionen' : 'Sitzungen'
  const bereich = ziel === 'geschaefte-ladefehler' ? '.pw-geschaefte' : ziel === 'kommissionen-ladefehler' ? '.pw-kommissionen' : '.pw-sitzungen'
  const route = '**/apps/parlwin/geschaefte?*'
  await page.route(route, async r => {
    const anonym = await request.newContext()
    try {
      const antwort = await anonym.get(r.request().url(), { headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, maxRedirects: 0 })
      expect(antwort.status()).toBe(401)
      const headers = { ...antwort.headers() }
      delete headers['set-cookie']
      await r.fulfill({ response: antwort, headers })
    } finally { await anonym.dispose() }
  })
  try {
    await ansichtOeffnen(page, name, bereich)
    if (name === 'Sitzungen') {
      const zukuenftig = page.locator('#pw-filter-slot .checkbox-radio-switch').filter({ hasText: 'Nur zukünftige Sitzungen' })
      if (await zukuenftig.locator('input').isChecked()) await zukuenftig.locator('.checkbox-radio-switch__text').click()
      await navigationSchliessen(page)
      await page.locator('.pw-sitzung-kopf').first().click()
    }
    const meldung = page.locator(bereich).getByRole('alert').filter({ hasText: 'Die Geschäfte liessen sich nicht laden.' })
    await expect(meldung).toBeVisible({ timeout: 30_000 })
    await expect(meldung.getByRole('button', { name: 'Erneut versuchen', exact: true })).toBeEnabled()
    await aufnehmen(ziel)
    await page.unroute(route)
    const geladen = page.waitForResponse(r => r.status() === 200 && new URL(r.url()).pathname.endsWith('/apps/parlwin/geschaefte'))
    await meldung.getByRole('button', { name: 'Erneut versuchen', exact: true }).click()
    expect((await geladen).ok()).toBe(true)
    await expect(meldung).toHaveCount(0)
    await expect(page.locator(bereich)).toBeVisible()
  } finally {
    await page.unrouteAll({ behavior: 'wait' })
  }
}

async function designFilterAusschalten(page, name) {
  const filter = page.locator('#pw-filter-slot')
  const schalter = filter.getByRole('checkbox', { name, exact: true })
  await expect(schalter).toBeAttached()
  if (await schalter.isChecked()) {
    await filter.locator('.checkbox-radio-switch', { hasText: name })
      .locator('.checkbox-radio-switch__content').first().click()
  }
  await expect(schalter).not.toBeChecked()
}

async function designSitzungsuebersicht(page, aufnehmen) {
  await ansichtOeffnen(page, 'Sitzungen', '.pw-sitzungen')
  const sitzungen = await (await designApi(page, 'get', '/sitzungen?limit=100')).json()
  expect(Array.isArray(sitzungen)).toBe(true)
  expect(sitzungen.length).toBeGreaterThan(0)
  await designFilterAusschalten(page, 'Nur zukünftige Sitzungen')
  await expect(page.locator('.pw-sitzungen .pw-laden')).toHaveCount(0)
  await expect(page.locator('.pw-sitzung-karte')).toHaveCount(sitzungen.length)
  await expect(page.locator(`#pw-sitzung-${sitzungen[0].id}`)).toBeVisible()
  await aufnehmen('sitzungen-geladen')
}

async function designKommissionenMitgliedern(page, aufnehmen) {
  await ansichtOeffnen(page, 'Kommissionen', '.pw-kommissionen')
  const kommissionen = await (await designApi(page, 'get', '/kommissionen')).json()
  expect(Array.isArray(kommissionen)).toBe(true)
  expect(kommissionen.length).toBeGreaterThan(0)
  await designFilterAusschalten(page, 'Nur aktive Kommissionen')
  await expect(page.locator('.pw-kommission-karte')).toHaveCount(kommissionen.length)
  const inaktive = page.locator('.pw-kommission-karte.ist-inaktiv')
  await expect(inaktive.first()).toBeVisible()
  for (const karte of await inaktive.all()) {
    await expect(karte.getByRole('button', { name: 'Neues Geschäft', exact: true })).toHaveCount(0)
  }
  const schalter = page.locator('.pw-kommission-mitglieder-kopf')
  expect(await schalter.count()).toBeGreaterThan(0)
  for (const knopf of await schalter.all()) {
    if (await knopf.getAttribute('aria-expanded') !== 'true') await knopf.click()
    await expect(knopf).toHaveAttribute('aria-expanded', 'true')
  }
  await expect(page.locator('.pw-kommission-mitglied-liste')).toHaveCount(await schalter.count())
  await page.locator('.pw-view-content').evaluateAll(bereiche => {
    for (const bereich of bereiche) bereich.scrollTop = 0
  })
  await aufnehmen('kommissionen-mitglieder')
}

async function designNeueZustaende(page, aufnehmen, ziel) {
  const nurZiel = async name => {
    if (name === ziel) await aufnehmen(name)
  }
  if (['geschaefte-ladefehler', 'kommissionen-ladefehler', 'sitzungen-ladefehler'].includes(ziel)) return designGeschaefteLadefehler(page, nurZiel, ziel)
  if (ziel === 'sitzungen-geladen') return designSitzungsuebersicht(page, nurZiel)
  if (ziel === 'kommissionen-mitglieder') return designKommissionenMitgliedern(page, nurZiel)
  if (ziel === 'vorstoss-aenderungsverlauf') return designVorstossAenderungen(page, nurZiel)
  if (ziel.startsWith('sitzung-')) return designSitzungen(page, nurZiel, ziel)
  if (ziel.startsWith('stadtratsbeschluesse-')) return designBeschluesse(page, nurZiel, ziel)
  return designVerknuepfen(page, nurZiel, ziel)
}

async function designBildfolge(page, name) {
  await designArtefakt(page, 'screenshot', { path: `${AUS}/${name}.png`, fullPage: true })
  const bereiche = page.locator('.pw-neue-sitzung-form, .pw-verknuepfen-liste, .pw-modal-body, .pw-view-content')
  for (let index = 0; index < await bereiche.count(); index++) {
    const bereich = bereiche.nth(index)
    if (!await bereich.isVisible()) continue
    const masse = await bereich.evaluate(el => ({ hoehe: el.clientHeight, gesamt: el.scrollHeight, vorher: el.scrollTop }))
    if (masse.hoehe <= 0 || masse.gesamt <= masse.hoehe) continue
    try {
      let bild = 1
      for (let oben = 0; oben < masse.gesamt; oben += masse.hoehe) {
        await bereich.evaluate((el, ziel) => { el.scrollTop = ziel }, oben)
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
        await designArtefakt(page, 'screenshot', { path: `${AUS}/${name}--bereich-${index + 1}-${bild++}.png` })
      }
    } finally {
      await bereich.evaluate((el, ziel) => { el.scrollTop = ziel }, masse.vorher)
    }
  }
}


async function designKontext(browser, optionen) {
  if (!existsSync(SITZUNG)) {
    mkdirSync(AUS, { recursive: true })
    mkdirSync(dirname(SITZUNG), { recursive: true })
    const anmeldung = await browser.newContext()
    try {
      const page = await anmeldung.newPage()
      await anmelden(page)
      await anmeldung.storageState({ path: SITZUNG })
    } finally {
      await anmeldung.close()
    }
  }
  return browser.newContext({ ...optionen, storageState: SITZUNG })
}

async function designVersuch(fehler, name, aufnahme) {
  try {
    await aufnahme()
  } catch (ursache) {
    fehler.push(new Error(name, { cause: ursache }))
    console.error(`[design] ${name}: ${ursache.stack || ursache.message || ursache}`)
  }
}

function designAbschluss(fehler) {
  if (fehler.length) throw new AggregateError(fehler, `${fehler.length} Aufnahmen oder Aufräumvorgänge fehlgeschlagen`)
}

const DESIGN_ZUSTAENDE = [
  'sitzungen-geladen', 'kommissionen-mitglieder',
  'geschaefte-ladefehler', 'kommissionen-ladefehler', 'sitzungen-ladefehler',
  'vorstoss-aenderungsverlauf',
  'sitzung-neu', 'sitzung-entwurf',
  'stadtratsbeschluesse-erstladung', 'stadtratsbeschluesse-geladen',
  'verknuepfen-laden', 'verknuepfen-fehler', 'verknuepfen-auswahl', 'verknuepfen-erfolg',
]

for (const [format, breite, hoehe] of FORMATE) {
  for (const zustand of DESIGN_ZUSTAENDE) {
    test(`Neue Bedienzustände ${format}: ${zustand}`, async ({ browser }) => {
      test.setTimeout(300_000)
      const kontext = await designKontext(browser, { viewport: BREIT })
      try {
        const page = await kontext.newPage()
        await designNeueZustaende(page, async name => {
          await page.setViewportSize({ width: breite, height: hoehe })
          await navigationSchliessen(page)
          await designBildfolge(page, `${format}--${name}`)
        }, zustand)
      } finally {
        await kontext.close()
      }
    })
  }
}

for (const zustand of DESIGN_ZUSTAENDE) {
  test(`Neue Bedienzustände Papier: ${zustand}`, async ({ browser }) => {
    test.setTimeout(300_000 * PAPIERE.length / 5)
    const fehler = []
    const kontext = await designKontext(browser, { viewport: BREIT })
    try {
      const page = await kontext.newPage()
      await designNeueZustaende(page, async name => {
        for (const [papier, quer] of PAPIERE) {
          await designVersuch(fehler, `${papier} ${name}`, async () => {
            await designArtefakt(page, 'pdf', {
              path: `${AUS}/papier-${papier}--${name}.pdf`,
              format: papier.replace('-quer', ''), landscape: quer,
              printBackground: true,
              margin: { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' },
            })
          })
        }
      }, zustand)
    } finally {
      await kontext.close()
    }
    designAbschluss(fehler)
  })
}

test.afterAll(async ({ browser }) => {
  const fehler = []
  const kontext = await designKontext(browser, { viewport: BREIT })
  try {
    const page = await kontext.newPage()
    await page.goto(`${DESIGN_APP}/`)
    await expect(page.locator('.pw-view-title')).toBeVisible()
    // API-Daten erhalten die Zuordnung auch nach einem Worker-Neustart.
    await designVersuch(fehler, 'Vorstoss-Fixtures finden', async () => {
      const alle = await (await designApi(page, 'get', '/vorstoesse')).json()
      for (const v of alle.filter(v => String(v.titel).startsWith(`${DESIGN_KENNUNG}: `))) designVorstoesse.add(v.id)
    })
    await designVersuch(fehler, 'Antrags-Fixtures finden', async () => {
      const jahre = await (await designApi(page, 'get', '/budget/jahre')).json()
      if (!jahre.length) return
      const stand = await (await designApi(page, 'get', `/budget/${jahre[0].jahr}`)).json()
      for (const a of stand.antraege.filter(a => String(a.begruendung).includes(`${DESIGN_KENNUNG}: `))) designAntraege.add(a.id)
    })
    await designVersuch(fehler, 'Sitzungstyp-Fixtures finden', async () => {
      const typen = await (await designApi(page, 'get', '/sitzungstypen')).json()
      for (const typ of typen.filter(t => String(t.name).startsWith(`${DESIGN_KENNUNG}: `))) designTypen.add(typ.id)
    })
    await designVersuch(fehler, 'Notiz-Fixtures entfernen', async () => {
      const beschluesse = await (await designApi(page, 'get', '/stadtratsbeschluesse')).json()
      if (!beschluesse.length) return
      const id = beschluesse[0].id
      const notizen = await (await designApi(page, 'get', `/stadtratsbeschluesse/${id}/notizen`)).json()
      for (const notiz of notizen.filter(n => n.text === `${DESIGN_KENNUNG}: Beratung in der nächsten Fraktionssitzung vorbereiten.`)) {
        await designApi(page, 'delete', `/stadtratsbeschluesse/${id}/notizen/${notiz.id}`)
      }
    })
    for (const id of designVorstoesse) await designVersuch(fehler, `Vorstoss ${id} entfernen`, async () => {
      await designApi(page, 'delete', `/vorstoesse/${id}`)
      designVorstoesse.delete(id)
    })
    for (const id of designAntraege) await designVersuch(fehler, `Antrag ${id} entfernen`, async () => {
      await designApi(page, 'delete', `/budget/antraege/${id}`)
      designAntraege.delete(id)
    })
    for (const id of designTypen) await designVersuch(fehler, `Sitzungstyp ${id} entfernen`, async () => {
      await designApi(page, 'delete', `/sitzungstypen/${id}`)
      designTypen.delete(id)
    })
  } finally {
    await kontext.close()
  }
  designAbschluss(fehler)
})
