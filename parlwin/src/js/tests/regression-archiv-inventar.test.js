// @vitest-environment node
import { expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

it('sammelt die Originaltests mit der Projektkonfiguration und schliesst Archivkopien unter tests/.regression aus', () => {
  const pakete = fs.realpathSync(path.join(process.cwd(), 'node_modules'))
  const projekt = path.dirname(pakete)
  expect(JSON.parse(fs.readFileSync(path.join(projekt, 'package.json'), 'utf8')).name).toBe('@mwaeckerlin/parliament-winterthur-tool')
  expect(projekt === '/tmp' || projekt.startsWith('/tmp/')).toBe(false)
  const sammlung = path.join(projekt, 'tests', '.regression')
  fs.mkdirSync(sammlung, { recursive: true })
  const basis = fs.mkdtempSync(path.join(sammlung, 'archiv-inventar-fixture-'))
  fs.chmodSync(basis, 0o700)
  try {
    const wurzel = path.join(basis, 'projekt')
    const ablage = path.join(wurzel, 'tests', '.regression', 'eigene-sammlung')
    const original = 'parlwin/src/js/tests/regression-prozess-ausgabe.test.js'
    const quelle = new Map()
    for (const datei of ['package.json', 'vitest.config.js', 'parlwin/src/js/tests/setup.js', original, 'tests/regression/vitest.mjs', 'tests/regression/hilfen.mjs', 'tests/regression/hash.mjs', 'tests/regression/speicher.mjs', 'tests/regression/ressourcen.mjs']) {
      const von = path.join(process.cwd(), datei)
      const nach = path.join(wurzel, datei)
      const bytes = fs.readFileSync(von)
      const modus = fs.statSync(von).mode & 0o777
      quelle.set(datei, { bytes, modus })
      fs.mkdirSync(path.dirname(nach), { recursive: true })
      fs.writeFileSync(nach, bytes, { mode: modus })
      fs.chmodSync(nach, modus)
    }
    const bibliotheken = path.join(wurzel, 'node_modules')
    for (const name of ['vitest', '@vitest/runner', '@vitejs/plugin-vue', 'vue']) {
      const nach = path.join(bibliotheken, name)
      fs.mkdirSync(path.dirname(nach), { recursive: true })
      fs.symlinkSync(fs.realpathSync(path.join(pakete, name)), nach)
    }
    const archiv = path.join(wurzel, 'tests', '.regression', 'beleg', original)
    fs.mkdirSync(path.dirname(archiv), { recursive: true })
    fs.writeFileSync(archiv, quelle.get(original).bytes, { mode: quelle.get(original).modus })
    fs.chmodSync(archiv, quelle.get(original).modus)
    fs.mkdirSync(ablage, { recursive: true })
    const liste = path.join(ablage, 'inventar.json')
    // Die tatsächliche Projektkonfiguration und der vorhandene CLI-Einstieg
    // bestimmen das vollständige Inventar dieser kleinen eigenen Fixture.
    const r = spawnSync(process.execPath, [path.join(wurzel, 'tests', 'regression', 'vitest.mjs'), 'list', '--json=' + liste], {
      cwd: wurzel, encoding: 'utf8', timeout: 30_000,
      env: { PATH: process.env.PATH, HOME: basis, PARLWIN_REGRESSION_INTERN: '1', PARLWIN_REGRESSION_ABLAGE: ablage, PARLWIN_VITEST_AUSWAHL: '[]', PARLWIN_VITEST_AUSWAHL_DATEI: '' },
    })
    expect(r.error, r.stderr).toBeUndefined()
    expect(r.status, r.stdout + r.stderr).toBe(0)
    const inventar = JSON.parse(fs.readFileSync(liste, 'utf8'))
    const namen = [
      'Prozessausgabe ohne letzten Zeilenumbruch > erhält die letzte native stdout-Ausgabe auf der Konsole',
      'Prozessausgabe ohne letzten Zeilenumbruch > erhält die letzte native stderr-Ausgabe auf der Konsole',
      'Prozessausgabe ohne letzten Zeilenumbruch > erhält still, vollständige Zeilen und den nativen Exitcode',
    ]
    expect(inventar.filter(t => t.file === path.join(wurzel, original)).map(t => t.name)).toEqual(namen)
    expect(inventar.map(t => ({ datei: path.relative(wurzel, t.file), name: t.name }))).toEqual(namen.map(name => ({ datei: original, name })))
    const geladen = JSON.parse(r.stdout.split('\n').find(zeile => zeile.startsWith('##VTL ')).slice(6))
    expect(geladen.quellen.map(q => q.datei)).toEqual([path.join(wurzel, original)])
    for (const [datei, stand] of quelle) {
      expect(fs.readFileSync(path.join(wurzel, datei))).toEqual(stand.bytes)
      expect(fs.statSync(path.join(wurzel, datei)).mode & 0o777).toBe(stand.modus)
    }
    expect(fs.readFileSync(archiv)).toEqual(quelle.get(original).bytes)
    expect(fs.statSync(archiv).mode & 0o777).toBe(quelle.get(original).modus)
  } finally {
    fs.rmSync(basis, { recursive: true, force: true })
  }
})
