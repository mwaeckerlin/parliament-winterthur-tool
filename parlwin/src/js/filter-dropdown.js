/**
 * Positioniert die Liste eines Filterfeldes im sichtbaren Fensterbereich.
 * visualViewport berücksichtigt den Bereich, den eine Bildschirmtastatur
 * freilässt; ohne diese API gelten die normalen Fensterabmessungen.
 */

/** Abstand zwischen Liste und Rand des sichtbaren Bereichs. */
const LUFT = 8
/** Untergrenze für die Höhe der Auswahlliste. */
const MINDESTHOEHE = 80

/**
 * @param {{top: number, bottom: number}} feld Lage des Feldes im sichtbaren Bereich
 * @param {number} menuHoehe Inhaltshöhe der Liste
 * @param {number} sichtbareHoehe Höhe des sichtbaren Bereichs (ohne Tastatur)
 * @param {number} versatz Oberer Rand des sichtbaren Bereichs im Fenster
 * @return {{top: number, maxHoehe: number, oben: boolean}}
 */
export function dropdownLage(feld, menuHoehe, sichtbareHoehe, versatz = 0) {
  const obenGrenze = versatz + LUFT
  const untenGrenze = versatz + sichtbareHoehe - LUFT
  const untenFrei = Math.max(0, untenGrenze - feld.bottom)
  const obenFrei = Math.max(0, feld.top - obenGrenze)
  // Oben öffnen, wenn unten die erforderliche Höhe fehlt und oben mehr Platz ist.
  const oben = untenFrei < Math.min(menuHoehe, MINDESTHOEHE) && obenFrei > untenFrei
  const maxHoehe = Math.min(menuHoehe, Math.max(MINDESTHOEHE, untenGrenze - obenGrenze))
  // Die Lage an den sichtbaren Bereich anpassen, auch wenn das Feld ausserhalb liegt.
  const gewuenscht = oben ? feld.top - maxHoehe : feld.bottom
  const top = Math.min(Math.max(gewuenscht, obenGrenze), Math.max(obenGrenze, untenGrenze - maxHoehe))
  return { top, maxHoehe, oben }
}

/**
 * Positionierung für NcSelect `calculate-position`. Änderungen am sichtbaren
 * Bereich und nachgeladene Einträge lösen eine neue Berechnung aus.
 * Die zurückgegebene Funktion entfernt Beobachter und Ereignisbehandler.
 *
 * @param {HTMLElement} liste die Liste
 * @param {object} komponente die vue-select-Komponente
 * @return {Function} Aufräumen
 */
export function filterDropdownPosition(liste, komponente) {
  liste.classList.add('vs__dropdown-menu--floating')
  const setzen = () => {
    const anker = komponente && komponente.$refs ? komponente.$refs.toggle : null
    if (!anker || !anker.getBoundingClientRect) { return }
    const feld = anker.getBoundingClientRect()
    const sicht = typeof window !== 'undefined' ? window.visualViewport : null
    const sichtbareHoehe = sicht ? sicht.height : window.innerHeight
    const versatz = sicht ? sicht.offsetTop : 0
    const lage = dropdownLage(feld, liste.scrollHeight || MINDESTHOEHE, sichtbareHoehe, versatz)
    Object.assign(liste.style, {
      position: 'fixed',
      left: `${feld.left}px`,
      width: `${feld.width}px`,
      top: `${lage.top}px`,
      maxHeight: `${lage.maxHoehe}px`,
    })
    liste.classList.toggle('vs__dropdown-menu--floating-placement-top', lage.oben)
    if (komponente.$el && komponente.$el.classList) {
      komponente.$el.classList.toggle('select--drop-up', lage.oben)
    }
  }
  setzen()
  const sicht = typeof window !== 'undefined' ? window.visualViewport : null
  // Beobachtet werden nur die Einträge und ihr Text: `setzen` ändert Stil und
  // Klasse der Liste, und ein Beobachter dieser Attribute riefe sich selbst auf.
  const inhalt = typeof MutationObserver === 'function' ? new MutationObserver(setzen) : null
  if (inhalt) { inhalt.observe(liste, { childList: true, subtree: true, characterData: true }) }
  window.addEventListener('resize', setzen)
  window.addEventListener('scroll', setzen, true)
  if (sicht) {
    sicht.addEventListener('resize', setzen)
    sicht.addEventListener('scroll', setzen)
  }
  return () => {
    if (inhalt) { inhalt.disconnect() }
    window.removeEventListener('resize', setzen)
    window.removeEventListener('scroll', setzen, true)
    if (sicht) {
      sicht.removeEventListener('resize', setzen)
      sicht.removeEventListener('scroll', setzen)
    }
  }
}
