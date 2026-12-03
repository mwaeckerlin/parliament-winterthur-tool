import { test, expect, request, sperreVorAllem } from './fixtures.js'
import { login } from './anmeldung.js'

// Die Sperre aus sperre.js steht vor jedem anderen `beforeAll` dieser Datei,
// weil schon ein `beforeAll` globale Einstellungen schreiben kann.
test.beforeAll(sperreVorAllem)

const BASE = process.env.PARLWIN_BASE_URL || 'http://nextcloud-nginx:8080'
const APP = `${BASE}/index.php/apps/parlwin`
const USER = { name: process.env.PW_U1 || 'parlwin_praesidium', pass: process.env.PW_P1 || '' }
const ADMIN = { name: 'admin', pass: process.env.PW_ADMIN_PASS || '' }
const QUELLE = process.env.PARLWIN_QUELLE_URL || 'http://parlwin-quelle:8080'

async function api(page, method, pfad, data) {
  const requesttoken = await page.evaluate(() => window.OC?.requestToken || '')
  const antwort = await page.request[method](`${APP}${pfad}`, {
    headers: { requesttoken, 'OCS-APIRequest': 'true' }, data,
  })
  expect(antwort.ok(), `${method} ${pfad}: HTTP ${antwort.status()}`).toBe(true)
  return antwort
}

function freigabe() {
  let weiter
  const warten = new Promise(resolve => { weiter = resolve })
  return { warten, weiter }
}

function beobachteteFreigabe() {
  const stand = { bereit: false, wert: undefined }
  stand.weiter = wert => { stand.wert = wert; stand.bereit = true }
  return stand
}

async function schreibAntwortHalten(page, method, pfad, vorBackend = false) {
  const frei = freigabe()
  const angekommen = beobachteteFreigabe()
  const fertig = beobachteteFreigabe()
  const stand = { frei, angekommen, fertig, anfragen: [], antwort: null }
  await page.route(`**/apps/parlwin${pfad}`, async route => {
    if (route.request().method() !== method || stand.anfragen.length) return route.continue()
    stand.anfragen.push({ url: route.request().url(), body: route.request().postDataJSON() })
    if (vorBackend) { angekommen.weiter(); await frei.warten }
    const antwort = await route.fetch()
    expect(antwort.ok(), `tatsächlicher ${method} ${pfad}`).toBe(true)
    stand.antwort = await antwort.json()
    if (!vorBackend) { angekommen.weiter(); await frei.warten }
    await route.fulfill({ response: antwort })
    fertig.weiter()
  })
  return stand
}

async function neueNotizBeiOffenerBestaetigung(page, liste) {
  const dialog = beobachteteFreigabe()
  page.once('dialog', async d => {
    const meldung = d.message()
    await d.accept()
    dialog.weiter(meldung)
  })
  await liste.getByRole('button', { name: '+ Neue Notiz', exact: true }).click()
  await expect.poll(() => dialog.bereit, { timeout: 30_000 }).toBe(true)
  expect(dialog.wert).toBe('Die Notiz ist noch nicht gespeichert. Änderungen verwerfen?')
}

async function schreibGeschaefte(page, { verknuepft = true, votum = false, beschluss = '' } = {}) {
  expect(new URL(BASE).hostname).toBe('nextcloud-nginx')
  await login(page, USER)
  const alle = await (await api(page, 'get', '/geschaefte?limit=1000&show_erledigt=1')).json()
  const b = alle.find(g => !String(g.externId || '').startsWith('eigen:') && !/erledigt|abgeschlossen|aufgehoben/i.test(g.status || ''))
  expect(b, 'die echte Fixture enthält kein pendientes offizielles Geschäft').toBeTruthy()
  const titel = `Schreibauftrag ${Date.now()}`
  const a = await (await api(page, 'post', '/geschaefte', { titel, typ: 'Eigenes Geschäft' })).json()
  try {
    if (verknuepft) await api(page, 'post', `/geschaefte/${a.id}/verknuepfen`, { zielGeschaeftId: b.id })
    const mitglied = (await (await api(page, 'get', '/mitglieder')).json()).find(m => m.nextcloudUid === USER.name)
    expect(mitglied, 'der tatsächliche Benutzer braucht sein synchronisiertes Mitglied').toBeTruthy()
    if (votum) await api(page, 'put', `/geschaefte/${a.id}`, {
      zustaendigkeiten: [{ mitgliedExternId: mitglied.externId, personName: `${mitglied.vorname || ''} ${mitglied.name || ''}`.trim() }],
      haupt_person_key: `mitglied:${mitglied.externId}`,
    })
    else await api(page, 'put', `/geschaefte/${a.id}`, { zustaendigkeiten: [], haupt_person_key: '' })
    if (beschluss) await api(page, 'post', `/geschaefte/${a.id}/beschluesse`, { code: '', text: beschluss })
    const bereit = realtimeBeobachten(page)
    await page.goto(`${APP}/#geschaefte`)
    await bereit()
    await suchen(page, verknuepft ? b.titel : titel)
    await page.getByText(verknuepft ? b.titel : titel, { exact: true }).first().click()
    const detail = page.locator('.pw-geschaeft-detail')
    if (verknuepft) await detail.locator('.pw-verknuepfter-eintrag').getByRole('button', { name: titel, exact: true }).click()
    await expect(detail.getByLabel('Titel', { exact: true })).toHaveValue(titel)
    await page.waitForLoadState('networkidle')
    const bVorher = await (await api(page, 'get', `/geschaefte/${b.id}`)).json()
    let bAnzeige = null
    const anzeige = async () => ({
      status: await detail.locator('.pw-detail-header > span').textContent(),
      beschluss: await detail.locator('.pw-beschluss-input').inputValue(),
      prioritaet: await detail.locator('.pw-form-zeile').filter({ hasText: 'Priorität' }).first().locator('.vs__selected').allTextContents(),
      zustaendigkeit: await detail.locator('.pw-zustaendigkeit-select .vs__selected').allTextContents(),
      votum: await detail.locator('.pw-votum .ProseMirror').allTextContents(),
      votumStatus: await detail.locator('.pw-votum .pw-wysiwyg__status').allTextContents(),
    })
    const bestandsAnfragen = []
    page.on('request', r => {
      const url = new URL(r.url())
      if (r.method() === 'GET' && url.pathname.endsWith('/apps/parlwin/geschaefte') && url.searchParams.has('ids')) bestandsAnfragen.push(url.searchParams.get('ids').split(',').map(Number))
    })
    return { a, b, titel, detail, mitglied, bVorher, bestandsAnfragen,
      editor: detail.locator('.pw-votum .pw-wysiwyg__editor .ProseMirror'),
      async wechseln() {
        const vorher = await detail.elementHandle()
        await detail.locator('.pw-form-zeile').filter({ hasText: 'Offizielles Geschäft' }).locator('.pw-verweis-knopf').click()
        await expect(detail.getByRole('heading', { name: b.titel, exact: true })).toBeVisible()
        expect(await detail.evaluate((element, ursprung) => element === ursprung, vorher), 'der Geschäftswechsel muss dieselbe Detailkomponente verwenden').toBe(true)
        await vorher.dispose()
        bAnzeige = await anzeige()
      },
      async bestandNachAntwort(antwort) {
        const seit = bestandsAnfragen.length
        antwort.frei.weiter()
        await expect.poll(() => antwort.fertig.bereit, { timeout: 30_000 }).toBe(true)
        await expect.poll(() => bestandsAnfragen.slice(seit).some(ids => ids.includes(a.id)), { timeout: 30_000 }).toBe(true)
      },
      async bUnveraendert() {
        const nachher = await (await api(page, 'get', `/geschaefte/${b.id}`)).json()
        for (const key of ['titel', 'prioritaet', 'zustaendigkeiten', 'letzterBeschluss', 'aktuellesVotum', 'verknuepftGeschaeftId']) expect(nachher[key], `B.${key}`).toEqual(bVorher[key])
        if (bAnzeige) expect(await anzeige(), 'die A-Antwort hat die sichtbaren B-Felder verändert').toEqual(bAnzeige)
      },
      async aufraeumen() {
        await page.unrouteAll({ behavior: 'wait' })
        const verknuepfen = page.locator('.pw-modal').filter({ has: page.locator('.pw-verknuepfen-liste') })
        if (await verknuepfen.count()) await verknuepfen.getByRole('button', { name: 'Dialog schliessen', exact: true }).click()
        const abbrechen = detail.locator('.pw-notiz-bearbeiten-aktionen button[title="Abbrechen"]')
        for (let i = await abbrechen.count(); i > 0; i--) await abbrechen.first().click()
        const maske = page.locator('.pw-modal').filter({ has: detail })
        if (await maske.count()) await maske.getByRole('button', { name: 'Dialog schliessen', exact: true }).click()
        await expect(detail).toHaveCount(0)
        await page.waitForLoadState('networkidle')
        await api(page, 'delete', `/geschaefte/${a.id}`)
      },
    }
  } catch (error) {
    await api(page, 'delete', `/geschaefte/${a.id}`)
    throw error
  }
}

async function navigationSchliessen(page) {
  const ueberdeckt = () => page.evaluate(() => {
    const nav = document.querySelector('#app-navigation, #app-navigation-vue, .app-navigation')
    const inhalt = document.querySelector('#app-content, #app-content-vue, .app-content')
    if (!nav || !inhalt) return false
    const n = nav.getBoundingClientRect()
    const i = inhalt.getBoundingClientRect()
    return n.width > 0 && n.right > i.left + 1
  })
  if (await ueberdeckt()) {
    await page.getByRole('button', { name: /navigation/i }).first().click()
    await expect.poll(ueberdeckt).toBe(false)
  }
}

async function suchen(page, text) {
  const feld = page.locator('#pw-search-slot input')
  if (!await feld.isVisible()) await page.getByRole('button', { name: /navigation/i }).first().click()
  await feld.fill(text)
  await navigationSchliessen(page)
}

function realtimeBeobachten(page) {
  let bereit = false
  page.on('websocket', socket => socket.on('framereceived', frame => {
    if (String(frame.payload).includes('realtime.connected')) bereit = true
  }))
  return () => expect.poll(() => bereit, { timeout: 30_000 }).toBe(true)
}

