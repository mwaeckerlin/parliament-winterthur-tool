/**
 * Übernimmt Terminvorschläge aus sessionStorage in den Nextcloud-Kalendereditor.
 * Titel, Ort und Beschreibung werden über die Formularfelder gesetzt.
 * Kalender und Teilnehmer werden über die Auswahlfelder gewählt; bei einem
 * Fehler erscheint eine Aufforderung zur manuellen Auswahl.
 */

import { showError, showWarning } from '@nextcloud/dialogs'
import '@nextcloud/dialogs/style.css'

const STORAGE_KEY = 'parlwin_event_prefill'

if (window.location.pathname.includes('/apps/calendar')) {
  const raw = sessionStorage.getItem(STORAGE_KEY)
  if (raw) {
    sessionStorage.removeItem(STORAGE_KEY)
    let prefillData
    try {
      prefillData = JSON.parse(raw)
    } catch {
      console.error('[parlwin] Die Terminvorschläge in sessionStorage sind ungültig')
    }
    if (prefillData) {
      startPrefillObserver(prefillData)
    }
  }
}

// Beobachtung des Kalendereditors

function startPrefillObserver(data) {
  let done = false
  const observer = new MutationObserver(() => {
    if (done) return
    if (tryPrefill(data)) {
      done = true
      observer.disconnect()
    }
  })
  observer.observe(document.body, { childList: true, subtree: true })
  setTimeout(() => {
    if (!done) {
      observer.disconnect()
      console.warn('[parlwin] Kalender-Editor nach 15s nicht gefunden')
    }
  }, 15000)
}

// Formularfelder des Terminvorschlags

function tryPrefill(data) {
  const titleEl = findTitleInput()
  if (!titleEl) return false

  console.debug('[parlwin] Editor bereit, befülle Felder …')

  const errors = []

  if (data.titel && !setInputValue(titleEl, data.titel)) errors.push('Titel')

  const locationEl = findLocationInput()
  if (locationEl && data.ort && !setInputValue(locationEl, data.ort)) errors.push('Ort')
  if (!locationEl && data.ort) errors.push('Ort')

  const descEl = findDescriptionElement()
  if (descEl && data.beschreibung && !setEditorValue(descEl, data.beschreibung)) errors.push('Beschreibung')
  if (!descEl && data.beschreibung) errors.push('Beschreibung')

  if (errors.length > 0) {
    showError(
      'Folgende Felder konnten nicht automatisch gesetzt werden: ' +
      errors.join(', ') + '. Bitte manuell eintragen.',
      { timeout: -1 }
    )
  }

  if (data.kalenderUri) {
    setTimeout(() => trySetCalendar(data), 300)
  }

  if (Array.isArray(data.teilnehmer) && data.teilnehmer.length > 0) {
    setTimeout(() => tryAddAttendees(data.teilnehmer), 400)
  }

  return true
}

// Werte über die DOM-Elemente setzen

function setInputValue(el, value) {
  try {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
    if (!setter) return false
    setter.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  } catch (e) {
    console.warn('[parlwin] setInputValue fehlgeschlagen:', e)
    return false
  }
}

function setEditorValue(el, value) {
  try {
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      return setInputValue(el, value)
    }
    // Editierbarer Textbereich von ProseMirror oder TipTap.
    el.focus()
    document.execCommand('selectAll', false, null)
    document.execCommand('insertText', false, value)
    return true
  } catch (e) {
    console.warn('[parlwin] setEditorValue fehlgeschlagen:', e)
    return false
  }
}

function findTitleInput() {
  for (const sel of [
    'input[placeholder="Titel"]',
    'input[placeholder="Title"]',
    'input[aria-label="Titel"]',
    'input[aria-label="Title"]',
    'input[placeholder*="Ereignis"]',
    'input[placeholder*="Event"]',
  ]) {
    const el = document.body.querySelector(sel)
    if (el) return el
  }
  return null
}

function findLocationInput() {
  // Der Kalender verwendet für den Ort unter anderem ein textarea in property-location.
  for (const sel of [
    '.property-location textarea',
    '.property-location input',
    'textarea[placeholder*="Ort"]',
    'textarea[placeholder*="Location"]',
    'input[placeholder="Ort hinzufügen"]',
    'input[placeholder*="Ort"]',
    'input[aria-label*="Ort"]',
    'input[aria-label*="location" i]',
  ]) {
    const el = document.body.querySelector(sel)
    if (el) return el
  }
  return null
}

