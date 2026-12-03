import { generateUrl } from '@nextcloud/router'
import axios from '@nextcloud/axios'
import { beobachteZeitstempel } from './zeitstempel'

beobachteZeitstempel()

let kurzelSaveTimer = null
const KURZEL_SAVE_DELAY = 5000

function showStatusMessage(elementId, message, isError = false) {
  const el = document.getElementById(elementId)
  if (!el) return
  el.textContent = message
  el.className = `pw-sync-status ${isError ? 'pw-error' : 'pw-success'}`
  if (!isError) {
    setTimeout(() => {
      if (el.textContent === message) {
        el.textContent = ''
        el.className = 'pw-sync-status'
      }
    }, 2500)
  }
}

// Erstellt eine Eingabezeile (Suchtext + Kürzel + Löschen) mit Auto-Save.
function kuerzelZeileErstellen(suche = '', kuerzel = '') {
  const liste = document.getElementById('pw-kuerzel-liste')
  if (!liste) return null

  const row = document.createElement('div')
  row.className = 'pw-kuerzel-row'
  row.innerHTML = `
    <input type="text" class="pw-kuerzel-suchtext" value="${escapeHtml(suche)}" placeholder="Suchtext" list="pw-status-kuerzel-liste" />
    <input type="text" class="pw-kuerzel-wert" value="${escapeHtml(kuerzel)}" placeholder="Kürzel" />
    <button type="button" class="button pw-kuerzel-delete" title="Löschen">×</button>
  `
  liste.appendChild(row)

  row.querySelector('.pw-kuerzel-delete').addEventListener('click', (e) => {
    e.preventDefault()
    row.remove()
    kurzelAutoSpeichern()
  })
  row.querySelectorAll('input').forEach((input) => {
    input.addEventListener('change', kurzelAutoSpeichern)
    input.addEventListener('blur', kurzelAutoSpeichern)
    input.addEventListener('input', kurzelAutoSpeichern)
  })
  return row
}

// Lädt die gespeicherten Kürzel vom Server (Liste von {suche, kuerzel}) und rendert sie.
function kuerzeleRendern() {
  const liste = document.getElementById('pw-kuerzel-liste')
  if (!liste) return

  axios
    .get(generateUrl('/apps/parlwin/settings/status-kuerzel'))
    .then((response) => {
      const eintraege = Array.isArray(response.data) ? response.data : []
      liste.innerHTML = ''
      eintraege.forEach((e) => kuerzelZeileErstellen(e.suche || '', e.kuerzel || ''))
    })
    .catch((err) => {
      console.error('Fehler beim Laden der Status-Kürzel:', err)
    })
}

function kurzelAutoSpeichern() {
  clearTimeout(kurzelSaveTimer)
  showStatusMessage('pw-kuerzel-status', 'Speichern...', false)

  kurzelSaveTimer = setTimeout(() => {
    const liste = document.getElementById('pw-kuerzel-liste')
    if (!liste) return

    const eintraege = []
    document.querySelectorAll('#pw-kuerzel-liste .pw-kuerzel-row').forEach((row) => {
      const suche = row.querySelector('.pw-kuerzel-suchtext').value.trim()
      const kuerzel = row.querySelector('.pw-kuerzel-wert').value.trim()
      if (suche && kuerzel) {
        eintraege.push({ suche, kuerzel })
      }
    })

    axios
      .post(generateUrl('/apps/parlwin/settings/status-kuerzel'), { status_kuerzel: eintraege })
      .then(() => {
        showStatusMessage('pw-kuerzel-status', 'Gespeichert', false)
      })
      .catch((err) => {
        console.error('Fehler beim Speichern der Kürzel:', err)
        showStatusMessage('pw-kuerzel-status', 'Fehler beim Speichern', true)
      })
  }, KURZEL_SAVE_DELAY)
}

function kuerzleHinzufuegen() {
  const row = kuerzelZeileErstellen('', '')
  if (row) row.querySelector('.pw-kuerzel-suchtext').focus()
}