async function ereignisSenden(type, payload = {}) {
  const ziel = new URL(process.env.PARLWIN_REALTIME_PUBLISH_URL || '')
  expect(ziel.hostname, 'der Test darf ausschliesslich seinen eigenen Broker erreichen').toBe('parlwin-realtime')
  expect(ziel.protocol).toBe('http:')
  expect(ziel.pathname).toBe('/publish')
  const secret = process.env.PARLWIN_REALTIME_SECRET
  if (!secret) throw new Error('PARLWIN_REALTIME_SECRET der synthetischen Testumgebung fehlt')
  let antwort
  try {
    antwort = await fetch(ziel, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Parlwin-Secret': secret }, body: JSON.stringify({ type, payload }), signal: AbortSignal.timeout(30_000) })
  } catch (fehler) {
    throw new Error(`Der eigene Broker ist nicht erreichbar (${fehler.name})`)
  }
  expect(antwort.status).toBe(202)
  expect((await antwort.json()).clients, 'kein Browser ist am Broker angemeldet').toBeGreaterThan(0)
}

async function abgleichen(page) {
  await expect.poll(async () => (await (await api(page, 'get', '/sync/status')).json()).running, { timeout: 240_000, intervals: [1000] }).toBe(false)
  await api(page, 'post', '/sync')
  await expect.poll(async () => {
    const stand = await (await api(page, 'get', '/sync/status')).json()
    return !stand.running ? stand.phase : 'läuft'
  }, { timeout: 540_000, intervals: [1000] }).toBe('abgeschlossen')
}

async function nichtAngemeldet(route) {
  const anonym = await request.newContext()
  try {
    const antwort = await anonym.get(route.request().url(), { headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, maxRedirects: 0 })
    expect(antwort.status(), 'die echte App-API weist eine Anfrage ohne Anmeldung ab').toBe(401)
    const headers = { ...antwort.headers() }
    // Nur diese Datenanfrage ist ohne Anmeldung; die Browsersitzung bleibt bestehen.
    delete headers['set-cookie']
    await route.fulfill({ response: antwort, headers })
  } finally {
    await anonym.dispose()
  }
}

test('Priorität erhält nach neuer tatsächlicher PUT-Bestätigung den jüngsten Wert trotz verspäteter älterer Antwort (F12, F150)', async ({ page }) => {
  const jsPruefen = fehlerPruefung(page)
  const f = await schreibGeschaefte(page)
  const select = f.detail.locator('.pw-form-zeile').filter({ hasText: 'Priorität' }).first().locator('.v-select')
  let erste
  let zweite
  try {
    erste = await schreibAntwortHalten(page, 'PUT', `/geschaefte/${f.a.id}/prioritaet`)
    await select.locator('input.vs__search').click()
    await page.getByRole('option', { name: 'Hoch', exact: true }).click()
    await expect.poll(() => erste.angekommen.bereit, { timeout: 30_000 }).toBe(true)
    expect(erste.anfragen[0].body.prioritaet).toBe('hoch')
    expect((await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).prioritaet).toBe('hoch')
    zweite = await schreibAntwortHalten(page, 'PUT', `/geschaefte/${f.a.id}/prioritaet`)
    await select.locator('input.vs__search').click()
    await page.getByRole('option', { name: 'Tief', exact: true }).click()
    await expect.poll(() => zweite.angekommen.bereit, { timeout: 30_000 }).toBe(true)
    expect(zweite.anfragen[0].body.prioritaet).toBe('tief')
    await f.bestandNachAntwort(zweite)
    await expect(select.locator('.vs__selected')).toHaveText('Tief')
    expect((await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).prioritaet).toBe('tief')
    await f.bestandNachAntwort(erste)
    await page.waitForLoadState('networkidle')
    await expect(select.locator('.vs__selected')).toHaveText('Tief')
    expect((await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).prioritaet).toBe('tief')
    await f.bUnveraendert()
  } finally {
    erste?.frei.weiter()
    zweite?.frei.weiter()
    await f.aufraeumen()
    await jsPruefen()
  }
})

test('Zuständigkeit erhält nach tatsächlicher PUT-Bestätigung die Auswahl trotz alter Detailantwort aus dem offenen Schreiben (F21, F147, F150)', async ({ page }) => {
  const jsPruefen = fehlerPruefung(page)
  const f = await schreibGeschaefte(page)
  const select = f.detail.locator('.pw-zustaendigkeit-select')
  const name = `${f.mitglied.vorname || ''} ${f.mitglied.name || ''}`.trim()
  let schreiben
  let laden
  try {
    schreiben = await schreibAntwortHalten(page, 'PUT', `/geschaefte/${f.a.id}`, true)
    await select.locator('input.vs__search').click()
    await page.getByRole('option', { name, exact: true }).click()
    await expect.poll(() => schreiben.angekommen.bereit, { timeout: 30_000 }).toBe(true)
    expect(schreiben.anfragen[0].body.zustaendigkeiten.map(z => z.mitgliedExternId)).toEqual([f.mitglied.externId])
    await expect(select.locator('.vs__selected')).toHaveText(name)
    laden = await schreibAntwortHalten(page, 'GET', `/geschaefte/${f.a.id}`)
    await ereignisSenden('fraktion.roles.updated')
    await expect.poll(() => laden.angekommen.bereit, { timeout: 30_000 }).toBe(true)
    expect(laden.antwort.zustaendigkeiten).toEqual([])
    await f.bestandNachAntwort(schreiben)
    await expect(select.locator('.vs__selected')).toHaveText(name)
    expect((await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).zustaendigkeiten.map(z => z.mitgliedExternId)).toEqual([f.mitglied.externId])
    laden.frei.weiter()
    await expect.poll(() => laden.fertig.bereit, { timeout: 30_000 }).toBe(true)
    await page.waitForLoadState('networkidle')
    await expect(select.locator('.vs__selected')).toHaveText(name)
    expect((await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).zustaendigkeiten.map(z => z.mitgliedExternId)).toEqual([f.mitglied.externId])
    await f.bUnveraendert()
  } finally {
    schreiben?.frei.weiter()
    laden?.frei.weiter()
    await f.aufraeumen()
    await jsPruefen()
  }
})

for (const art of ['Priorität', 'Zuständigkeit', 'Stammdaten', 'Beschluss zurücknehmen']) {
  test(`Geschäftdetail ordnet die verspätete Antwort für ${art} nach Wechsel A nach B weiterhin A zu (F12, F14, F68, F150)`, async ({ page }) => {
    const jsPruefen = fehlerPruefung(page)
    const f = await schreibGeschaefte(page, { beschluss: art === 'Beschluss zurücknehmen' ? 'Eigener Beschluss vor Zurücknehmen' : '' })
    let antwort
    try {
      const pfad = art === 'Priorität' ? '/prioritaet' : art === 'Stammdaten' ? '/stammdaten' : art === 'Beschluss zurücknehmen' ? '/beschluesse' : ''
      antwort = await schreibAntwortHalten(page, art === 'Beschluss zurücknehmen' ? 'DELETE' : 'PUT', `/geschaefte/${f.a.id}${pfad}`)
      const prioritaet = f.bVorher.prioritaet === 'hoch' ? { wert: 'tief', label: 'Tief' } : { wert: 'hoch', label: 'Hoch' }
      const neuerTitel = `${f.titel} geändert`
      if (art === 'Priorität') {
        const select = f.detail.locator('.pw-form-zeile').filter({ hasText: 'Priorität' }).first().locator('.v-select')
        await select.locator('input.vs__search').click()
        await page.getByRole('option', { name: prioritaet.label, exact: true }).click()
      } else if (art === 'Zuständigkeit') {
        const select = f.detail.locator('.pw-zustaendigkeit-select')
        await select.locator('input.vs__search').click()
        await page.getByRole('option', { name: `${f.mitglied.vorname || ''} ${f.mitglied.name || ''}`.trim(), exact: true }).click()
      } else if (art === 'Stammdaten') {
        await f.detail.getByLabel('Titel', { exact: true }).fill(neuerTitel)
        await f.detail.getByLabel('Titel', { exact: true }).blur()
      } else {
        await expect(f.detail.locator('.pw-beschluss-input')).toHaveValue('Eigener Beschluss vor Zurücknehmen')
        await f.detail.locator('.pw-beschluss-input').fill('')
        await f.detail.locator('.pw-beschluss-input').blur()
      }
      await expect.poll(() => antwort.angekommen.bereit, { timeout: 30_000 }).toBe(true)
      await f.wechseln()
      await f.bestandNachAntwort(antwort)
      await page.waitForLoadState('networkidle')
      await expect(f.detail.getByRole('heading', { name: f.b.titel, exact: true })).toBeVisible()
      const a = await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()
      if (art === 'Priorität') {
        expect(a.prioritaet).toBe(prioritaet.wert)
        const bSelect = f.detail.locator('.pw-form-zeile').filter({ hasText: 'Priorität' }).first().locator('.v-select')
        expect((await bSelect.locator('.vs__selected').allTextContents()).map(text => text.trim())).not.toContain(prioritaet.label)
      } else if (art === 'Zuständigkeit') expect(a.zustaendigkeiten.map(z => z.mitgliedExternId)).toEqual([f.mitglied.externId])
      else if (art === 'Stammdaten') expect(a.titel).toBe(neuerTitel)
      else {
        expect(a.letzterBeschluss).toBeNull()
        await expect(f.detail.locator('.pw-beschluss-input')).toHaveValue(f.bVorher.letzterBeschluss?.text || f.bVorher.letzterBeschluss?.titel || '')
      }
      await f.bUnveraendert()
    } finally {
      antwort?.frei.weiter()
      await f.aufraeumen()
      await jsPruefen()
    }
  })
}

test('Verknüpfen meldet nach verspäteter tatsächlicher Antwort und Wechsel nach B das ursprüngliche eigene Geschäft A (F70, F150)', async ({ page }) => {
  const jsPruefen = fehlerPruefung(page)
  const f = await schreibGeschaefte(page, { verknuepft: false })
  let antwort
  try {
    antwort = await schreibAntwortHalten(page, 'POST', `/geschaefte/${f.a.id}/verknuepfen`)
    await f.detail.getByRole('button', { name: 'Mit offiziellem Geschäft verknüpfen', exact: true }).click()
    const dialog = page.locator('.pw-modal', { has: page.locator('.pw-verknuepfen-liste') })
    await dialog.locator('input').first().fill(f.b.titel)
    await dialog.locator('.pw-verknuepfen-eintrag').filter({ hasText: f.b.titel }).first().click()
    await expect.poll(() => antwort.angekommen.bereit, { timeout: 30_000 }).toBe(true)
    expect(antwort.anfragen[0].body.zielGeschaeftId).toBe(f.b.id)
    await dialog.getByRole('button', { name: 'Dialog schliessen', exact: true }).click()
    // Die echte gespeicherte Verknüpfung wird über die vorhandene Vollnachladung sichtbar.
    await ereignisSenden('fraktion.roles.updated')
    await expect(f.detail.locator('.pw-form-zeile').filter({ hasText: 'Offizielles Geschäft' }).locator('.pw-verweis-knopf')).toBeVisible()
    await f.wechseln()
    await f.bestandNachAntwort(antwort)
    await expect(f.detail.getByRole('heading', { name: f.b.titel, exact: true })).toBeVisible()
    expect((await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).verknuepftGeschaeftId).toBe(f.b.id)
    await f.bUnveraendert()
  } finally {
    antwort?.frei.weiter()
    await f.aufraeumen()
    await jsPruefen()
  }
})

test('Beschlussqueue aktualisiert nach Wechsel nach B mit dem zweiten A-Auftrag dieselbe tatsächliche A-Aktion (F14, F68, F150)', async ({ page }) => {
  const jsPruefen = fehlerPruefung(page)
  const f = await schreibGeschaefte(page)
  let antwort
  const schreibAnfragen = []
  page.on('request', r => { if (['POST', 'PUT'].includes(r.method()) && /\/beschluesse(?:\/\d+)?$/.test(new URL(r.url()).pathname)) schreibAnfragen.push({ method: r.method(), pfad: new URL(r.url()).pathname, body: r.postDataJSON() }) })
  await page.evaluate(() => {
    const setzen = window.setTimeout
    const stand = { gelaufen: 0, aufraeumen: () => { window.setTimeout = setzen } }
    window.setTimeout = function (callback, dauer, ...args) {
      const beschluss = dauer === 5000 && document.activeElement?.classList.contains('pw-beschluss-input')
      if (!beschluss) return setzen.call(window, callback, dauer, ...args)
      return setzen.call(window, function (...werte) { try { return callback.apply(this, werte) } finally { stand.gelaufen++ } }, dauer, ...args)
    }
    window.__pwBeschlussTimer = stand
  })
  try {
    antwort = await schreibAntwortHalten(page, 'POST', `/geschaefte/${f.a.id}/beschluesse`)
    const input = f.detail.locator('.pw-beschluss-input')
    await input.fill(`${f.titel} erster Beschluss`)
    await expect.poll(() => antwort.angekommen.bereit, { timeout: 30_000 }).toBe(true)
    await expect.poll(() => page.evaluate(() => window.__pwBeschlussTimer.gelaufen), { timeout: 15_000 }).toBe(1)
    await input.fill(`${f.titel} zweiter Beschluss`)
    await expect.poll(() => page.evaluate(() => window.__pwBeschlussTimer.gelaufen), { timeout: 15_000 }).toBe(2)
    expect(schreibAnfragen).toHaveLength(1)
    const aktionId = antwort.antwort.id
    expect(aktionId).toBeGreaterThan(0)
    await f.wechseln()
    await f.bestandNachAntwort(antwort)
    await expect.poll(() => schreibAnfragen.length).toBe(2)
    await expect.poll(async () => (await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).letzterBeschluss?.text).toBe(`${f.titel} zweiter Beschluss`)
    expect(schreibAnfragen.map(r => [r.method, r.pfad])).toEqual([
      ['POST', `/index.php/apps/parlwin/geschaefte/${f.a.id}/beschluesse`],
      ['PUT', `/index.php/apps/parlwin/geschaefte/${f.a.id}/beschluesse/${aktionId}`],
    ])
    const a = await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()
    expect(a.aktionen.filter(aktion => aktion.aktionTyp === 'beschluss').map(aktion => aktion.id)).toEqual([aktionId])
    await f.bUnveraendert()
  } finally {
    antwort?.frei.weiter()
    await page.evaluate(() => { window.__pwBeschlussTimer.aufraeumen(); delete window.__pwBeschlussTimer })
    await f.aufraeumen()
    await jsPruefen()
  }
})

for (const archivieren of [false, true]) {
  test(`Votum ${archivieren ? 'archiviert nach dem A-PUT' : 'bestätigt die vom A-Timer gestartete Speicherung'} nach Wechsel nach B ausschliesslich an A (F26, F150)`, async ({ page }) => {
    const jsPruefen = fehlerPruefung(page)
    const f = await schreibGeschaefte(page, { votum: true })
    const text = `${f.titel} Votum A`
    let put
    let archiv
    const archivAnfragen = []
    page.on('request', r => { if (r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/votum/archivieren')) archivAnfragen.push(new URL(r.url()).pathname) })
    try {
      put = await schreibAntwortHalten(page, 'PUT', `/geschaefte/${f.a.id}/votum`)
      if (archivieren) archiv = await schreibAntwortHalten(page, 'POST', `/geschaefte/${f.a.id}/votum/archivieren`)
      await f.editor.fill(text)
      if (archivieren) await f.detail.getByRole('button', { name: 'Votum archivieren', exact: true }).click()
      await expect.poll(() => put.angekommen.bereit, { timeout: 30_000 }).toBe(true)
      expect(put.anfragen[0].body.text).toContain(text)
      expect(archivAnfragen).toEqual([])
      await f.wechseln()
      await f.bestandNachAntwort(put)
      if (archivieren) {
        await expect.poll(() => archiv.angekommen.bereit, { timeout: 30_000 }).toBe(true)
        expect(archivAnfragen).toEqual([`/index.php/apps/parlwin/geschaefte/${f.a.id}/votum/archivieren`])
        await f.bestandNachAntwort(archiv)
      }
      const a = await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()
      if (archivieren) {
        expect(a.aktuellesVotum).toBeNull()
        expect(a.aktionen.filter(aktion => aktion.id === put.antwort.id && aktion.aktionTyp === 'votum')[0]?.text).toContain(text)
      } else expect(a.aktuellesVotum?.text).toContain(text)
      await expect(f.detail.getByRole('heading', { name: f.b.titel, exact: true })).toBeVisible()
      await f.bUnveraendert()
    } finally {
      put?.frei.weiter()
      archiv?.frei.weiter()
      await f.aufraeumen()
      await jsPruefen()
    }
  })
}

for (const feld of ['Votum', 'Beschluss']) {
  for (const reihenfolge of ['vor Schreibbestätigung', 'nach Schreibbestätigung']) {
    test(`Vollständige alte Detailantwort ${reihenfolge} erhält den neueren ${feld}-Text und gespeicherte A-Aktion (F14, F26, F147, F150)`, async ({ page }) => {
      const jsPruefen = fehlerPruefung(page)
      const f = await schreibGeschaefte(page, { votum: feld === 'Votum' })
      const text = `${f.titel} neuer ${feld}-Text`
      let schreiben
      let laden
      try {
        schreiben = await schreibAntwortHalten(page, feld === 'Votum' ? 'PUT' : 'POST', `/geschaefte/${f.a.id}/${feld === 'Votum' ? 'votum' : 'beschluesse'}`, true)
        const editor = feld === 'Votum' ? f.editor : f.detail.locator('.pw-beschluss-input')
        await editor.fill(text)
        await editor.blur()
        await expect.poll(() => schreiben.angekommen.bereit, { timeout: 30_000 }).toBe(true)
        laden = await schreibAntwortHalten(page, 'GET', `/geschaefte/${f.a.id}`)
        await ereignisSenden('fraktion.roles.updated')
        await expect.poll(() => laden.angekommen.bereit, { timeout: 30_000 }).toBe(true)
        expect(laden.antwort[feld === 'Votum' ? 'aktuellesVotum' : 'letzterBeschluss']).toBeNull()
        if (reihenfolge === 'vor Schreibbestätigung') {
          laden.frei.weiter()
          await expect.poll(() => laden.fertig.bereit, { timeout: 30_000 }).toBe(true)
          if (feld === 'Votum') await expect(editor).toContainText(text)
          else await expect(editor).toHaveValue(text)
        }
        await f.bestandNachAntwort(schreiben)
        if (reihenfolge === 'nach Schreibbestätigung') {
          laden.frei.weiter()
          await expect.poll(() => laden.fertig.bereit, { timeout: 30_000 }).toBe(true)
        }
        await page.waitForLoadState('networkidle')
        if (feld === 'Votum') await expect(editor).toContainText(text)
        else {
          await expect(editor).toHaveValue(text)
          await expect(f.detail.locator('.pw-detail-header > span')).toHaveText('Entschieden')
        }
        const a = await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()
        expect(a[feld === 'Votum' ? 'aktuellesVotum' : 'letzterBeschluss']?.text).toContain(text)
        expect(a.aktionen.some(aktion => aktion.id === schreiben.antwort.id && aktion.text.includes(text))).toBe(true)
        await f.bUnveraendert()
      } finally {
        schreiben?.frei.weiter()
        laden?.frei.weiter()
        await f.aufraeumen()
        await jsPruefen()
      }
    })
  }
}

test('Neue Votumeingabe bleibt während verzögertem Archivieren erhalten und folgt erst nach PUT und Archiv-POST (F26, F150)', async ({ page }) => {
  const jsPruefen = fehlerPruefung(page)
  const f = await schreibGeschaefte(page, { votum: true })
  const erster = `${f.titel} erstes Votum`
  const zweiter = `${f.titel} neuer Entwurf`
  const reihenfolge = []
  page.on('request', r => {
    const pfad = new URL(r.url()).pathname
    if (pfad.endsWith(`/geschaefte/${f.a.id}/votum`) && r.method() === 'PUT') reihenfolge.push({ art: 'PUT', text: r.postDataJSON().text })
    if (pfad.endsWith(`/geschaefte/${f.a.id}/votum/archivieren`) && r.method() === 'POST') reihenfolge.push({ art: 'POST' })
  })
  let put
  let archiv
  try {
    put = await schreibAntwortHalten(page, 'PUT', `/geschaefte/${f.a.id}/votum`)
    archiv = await schreibAntwortHalten(page, 'POST', `/geschaefte/${f.a.id}/votum/archivieren`)
    await f.editor.fill(erster)
    await f.detail.getByRole('button', { name: 'Votum archivieren', exact: true }).click()
    await expect.poll(() => put.angekommen.bereit, { timeout: 30_000 }).toBe(true)
    await f.editor.fill(zweiter)
    await f.editor.blur()
    expect(reihenfolge.map(r => r.art)).toEqual(['PUT'])
    put.frei.weiter()
    await expect.poll(() => archiv.angekommen.bereit, { timeout: 30_000 }).toBe(true)
    expect(reihenfolge.map(r => r.art)).toEqual(['PUT', 'POST'])
    await expect(f.editor).toContainText(zweiter)
    const waehrend = await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()
    expect(waehrend.aktuellesVotum).toBeNull()
    expect(waehrend.aktionen.find(a => a.id === put.antwort.id)?.text).toContain(erster)
    archiv.frei.weiter()
    await expect.poll(() => archiv.fertig.bereit, { timeout: 30_000 }).toBe(true)
    await expect.poll(() => reihenfolge.length).toBe(3)
    expect(reihenfolge.map(r => r.art)).toEqual(['PUT', 'POST', 'PUT'])
    expect(reihenfolge[0].text).toContain(erster)
    expect(reihenfolge[2].text).toContain(zweiter)
    await expect.poll(async () => (await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).aktuellesVotum?.text).toContain(zweiter)
    await page.waitForLoadState('networkidle')
    await expect(f.editor).toContainText(zweiter)
    await expect(f.detail.locator('.pw-timeline-eintrag').filter({ hasText: erster })).toHaveCount(1)
    await f.bUnveraendert()
  } finally {
    put?.frei.weiter()
    archiv?.frei.weiter()
    await f.aufraeumen()
    await jsPruefen()
  }
})

test('Tatsächlich abgelehnter Votum-PUT verhindert Archiv-POST und erhält den offenen Text (F26, F150)', async ({ page }) => {
  const f = await schreibGeschaefte(page, { votum: true })
  const pfad = `/geschaefte/${f.a.id}/votum`
  const jsPruefen = fehlerPruefung(page, pfad)
  const text = `${f.titel} bleibt nach fehlgeschlagener Speicherung`
  const frei = freigabe()
  const angekommen = beobachteteFreigabe()
  const archivAnfragen = []
  page.on('request', r => { if (r.method() === 'POST' && new URL(r.url()).pathname.endsWith(`/geschaefte/${f.a.id}/votum/archivieren`)) archivAnfragen.push(r.url()) })
  try {
    await page.route(`**/apps/parlwin${pfad}`, async route => {
      if (route.request().method() !== 'PUT') return route.continue()
      angekommen.weiter()
      await frei.warten
      await nichtAngemeldet(route)
    })
    await f.editor.fill(text)
    await f.detail.getByRole('button', { name: 'Votum archivieren', exact: true }).click()
    await expect.poll(() => angekommen.bereit, { timeout: 30_000 }).toBe(true)
    expect(archivAnfragen).toEqual([])
    frei.weiter()
    await expect(f.detail.locator('.pw-votum .pw-wysiwyg__status')).toHaveText('Speichern fehlgeschlagen')
    await page.waitForLoadState('networkidle')
    expect(archivAnfragen).toEqual([])
    await expect(f.editor).toContainText(text)
    expect((await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).aktuellesVotum).toBeNull()
    await f.bUnveraendert()
  } finally {
    frei.weiter()
    await f.aufraeumen()
    await jsPruefen()
  }
})

test('Bestätigung der echten Notiz A erhält den inzwischen geöffneten Editor B samt Text und beide Notizen bleiben lesbar (F23, F150)', async ({ page }) => {
  const jsPruefen = fehlerPruefung(page)
  const f = await schreibGeschaefte(page)
  const liste = f.detail.locator('.pw-notizen-liste').first()
  const editor = liste.locator('.pw-notiz-bearbeiten-zeile .ProseMirror')
  const textA = `${f.titel} Notiz A`
  const textB = `${f.titel} Notiz B`
  let antwort
  try {
    antwort = await schreibAntwortHalten(page, 'POST', `/geschaefte/${f.a.id}/notizen`)
    await liste.getByRole('button', { name: '+ Neue Notiz', exact: true }).click()
    await editor.fill(textA)
    await liste.locator('.pw-notiz-bearbeiten-aktionen button[title="Speichern"]').click()
    await expect.poll(() => antwort.angekommen.bereit, { timeout: 30_000 }).toBe(true)
    await neueNotizBeiOffenerBestaetigung(page, liste)
    await editor.fill(textB)
    antwort.frei.weiter()
    await expect.poll(() => antwort.fertig.bereit, { timeout: 30_000 }).toBe(true)
    await page.waitForLoadState('networkidle')
    await expect(editor).toBeVisible()
    await expect(editor).toContainText(textB)
    await expect(liste.locator('.pw-notiz-bearbeiten-aktionen button[title="Speichern"]')).toBeVisible()
    let daten = await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()
    expect(daten.aktionen.filter(a => a.aktionTyp === 'notiz' && a.text.includes(textA))).toHaveLength(1)
    expect(daten.aktionen.filter(a => a.aktionTyp === 'notiz' && a.text.includes(textB))).toEqual([])
    await liste.locator('.pw-notiz-bearbeiten-aktionen button[title="Speichern"]').click()
    await expect(editor).toHaveCount(0)
    await liste.locator('.pw-notiz-inhalt').filter({ hasText: textA }).click()
    await expect(editor).toContainText(textA)
    await liste.locator('.pw-notiz-bearbeiten-aktionen button[title="Abbrechen"]').click()
    daten = await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()
    for (const text of [textA, textB]) expect(daten.aktionen.filter(a => a.aktionTyp === 'notiz' && a.text.includes(text))).toHaveLength(1)
    await f.bUnveraendert()
  } finally {
    antwort?.frei.weiter()
    await f.aufraeumen()
    await jsPruefen()
  }
})

test('Tatsächlich abgelehnte Notizbestätigung erhält Editor und Text und erlaubt denselben Entwurf erneut zu speichern (F23, F150)', async ({ page }) => {
  const f = await schreibGeschaefte(page)
  const pfad = `/geschaefte/${f.a.id}/notizen`
  const jsPruefen = fehlerPruefung(page, pfad)
  const liste = f.detail.locator('.pw-notizen-liste').first()
  const editor = liste.locator('.pw-notiz-bearbeiten-zeile .ProseMirror')
  const text = `${f.titel} nicht verwerfen`
  let ablehnen = true
  try {
    await page.route(`**/apps/parlwin${pfad}`, route => route.request().method() === 'POST' && ablehnen ? nichtAngemeldet(route) : route.continue())
    await liste.getByRole('button', { name: '+ Neue Notiz', exact: true }).click()
    await editor.fill(text)
    const fehler = page.waitForResponse(r => r.request().method() === 'POST' && r.status() === 401 && new URL(r.url()).pathname.endsWith(pfad))
    await liste.locator('.pw-notiz-bearbeiten-aktionen button[title="Speichern"]').click()
    await (await fehler).finished()
    await page.waitForLoadState('networkidle')
    await expect(editor).toBeVisible()
    await expect(editor).toContainText(text)
    expect((await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).aktionen.filter(a => a.aktionTyp === 'notiz' && a.text.includes(text))).toEqual([])
    ablehnen = false
    await liste.locator('.pw-notiz-bearbeiten-aktionen button[title="Speichern"]').click()
    await expect(editor).toHaveCount(0)
    await expect(liste.locator('.pw-notiz-inhalt').filter({ hasText: text })).toHaveCount(1)
    expect((await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).aktionen.filter(a => a.aktionTyp === 'notiz' && a.text.includes(text))).toHaveLength(1)
    await f.bUnveraendert()
  } finally {
    ablehnen = false
    await f.aufraeumen()
    await jsPruefen()
  }
})

test('Notiz-Restore speichert Arbeitsstand und ältere Fassung am ursprünglichen Eintrag und erhält den inzwischen geöffneten Editor (F23, F150)', async ({ page }) => {
  const jsPruefen = fehlerPruefung(page)
  const f = await schreibGeschaefte(page)
  const liste = f.detail.locator('.pw-notizen-liste').first()
  const alt = `${f.titel} ursprüngliche Fassung`
  const aktuell = `${f.titel} gespeicherte Fassung`
  const arbeitsstand = `${f.titel} ungespeicherter Arbeitsstand`
  const andererEntwurf = `${f.titel} anderer Editor`
  let antwort
  let notiz
  const putAnfragen = []
  try {
    notiz = await (await api(page, 'post', `/geschaefte/${f.a.id}/notizen`, { text: alt })).json()
    await api(page, 'put', `/geschaefte/${f.a.id}/notizen/${notiz.id}`, { text: aktuell })
    const eintrag = liste.locator('.pw-notiz-eintrag').first()
    await expect(eintrag.locator('.pw-notiz-inhalt')).toContainText(aktuell)
    await eintrag.locator('.pw-notiz-inhalt').click()
    await eintrag.locator('.ProseMirror').fill(arbeitsstand)
    await eintrag.locator('button[title="Eine Version zurück"]').click()
    await expect(eintrag.locator('.ProseMirror')).toContainText(alt)
    page.on('request', r => { if (r.method() === 'PUT' && new URL(r.url()).pathname.endsWith(`/geschaefte/${f.a.id}/notizen/${notiz.id}`)) putAnfragen.push(r.postDataJSON()) })
    antwort = await schreibAntwortHalten(page, 'PUT', `/geschaefte/${f.a.id}/notizen/${notiz.id}`)
    await eintrag.locator('.pw-notiz-bearbeiten-aktionen button[title="Speichern"]').click()
    await expect.poll(() => antwort.angekommen.bereit, { timeout: 30_000 }).toBe(true)
    expect(putAnfragen[0].text).toContain(arbeitsstand)
    await neueNotizBeiOffenerBestaetigung(page, liste)
    const editor = liste.locator('.pw-notiz-bearbeiten-zeile .ProseMirror')
    await editor.fill(andererEntwurf)
    antwort.frei.weiter()
    await expect.poll(() => antwort.fertig.bereit, { timeout: 30_000 }).toBe(true)
    await expect.poll(() => putAnfragen.length).toBe(2)
    expect(putAnfragen[1].text).toContain(alt)
    await expect.poll(async () => (await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()).aktionen.find(a => a.id === notiz.id)?.text).toContain(alt)
    await page.waitForLoadState('networkidle')
    await expect(editor).toBeVisible()
    await expect(editor).toContainText(andererEntwurf)
    const revisionen = await (await api(page, 'get', `/geschaefte/${f.a.id}/notizen/${notiz.id}/revisionen?kategorie=notiz`)).json()
    expect(revisionen.some(r => r.text.includes(arbeitsstand))).toBe(true)
    expect(revisionen.some(r => r.text.includes(aktuell))).toBe(true)
    const daten = await (await api(page, 'get', `/geschaefte/${f.a.id}`)).json()
    expect(daten.aktionen.filter(a => a.aktionTyp === 'notiz' && a.text.includes(andererEntwurf))).toEqual([])
    await liste.locator('.pw-notiz-bearbeiten-aktionen button[title="Abbrechen"]').click()
    await f.bUnveraendert()
  } finally {
    antwort?.frei.weiter()
    await f.aufraeumen()
    await jsPruefen()
  }
})

for (const wechsel of ['Tab', 'Budgetjahr']) {
  test(`Budget erhält unbestätigte Tabnotiz bei abgelehntem ${wechsel}wechsel und verwirft sie erst nach Bestätigung (F124, F150)`, async ({ page }) => {
    expect(new URL(BASE).hostname).toBe('nextcloud-nginx')
    await login(page, USER)
    const jsPruefen = fehlerPruefung(page)
    const jahre = await (await api(page, 'get', '/budget/jahre')).json()
    expect(jahre.length, 'die eigene vorbereitete Fixture braucht importierte Budgetjahre').toBeGreaterThanOrEqual(wechsel === 'Budgetjahr' ? 2 : 1)
    await page.goto(`${APP}/#budget`)
    const budget = page.locator('.pw-budget')
    await expect(budget.getByRole('tab', { name: 'Globalbudgets', exact: true })).toBeVisible()
    await navigationSchliessen(page)
    await budget.getByRole('tab', { name: 'Globalbudgets', exact: true }).click()
    const notizen = budget.locator('.pw-budget-ebenen-notizen .pw-ebene-notizen').nth(1)
    const laden = page.waitForResponse(r => r.request().method() === 'GET' && /\/budget\/\d+\/ebene\/budget_tab\/notizen$/.test(new URL(r.url()).pathname))
    await notizen.locator('summary').click()
    const notizAntwort = await laden
    expect(notizAntwort.ok()).toBe(true)
    const notizUrl = new URL(notizAntwort.url())
    const jahr = Number(notizUrl.pathname.match(/\/budget\/(\d+)\/ebene/)[1])
    expect(notizUrl.searchParams.get('schluessel')).toBe('globalbudget')
    const zielJahr = jahre.find(j => Number(j.jahr) !== jahr)?.jahr
    const schreibAnfragen = []
    page.on('request', r => {
      if (['POST', 'PUT', 'DELETE'].includes(r.method()) && /\/budget\/\d+\/ebene\/[^/]+\/notizen/.test(new URL(r.url()).pathname)) schreibAnfragen.push(r.url())
    })
    const editor = notizen.locator('.pw-notiz-bearbeiten-zeile .ProseMirror')
    const text = `Unbestätigte Budgetnotiz ${wechsel} ${Date.now()}`
    const jahrSelect = page.locator('#pw-filter-slot .v-select').filter({ has: page.getByLabel('Budgetjahr', { exact: true }) })
    const wechseln = async verwerfen => {
      const bestaetigung = beobachteteFreigabe()
      page.once('dialog', async dialog => {
        const meldung = dialog.message()
        if (verwerfen) await dialog.accept()
        else await dialog.dismiss()
        bestaetigung.weiter(meldung)
      })
      if (wechsel === 'Tab') await budget.getByRole('tab', { name: 'Personalbestand', exact: true }).click()
      else {
        await seitenleisteZeigen(page)
        await page.getByLabel('Budgetjahr', { exact: true }).click()
        await page.getByRole('option', { name: String(zielJahr), exact: true }).click()
      }
      await expect.poll(() => bestaetigung.bereit, { timeout: 30_000 }).toBe(true)
      expect(bestaetigung.wert).toBe('Die Notiz ist noch nicht gespeichert. Änderungen verwerfen?')
    }
    try {
      await notizen.getByRole('button', { name: '+ Neue Notiz', exact: true }).click()
      await editor.fill(text)
      const ursprung = await editor.elementHandle()
      await wechseln(false)
      if (wechsel === 'Budgetjahr') await expect(jahrSelect.locator('.vs__selected')).toHaveText(String(jahr))
      await navigationSchliessen(page)
      await expect(budget.getByRole('tab', { name: 'Globalbudgets', exact: true })).toHaveAttribute('aria-selected', 'true')
      await expect(editor).toBeVisible()
      await expect(editor).toContainText(text)
      expect(await editor.evaluate((element, vorher) => element === vorher, ursprung), 'der abgelehnte Wechsel darf den tatsächlichen Editor nicht entfernen').toBe(true)
      await ursprung.dispose()
      const neueAnsicht = wechsel === 'Budgetjahr' ? page.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith(`/budget/${zielJahr}`)) : null
      await wechseln(true)
      if (neueAnsicht) {
        expect((await neueAnsicht).ok()).toBe(true)
        await expect(jahrSelect.locator('.vs__selected')).toHaveText(String(zielJahr))
      } else await expect(budget.getByRole('tab', { name: 'Personalbestand', exact: true })).toHaveAttribute('aria-selected', 'true')
      await navigationSchliessen(page)
      await expect(budget).not.toContainText(text)
      await expect(budget.locator('.pw-budget-ebenen-notizen .pw-notiz-bearbeiten-zeile')).toHaveCount(0)
      const pfad = notizUrl.pathname.slice(notizUrl.pathname.indexOf('/apps/parlwin') + '/apps/parlwin'.length) + notizUrl.search
      expect((await (await api(page, 'get', pfad)).json()).some(n => n.text.includes(text))).toBe(false)
      expect(schreibAnfragen, 'ein unbestätigter Entwurf darf nicht automatisch gespeichert werden').toEqual([])
    } finally {
      const abbrechen = budget.locator('.pw-budget-ebenen-notizen .pw-notiz-bearbeiten-aktionen button[title="Abbrechen"]')
      for (let i = await abbrechen.count(); i > 0; i--) await abbrechen.first().click()
      await jsPruefen()
    }
  })
}

for (const typ of ['sync.cancelled', 'sync.failed']) {
  test(`Offenes Geschäft lädt nach ${typ} die gespeicherten Notizen nach (F147, F150)`, async ({ page }) => {
    await login(page, USER)
    const bereit = realtimeBeobachten(page)
    await page.goto(`${APP}/#geschaefte`)
    await bereit()
    const titel = `Terminaler Abgleich ${typ} ${Date.now()}`
    const geschaeft = await (await api(page, 'post', '/geschaefte', { titel, typ: 'Eigenes Geschäft' })).json()
    let notizId = 0
    try {
      await suchen(page, titel)
      await page.getByText(titel, { exact: true }).first().click()
      const detail = page.locator('.pw-geschaeft-detail')
      await expect(detail).toBeVisible()
      await page.waitForLoadState('networkidle')
      const url = `**/apps/parlwin/geschaefte/${geschaeft.id}`
      let unterbrechen = true
      await page.route(url, route => unterbrechen ? nichtAngemeldet(route) : route.continue())
      const ausgefallen = page.waitForResponse(r => r.status() === 401 && new URL(r.url()).pathname.endsWith(`/geschaefte/${geschaeft.id}`))
      const text = `Gespeicherte Notiz ${Date.now()}`
      notizId = (await (await api(page, 'post', `/geschaefte/${geschaeft.id}/notizen`, { text })).json()).id
      // Die erste automatische Nachladung erhält einen wirklichen HTTP-Ladefehler.
      await (await ausgefallen).finished()
      await page.waitForLoadState('networkidle')
      await expect(detail.locator('.pw-notizen-liste')).not.toContainText(text)
      unterbrechen = false
      await ereignisSenden(typ, { geschaeftIds: [geschaeft.id] })
      await expect(detail.locator('.pw-notizen-liste')).toContainText(text, { timeout: 30_000 })
      await page.unroute(url)
    } finally {
      await page.unrouteAll({ behavior: 'wait' })
      if (notizId) await api(page, 'delete', `/geschaefte/${geschaeft.id}/notizen/${notizId}`)
      await api(page, 'delete', `/geschaefte/${geschaeft.id}`)
    }
  })
}

test('Kommissionen bündeln zwei echte Abschlussereignisse bei unveränderter Ansicht (F118, F147)', async ({ page }) => {
  await login(page, USER)
  const bereit = realtimeBeobachten(page)
  await page.goto(`${APP}/#kommissionen`)
  await bereit()
  await navigationSchliessen(page)
  await expect(page.locator('.pw-kommission-karte').first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  const vorher = await page.locator('.pw-kommission-karte h3').allTextContents()
  let anfragen = 0
  page.on('request', r => { if (new URL(r.url()).pathname.endsWith('/apps/parlwin/kommissionen')) anfragen++ })
  await Promise.all([ereignisSenden('sync.completed'), ereignisSenden('sync.completed')])
  // App.vue lädt zweimal seine Stammdaten; die Ansicht bündelt ihre beiden Ereignisse.
  await expect.poll(() => anfragen, { timeout: 30_000 }).toBeGreaterThanOrEqual(3)
  await page.waitForLoadState('networkidle')
  expect(anfragen).toBe(3)
  expect(await page.locator('.pw-kommission-karte h3').allTextContents()).toEqual(vorher)
})

test('Kommissionen behalten nach echtem Quellenabgleich die jüngste Antwort bei verspäteter alter Antwort (F118, F147)', async ({ page, browser }) => {
  test.setTimeout(2 * 600_000)
  const adminKontext = await browser.newContext()
  const admin = await adminKontext.newPage()
  const antworten = []
  const steuerung = `${QUELLE}/_steuerung/kommissionen.html`
  let quelleGeaendert = false
  let antwortenHalten = true
  try {
    await login(admin, ADMIN)
    await admin.goto(`${APP}/#mitglieder`)
    const alterSteuerstand = await admin.request.get(steuerung)
    expect([200, 404]).toContain(alterSteuerstand.status())
    if (alterSteuerstand.status() === 200) expect((await admin.request.delete(steuerung)).status()).toBe(204)
    const vorher = await (await api(admin, 'get', '/kommissionen')).json()
    if (alterSteuerstand.status() === 200 || vorher.some(k => /^Aufsichtskommission Stand \d{13}$/.test(k.name))) await abgleichen(admin)
    await login(page, USER)
    const bereit = realtimeBeobachten(page)
    await page.goto(`${APP}/#kommissionen`)
    await bereit()
    await navigationSchliessen(page)
    await expect(page.locator('.pw-kommission-karte').first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    const ursprung = await (await page.request.get(`${QUELLE}/kommissionen`)).text()
    const marker = String(Date.now())
    const neuerName = `Aufsichtskommission Stand ${marker}`
    const html = await page.evaluate(({ ursprung, neuerName }) => {
      const doc = new DOMParser().parseFromString(ursprung, 'text/html')
      const tabelle = doc.querySelector('[data-entities]')
      const daten = JSON.parse(tabelle.getAttribute('data-entities'))
      const zeile = daten.data.find(d => d.name.includes('/27446'))
      if (!zeile) throw new Error('Die Aufnahme enthält die Aufsichtskommission nicht')
      const link = new DOMParser().parseFromString(zeile.name, 'text/html').querySelector('a')
      link.textContent = neuerName
      zeile.name = link.outerHTML
      tabelle.setAttribute('data-entities', JSON.stringify(daten))
      return doc.documentElement.outerHTML
    }, { ursprung, neuerName })
    await page.route('**/apps/parlwin/kommissionen', async route => {
      const antwort = await route.fetch()
      expect(antwort.ok()).toBe(true)
      if (!antwortenHalten) return route.fulfill({ response: antwort })
      const daten = await antwort.json()
      const frei = freigabe()
      antworten.push({ ...frei, neu: daten.some(k => k.name === neuerName) })
      await frei.warten
      await route.fulfill({ response: antwort })
    })
    await ereignisSenden('sync.completed')
    await expect.poll(() => antworten.filter(a => !a.neu).length, { timeout: 30_000 }).toBe(2)
    const gesetzt = await page.request.put(steuerung, { data: html, headers: { 'Content-Type': 'text/html' } })
    expect([201, 204]).toContain(gesetzt.status())
    quelleGeaendert = true
    await abgleichen(admin)
    await expect.poll(() => antworten.filter(a => a.neu).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(2)
    for (const a of antworten.filter(a => a.neu)) a.weiter()
    await expect(page.locator('.pw-kommission-karte h3', { hasText: marker })).toBeVisible()
    for (const a of antworten.filter(a => !a.neu)) a.weiter()
    await page.waitForLoadState('networkidle')
    await expect(page.locator('.pw-kommission-karte h3', { hasText: marker }), 'die verspätete alte Antwort überschreibt den jüngsten Stand').toBeVisible()
  } finally {
    antwortenHalten = false
    for (const a of antworten) a.weiter()
    await page.unrouteAll({ behavior: 'wait' })
    try {
      if (quelleGeaendert) {
        expect((await page.request.delete(steuerung)).status()).toBe(204)
        await abgleichen(admin)
      }
    } finally {
      await adminKontext.close()
    }
  }
})

test('Offener Verknüpfen-Dialog übernimmt neue und entfernte Geschäfte eines anderen Fensters (F33, F70, F150)', async ({ page, browser }) => {
  await login(page, USER)
  const bereit = realtimeBeobachten(page)
  await page.goto(`${APP}/#vorstoesse`)
  await bereit()
  await navigationSchliessen(page)
  const schreiberKontext = await browser.newContext({ storageState: await page.context().storageState() })
  const schreiber = await schreiberKontext.newPage()
  let a = 0
  let b = 0
  let vorstoss = 0
  try {
    await schreiber.goto(`${APP}/#vorstoesse`)
    const prefix = `Live-Verknüpfungsziel ${Date.now()}`
    a = (await (await api(schreiber, 'post', '/geschaefte', { titel: `${prefix} A`, typ: 'Eigenes Geschäft' })).json()).id
    await page.getByRole('button', { name: /Neuer Vorstoss/ }).click()
    const modal = page.locator('.pw-modal').first()
    await modal.locator('input.pw-input').first().fill(`Offener Dialog ${Date.now()}`)
    const gespeichert = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/vorstoesse'))
    await modal.getByRole('button', { name: 'Speichern', exact: true }).click()
    vorstoss = (await (await gespeichert).json()).id
    await expect(modal.locator('h3')).toHaveText('Vorstoss bearbeiten')
    await modal.locator('button', { hasText: 'Mit Geschäft verknüpfen' }).click()
    const dialog = page.locator('.pw-modal', { has: page.locator('.pw-verknuepfen-liste') })
    await dialog.locator('input').first().fill(prefix)
    await expect(dialog.locator('.pw-verknuepfen-eintrag', { hasText: `${prefix} A` })).toBeVisible()
    b = (await (await api(schreiber, 'post', '/geschaefte', { titel: `${prefix} B`, typ: 'Eigenes Geschäft' })).json()).id
    await expect(dialog.locator('.pw-verknuepfen-eintrag', { hasText: `${prefix} B` })).toBeVisible({ timeout: 30_000 })
    await api(schreiber, 'delete', `/geschaefte/${a}`)
    a = 0
    await expect(dialog.locator('.pw-verknuepfen-eintrag', { hasText: `${prefix} A` })).toHaveCount(0)
    await expect(dialog.locator('input').first()).toHaveValue(prefix)
    await dialog.locator('.pw-verknuepfen-eintrag', { hasText: `${prefix} B` }).click()
    expect((await (await api(page, 'get', `/vorstoesse/${vorstoss}`)).json()).geschaeftId).toBe(b)
  } finally {
    if (vorstoss) await api(schreiber, 'delete', `/vorstoesse/${vorstoss}`)
    if (a) await api(schreiber, 'delete', `/geschaefte/${a}`)
    if (b) await api(schreiber, 'delete', `/geschaefte/${b}`)
    await schreiberKontext.close()
  }
})

for (const modus of ['zweitem Feldspeichern', 'Notizbearbeitung', 'Notizlöschen', 'neuem Entwurf']) {
  const testName = modus === 'neuem Entwurf'
    ? 'Vorstoss erhält einen inzwischen geöffneten neuen Entwurf nach einer älteren Schreibantwort (F68)'
    : `Vorstoss erhält nach ${modus} den jüngsten Stand trotz verspäteter erster PUT-Antwort (F68)`
  test(testName, async ({ page }) => {
    await login(page, USER)
    const anfang = `Schreibantwort ${Date.now()} ${modus}`
    const v = await (await api(page, 'post', '/vorstoesse', { titel: anfang, herkunft: 'eigene' })).json()
    const notiz = `Notiz ${v.id} vor der Feldänderung`
    const frei = freigabe()
    let gehalten = false
    const url = `**/apps/parlwin/vorstoesse/${v.id}`
    try {
      const n = await (await api(page, 'post', `/vorstoesse/${v.id}/notizen`, { text: notiz })).json()
      await page.goto(`${APP}/#vorstoesse`)
      await suchen(page, anfang)
      await page.getByText(anfang, { exact: true }).first().click()
      const maske = page.locator('.pw-modal').first()
      await expect(maske.locator('.pw-notizen-liste')).toContainText(notiz)
      await page.route(url, async route => {
        if (route.request().method() !== 'PUT' || gehalten) return route.continue()
        const antwort = await route.fetch()
        expect(antwort.ok()).toBe(true)
        expect((await antwort.json()).aktionen.some(a => a.id === n.id && a.text.includes(notiz) && !a.geloescht)).toBe(true)
        gehalten = true
        await frei.warten
        await route.fulfill({ response: antwort })
      })
      const erste = `${anfang} erster Titel`
      const zweite = `${anfang} jüngster Titel`
      const feld = maske.locator('input.pw-input').first()
      await feld.fill(erste)
      await maske.locator('h3').first().click()
      await expect.poll(() => gehalten).toBe(true)
      const eintrag = maske.locator('.pw-notizen-liste .pw-notiz-eintrag').filter({ hasText: notiz })
      if (modus === 'zweitem Feldspeichern' || modus === 'neuem Entwurf') {
        const gespeichert = page.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith(`/vorstoesse/${v.id}`))
        await feld.fill(zweite)
        await maske.locator('h3').first().click()
        expect((await gespeichert).ok()).toBe(true)
        await expect(maske.locator('.pw-timeline-eintrag').filter({ hasText: 'Angaben geändert' })).toHaveCount(2)
      } else if (modus === 'Notizbearbeitung') {
        await eintrag.locator('.pw-notiz-inhalt').click()
        await eintrag.locator('.ProseMirror').fill(`${notiz} inzwischen bearbeitet`)
        const gespeichert = page.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith(`/vorstoesse/${v.id}/notizen/${n.id}`))
        await eintrag.locator('.pw-notiz-bearbeiten-aktionen button[title="Speichern"]').click()
        expect((await gespeichert).ok()).toBe(true)
        await expect(eintrag).toContainText(`${notiz} inzwischen bearbeitet`)
      } else {
        const geloescht = page.waitForResponse(r => r.request().method() === 'DELETE' && new URL(r.url()).pathname.endsWith(`/vorstoesse/${v.id}/notizen/${n.id}`))
        await eintrag.getByRole('button', { name: 'Notiz löschen' }).click()
        expect((await geloescht).ok()).toBe(true)
        await expect(eintrag).toHaveCount(0)
      }
      const verspaetet = page.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith(`/vorstoesse/${v.id}`))
      if (modus === 'neuem Entwurf') {
        await maske.getByRole('button', { name: 'Dialog schliessen' }).click()
        await page.getByRole('button', { name: /Neuer Vorstoss/ }).click()
        const entwurf = `Nicht gespeicherter Entwurf ${v.id}`
        await maske.locator('input.pw-input').first().fill(entwurf)
        await expect(maske.locator('h3').first()).toHaveText('Neuer Vorstoss')
        frei.weiter()
        await (await verspaetet).finished()
        await page.waitForLoadState('networkidle')
        await expect(maske.locator('h3').first(), 'die alte Antwort markiert den neuen Entwurf als gespeichert').toHaveText('Neuer Vorstoss')
        await expect(maske.locator('input.pw-input').first()).toHaveValue(entwurf)
        await expect(maske.getByRole('button', { name: 'Speichern', exact: true })).toBeVisible()
        expect((await (await api(page, 'get', '/vorstoesse')).json()).some(e => e.titel === entwurf)).toBe(false)
        await maske.getByRole('button', { name: 'Abbrechen', exact: true }).click()
        return
      }
      frei.weiter()
      await (await verspaetet).finished()
      await page.waitForLoadState('networkidle')
      await expect(feld).toHaveValue(modus === 'zweitem Feldspeichern' ? zweite : erste)
      await expect(maske.locator('.pw-timeline-eintrag').filter({ hasText: 'Angaben geändert' })).toHaveCount(modus === 'zweitem Feldspeichern' ? 2 : 1)
      const notizenPruefen = async () => {
        if (modus === 'Notizlöschen') await expect(maske.locator('.pw-notizen-liste .pw-notiz-eintrag')).toHaveCount(0)
        else await expect(maske.locator('.pw-notizen-liste')).toContainText(modus === 'Notizbearbeitung' ? `${notiz} inzwischen bearbeitet` : notiz)
      }
      await notizenPruefen()
      await maske.getByRole('button', { name: 'Dialog schliessen' }).click()
      const titel = modus === 'zweitem Feldspeichern' ? zweite : erste
      await suchen(page, titel)
      await page.getByText(titel, { exact: true }).first().click()
      await notizenPruefen()
      const daten = await (await api(page, 'get', `/vorstoesse/${v.id}`)).json()
      expect(daten.titel).toBe(titel)
      expect(daten.aktionen.filter(a => a.aktionTyp === 'aenderung')).toHaveLength(modus === 'zweitem Feldspeichern' ? 2 : 1)
      const gespeichert = daten.aktionen.find(a => a.id === n.id)
      expect(gespeichert.geloescht).toBe(modus === 'Notizlöschen')
      if (modus === 'Notizbearbeitung') expect(gespeichert.text).toContain(`${notiz} inzwischen bearbeitet`)
    } finally {
      frei.weiter()
      await page.unrouteAll({ behavior: 'wait' })
      await api(page, 'delete', `/vorstoesse/${v.id}`)
    }
  })
}

test('Neue Sitzung bewahrt Entwürfe bei Aussenklick, Escape, Schliessen und Typwechsel; Abbrechen verwirft (F8)', async ({ page }) => {
  await login(page, USER)
  await page.goto(`${APP}/#sitzungen`)
  await expect(page.locator('.pw-view-title')).toHaveText('Sitzungen')
  await navigationSchliessen(page)
  const namen = [`Entwurf A ${Date.now()}`, `Entwurf B ${Date.now()}`]
  const ids = []
  try {
    for (const name of namen) ids.push((await (await api(page, 'post', '/sitzungstypen', { name })).json()).id)
    await page.reload()
    const oeffnen = async (name) => {
      await navigationSchliessen(page)
      await page.getByRole('button', { name: /Neue Sitzung/ }).click()
      await page.locator('.v-popper__popper:visible').getByRole('menuitem', { name, exact: true }).click()
      await expect(page.locator('.pw-neue-sitzung-form')).toBeVisible()
    }
    const maske = page.locator('.pw-neue-sitzung-form')
    const titel = maske.locator('.pw-sitzung-titel-input')
    const eingabe = `${namen[0]} geändert`
    await oeffnen(namen[0])
    await titel.fill(eingabe)
    await page.locator('.pw-neue-sitzung-overlay').click({ position: { x: 2, y: 2 } })
    await expect(titel).toHaveValue(eingabe)
    await titel.press('Escape')
    await expect(titel).toHaveValue(eingabe)
    await maske.getByRole('button', { name: 'Dialog schliessen' }).click()
    await expect(maske).toBeHidden()
    await oeffnen(namen[1])
    await titel.fill(`${namen[1]} geändert`)
    await maske.getByRole('button', { name: 'Dialog schliessen' }).click()
    await oeffnen(namen[0])
    await expect(titel).toHaveValue(eingabe)
    await maske.getByRole('button', { name: 'Abbrechen', exact: true }).click()
    await oeffnen(namen[0])
    await expect(titel).toHaveValue(namen[0])
    await maske.getByRole('button', { name: 'Abbrechen', exact: true }).click()
    await oeffnen(namen[1])
    await expect(titel).toHaveValue(`${namen[1]} geändert`)
    await maske.getByRole('button', { name: 'Abbrechen', exact: true }).click()
    const sitzungen = await (await api(page, 'get', '/sitzungen')).json()
    expect(sitzungen.some(s => namen.some(name => String(s.titel).startsWith(name)))).toBe(false)
  } finally {
    for (const id of ids) await api(page, 'delete', `/sitzungstypen/${id}`)
  }
})

test('Stadtratsbeschlüsse laden beim ersten Öffnen bis zur jüngsten echten Antwort (F144)', async ({ page }) => {
  await login(page, USER)
  const verbunden = freigabe()
  page.on('websocket', socket => socket.on('framereceived', frame => {
    if (String(frame.payload).includes('realtime.connected')) verbunden.weiter()
  }))
  const antworten = []
  let notizId = 0
  let beschlussId = 0
  await page.route('**/apps/parlwin/stadtratsbeschluesse', async route => {
    const antwort = await route.fetch()
    expect(antwort.ok()).toBe(true)
    const frei = freigabe()
    antworten.push({ antwort, ...frei })
    await frei.warten
    await route.fulfill({ response: antwort })
  })
  try {
    await page.goto(`${APP}/#stadtratsbeschluesse`)
    await verbunden.warten
    await navigationSchliessen(page)
    await expect.poll(() => antworten.length).toBe(1)
    const beschluesse = await antworten[0].antwort.json()
    expect(beschluesse.length).toBeGreaterThan(0)
    beschlussId = beschluesse[0].id
    const notiz = await (await api(page, 'post', `/stadtratsbeschluesse/${beschlussId}/notizen`, { text: `Erstladung ${Date.now()}` })).json()
    notizId = notiz.id
    await expect.poll(() => antworten.length, { timeout: 30_000 }).toBe(2)
    const erste = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/apps/parlwin/stadtratsbeschluesse'))
    antworten[0].weiter()
    await (await erste).finished()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await expect(page.locator('.pw-stadtratsbeschluesse .pw-laden'), 'die ältere Antwort beendet die laufende Erstladung').toBeVisible()
    antworten[1].weiter()
    const karte = page.locator('.pw-srb-karte').first()
    await expect(karte.locator('h3')).toHaveText(beschluesse[0].titel)
    await karte.locator('.pw-srb-notizen-kopf').click()
    await expect(karte.getByText(notiz.text, { exact: true })).toBeVisible()
  } finally {
    for (const antwort of antworten) antwort.weiter()
    await page.unrouteAll({ behavior: 'wait' })
    if (notizId) await api(page, 'delete', `/stadtratsbeschluesse/${beschlussId}/notizen/${notizId}`)
  }
})

test('Mit Geschäft verknüpfen zeigt einen echten HTTP-Ladefehler und erlaubt Schliessen und erneutes Verknüpfen (F33, F70)', async ({ page }) => {
  await login(page, USER)
  const route = '**/apps/parlwin/geschaefte?*'
  await page.route(route, nichtAngemeldet)
  let vorstossId = 0
  let geschaeftId = 0
  try {
    await page.goto(`${APP}/#vorstoesse`)
    await expect(page.locator('.pw-view-title')).toHaveText('Vorstösse')
    await navigationSchliessen(page)
    const zielName = `Verknüpfungsziel ${Date.now()}`
    geschaeftId = (await (await api(page, 'post', '/geschaefte', { titel: zielName, typ: 'Eigenes Geschäft' })).json()).id
    await page.getByRole('button', { name: /Neuer Vorstoss/ }).click()
    const modal = page.locator('.pw-modal').first()
    const name = `Verknüpfen nach Netzfehler ${Date.now()}`
    await modal.locator('input.pw-input').first().fill(name)
    const gespeichert = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/vorstoesse'))
    await modal.getByRole('button', { name: 'Speichern', exact: true }).click()
    vorstossId = (await (await gespeichert).json()).id
    await expect(modal.locator('h3')).toHaveText('Vorstoss bearbeiten')
    const verknuepfen = modal.locator('button', { hasText: 'Mit Geschäft verknüpfen' })
    await verknuepfen.click()
    const dialog = page.locator('.pw-modal', { has: page.locator('.pw-verknuepfen-liste') })
    await expect(dialog.getByRole('alert')).toHaveText('Die Geschäfte liessen sich nicht laden. Schliesse den Dialog und versuche es erneut.', { timeout: 30_000 })
    await dialog.getByRole('button', { name: 'Dialog schliessen' }).click()
    await expect(modal.locator('h3')).toHaveText('Vorstoss bearbeiten')
    await page.unroute(route)
    await verknuepfen.click()
    await dialog.locator('input').first().fill(zielName)
    const ziel = dialog.locator('.pw-verknuepfen-eintrag', { hasText: zielName })
    await expect(ziel).toBeVisible()
    await ziel.click()
    await expect(modal.getByText(/verknüpft/i).first()).toBeVisible()
    const gespeichertNachher = await (await api(page, 'get', `/vorstoesse/${vorstossId}`)).json()
    expect(gespeichertNachher.geschaeftId).toBe(geschaeftId)
  } finally {
    await page.unroute(route)
    if (vorstossId) await api(page, 'delete', `/vorstoesse/${vorstossId}`)
    if (geschaeftId) await api(page, 'delete', `/geschaefte/${geschaeftId}`)
  }
})

async function seitenleisteZeigen(page) {
  const rahmen = await page.locator('#pw-filter-slot').boundingBox()
  if (!rahmen || rahmen.x + rahmen.width <= 1) await page.getByRole('button', { name: /navigation/i }).first().click()
}

async function sucheEingeben(page, begriff) {
  await seitenleisteZeigen(page)
  await page.locator('#pw-search-slot input').fill(begriff)
  await navigationSchliessen(page)
}

function fehlerPruefung(page, erlaubterPfad = '') {
  const fehler = []
  const auswertungen = []
  const abgelehnt = new Set()
  page.on('response', r => {
    if (r.status() === 401 && new URL(r.url()).pathname.endsWith(erlaubterPfad) && erlaubterPfad) abgelehnt.add(r.url())
  })
  page.on('pageerror', e => fehler.push(e.message))
  page.on('console', m => {
    if (m.type() !== 'error') return
    auswertungen.push((async () => {
      const text = m.text()
      const ort = m.location().url
      if (/Failed to load resource.*401/.test(text) && abgelehnt.has(ort)) return
      if (text.startsWith('Fehler beim Laden der Geschäfte:') && erlaubterPfad) {
        const info = await m.args()[1]?.evaluate(e => ({ status: e?.response?.status, url: e?.config?.url }))
        const passt = info?.status === 401 && [...abgelehnt].some(url => new URL(url).pathname.endsWith(erlaubterPfad) && new URL(info.url, url).pathname.endsWith(erlaubterPfad))
        if (passt) return
      }
      fehler.push(text)
    })())
  })
  return async () => {
    await Promise.all(auswertungen)
    expect(fehler, 'unerwartete JavaScript- oder Konsolenfehler').toEqual([])
  }
}

async function eigeneTestsitzung(page, titel) {
  const typ = await (await api(page, 'post', '/sitzungstypen', { name: titel })).json()
  let sitzung
  try {
    sitzung = await (await api(page, 'post', '/sitzungen', { typId: typ.id, datum: '2099-01-01', titel, traktanden: [] })).json()
  } catch (e) {
    await api(page, 'delete', `/sitzungstypen/${typ.id}`)
    throw e
  }
  return { sitzung, aufraeumen: async () => { await api(page, 'delete', `/sitzungen/${sitzung.id}`); await api(page, 'delete', `/sitzungstypen/${typ.id}`) } }
}

for (const mitZiel of [true, false]) {
  test(`Neue Sitzung erhält nach Typwechsel ${mitZiel ? 'das beim Speichern gewählte Verknüpfungsziel' : 'die beim Speichern leere Verknüpfung'} trotz verspäteter echter Erstellungsantwort (F8)`, async ({ page }) => {
    await login(page, USER)
    const jsPruefen = fehlerPruefung(page)
    const marker = `Sitzungsziel ${Date.now()}`
    const typen = []
    const sitzungen = []
    const frei = freigabe()
    let erstellt = 0
    let gehalten = false
    const verknuepfungen = []
    try {
      for (const teil of ['A', 'B']) typen.push(await (await api(page, 'post', '/sitzungstypen', { name: `${marker} ${teil}`, verknuepfen: true })).json())
      for (const [i, typ] of typen.entries()) sitzungen.push(await (await api(page, 'post', '/sitzungen', { typId: typ.id, datum: '2099-01-01', titel: `${marker} Ziel ${i + 1}`, traktanden: [] })).json())
      await page.goto(`${APP}/#sitzungen`)
      const oeffnen = async typ => {
        await navigationSchliessen(page)
        await page.getByRole('button', { name: /Neue Sitzung/ }).click()
        await page.locator('.v-popper__popper:visible').getByRole('menuitem', { name: typ.name, exact: true }).click()
        await expect(page.locator('.pw-neue-sitzung-form')).toBeVisible()
      }
      const maske = page.locator('.pw-neue-sitzung-form')
      const verknuepfung = maske.locator('.pw-field').filter({ has: page.locator('.pw-field-label', { hasText: 'Verknüpfen mit' }) }).locator('input')
      const waehlen = async s => {
        await verknuepfung.click()
        await page.getByRole('option', { name: new RegExp(s.titel) }).click()
        await expect(maske).toContainText(s.titel)
      }
      await oeffnen(typen[0])
      const titel = `${marker} gespeicherte Sitzung`
      await maske.locator('.pw-sitzung-titel-input').fill(titel)
      if (mitZiel) await waehlen(sitzungen[0])
      await page.route('**/apps/parlwin/sitzungen', async route => {
        if (route.request().method() !== 'POST') return route.continue()
        const antwort = await route.fetch()
        expect(antwort.ok()).toBe(true)
        const daten = await antwort.json()
        expect(daten.titel).toBe(titel)
        erstellt = daten.id
        gehalten = true
        await frei.warten
        await route.fulfill({ response: antwort })
      })
      page.on('request', r => {
        if (r.method() === 'POST' && /\/sitzungen\/\d+\/verknuepfen$/.test(new URL(r.url()).pathname)) verknuepfungen.push(r.postDataJSON())
      })
      await maske.getByRole('button', { name: 'Erstellen', exact: true }).click()
      await expect.poll(() => gehalten).toBe(true)
      await maske.getByRole('button', { name: 'Dialog schliessen' }).click()
      await oeffnen(typen[1])
      await maske.locator('.pw-sitzung-titel-input').fill(`${marker} offener Entwurf B`)
      await waehlen(sitzungen[1])
      const antwort = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/apps/parlwin/sitzungen'))
      frei.weiter()
      await (await antwort).finished()
      await page.waitForLoadState('networkidle')
      expect(verknuepfungen, 'die alte Erstellungsantwort übernimmt das Verknüpfungsziel aus dem anderen Entwurf').toEqual(mitZiel ? [{ zielId: sitzungen[0].id }] : [])
      const stand = (await (await api(page, 'get', '/sitzungen?limit=1000')).json()).find(s => s.id === erstellt)
      expect(stand).toBeTruthy()
      expect(stand.verknuepfungId).toBe(mitZiel ? sitzungen[0].id : null)
      await expect(maske.locator('.pw-sitzung-titel-input')).toHaveValue(`${marker} offener Entwurf B`)
      await expect(maske).toContainText(sitzungen[1].titel)
      await maske.getByRole('button', { name: 'Abbrechen', exact: true }).click()
      const karte = page.locator(`#pw-sitzung-${erstellt}`)
      await expect(karte).toContainText(titel)
      if (await karte.locator('.pw-sitzung-details').isVisible()) await karte.locator('.pw-sitzung-kopf').click()
      await karte.locator('.pw-sitzung-kopf').click()
      await expect(karte.locator('.pw-sitzung-details')).toBeVisible()
      if (mitZiel) await expect(karte.locator('.pw-verknuepfte-sitzungen')).toContainText(sitzungen[0].titel)
      else await expect(karte.locator('.pw-verknuepfte-sitzungen')).toHaveCount(0)
    } finally {
      frei.weiter()
      await page.unrouteAll({ behavior: 'wait' })
      await page.waitForLoadState('networkidle')
      if (erstellt) await api(page, 'delete', `/sitzungen/${erstellt}`)
      for (const s of sitzungen) await api(page, 'delete', `/sitzungen/${s.id}`)
      for (const typ of typen) await api(page, 'delete', `/sitzungstypen/${typ.id}`)
      await jsPruefen()
    }
  })
}

for (const art of ['Erfolg nach erneutem Öffnen desselben Typs', 'Transportfehler nach Typwechsel während neuer Erstellung']) {
  test(`Neue Sitzung erhält den aktuellen Entwurf bei ${art} (F8, F37)`, async ({ page }) => {
    expect(new URL(BASE).hostname).toBe('nextcloud-nginx')
    await login(page, USER)
    const marker = `Erstellantwort ${Date.now()}`
    const typen = []
    const erstellt = []
    const ersteFrei = freigabe()
    const zweiteFrei = freigabe()
    const fehler = []
    page.on('pageerror', e => fehler.push(e.message))
    let anfragen = 0
    let ersteGehalten = false
    let zweiteGehalten = false
    const transportfehler = art.startsWith('Transportfehler')
    try {
      for (const teil of transportfehler ? ['A', 'B'] : ['A']) {
        typen.push(await (await api(page, 'post', '/sitzungstypen', { name: `${marker} ${teil}` })).json())
      }
      await page.goto(`${APP}/#sitzungen`)
      const oeffnen = async typ => {
        await navigationSchliessen(page)
        await page.getByRole('button', { name: /Neue Sitzung/ }).click()
        await page.locator('.v-popper__popper:visible').getByRole('menuitem', { name: typ.name, exact: true }).click()
        await expect(page.locator('.pw-neue-sitzung-form')).toBeVisible()
      }
      const maske = page.locator('.pw-neue-sitzung-form')
      const titel = maske.locator('.pw-sitzung-titel-input')
      await page.route('**/apps/parlwin/sitzungen', async route => {
        if (route.request().method() !== 'POST') return route.continue()
        const nummer = ++anfragen
        if (transportfehler && nummer === 1) {
          // Die echte Netzwerkanfrage erreicht bei diesem Transportfehler das Backend nicht.
          ersteGehalten = true
          await ersteFrei.warten
          return route.abort('connectionfailed')
        }
        const antwort = await route.fetch()
        expect(antwort.ok()).toBe(true)
        const daten = await antwort.json()
        expect(daten.id).toBeGreaterThan(0)
        erstellt.push({ id: daten.id, titel: daten.titel })
        if (nummer === 1) {
          ersteGehalten = true
          await ersteFrei.warten
        } else {
          zweiteGehalten = true
          await zweiteFrei.warten
        }
        await route.fulfill({ response: antwort })
      })
      await oeffnen(typen[0])
      await titel.fill(`${marker} erste Sitzung`)
      await maske.getByRole('button', { name: 'Erstellen', exact: true }).click()
      await expect.poll(() => ersteGehalten).toBe(true)
      await maske.getByRole('button', { name: 'Dialog schliessen' }).click()
      await oeffnen(typen[transportfehler ? 1 : 0])
      const neuerTitel = `${marker} neuer Entwurf`
      await titel.fill(neuerTitel)
      await expect(maske.getByRole('button', { name: 'Erstellen', exact: true })).toBeEnabled()
      if (transportfehler) {
        await maske.getByRole('button', { name: 'Erstellen', exact: true }).click()
        await expect.poll(() => zweiteGehalten).toBe(true)
        const abgebrochen = page.waitForEvent('requestfailed', { predicate: r => r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/apps/parlwin/sitzungen') })
        ersteFrei.weiter()
        expect((await abgebrochen).failure().errorText).toMatch(/CONNECTION_FAILED|NS_ERROR|FAILED/i)
        await expect(page.locator('.toastify').filter({ hasText: 'Sitzung konnte nicht erstellt werden' })).toBeVisible()
        await expect(titel).toHaveValue(neuerTitel)
        await expect(maske.locator('.pw-neue-sitzung-fehler')).toHaveCount(0)
        await expect(maske.getByRole('button', { name: /Erstellt/ })).toBeDisabled()
        zweiteFrei.weiter()
        await expect(maske).toBeHidden()
      } else {
        const antwort = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/apps/parlwin/sitzungen'))
        ersteFrei.weiter()
        await (await antwort).finished()
        await page.waitForLoadState('networkidle')
        await expect(titel).toHaveValue(neuerTitel)
        await expect(maske.getByRole('button', { name: 'Erstellen', exact: true })).toBeEnabled()
        await maske.getByRole('button', { name: 'Dialog schliessen' }).click()
        await oeffnen(typen[0])
        await expect(titel).toHaveValue(neuerTitel)
        await maske.getByRole('button', { name: 'Abbrechen', exact: true }).click()
      }
      expect(erstellt).toHaveLength(1)
      await page.reload()
      await expect(page.locator(`#pw-sitzung-${erstellt[0].id}`)).toContainText(erstellt[0].titel)
      const gespeichert = await (await api(page, 'get', '/sitzungen?limit=1000')).json()
      expect(gespeichert.find(s => s.id === erstellt[0].id)?.titel).toBe(erstellt[0].titel)
      expect(fehler).toEqual([])
    } finally {
      ersteFrei.weiter()
      zweiteFrei.weiter()
      await page.unrouteAll({ behavior: 'wait' })
      for (const sitzung of erstellt) await api(page, 'delete', `/sitzungen/${sitzung.id}`)
      for (const typ of typen) await api(page, 'delete', `/sitzungstypen/${typ.id}`)
    }
  })
}

for (const ansicht of ['Geschäfte', 'Kommissionen', 'Sitzungen']) for (const geladen of [false, true]) {
  test(`${ansicht} zeigt einen echten HTTP-Ladefehler ${geladen ? 'bei vorhandenem Bestand' : 'beim ersten Laden'} und lädt über Erneut versuchen wieder (F105, F150)`, async ({ page }) => {
    await login(page, USER)
    const jsPruefen = fehlerPruefung(page, '/apps/parlwin/geschaefte')
    const bereit = realtimeBeobachten(page)
    const kommissionen = await (await api(page, 'get', '/kommissionen')).json()
    const kommission = kommissionen.find(k => k.aktiv !== false && !k.geloescht)
    expect(kommission).toBeTruthy()
    const titel = `Ladefehler ${ansicht} ${Date.now()}`
    const g = await (await api(page, 'post', '/geschaefte', { titel, typ: 'Eigenes Geschäft', kommission: kommission.name })).json()
    let sitzung
    let unterbrechen = !geladen
    const route = '**/apps/parlwin/geschaefte?*'
    try {
      if (ansicht === 'Sitzungen') sitzung = await eigeneTestsitzung(page, titel)
      await page.route(route, r => unterbrechen ? nichtAngemeldet(r) : r.continue())
      const hash = ansicht === 'Geschäfte' ? 'geschaefte' : ansicht === 'Kommissionen' ? 'kommissionen' : 'sitzungen'
      await page.goto(`${APP}/#${hash}`)
      await bereit()
      await navigationSchliessen(page)
      let karte
      if (ansicht === 'Sitzungen') {
        karte = page.locator(`#pw-sitzung-${sitzung.sitzung.id}`)
        await karte.locator('.pw-sitzung-kopf').click()
      }
      if (geladen) {
        if (ansicht !== 'Sitzungen') await expect(page.getByText(titel, { exact: true }).locator('visible=true').first()).toBeVisible()
        else await expect(karte.locator('.pw-sitzung-geschaefte')).toBeVisible()
        await page.waitForLoadState('networkidle')
        unterbrechen = true
        await ereignisSenden('sync.completed')
      }
      const meldung = page.locator('[role="alert"]').filter({ hasText: 'Die Geschäfte liessen sich nicht laden.' })
      await expect(meldung).toBeVisible({ timeout: 30_000 })
      if (geladen && ansicht !== 'Sitzungen') await expect(page.getByText(titel, { exact: true }).locator('visible=true').first()).toBeVisible()
      if (karte) await expect(karte.locator('.pw-sitzung-kopf')).toBeVisible()
      unterbrechen = false
      const neu = page.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/apps/parlwin/geschaefte') && r.status() === 200)
      await meldung.getByRole('button', { name: 'Erneut versuchen', exact: true }).click()
      expect((await neu).ok()).toBe(true)
      await expect(meldung).toHaveCount(0)
      if (ansicht !== 'Sitzungen') await expect(page.getByText(titel, { exact: true }).locator('visible=true').first()).toBeVisible()
      else {
        const auswahl = karte.locator('.pw-sitzung-geschaefte input')
        await auswahl.fill(titel)
        await page.getByRole('option', { name: new RegExp(titel) }).click()
        await expect(karte.locator('.pw-verknuepfte-geschaefte')).toContainText(titel)
        expect((await (await api(page, 'get', `/sitzungen/${sitzung.sitzung.id}/geschaefte`)).json()).geschaeftIds).toContain(g.id)
      }
    } finally {
      unterbrechen = false
      await page.unrouteAll({ behavior: 'wait' })
      if (sitzung) await sitzung.aufraeumen()
      await api(page, 'delete', `/geschaefte/${g.id}`)
      await jsPruefen()
    }
  })
}

async function dokumentSuchbeispiel(page) {
  const geschaefte = await (await api(page, 'get', '/geschaefte?limit=1000&show_erledigt=1')).json()
  for (const g of geschaefte) for (const d of (g.amtlicheDokumente || []).filter(d => d.hatInhalt && !d.fehler)) {
    const inhalt = await (await api(page, 'get', `/geschaefte/${g.id}/amtliche-dokumente/${d.id}`)).json()
    const beschriftungen = [g.titel, g.nummer, ...(g.amtlicheDokumente || []).map(k => k.titel)].join(' ').toLowerCase()
    const woerter = [...new Set((inhalt.markdown || '').match(/[A-Za-zÄÖÜäöü]{8,}/g) || [])].filter(w => !beschriftungen.includes(w.toLowerCase()))
    for (const wort of woerter.slice(0, 20)) {
      const ids = await (await api(page, 'get', `/geschaefte/dokumentsuche?begriff=${encodeURIComponent(wort)}`)).json()
      if (ids.includes(g.id)) return { g, wort }
    }
  }
  throw new Error('Die tatsächlichen gelesenen Dokumente liefern keinen reinen PDF-Suchtreffer')
}

for (const art of ['Antwortfolge', 'neuer Begriff', 'leerer Begriff', 'kurzer Begriff', 'älterer HTTP-Fehler']) {
  test(`Dokumentsuche erhält den aktuellen Suchbegriff bei ${art} mit tatsächlichen Antworten (F121, F150)`, async ({ page }) => {
    await login(page, USER)
    const jsPruefen = fehlerPruefung(page, '/apps/parlwin/geschaefte/dokumentsuche')
    const beispiel = await dokumentSuchbeispiel(page)
    await page.goto(`${APP}/#geschaefte`)
    await seitenleisteZeigen(page)
    const erledigt = page.locator('#pw-filter-slot .checkbox-radio-switch').filter({ hasText: 'Erledigte anzeigen' })
    if (!await erledigt.locator('input').isChecked()) await erledigt.locator('.checkbox-radio-switch__text').click()
    await navigationSchliessen(page)
    const gefunden = page.locator('.pw-geschaefte .pw-table-row-clickable, .pw-geschaeft-card').filter({ hasText: beispiel.g.titel }).locator('visible=true')
    const unbekannt = `NichtimDokument${Date.now()}`
    const erster = art === 'Antwortfolge' || art === 'älterer HTTP-Fehler' ? unbekannt : beispiel.wort
    const zweiter = art === 'leerer Begriff' ? '' : art === 'kurzer Begriff' ? 'zz' : art === 'neuer Begriff' ? unbekannt : beispiel.wort
    if (art === 'neuer Begriff') {
      await sucheEingeben(page, beispiel.wort)
      await expect(gefunden).toBeVisible()
    }
    const frei = freigabe()
    let gehalten = false
    let anzahlNachLeeren = 0
    const blockieren = art === 'neuer Begriff' ? unbekannt : erster
    const route = '**/apps/parlwin/geschaefte/dokumentsuche?*'
    await page.route(route, async r => {
      if (new URL(r.request().url()).searchParams.get('begriff') !== blockieren || gehalten) return r.continue()
      if (art === 'älterer HTTP-Fehler') {
        const anonym = await request.newContext()
        try {
          const antwort = await anonym.get(r.request().url(), { headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, maxRedirects: 0 })
          expect(antwort.status()).toBe(401)
          const headers = { ...antwort.headers() }
          delete headers['set-cookie']
          gehalten = true
          await frei.warten
          await r.fulfill({ response: antwort, headers })
        } finally { await anonym.dispose() }
      } else {
        const antwort = await r.fetch()
        expect(antwort.ok()).toBe(true)
        const ids = await antwort.json()
        if (blockieren === beispiel.wort) expect(ids).toContain(beispiel.g.id)
        else expect(ids).toEqual([])
        gehalten = true
        await frei.warten
        await r.fulfill({ response: antwort })
      }
    })
    try {
      await sucheEingeben(page, art === 'neuer Begriff' ? unbekannt : erster)
      await expect.poll(() => gehalten).toBe(true)
      if (art !== 'neuer Begriff') await sucheEingeben(page, zweiter)
      if (art === 'leerer Begriff') {
        await expect(page.locator('#pw-search-slot input')).toHaveValue('')
        anzahlNachLeeren = await page.locator('.pw-geschaefte .pw-table-row-clickable, .pw-geschaeft-card').locator('visible=true').count()
        expect(anzahlNachLeeren).toBeGreaterThan(0)
      } else if (['Antwortfolge', 'älterer HTTP-Fehler'].includes(art)) await expect(gefunden).toBeVisible()
      else await expect(gefunden).toHaveCount(0)
      const letzte = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/geschaefte/dokumentsuche') && new URL(r.url()).searchParams.get('begriff') === blockieren)
      frei.weiter()
      await (await letzte).finished()
      await page.waitForLoadState('networkidle')
      if (art === 'leerer Begriff') {
        await expect(page.locator('#pw-search-slot input')).toHaveValue('')
        await expect(page.locator('.pw-geschaefte .pw-table-row-clickable, .pw-geschaeft-card').locator('visible=true')).toHaveCount(anzahlNachLeeren)
      } else if (['Antwortfolge', 'älterer HTTP-Fehler'].includes(art)) await expect(gefunden).toBeVisible()
      else await expect(gefunden).toHaveCount(0)
    } finally {
      frei.weiter()
      await page.unrouteAll({ behavior: 'wait' })
      await jsPruefen()
    }
  })
}

async function budgetjahrWaehlen(page, jahr) {
  await seitenleisteZeigen(page)
  await page.getByLabel('Budgetjahr', { exact: true }).click()
  await page.getByRole('option', { name: String(jahr), exact: true }).click()
  await navigationSchliessen(page)
}

const frankenLaden = wert => Math.round(Number(wert) || 0).toLocaleString('de-CH').replace('-', '−')

for (const art of ['Budgetjahr', 'Departement', 'Sitzungsphase', 'älterer HTTP-Fehler']) {
  test(`Budget erhält nach ${art} die aktuelle echte Ansicht trotz verspäteter erster Antwort (F53, F75, F76)`, async ({ page }) => {
    await login(page, USER)
    const jsPruefen = fehlerPruefung(page, '/apps/parlwin/budget/2026')
    const bereit = realtimeBeobachten(page)
    let antrag = 0
    const frei = freigabe()
    let gehalten = false
    let alt
    const neu = []
    try {
      if (art === 'Sitzungsphase') {
        const basis = await (await api(page, 'get', '/budget/2026')).json()
        const a = await (await api(page, 'post', '/budget/2026/antraege', { bereich: 'globalbudget', zielRef: String(basis.produktegruppen[0].code), betragDelta: -173, begruendung: `Antwortfolge ${Date.now()}`, phase: 'fraktion' })).json()
        antrag = a.id
        expect(antrag).toBeGreaterThan(0)
      }
      await page.goto(`${APP}/#budget`)
      await bereit()
      await budgetjahrWaehlen(page, 2026)
      await page.waitForLoadState('networkidle')
      await page.route('**/apps/parlwin/budget/*', async r => {
        if (!/\/budget\/\d+$/.test(new URL(r.request().url()).pathname) || r.request().method() !== 'GET') return r.continue()
        if (!gehalten) {
          if (art === 'älterer HTTP-Fehler') {
            const anonym = await request.newContext()
            try {
              const antwort = await anonym.get(r.request().url(), { headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, maxRedirects: 0 })
              expect(antwort.status()).toBe(401)
              const headers = { ...antwort.headers() }
              delete headers['set-cookie']
              gehalten = true
              await frei.warten
              await r.fulfill({ response: antwort, headers })
            } finally { await anonym.dispose() }
          } else {
            const antwort = await r.fetch()
            expect(antwort.ok()).toBe(true)
            alt = await antwort.json()
            gehalten = true
            await frei.warten
            await r.fulfill({ response: antwort })
          }
        } else {
          const antwort = await r.fetch()
          expect(antwort.ok()).toBe(true)
          neu.push(await antwort.json())
          await r.fulfill({ response: antwort })
        }
      })
      await ereignisSenden('budget.updated')
      await expect.poll(() => gehalten).toBe(true)
      if (art === 'Budgetjahr' || art === 'älterer HTTP-Fehler') await budgetjahrWaehlen(page, 2022)
      else {
        await seitenleisteZeigen(page)
        if (art === 'Departement') {
          const label = alt.departemente[0]
          expect(typeof label).toBe('string')
          expect(label.length).toBeGreaterThan(0)
          await page.getByLabel('Departement', { exact: true }).click()
          await page.getByRole('option', { name: label, exact: true }).click()
        } else await page.locator('#pw-filter-slot .checkbox-radio-switch').filter({ hasText: 'Sitzungsmodus' }).locator('.checkbox-radio-switch__text').click()
        await navigationSchliessen(page)
      }
      await expect.poll(() => neu.length).toBeGreaterThan(0)
      const aktuell = neu.at(-1)
      if (alt) expect(aktuell.summen.ausgaben).not.toBe(alt.summen.ausgaben)
      const wert = page.locator('.pw-budget-vergleich tbody tr').nth(1).locator('td[data-label="Ausgaben"]')
      if (!await wert.isVisible()) await page.getByRole('button', { name: /Stadtrat und Fraktion/ }).click()
      await expect(wert).toBeVisible()
      await expect(wert).toHaveText(frankenLaden(aktuell.summen.ausgaben))
      const vorher = await page.locator('.pw-budget').textContent()
      const letzte = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/budget/2026') && r.request().method() === 'GET')
      frei.weiter()
      await (await letzte).finished()
      await page.waitForLoadState('networkidle')
      await expect(wert).toHaveText(frankenLaden(aktuell.summen.ausgaben))
      expect(await page.locator('.pw-budget').textContent()).toBe(vorher)
      await expect(page.locator('.pw-budget > .pw-laden')).toHaveCount(0)
      await expect(page.locator('.toastify').filter({ hasText: 'Das Budget konnte nicht geladen werden' })).toHaveCount(0)
    } finally {
      frei.weiter()
      await page.unrouteAll({ behavior: 'wait' })
      if (antrag) await api(page, 'delete', `/budget/antraege/${antrag}`)
      await jsPruefen()
    }
  })
}

test('Budget verwirft den verzögerten Filter beim tatsächlichen Wechsel in eine andere Ansicht (F77)', async ({ page }) => {
  await login(page, USER)
  const jsPruefen = fehlerPruefung(page)
  await page.goto(`${APP}/#budget`)
  await page.waitForLoadState('networkidle')
  await seitenleisteZeigen(page)
  await page.evaluate(() => {
    const budget = document.querySelector('.pw-budget')
    const setzen = window.setTimeout
    const loeschen = window.clearTimeout
    const stand = { timer: [], entfernt: null, offenBeimEntfernen: false }
    performance.clearResourceTimings()
    window.setTimeout = function (callback, dauer, ...args) {
      if (Number(dauer) !== 350 || typeof callback !== 'function') return setzen.call(window, callback, dauer, ...args)
      const timer = { faellig: performance.now() + Number(dauer), gelaufen: false, abgebrochen: false, budgetBeimAbbruch: false }
      timer.id = setzen.call(window, (...werte) => { timer.gelaufen = true; return callback.apply(window, werte) }, dauer, ...args)
      stand.timer.push(timer)
      return timer.id
    }
    window.clearTimeout = function (id) {
      const timer = stand.timer.find(t => t.id === id)
      if (timer && !timer.gelaufen) {
        timer.abgebrochen = true
        timer.budgetBeimAbbruch = budget.isConnected
      }
      return loeschen.call(window, id)
    }
    const beobachter = new MutationObserver(() => {
      if (budget.isConnected || stand.entfernt !== null) return
      stand.entfernt = performance.now()
      stand.offenBeimEntfernen = stand.timer.some(t => !t.gelaufen && (!t.abgebrochen || t.budgetBeimAbbruch))
    })
    beobachter.observe(document.body, { childList: true, subtree: true })
    stand.warten = () => new Promise(resolve => setzen.call(window, resolve, Math.max(0, ...stand.timer.map(t => t.faellig - performance.now()))))
    stand.aufraeumen = () => { window.setTimeout = setzen; window.clearTimeout = loeschen; beobachter.disconnect() }
    window.__pwBudgetFilterCleanup = stand
  })
  try {
    await page.getByLabel('Anstieg ab %', { exact: true }).fill('5')
    await page.getByRole('link', { name: 'Geschäfte', exact: true }).evaluate(link => link.click())
    await expect(page.locator('.pw-view-title')).toHaveText('Geschäfte')
    await expect(page.locator('.pw-budget')).toHaveCount(0)
    const timer = await page.evaluate(() => ({ anzahl: window.__pwBudgetFilterCleanup.timer.length, offen: window.__pwBudgetFilterCleanup.offenBeimEntfernen, entfernt: window.__pwBudgetFilterCleanup.entfernt }))
    expect(timer.anzahl, 'der tatsächliche Filtertimer mit350ms wurde nicht beobachtet').toBe(1)
    expect(timer.entfernt, 'die Budgetansicht wurde nicht aus dem DOM entfernt').not.toBeNull()
    expect(timer.offen, 'der Filtertimer war bereits vor dem Verlassen abgelaufen').toBe(true)
    await page.evaluate(() => window.__pwBudgetFilterCleanup.warten())
    await page.waitForLoadState('networkidle')
    const nachUnmount = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(e => /\/apps\/parlwin\/budget\/\d+$/.test(new URL(e.name).pathname) && e.startTime >= window.__pwBudgetFilterCleanup.entfernt)
      .map(e => e.name))
    expect(nachUnmount, 'nach dem Entfernen der Budgetansicht begann noch eine Budgetanfrage').toEqual([])
  } finally {
    await page.evaluate(() => { window.__pwBudgetFilterCleanup.aufraeumen(); delete window.__pwBudgetFilterCleanup })
  }
  await jsPruefen()
})

test('Kommission zeigt erledigte eigene Geschäfte nach echter Statusänderung nicht mehr als pendent (F118, F150)', async ({ page }) => {
  await login(page, USER)
  const jsPruefen = fehlerPruefung(page)
  const bereit = realtimeBeobachten(page)
  const kommission = (await (await api(page, 'get', '/kommissionen')).json()).find(k => k.aktiv !== false && !k.geloescht)
  expect(kommission).toBeTruthy()
  const titel = `Pendentes eigenes Geschäft ${Date.now()}`
  const g = await (await api(page, 'post', '/geschaefte', { titel, typ: 'Eigenes Geschäft', kommission: kommission.name })).json()
  try {
    await page.goto(`${APP}/#kommissionen`)
    await bereit()
    await navigationSchliessen(page)
    const zeile = page.locator('.pw-kommission-geschaefte').getByText(titel, { exact: true })
    await expect(zeile).toBeVisible()
    for (const status of ['Erledigt', 'Abgeschlossen', 'Durch Rechtsmittelinstanz aufgehoben']) {
      if (status !== 'Erledigt') {
        await api(page, 'put', `/geschaefte/${g.id}/stammdaten`, { status: 'Pendent' })
        await expect(zeile).toBeVisible()
      }
      await api(page, 'put', `/geschaefte/${g.id}/stammdaten`, { status })
      await expect(zeile).toHaveCount(0)
      expect((await (await api(page, 'get', `/geschaefte/${g.id}`)).json()).status).toBe(status)
    }
  } finally {
    await api(page, 'delete', `/geschaefte/${g.id}`)
    await jsPruefen()
  }
})

async function parlamentsTraktandum(page) {
  const sitzungen = await (await api(page, 'get', '/sitzungen?limit=100')).json()
  for (const s of sitzungen.filter(s => Number(s.typId) === 0 && !s.geloescht)) {
    const traktanden = await (await api(page, 'get', `/sitzungen/${s.id}/traktanden`)).json()
    const t = traktanden.find(t => Number(t.geschaeftId || t.geschaeft?.id) > 0 && t.geschaeft)
    if (t) return { s, t, g: t.geschaeft }
  }
  throw new Error('Die tatsächlichen Parlamentsdaten enthalten kein Traktandum mit Geschäftsbezug')
}

for (const art of ['Antwortfolge', 'verworfenem Cache', 'erneutem Öffnen']) {
  test(`Sitzung erhält aktuelle Traktanden bei ${art} trotz verspäteter tatsächlicher Antwort (F147, F150)`, async ({ page }) => {
    await login(page, USER)
    const jsPruefen = fehlerPruefung(page)
    const { s, t, g } = await parlamentsTraktandum(page)
    const vorher = (await (await api(page, 'get', `/geschaefte/${g.id}`)).json()).prioritaet || ''
    const prioritaet = vorher === 'hoch' ? 'tief' : 'hoch'
    const bereit = realtimeBeobachten(page)
    const frei = freigabe()
    let gehalten = false
    let anfragen = 0
    let geaendert = false
    try {
      await page.goto(`${APP}/#sitzungen`)
      await bereit()
      await seitenleisteZeigen(page)
      const zukuenftig = page.locator('#pw-filter-slot .checkbox-radio-switch').filter({ hasText: 'Nur zukünftige Sitzungen' })
      if (await zukuenftig.locator('input').isChecked()) await zukuenftig.locator('.checkbox-radio-switch__text').click()
      await navigationSchliessen(page)
      const karte = page.locator(`#pw-sitzung-${s.id}`)
      await karte.locator('.pw-sitzung-kopf').click()
      const zeile = karte.locator(`tr[aria-label="Traktandum ${t.nummer} öffnen"], .pw-traktandum-karte:has([aria-label="Traktandum ${t.nummer} öffnen"])`).locator('visible=true')
      await expect(zeile).toBeVisible()
      await page.waitForLoadState('networkidle')
      await page.route(`**/apps/parlwin/sitzungen/${s.id}/traktanden`, async r => {
        anfragen++
        const antwort = await r.fetch()
        expect(antwort.ok()).toBe(true)
        const daten = await antwort.json()
        const aktuelles = daten.find(e => e.id === t.id)
        expect(aktuelles?.geschaeft?.id).toBe(g.id)
        if (!gehalten) {
          expect(aktuelles.geschaeft.prioritaet || '').toBe(vorher)
          gehalten = true
          await frei.warten
        } else expect(aktuelles.geschaeft.prioritaet).toBe(prioritaet)
        await r.fulfill({ response: antwort })
      })
      await ereignisSenden('geschaefte.updated', { id: g.id })
      await expect.poll(() => gehalten).toBe(true)
      if (art !== 'Antwortfolge') await karte.locator('.pw-sitzung-kopf').click()
      const bestandNeu = page.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/apps/parlwin/geschaefte') && (new URL(r.url()).searchParams.get('ids') || '').split(',').includes(String(g.id)))
      await api(page, 'put', `/geschaefte/${g.id}/prioritaet`, { prioritaet })
      geaendert = true
      await (await bestandNeu).finished()
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      if (art === 'erneutem Öffnen') await karte.locator('.pw-sitzung-kopf').click()
      if (art !== 'verworfenem Cache') {
        await expect.poll(() => anfragen).toBeGreaterThanOrEqual(2)
        await expect(zeile).toHaveClass(new RegExp(`pw-prio-${prioritaet}`))
      }
      const alteAntwort = page.waitForResponse(r => new URL(r.url()).pathname.endsWith(`/sitzungen/${s.id}/traktanden`))
      frei.weiter()
      await (await alteAntwort).finished()
      await page.waitForLoadState('networkidle')
      if (art === 'verworfenem Cache') {
        await karte.locator('.pw-sitzung-kopf').click()
        await expect.poll(() => anfragen).toBeGreaterThanOrEqual(2)
      }
      await expect(zeile).toHaveClass(new RegExp(`pw-prio-${prioritaet}`))
      expect((await (await api(page, 'get', `/sitzungen/${s.id}/traktanden`)).json()).find(e => e.id === t.id).geschaeft.prioritaet).toBe(prioritaet)
    } finally {
      frei.weiter()
      await page.unrouteAll({ behavior: 'wait' })
      if (geaendert) await api(page, 'put', `/geschaefte/${g.id}/prioritaet`, { prioritaet: vorher })
      await jsPruefen()
    }
  })
}

for (const art of ['Geschäftswechsel', 'gemeinsamer Antwortfolge', 'vollständiger und teilweiser Antwort', 'verknüpften Listen nach Geschäftswechsel']) {
  test(`Geschäftdetail erhält den aktuellen Inhalt bei ${art} mit echten Backendantworten (F68, F147, F150)`, async ({ page }) => {
    expect(new URL(BASE).hostname).toBe('nextcloud-nginx')
    await login(page, USER)
    const jsPruefen = fehlerPruefung(page)
    const marker = `Detailantwort ${Date.now()}`
    const alle = await (await api(page, 'get', '/geschaefte?limit=1000&show_erledigt=1')).json()
    const offiziell = alle.find(g => !String(g.externId || '').startsWith('eigen:') && !/erledigt|abgeschlossen|aufgehoben/i.test(g.status || ''))
    expect(offiziell, 'die echte Fixture enthält kein pendientes Parlamentsgeschäft').toBeTruthy()
    let eigenes = 0
    let vorstoss = 0
    const notizen = []
    const gehalten = []
    let halten = true
    let abgefangen = false
    try {
      eigenes = (await (await api(page, 'post', '/geschaefte', { titel: marker, typ: 'Eigenes Geschäft' })).json()).id
      await api(page, 'post', `/geschaefte/${eigenes}/verknuepfen`, { zielGeschaeftId: offiziell.id })
      vorstoss = (await (await api(page, 'post', '/vorstoesse', { titel: `${marker} verknüpfter Vorstoss`, herkunft: 'eigene' })).json()).id
      await api(page, 'post', `/vorstoesse/${vorstoss}/verknuepfen`, { geschaeftId: offiziell.id })
      for (const [id, text] of [[offiziell.id, `${marker} Notiz offiziell`], [eigenes, `${marker} Notiz eigenes Geschäft`]]) {
        const n = await (await api(page, 'post', `/geschaefte/${id}/notizen`, { text })).json()
        notizen.push({ geschaeftId: id, id: n.id, text })
      }
      const bereit = realtimeBeobachten(page)
      await page.goto(`${APP}/#geschaefte`)
      await bereit()
      await suchen(page, offiziell.titel)
      await page.getByText(offiziell.titel, { exact: true }).first().click()
      const detail = page.locator('.pw-geschaeft-detail')
      await expect(detail.getByRole('heading', { name: offiziell.titel, exact: true })).toBeVisible()
      const eigenesOeffnen = detail.locator('.pw-verknuepfter-eintrag').getByRole('button', { name: marker, exact: true })
      await expect(eigenesOeffnen).toBeVisible()
      await page.waitForLoadState('networkidle')
      const listen = art.startsWith('verknüpften')
      const route = listen ? '**/apps/parlwin/**' : `**/apps/parlwin/geschaefte/${offiziell.id}`
      await page.route(route, async r => {
        const pfad = new URL(r.request().url()).pathname
        const betrifft = listen
          ? pfad.endsWith(`/vorstoesse/geschaeft/${offiziell.id}`) || pfad.endsWith(`/geschaefte/${offiziell.id}/verknuepfte-eigene`)
          : pfad.endsWith(`/geschaefte/${offiziell.id}`)
        if (!halten || !betrifft || r.request().method() !== 'GET' || (!listen && abgefangen)) return r.continue()
        abgefangen = true
        const antwort = await r.fetch()
        expect(antwort.ok()).toBe(true)
        const frei = freigabe()
        gehalten.push(frei)
        await frei.warten
        await r.fulfill({ response: antwort })
      })
      const alterTyp = listen || art.startsWith('vollständiger') ? 'fraktion.roles.updated' : 'geschaefte.updated'
      await ereignisSenden(alterTyp, { id: offiziell.id })
      await expect.poll(() => gehalten.length).toBe(listen ? 2 : 1)
      if (listen || art === 'Geschäftswechsel') {
        await eigenesOeffnen.click()
        await expect(detail.getByLabel('Titel', { exact: true })).toHaveValue(marker)
        await expect(detail.locator('.pw-notizen-liste')).toContainText(notizen[1].text)
      } else {
        const text = `${marker} jüngste Notiz`
        const n = await (await api(page, 'post', `/geschaefte/${offiziell.id}/notizen`, { text })).json()
        notizen.push({ geschaeftId: offiziell.id, id: n.id, text })
        await expect(detail.locator('.pw-notizen-liste')).toContainText(text, { timeout: 30_000 })
      }
      halten = false
      for (const frei of gehalten) frei.weiter()
      await page.waitForLoadState('networkidle')
      if (listen || art === 'Geschäftswechsel') {
        await expect(detail.getByLabel('Titel', { exact: true })).toHaveValue(marker)
        await expect(detail.locator('.pw-notizen-liste')).toContainText(notizen[1].text)
        await expect(detail.locator('.pw-notizen-liste')).not.toContainText(notizen[0].text)
        if (listen) {
          await expect(detail.getByRole('heading', { name: 'Verknüpfte eigene Geschäfte', exact: true })).toHaveCount(0)
          await expect(detail.getByRole('heading', { name: 'Verknüpfte Vorstösse', exact: true })).toHaveCount(0)
        }
      } else await expect(detail.locator('.pw-notizen-liste')).toContainText(notizen.at(-1).text)
      const daten = await (await api(page, 'get', `/geschaefte/${listen || art === 'Geschäftswechsel' ? eigenes : offiziell.id}`)).json()
      expect(daten.aktionen.some(a => a.text === (listen || art === 'Geschäftswechsel' ? notizen[1].text : notizen.at(-1).text))).toBe(true)
    } finally {
      halten = false
      for (const frei of gehalten) frei.weiter()
      await page.unrouteAll({ behavior: 'wait' })
      for (const n of notizen) await api(page, 'delete', `/geschaefte/${n.geschaeftId}/notizen/${n.id}`)
      if (vorstoss) await api(page, 'delete', `/vorstoesse/${vorstoss}`)
      if (eigenes) await api(page, 'delete', `/geschaefte/${eigenes}`)
      await jsPruefen()
    }
  })
}
