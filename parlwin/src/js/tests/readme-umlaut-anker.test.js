import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'

// Ein README mit Umlaut in der Überschrift und einem Verweis darauf: markdown-it
// kodiert den Anker im Verweis («%C3%BC»), die Kennung der Überschrift trägt das
// «ü». Der Klick muss beides zusammenbringen.
vi.mock('@readme', () => ({
  default: [
    '# Anleitung',
    '',
    'Siehe [Tests](#tests-ausführen) und [kaputt](#%E0%A4%A).',
    '',
    '## Tests ausführen',
    '',
    'Text.',
  ].join('\n'),
}))

const { default: Bedienungsanleitung } = await import('../components/Bedienungsanleitung.vue')

describe('Bedienungsanleitung: Anker mit Umlaut', () => {
  it('der gerenderte Verweis trägt den kodierten Anker, und ein Klick springt zur Überschrift mit Umlaut', () => {
    const w = mount(Bedienungsanleitung, { attachTo: document.body })
    const verweis = [...w.element.querySelectorAll('a')].find((a) => a.textContent === 'Tests')
    expect(verweis.getAttribute('href')).toBe('#anleitung-tests-ausf%C3%BChren')
    const ziel = w.element.querySelector('.pw-anleitung-inhalt h2')
    expect(ziel.id).toBe('anleitung-tests-ausführen')
    ziel.scrollIntoView = vi.fn()
    const ereignis = new MouseEvent('click', { bubbles: true, cancelable: true })
    verweis.dispatchEvent(ereignis)
    expect(ziel.scrollIntoView).toHaveBeenCalledTimes(1)
    expect(ereignis.defaultPrevented).toBe(true)
    w.unmount()
  })

  it('ein ungültig kodierter Anker wirft keinen Fehler und trifft keine Überschrift', () => {
    const w = mount(Bedienungsanleitung, { attachTo: document.body })
    const verweis = [...w.element.querySelectorAll('a')].find((a) => a.textContent === 'kaputt')
    const ziel = w.element.querySelector('.pw-anleitung-inhalt h2')
    ziel.scrollIntoView = vi.fn()
    expect(() => verweis.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))).not.toThrow()
    expect(ziel.scrollIntoView).not.toHaveBeenCalled()
    w.unmount()
  })
})