// Füllt die Vorschlagsliste für das Suchtext-Feld: bestehende Status-Werte
// sowie die aktuellen (aktiven) Fraktions- und Parteinamen — die Kürzel gelten
// überall, wo diese Namen angezeigt werden.
export function ladeVorschlagswerte() {
  const datalist = document.getElementById('pw-status-kuerzel-liste')
  if (!datalist) return Promise.resolve()
  datalist.innerHTML = ''
  const seen = new Set()
  const hinzufuegen = (wert) => {
    if (!wert || seen.has(wert)) return
    seen.add(wert)
    const option = document.createElement('option')
    option.value = wert
    datalist.appendChild(option)
  }
  return Promise.all([
    // Die Status-Werte selbst, ohne die Geschäfte dazu (F149).
    axios
      .get(generateUrl('/apps/parlwin/geschaefte/statuswerte'))
      .then((r) => Array.isArray(r.data) && r.data.forEach((status) => hinzufuegen(String(status))))
      .catch((err) => console.error('Fehler beim Laden der Status-Werte:', err)),
    axios
      .get(generateUrl('/apps/parlwin/fraktionen'))
      .then((r) => Array.isArray(r.data) && r.data.forEach((f) => { if (f.aktiv !== false) hinzufuegen(f.name) }))
      .catch((err) => console.error('Fehler beim Laden der Fraktionen:', err)),
    axios
      .get(generateUrl('/apps/parlwin/mitglieder?aktiv=1'))
      .then((r) => Array.isArray(r.data) && r.data.forEach((m) => hinzufuegen(m.partei)))
      .catch((err) => console.error('Fehler beim Laden der Parteien:', err)),
  ])
}

function escapeHtml(text) {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML
}

// --- Typen für eigene Geschäfte ---------------------------------------------
// Diese Liste füllt die Typ-Auswahl beim Anlegen eines eigenen Geschäfts.

let typenSaveTimer = null

// Erstellt eine Typen-Zeile (Bezeichnung + Löschen).
function typenZeileErstellen(typ = '') {
  const liste = document.getElementById('pw-typen-liste')
  if (!liste) return null

  const row = document.createElement('div')
  row.className = 'pw-typen-row'
  row.innerHTML = `
    <input type="text" class="pw-input pw-typen-name" value="${escapeHtml(typ)}" placeholder="z.B. Kommissionsgeschäft" />
    <button type="button" class="button pw-typen-delete" title="Löschen">×</button>
  `
  liste.appendChild(row)

  row.querySelector('.pw-typen-delete').addEventListener('click', (e) => {
    e.preventDefault()
    row.remove()
    typenAutoSpeichern()
  })
  row.querySelector('.pw-typen-name').addEventListener('change', typenAutoSpeichern)
  return row
}

// Liest die Typen aus den Eingabezeilen; leere Zeilen zählen nicht.
export function sammleEigeneTypen() {
  const typen = []
  document.querySelectorAll('#pw-typen-liste .pw-typen-row').forEach((row) => {
    const typ = String(row.querySelector('.pw-typen-name').value || '').trim()
    if (typ) typen.push(typ)
  })
  return typen
}

function typenAutoSpeichern() {
  clearTimeout(typenSaveTimer)
  showStatusMessage('pw-typen-status', 'Speichern...', false)
  typenSaveTimer = setTimeout(() => {
    axios
      .post(generateUrl('/apps/parlwin/settings/eigene-typen'), { eigene_typen: sammleEigeneTypen() })
      .then(() => showStatusMessage('pw-typen-status', 'Gespeichert', false))
      .catch((err) => {
        console.error('Fehler beim Speichern der Typen:', err)
        showStatusMessage('pw-typen-status', 'Fehler beim Speichern', true)
      })
  }, 600)
}

// Lädt die gepflegten Typen und rendert die Eingabezeilen.
export function ladeEigeneTypen() {
  const liste = document.getElementById('pw-typen-liste')
  if (!liste) return Promise.resolve()
  return axios
    .get(generateUrl('/apps/parlwin/settings/eigene-typen'))
    .then((response) => {
      const typen = Array.isArray(response.data) ? response.data : []
      liste.innerHTML = ''
      typen.forEach((typ) => typenZeileErstellen(String(typ || '')))
    })
    .catch((err) => {
      console.error('Fehler beim Laden der Typen:', err)
    })
}

// --- Zeitplan der automatischen Synchronisation (Wochentage + Uhrzeit) -------

const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
let zeitplanSaveTimer = null

// Erstellt eine Zeitplan-Zeile (7 Wochentag-Checkboxen + Uhrzeit + Löschen).
function zeitplanZeileErstellen(tage = [], zeit = '') {
  const liste = document.getElementById('pw-zeitplan-liste')
  if (!liste) return null

  const row = document.createElement('div')
  row.className = 'pw-zeitplan-row'
  row.innerHTML = `
    ${WOCHENTAGE.map((name, i) => `
      <label class="pw-zeitplan-tag"><input type="checkbox" data-tag="${i + 1}" ${tage.includes(i + 1) ? 'checked' : ''} /> ${name}</label>
    `).join('')}
    <input type="time" class="pw-zeitplan-zeit" value="${escapeHtml(zeit)}" />
    <button type="button" class="button pw-zeitplan-delete" title="Löschen">×</button>
  `
  liste.appendChild(row)

  row.querySelector('.pw-zeitplan-delete').addEventListener('click', (e) => {
    e.preventDefault()
    row.remove()
    zeitplanAutoSpeichern()
  })
  row.querySelectorAll('input').forEach((input) => {
    input.addEventListener('change', zeitplanAutoSpeichern)
  })
  return row
}

