import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import Bedienungsanleitung from '../components/Bedienungsanleitung.vue'
import { markdownZuHtml, readmeZuHtml, REPOSITORY_URL, ueberschriftAnker } from '../utils'

const bildUrl = (name) => `/bild/${name}`
const html = (text) => readmeZuHtml(text, { bildUrl })
const dokument = (text) => new DOMParser().parseFromString(`<body>${html(text)}</body>`, 'text/html').body

// Das README der Bedienungsanleitung bekommt Kennungen an den Überschriften und
// Ziele für seine relativen Verweise und Bilder; die Notizen rendern weiter
// über `markdownZuHtml` ohne diese Regeln.
describe('README der Bedienungsanleitung: Überschriften und Anker', () => {
  it('der Anker einer Überschrift folgt der Schreibweise von GitHub', () => {
    expect(ueberschriftAnker('Tests ausführen')).toBe('tests-ausführen')
    expect(ueberschriftAnker('  Was ist «parlwin»? (Überblick) ')).toBe('was-ist-parlwin-überblick')
  })

  it('jede Überschrift trägt eine Kennung, gleiche Überschriften werden nummeriert', () => {
    const d = dokument('# Titel\n\n## Tests ausführen\n\n## Tests ausführen\n')
    expect([...d.querySelectorAll('h1, h2')].map((h) => h.id)).toEqual([
      'anleitung-titel', 'anleitung-tests-ausführen', 'anleitung-tests-ausführen-1',
    ])
  })

  it('ein Verweis auf eine Überschrift der Seite zeigt auf deren Kennung', () => {
    const d = dokument('## Betrieb\n\nSiehe [Betrieb](#betrieb).\n')
    const verweis = d.querySelector('a')
    expect(verweis.getAttribute('href')).toBe('#anleitung-betrieb')
    expect(verweis.getAttribute('target')).toBeNull()
    expect(d.querySelector('#anleitung-betrieb')).not.toBeNull()
  })
})

describe('README der Bedienungsanleitung: relative Verweise und Bilder', () => {
  it('ein relativer Verweis auf eine Datei zeigt ins Repository und öffnet in einem neuen Fenster', () => {
    const verweis = dokument('Siehe [Funktionen](FEATURES.md) und [Test](./doc/a.md).').querySelectorAll('a')
    expect(verweis[0].getAttribute('href')).toBe(`${REPOSITORY_URL}/blob/master/FEATURES.md`)
    expect(verweis[0].getAttribute('target')).toBe('_blank')
    expect(verweis[0].getAttribute('rel')).toBe('noopener noreferrer')
    expect(verweis[1].getAttribute('href')).toBe(`${REPOSITORY_URL}/blob/master/doc/a.md`)
  })

  it('ein Verweis, der das Repository verlässt, steht als Text da', () => {
    const d = dokument('Siehe [geheim](../geheim.md) und [wurzel](/etc/passwd).')
    expect(d.querySelector('a')).toBeNull()
    expect(d.textContent).toContain('Siehe geheim und wurzel.')
  })

  it('ein absoluter Verweis bleibt und öffnet in einem neuen Fenster', () => {
    const verweis = dokument('[Parlament](https://parlament.winterthur.ch/)').querySelector('a')
    expect(verweis.getAttribute('href')).toBe('https://parlament.winterthur.ch/')
    expect(verweis.getAttribute('target')).toBe('_blank')
  })

  it('ein Bild aus parlwin/img kommt aus der App', () => {
    const bild = dokument('![Logo](parlwin/img/app.svg)').querySelector('img')
    expect(bild.getAttribute('src')).toBe('/bild/app.svg')
    expect(bild.getAttribute('alt')).toBe('Logo')
  })

  it('ein anderes relatives Bild steht als Text da, weil das Image es nicht ausliefert', () => {
    const d = dokument('![Bausteine](doc/parlwin-building-blocks.svg)')
    expect(d.querySelector('img')).toBeNull()
    expect(d.textContent).toContain('Bausteine')
  })

  it('bleibt gesäubert: kein Markup aus dem Text und kein javascript-Verweis', () => {
    const d = dokument('<script>alert(1)</script> <img src=x onerror=alert(1)>\n\n[böse](javascript:alert(1))')
    expect(d.querySelector('script, img')).toBeNull()
    expect(d.querySelector('a')).toBeNull()
  })
})

describe('Notizen rendern unverändert', () => {
  it('ohne Kennungen an Überschriften und ohne Umschreiben relativer Verweise', () => {
    const text = '# Titel\n\n[Datei](FEATURES.md) ![Bild](doc/a.svg)'
    const d = new DOMParser().parseFromString(`<body>${markdownZuHtml(text)}</body>`, 'text/html').body
    expect(d.querySelector('h1').id).toBe('')
    expect(d.querySelector('a').getAttribute('href')).toBe('FEATURES.md')
    expect(d.querySelector('a').getAttribute('target')).toBeNull()
    expect(d.querySelector('img').getAttribute('src')).toBe('doc/a.svg')
  })
})

describe('Bedienungsanleitung zeigt das README mit diesen Regeln', () => {
  it('die Verweise auf FEATURES.md und TESTS.md zeigen ins Repository', () => {
    const w = mount(Bedienungsanleitung)
    const hrefs = [...w.element.querySelectorAll('a')].map((a) => a.getAttribute('href'))
    expect(hrefs.some((h) => h.startsWith(`${REPOSITORY_URL}/blob/master/`))).toBe(true)
    expect(hrefs).not.toContain('FEATURES.md')
    w.unmount()
  })

  it('ein Klick auf einen Verweis zu einer Überschrift springt dorthin und lässt die Adresse stehen', async () => {
    const w = mount(Bedienungsanleitung, { attachTo: document.body })
    const ziel = w.element.querySelector('h2[id]')
    ziel.scrollIntoView = vi.fn()
    const verweis = document.createElement('a')
    verweis.setAttribute('href', `#${ziel.id}`)
    w.element.querySelector('.pw-anleitung-inhalt').appendChild(verweis)
    const ereignis = new MouseEvent('click', { bubbles: true, cancelable: true })
    verweis.dispatchEvent(ereignis)
    expect(ziel.scrollIntoView).toHaveBeenCalledTimes(1)
    expect(ereignis.defaultPrevented).toBe(true)
    w.unmount()
  })
})
