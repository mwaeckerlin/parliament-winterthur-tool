import { formatiereZeitpunkt } from './utils'

export function lokalisiereZeitstempel(wurzel = document) {
  const elemente = [...wurzel.querySelectorAll('[data-parlwin-zeitpunkt]')]
  if (wurzel.matches?.('[data-parlwin-zeitpunkt]')) elemente.unshift(wurzel)
  for (const element of elemente) {
    const wert = formatiereZeitpunkt(element.dataset.parlwinZeitpunkt)
    const text = element.dataset.parlwinZeitpunktVorlage?.replace('{time}', () => wert) ?? wert
    if (element.textContent !== text) element.textContent = text
  }
}

export function beobachteZeitstempel(wurzel = document) {
  lokalisiereZeitstempel(wurzel)
  const beobachter = new MutationObserver(() => lokalisiereZeitstempel(wurzel))
  beobachter.observe(wurzel.nodeType === Node.DOCUMENT_NODE ? wurzel.documentElement : wurzel, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['data-parlwin-zeitpunkt', 'data-parlwin-zeitpunkt-vorlage'],
  })
  return () => beobachter.disconnect()
}