function findDescriptionElement() {
  // Zuerst die bekannten Beschreibungsfelder des Kalendereditors suchen.
  for (const sel of [
    '.property-description textarea',
    'textarea.textarea--description',
    'div.ProseMirror[contenteditable="true"]',
    '.ProseMirror[contenteditable="true"]',
    '[contenteditable="true"][aria-label="Beschreibung"]',
    '[contenteditable="true"][aria-label="Description"]',
    '.property-description [contenteditable="true"]',
    'textarea[aria-label*="Beschreibung"]',
    'textarea[aria-label*="Description" i]',
    'textarea[placeholder*="Beschreibung"]',
  ]) {
    const el = document.body.querySelector(sel)
    if (el) return el
  }

  // Ersatzweise ein textarea im selben Editor verwenden, das nicht zum Ort gehört.
  const titleEl = findTitleInput()
  if (titleEl) {
    const container = findEditorContainer(titleEl)
    if (container) {
      const textareas = [...container.querySelectorAll('textarea')]
      const locationTa = container.querySelector('.property-location textarea')
      for (const ta of textareas) {
        if (ta !== locationTa) return ta
      }
    }
  }
  return null
}

/** Sucht den umgebenden Editor, zunächst nach Merkmalen, dann über die Vorfahren. */
function findEditorContainer(el) {
  let node = el.closest('.new-event-popover, [class*="popover"], [class*="editor"], [role="dialog"]')
  if (node) return node
  node = el.parentElement
  for (let i = 0; i < 8; i++) {
    if (!node?.parentElement) break
    node = node.parentElement
    if (node.querySelectorAll('input').length >= 3) break
  }
  return node
}

// Kalender über das Auswahlfeld wählen

async function trySetCalendar(data) {
  try {
    const btn = findCalendarPickerButton()
    if (!btn) throw new Error('Das Kalenderauswahlfeld wurde nicht gefunden')

    btn.click()

    // Auf einen Eintrag in einem der unterstützten Auswahlfelder warten.
    const dropdownSelectors = [
      '.vs__dropdown-option',
      '.multiselect__option',
      'li.option',
      '[role="option"]',
      '[role="listbox"] li',
    ]
    let foundOptionEl = null
    for (const sel of dropdownSelectors) {
      try {
        foundOptionEl = await waitForElement(sel, 600)
        if (foundOptionEl) break
      } catch { /* Nächsten Selektor versuchen. */ }
    }
    if (!foundOptionEl) throw new Error('Kalender-Dropdown nicht geöffnet (keine Optionen gefunden)')

    const zielName = await findCalendarDisplayName(data.kalenderUri)
    if (!zielName) throw new Error(`Kalender '${data.kalenderUri}' nicht in Pinia gefunden`)

    const allOptionSel = '.vs__dropdown-option, .multiselect__option, li.option, [role="option"]'
    const options = document.body.querySelectorAll(allOptionSel)

    // Zuerst den vollständigen Kalendernamen vergleichen.
    for (const opt of options) {
      if (opt.textContent?.trim() === zielName) {
        opt.click()
        console.debug('[parlwin] Kalender anhand des vollständigen Namens gewählt:', zielName)
        return
      }
    }
    // Anschliessend Einträge suchen, die den Kalendernamen enthalten.
    for (const opt of options) {
      if (opt.textContent?.trim().includes(zielName)) {
        opt.click()
        console.debug('[parlwin] Kalender anhand eines enthaltenen Namens gewählt:', zielName)
        return
      }
    }

    throw new Error(
      `Option '${zielName}' nicht gefunden (${options.length} Optionen: ${
        [...options].map(o => o.textContent?.trim()).join(' | ')
      })`
    )

  } catch (err) {
    console.warn('[parlwin] Kalender-Klick fehlgeschlagen:', err.message)
    const zielName = await findCalendarDisplayName(data.kalenderUri).catch(() => null)
    showWarning(
      `Kalender bitte manuell wählen: «${zielName || data.kalenderUri}»`,
      { timeout: -1 }
    )
  }
}

function findCalendarPickerButton() {
  // Bekannte Auslöser der Kalenderauswahl, darunter NcSelect, zuerst prüfen.
  for (const sel of [
    '.edit-calendar-picker .vs__dropdown-toggle',
    '.calendar-picker .vs__dropdown-toggle',
    '[class*="calendar-picker"] .vs__dropdown-toggle',
    '[class*="CalendarPicker"] .vs__dropdown-toggle',
    '.property-calendar .vs__dropdown-toggle',
    '.new-event-popover .vs__dropdown-toggle',
    '[class*="calendar-picker"]',
    '[class*="calendarPicker"]',
    '[class*="calendar-indicator"]',
  ]) {
    const el = document.body.querySelector(sel)
    if (el) return el
  }

  // Ersatzweise ein Auswahlfeld im selben Editor suchen.
  const titleEl = findTitleInput()
  if (titleEl) {
    const container = findEditorContainer(titleEl)
    if (container) {
      const vsToggle = container.querySelector('.vs__dropdown-toggle')
      if (vsToggle) return vsToggle
    }
  }

  // Zuletzt einen nahen Knopf oberhalb des Titelfeldes suchen.
  const allBtns = document.body.querySelectorAll('button, [role="button"]')
  for (const btn of allBtns) {
    const txt = btn.textContent?.trim() || ''
    if (txt.length === 0 || txt.length > 60) continue
    if (['Speichern', 'Abbrechen', 'Schliessen', 'Schließen', 'Weitere Einzelheiten', 'More details'].includes(txt)) continue
    const titleEl2 = findTitleInput()
    if (titleEl2) {
      const rect1 = btn.getBoundingClientRect()
      const rect2 = titleEl2.getBoundingClientRect()
      if (Math.abs(rect1.left - rect2.left) < 300 && rect1.top < rect2.top) {
        return btn
      }
    }
  }
  return null
}

