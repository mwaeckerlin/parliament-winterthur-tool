// Hashes der Eingaben: für die Identität des Quellstands, die Marken der
// Images und die Gruppen, deren letzter grüner Lauf ihren Stand schon misst.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { WURZEL, eigentuemer, lesen, quelleUnter, LaufFehler } from './hilfen.mjs'

/** Jede von git verfolgte und jede neue, nicht ignorierte Datei (wie regression-state.py). */
export function gitDateien(unter = []) {
  const r = lesen('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...unter])
  if (r.code !== 0) return null
  return [...new Set(r.stdout.split('\0').filter(Boolean))].sort()
}

export function hashDateien(dateien, zusatz = []) {
  const h = createHash('sha256')
  for (const z of zusatz) h.update(`${z}\0`)
  for (const datei of dateien) {
    h.update(`${datei}\0`)
    const pfad = path.join(WURZEL, datei)
    if (fs.existsSync(pfad)) {
      quelleUnter(WURZEL, datei)
      h.update(String(fs.statSync(pfad).mode & 0o777))
    }
    h.update(fs.existsSync(pfad) ? fs.readFileSync(pfad) : 'gelöscht')
    h.update('\0')
  }
  return h.digest('hex')
}

/** Der Quellstand des ganzen Projekts. */
export function quellIdentitaet() {
  const dateien = gitDateien()
  if (!dateien?.length) throw new LaufFehler('Die Git-Wurzel liefert keine prüfbaren Quelldateien')
  return hashDateien(dateien)
}

/** Die ID eines lokalen Image, leer wenn es fehlt. Fragt keine Registry. */
export function bildId(name) {
  const r = lesen('docker', ['image', 'inspect', '--format', '{{.Id}}', name])
  return r.code === 0 ? r.stdout.trim() : ''
}

/** Identität der tatsächlich gewählten Laufzeit am Eintritt und Austritt einer Gruppe. */
export function laufzeitIdentitaet(gruppe) {
  const node = fs.realpathSync(process.execPath)
  const daten = { node, version: process.version, node_hash: createHash('sha256').update(fs.readFileSync(node)).digest('hex') }
  if (gruppe.startsWith('php-')) daten.php_image = bildId(`parlwin-php-test:${eigentuemer()}`)
  if (gruppe === 'js') {
    const datei = path.join(WURZEL, 'node_modules', 'vitest', 'vitest.mjs')
    daten.vitest = fs.realpathSync(datei)
    daten.vitest_hash = createHash('sha256').update(fs.readFileSync(datei)).digest('hex')
    daten.vitest_version = JSON.parse(fs.readFileSync(path.join(WURZEL, 'node_modules', 'vitest', 'package.json'), 'utf8')).version
    const require = createRequire(import.meta.url)
    const messen = (datei) => {
      const pfad = fs.realpathSync(datei)
      return { pfad, sha: createHash('sha256').update(fs.readFileSync(pfad)).digest('hex') }
    }
    const api = require.resolve('vitest/node')
    const runner = require.resolve('@vitest/runner')
    daten.vitest_api = messen(api)
    const apiQuelle = fs.readFileSync(api, 'utf8').match(/from ['"](\.\/chunks\/cli-api[^'"]+)['"]/)
    if (!apiQuelle) throw new LaufFehler('Die tatsächlich geladene Vitest-API konnte nicht zugeordnet werden')
    daten.vitest_implementierung = messen(path.resolve(path.dirname(api), apiQuelle[1]))
    daten.runner = messen(runner)
    const runnerQuelle = fs.readFileSync(runner, 'utf8').match(/from ['"](\.\/[^'"]+)['"]/)
    if (!runnerQuelle) throw new LaufFehler('Die tatsächlich geladene Vitest-Testausführung konnte nicht zugeordnet werden')
    daten.runner_implementierung = messen(path.resolve(path.dirname(runner), runnerQuelle[1]))
    daten.runner_version = JSON.parse(fs.readFileSync(require.resolve('@vitest/runner/package.json'), 'utf8')).version
  }
  return JSON.stringify(daten)
}

/**
 * Hash der Eingaben eines Image: die Dateien, die sein Dockerfile kopiert, und
 * die IDs seiner lokal vorhandenen Basis-Images.
 */
export function bildHash({ dateien, ohne, basen }) {
  const liste = (gitDateien(dateien) || []).filter((d) => !(ohne && ohne.test(d)))
  return hashDateien(liste, basen.map((b) => `${b}=${bildId(b) || 'fehlt'}`)).slice(0, 12)
}

// Welche Eingaben eine Gruppe liest. vitest liest Dateien im ganzen Projekt
// (README.md, FEATURES.md, TESTS.md, Dockerfiles, PHP-Quellen), also den
// ganzen Quellstand. PHPUnit läuft im Image parlwin-php-test:<Hash des Checkouts>, dessen ID
// genau seine Eingaben misst (COPY . /test). Die beiden Verträge lesen ihre
// Dateien selbst (COMPOSE und MUSTER in tests/compose-contract.sh). Ob eine Gruppe mit
// unverändertem Hash ausfallen darf, entscheidet VON_AUSSEN in
// tests/regression.mjs.
export function gruppenHash(gruppe, { phpTestBild = '' } = {}) {
  switch (gruppe) {
    case 'js':
    case 'lint':
      return quellIdentitaet()
    case 'php-unit':
    case 'php-pdf':
    case 'php-live':
      return phpTestBild ? `${bildId(phpTestBild)}:${hashDateien(['tests/php-suite.sh', 'tests/run-all.sh'])}` : ''
    case 'compose':
      return hashDateien(['tests/compose-contract.sh', 'example/docker-compose.yml', 'example/.env.sample'])
    case 'audit':
      return hashDateien(['package.json', 'package-lock.json'])
    default:
      return ''
  }
}
