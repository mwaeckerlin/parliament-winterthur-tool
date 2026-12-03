import { beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const quelle = fs.readFileSync(path.join(process.cwd(), 'parlwin/templates/admin.php'), 'utf8')
const beginn = quelle.indexOf('const renderBereichsFehler =')
const ende = quelle.indexOf('const pollSyncStatus =', beginn)

function anzeige({ inFlight = false, start = 200 } = {}) {
  document.body.innerHTML = '<ul id="fehler" hidden></ul><progress id="fortschritt" max="100" value="37"></progress><span id="prozent">37%</span><span id="status">Synchronisiere...</span><span id="details">Aktueller Lauf</span><button id="start" disabled></button><button id="abbruch"></button>'
  const ids = ['fehler', 'fortschritt', 'prozent', 'status', 'details', 'start', 'abbruch']
  const elemente = ids.map((id) => document.getElementById(id))
  const rendern = new Function('syncFehler', 'syncProgress', 'syncPercent', 'syncStatus', 'syncDetails', 'btnSync', 'btnSyncCancel', 'syncRequestInFlight', 'startBeantwortetUm', 'abbruchAngefordert', 't', 'computeGlobalProgress', quelle.slice(beginn, ende) + '\nreturn renderProgress')(
    ...elemente, inFlight, start, false,
    (_app, text, werte = {}) => text.replace(/\{(\w+)\}/g, (_m, name) => werte[name] ?? ''),
    () => ({ percent: 80, processed: 8, total: 10 }),
  )
  return { rendern, fehler: elemente[0], status: elemente[3] }
}

const alterStand = { running: false, phase: 'abgeschlossen', sections: { geschaefte: { label: 'Geschäfte', fehler: 'Voriger Quellenfehler' } } }

describe('Verwaltung: Antworten des vorigen Synchronisationslaufs', () => {
  beforeEach(() => { document.body.replaceChildren() })

  it.each([
    ['während der Startanfrage', { inFlight: true, start: 0 }, 300],
    ['aus einer vor dem Start gesendeten Abfrage', { start: 200 }, 100],
  ])('verwirft den alten Stand %s vor jeder sichtbaren Änderung', (_name, optionen, gesendet) => {
    const { rendern } = anzeige(optionen)
    const vorher = document.body.innerHTML
    rendern(alterStand, gesendet)
    expect(document.body.innerHTML).toBe(vorher)
  })

  it('zeigt Bereichsfehler eines aktuellen beendeten Laufs weiterhin an', () => {
    const { rendern, fehler, status } = anzeige()
    rendern(alterStand, 300)
    expect(fehler.hidden).toBe(false)
    expect(fehler.textContent).toBe('Fehler im Bereich Geschäfte: Voriger Quellenfehler')
    expect(status.textContent).toMatch(/Synchronisation abgeschlossen/)
  })

  it('zeigt einen laufenden Stand auch während der Startanfrage an', () => {
    const { rendern, fehler, status } = anzeige({ inFlight: true })
    rendern({ ...alterStand, running: true, sections: {} }, 300)
    expect(fehler.hidden).toBe(true)
    expect(status.textContent).toBe('Synchronisiere...')
    expect(document.getElementById('fortschritt').value).toBe(80)
  })
})