/** Sucht den Anzeigenamen eines Kalenders anhand seiner URI im Pinia-Store. */
async function findCalendarDisplayName(kalenderUri) {
  try {
    const pinia = document.querySelector('#content')?.__vue_app__?.config?.globalProperties?.$pinia
    if (!pinia?._s?.has('calendars')) return null
    const cals = pinia._s.get('calendars').calendars || []
    const kal = cals.find(c =>
      c.url?.includes(kalenderUri) ||
      c.uri?.includes(kalenderUri) ||
      c.id?.includes(kalenderUri)
    )
    return kal?.displayName || null
  } catch {
    return null
  }
}

function waitForElement(selector, timeout) {
  return new Promise((resolve, reject) => {
    const existing = document.body.querySelector(selector)
    if (existing) { resolve(existing); return }
    const obs = new MutationObserver(() => {
      const el = document.body.querySelector(selector)
      if (el) { obs.disconnect(); resolve(el) }
    })
    obs.observe(document.body, { childList: true, subtree: true })
    setTimeout(() => { obs.disconnect(); reject(new Error('Timeout: ' + selector)) }, timeout)
  })
}

// Teilnehmer über das Suchfeld hinzufügen

/**
 * Fügt Teilnehmer über die Kalendersuche hinzu. Nicht übernommene Suchbegriffe
 * werden als Liste zur manuellen Eingabe angezeigt.
 */
async function tryAddAttendees(teilnehmer) {
  const failed = []
  for (const t of teilnehmer) {
    const searchTerm = t.gruppe ? (t.displayName || t.groupId) : (t.email || t.displayName || '')
    if (!searchTerm) continue
    const ok = await tryAddOneAttendee(searchTerm)
    if (!ok) failed.push(searchTerm)
  }
  if (failed.length > 0) {
    showWarning(
      'Teilnehmer bitte manuell hinzufügen:\n\n' + failed.join('\n'),
      { timeout: -1 }
    )
  }
}

async function tryAddOneAttendee(searchTerm) {
  try {
    const input = findAttendeeInput()
    if (!input) return false

    // Der Suchbegriff löst die verzögerte Teilnehmersuche des Kalendereditors aus.
    setInputValue(input, searchTerm)

    // Auf die verzögerte Suche und die angezeigten Treffer warten.
    let optEl = null
    for (const sel of ['.vs__dropdown-option', '.multiselect__option', '[role="option"]']) {
      try { optEl = await waitForElement(sel, 2000); if (optEl) break } catch { /* Nächsten Selektor versuchen. */ }
    }
    if (!optEl) {
      setInputValue(input, '')
      return false
    }

    // Einen passenden Eintrag wählen, ersatzweise den ersten Treffer.
    const opts = [...document.body.querySelectorAll('.vs__dropdown-option, .multiselect__option, [role="option"]')]
    const match = opts.find(o => {
      const txt = (o.textContent || '').trim()
      return txt && (txt.includes(searchTerm) || searchTerm.includes(txt.slice(0, 8)))
    }) || opts[0]

    if (match) {
      match.click()
      console.debug('[parlwin] Teilnehmer hinzugefügt:', searchTerm)
      await sleep(500)
      return true
    }
    setInputValue(input, '')
    return false
  } catch (e) {
    console.warn('[parlwin] tryAddOneAttendee fehlgeschlagen:', e)
    return false
  }
}

function findAttendeeInput() {
  // Bekannte Eingabefelder der Teilnehmersuche im Kalendereditor prüfen.
  for (const sel of [
    '.invitees-search__vselect input#uid',
    '.invitees-search__vselect input.vs__search',
    '.invitees-search__vselect input',
    '.invitees-search input.vs__search',
    '[class*="invitees-search"] input',
    '[class*="attendees"] input.vs__search',
  ]) {
    const el = document.body.querySelector(sel)
    if (el) return el
  }
  return null
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}
