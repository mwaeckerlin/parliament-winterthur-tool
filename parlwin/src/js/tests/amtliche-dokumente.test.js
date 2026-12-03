import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import axios from '@nextcloud/axios'
import PwAmtlicheDokumente from '../components/PwAmtlicheDokumente.vue'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn() } }))

function dokumente() {
  return [
    { id: 7, titel: '2026.15V', kategorie: 'Vorstoss', datum: '2026-03-02', seiten: 2, url: 'https://parlament.winterthur.ch/_doc/6821653', hatInhalt: true, hatOriginal: true },
    { id: 8, titel: 'Antwort Stadtrat', kategorie: 'Antwort', datum: '2026-05-04', seiten: 4, url: 'https://parlament.winterthur.ch/_doc/6900000', hatInhalt: false, hatOriginal: false, fehler: 'Das Dokument liess sich nicht laden' },
    { id: 9, titel: 'Beilage', kategorie: 'Beilage', datum: '2026-05-05', seiten: 1, url: 'https://parlament.winterthur.ch/_doc/6900001', hatInhalt: true, hatOriginal: false },
  ]
}

// F121: Die amtlichen Dokumente stehen eingeklappt mit ihrem Titel; ein Klick
// zeigt das gespeicherte Original-PDF — in der Übersicht wie im geöffneten Geschäft.
describe('PwAmtlicheDokumente', () => {
  beforeEach(() => {
    axios.get.mockReset()
  })

  // F149: Geholt wird nur das Dokument, das aufgeklappt wird, und erst dann.
  it('zeigt beim Aufklappen das Original-PDF dieses Dokuments über seine eigene Adresse', async () => {
    const w = mount(PwAmtlicheDokumente, { props: { geschaeftId: 42, dokumente: dokumente() } })
    expect(w.find('iframe').exists(), 'eingeklappt lädt die Ansicht schon ein PDF').toBe(false)
    await w.findAll('.pw-dokument-kopf')[0].trigger('click')
    await flushPromises()
    const rahmen = w.findAll('iframe.pw-dokument-original')
    expect(rahmen).toHaveLength(1)
    expect(rahmen[0].attributes('src')).toMatch(/\/apps\/parlwin\/geschaefte\/42\/amtliche-dokumente\/7\/original$/)
    expect(rahmen[0].attributes('title')).toBe('2026.15V')
    expect(w.find('.pw-markdown').exists(), 'der gelesene Text steht statt des PDF da').toBe(false)
    expect(axios.get, 'das Aufklappen holt den gelesenen Text').not.toHaveBeenCalled()
  })

  it('zeigt eingeklappt nur Titel, Kategorie und Datum', () => {
    const w = mount(PwAmtlicheDokumente, { props: { geschaeftId: 42, dokumente: dokumente() } })
    const html = w.html()
    expect(html).toContain('2026.15V')
    expect(html).toContain('Vorstoss')
    expect(html).toContain('2.3.2026')
    expect(w.findAll('.pw-dokument-inhalt').length).toBe(0)
  })

  it('klappt beim zweiten Klick wieder zu', async () => {
    const w = mount(PwAmtlicheDokumente, { props: { geschaeftId: 42, dokumente: dokumente() } })
    const kopf = w.findAll('.pw-dokument-kopf')[0]
    await kopf.trigger('click')
    await kopf.trigger('click')
    expect(w.findAll('.pw-dokument-inhalt').length).toBe(0)
    expect(w.find('iframe').exists()).toBe(false)
  })

  it('nennt den Grund und verweist auf die Website, wenn das Original fehlt', async () => {
    const w = mount(PwAmtlicheDokumente, { props: { geschaeftId: 42, dokumente: dokumente() } })
    await w.findAll('.pw-dokument-kopf')[1].trigger('click')
    expect(w.find('iframe').exists()).toBe(false)
    expect(w.html()).toContain('Das Dokument liess sich nicht laden')
    expect(w.find('.pw-dokument-inhalt a').attributes('href')).toBe('https://parlament.winterthur.ch/_doc/6900000')
  })

  it('sagt, dass das Original noch kommt, wenn es noch nicht geholt ist', async () => {
    const w = mount(PwAmtlicheDokumente, { props: { geschaeftId: 42, dokumente: dokumente() } })
    await w.findAll('.pw-dokument-kopf')[2].trigger('click')
    expect(w.find('iframe').exists()).toBe(false)
    expect(w.find('.pw-dokument-inhalt').text()).toContain('liegt noch nicht vor')
  })

  it('bleibt leer, wenn das Geschäft keine amtlichen Dokumente hat', () => {
    const w = mount(PwAmtlicheDokumente, { props: { geschaeftId: 42, dokumente: [] } })
    expect(w.find('.pw-amtliche-dokumente').exists()).toBe(false)
  })
})