// Liest den Zeitplan aus den Eingabezeilen; unvollständige Einträge
// (keine Tage oder keine Uhrzeit) werden ausgelassen.
export function sammleZeitplan() {
  const eintraege = []
  document.querySelectorAll('#pw-zeitplan-liste .pw-zeitplan-row').forEach((row) => {
    const tage = [...row.querySelectorAll('input[type="checkbox"]')]
      .filter((box) => box.checked)
      .map((box) => Number(box.dataset.tag))
    const zeit = row.querySelector('.pw-zeitplan-zeit').value
    if (tage.length && zeit) {
      eintraege.push({ tage, zeit })
    }
  })
  return eintraege
}

function zeitplanAutoSpeichern() {
  clearTimeout(zeitplanSaveTimer)
  showStatusMessage('pw-zeitplan-status', 'Speichern...', false)
  zeitplanSaveTimer = setTimeout(() => {
    axios
      .post(generateUrl('/apps/parlwin/settings/sync-zeitplan'), { sync_zeitplan: sammleZeitplan() })
      .then(() => {
        showStatusMessage('pw-zeitplan-status', 'Gespeichert', false)
      })
      .catch((err) => {
        console.error('Fehler beim Speichern des Zeitplans:', err)
        showStatusMessage('pw-zeitplan-status', 'Fehler beim Speichern', true)
      })
  }, KURZEL_SAVE_DELAY)
}

// Lädt den gespeicherten Zeitplan und rendert die Eingabezeilen.
export function ladeZeitplan() {
  const liste = document.getElementById('pw-zeitplan-liste')
  if (!liste) return Promise.resolve()
  return axios
    .get(generateUrl('/apps/parlwin/settings/sync-zeitplan'))
    .then((response) => {
      const eintraege = Array.isArray(response.data) ? response.data : []
      liste.innerHTML = ''
      eintraege.forEach((e) => zeitplanZeileErstellen(Array.isArray(e.tage) ? e.tage : [], e.zeit || ''))
    })
    .catch((err) => {
      console.error('Fehler beim Laden des Zeitplans:', err)
    })
}

// ── Budget: Departement → zuständige Kommission (F76) ──────────────────────
let budgetKommissionSaveTimer = null

function budgetKommissionZeileErstellen(departement = '', kommission = '') {
  const liste = document.getElementById('pw-budget-kommission-liste')
  if (!liste) return null
  const row = document.createElement('div')
  row.className = 'pw-kuerzel-row pw-budget-kommission-row'
  row.innerHTML = `
    <input type="text" class="pw-bk-departement" value="${escapeHtml(departement)}" placeholder="Departement" list="pw-budget-departemente" />
    <input type="text" class="pw-bk-kommission" value="${escapeHtml(kommission)}" placeholder="Zuständige Kommission" list="pw-budget-kommissionen" />
    <button type="button" class="button pw-bk-delete" title="Löschen">×</button>
  `
  liste.appendChild(row)
  row.querySelector('.pw-bk-delete').addEventListener('click', (e) => {
    e.preventDefault()
    row.remove()
    budgetKommissionAutoSpeichern()
  })
  row.querySelectorAll('input').forEach((input) => {
    input.addEventListener('change', budgetKommissionAutoSpeichern)
    input.addEventListener('blur', budgetKommissionAutoSpeichern)
    input.addEventListener('input', budgetKommissionAutoSpeichern)
  })
  return row
}

// Sammelt die Zuordnungszeilen zu einer Liste {departement, kommission}.
export function sammleBudgetKommission() {
  const eintraege = []
  document.querySelectorAll('#pw-budget-kommission-liste .pw-budget-kommission-row').forEach((row) => {
    const departement = row.querySelector('.pw-bk-departement').value.trim()
    const kommission = row.querySelector('.pw-bk-kommission').value.trim()
    if (departement && kommission) { eintraege.push({ departement, kommission }) }
  })
  return eintraege
}

function budgetKommissionAutoSpeichern() {
  clearTimeout(budgetKommissionSaveTimer)
  showStatusMessage('pw-budget-kommission-status', 'Speichern...', false)
  budgetKommissionSaveTimer = setTimeout(() => {
    axios
      .post(generateUrl('/apps/parlwin/settings/budget-kommission-zuordnung'), { budget_kommission_zuordnung: sammleBudgetKommission() })
      .then(() => showStatusMessage('pw-budget-kommission-status', 'Gespeichert', false))
      .catch((err) => {
        console.error('Fehler beim Speichern der Kommissionszuordnung:', err)
        showStatusMessage('pw-budget-kommission-status', 'Fehler beim Speichern', true)
      })
  }, KURZEL_SAVE_DELAY)
}

export function ladeBudgetKommission() {
  const liste = document.getElementById('pw-budget-kommission-liste')
  if (!liste) return Promise.resolve()
  return axios
    .get(generateUrl('/apps/parlwin/settings/budget-kommission-zuordnung'))
    .then((response) => {
      const eintraege = Array.isArray(response.data) ? response.data : []
      liste.innerHTML = ''
      eintraege.forEach((e) => budgetKommissionZeileErstellen(e.departement || '', e.kommission || ''))
    })
    .catch((err) => console.error('Fehler beim Laden der Kommissionszuordnung:', err))
}

// Vorschläge: Departemente aus dem neuesten Budgetjahr, Kommissionen aus der Liste.
export function ladeBudgetKommissionVorschlaege() {
  const deptListe = document.getElementById('pw-budget-departemente')
  const kommListe = document.getElementById('pw-budget-kommissionen')
  if (!deptListe && !kommListe) return Promise.resolve()
  const fuellen = (datalist, werte) => {
    if (!datalist) return
    datalist.innerHTML = ''
    const seen = new Set()
    werte.forEach((w) => {
      if (!w || seen.has(w)) return
      seen.add(w)
      const opt = document.createElement('option')
      opt.value = w
      datalist.appendChild(opt)
    })
  }
  return Promise.all([
    axios.get(generateUrl('/apps/parlwin/budget/jahre'))
      .then((r) => {
        const jahre = Array.isArray(r.data) ? r.data : []
        if (!jahre.length) return
        return axios.get(generateUrl('/apps/parlwin/budget/' + jahre[0].jahr))
          .then((a) => fuellen(deptListe, Array.isArray(a.data.departemente) ? a.data.departemente : []))
      })
      .catch((err) => console.error('Fehler beim Laden der Budget-Departemente:', err)),
    axios.get(generateUrl('/apps/parlwin/kommissionen'))
      .then((r) => fuellen(kommListe, (Array.isArray(r.data) ? r.data : []).filter((k) => k.aktiv !== false).map((k) => k.name)))
      .catch((err) => console.error('Fehler beim Laden der Kommissionen:', err)),
  ])
}

document.addEventListener('DOMContentLoaded', () => {
  // Kürzel: Initial-Laden und Auto-Save
  kuerzeleRendern()
  ladeVorschlagswerte()

  // Budget: Departement → Kommission
  ladeBudgetKommission()
  ladeBudgetKommissionVorschlaege()
  const bkBtn = document.getElementById('pw-budget-kommission-hinzufuegen')
  if (bkBtn) {
    bkBtn.addEventListener('click', (e) => {
      e.preventDefault()
      const row = budgetKommissionZeileErstellen('', '')
      if (row) row.querySelector('.pw-bk-departement').focus()
    })
  }

  const hinzufuegenBtn = document.getElementById('pw-kuerzel-hinzufuegen')
  if (hinzufuegenBtn) {
    hinzufuegenBtn.addEventListener('click', (e) => {
      e.preventDefault()
      kuerzleHinzufuegen()
    })
  }

  // Typen für eigene Geschäfte: Initial-Laden und Auto-Save
  ladeEigeneTypen()
  const typenBtn = document.getElementById('pw-typen-hinzufuegen')
  if (typenBtn) {
    typenBtn.addEventListener('click', (e) => {
      e.preventDefault()
      const row = typenZeileErstellen('')
      if (row) row.querySelector('.pw-typen-name').focus()
    })
  }

  // Sync-Zeitplan: Initial-Laden und Auto-Save
  ladeZeitplan()
  const zeitplanBtn = document.getElementById('pw-zeitplan-hinzufuegen')
  if (zeitplanBtn) {
    zeitplanBtn.addEventListener('click', (e) => {
      e.preventDefault()
      const row = zeitplanZeileErstellen([], '')
      if (row) row.querySelector('.pw-zeitplan-zeit').focus()
    })
  }
})
