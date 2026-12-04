// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'

const quellenwurzel = process.env.PARLWIN_START_SPEICHER_QUELLE || path.resolve('.')
const quelle = path.join(quellenwurzel, 'tests/php-suite.sh')
const temporaer = []

afterEach(() => {
  for (const verzeichnis of temporaer.splice(0)) fs.rmSync(verzeichnis, { recursive: true, force: true })
})

// Das Image der PHPUnit-Läufe trägt den Hash des Checkouts (tests/stack.sh).
const bild = (root) => 'parlwin-php-test:' + createHash('sha256').update(fs.realpathSync(root)).digest('hex').slice(0, 8)

// Ein Lauf von php-suite.sh in einer eigenen Fixture. Die Vorbereitung ist von
// der Auswertung getrennt, damit zwei Suiten, deren Verhältnis zueinander der
// Fall prüft, gleichzeitig laufen (suitenParallel): Der Fall prüft ihre
// Projekte, nicht ihre Dauer hintereinander.
function bereiten({ owner = '', queueOwner = owner, name = 'php-unit', auswahl = false, code = 0, gebaut = true, speicher = '', cpus = '', belegt = false, filter = 'ControlTest', haupt = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-php-zuordnung-'))
  temporaer.push(root)
  // Ein .git-Verzeichnis macht die Fixture zum Haupt-Checkout; ohne ist sie eine Kopie.
  if (haupt) fs.mkdirSync(path.join(root, '.git'))
  fs.mkdirSync(path.join(root, 'tests', 'regression'), { recursive: true })
  fs.mkdirSync(path.join(root, 'tests', '.regression'))
  fs.mkdirSync(path.join(root, 'bin'))
  fs.copyFileSync(quelle, path.join(root, 'tests', 'php-suite.sh'))
  fs.copyFileSync(path.join(quellenwurzel, 'tests/stack.sh'), path.join(root, 'tests', 'stack.sh'))
  for (const datei of ['phpunit.mjs', 'hilfen.mjs', 'php-container.mjs']) {
    fs.copyFileSync(path.join(quellenwurzel, 'tests', 'regression', datei), path.join(root, 'tests', 'regression', datei))
  }
  const resources = path.join(quellenwurzel, 'tests/regression/ressourcen.mjs')
  if (fs.existsSync(resources)) fs.copyFileSync(resources, path.join(root, 'tests/regression/ressourcen.mjs'))
  const protokoll = path.join(root, 'docker.jsonl')
  const fixtureHome = path.join(root, 'fixture-home')
  const queue = path.join(fixtureHome, '.claude', 'locks', 'runs', owner.replace(/[^A-Za-z0-9._-]/g, '_') + '.json')
  fs.mkdirSync(path.dirname(queue), { recursive: true })
  fs.writeFileSync(queue, JSON.stringify({ who: owner, dir: root, pid: process.pid, projects: [] }))
  const preload = path.join(root, 'fixture-home.cjs')
  fs.writeFileSync(preload, 'require("node:os").homedir = () => ' + JSON.stringify(fixtureHome) + '\nrequire("node:module").syncBuiltinESMExports()\n')
  const docker = `#!${process.execPath}
const fs = require('node:fs')
const a = process.argv.slice(2)
fs.appendFileSync(process.env.FIXTURE_DOCKER_LOG, JSON.stringify(a) + '\\n')
if (a[0] === 'compose' && a.includes('--file') && a.includes('create')) {
  const config = JSON.parse(fs.readFileSync(a[a.indexOf('--file') + 1], 'utf8'))
  fs.appendFileSync(process.env.FIXTURE_DOCKER_LOG, JSON.stringify(['compose-config', config]) + '\\n')
  fs.writeFileSync(process.env.FIXTURE_DOCKER_CONFIG, JSON.stringify(config))
  const record = JSON.parse(fs.readFileSync(process.env.FIXTURE_QUEUE, 'utf8'))
  record.projects.push(config.name)
  fs.writeFileSync(process.env.FIXTURE_QUEUE, JSON.stringify(record))
}
if (a[0] === 'ps' && process.env.FIXTURE_BELEGT === '1') process.stdout.write('fremder-container\\n')
if (a[0] === 'inspect' && a.includes('--type')) {
  const config = JSON.parse(fs.readFileSync(process.env.FIXTURE_DOCKER_CONFIG, 'utf8'))
  process.stdout.write(JSON.stringify([{ Id: 'a'.repeat(64), Config: { Labels: {
    ...config.services['php-test'].labels,
    'com.docker.compose.project': config.name,
    'com.docker.compose.project.working_dir': process.cwd(),
    'com.docker.compose.config-hash': 'fixture-compose-hash',
    'com.docker.compose.oneoff': 'False',
  } }, State: { Running: false, Paused: false } }]))
} else if (a[0] === 'inspect') process.stdout.write(process.env.FIXTURE_EXIT + '\\n')
if (a.includes('--cidfile') && ['run', 'create'].includes(a[0])) fs.writeFileSync(a[a.indexOf('--cidfile') + 1], 'a'.repeat(64) + '\\n')
if (a[0] === 'create') process.stdout.write('eigener-fixture-container\\n')
if (a[0] === 'run' || a[0] === 'start') process.exit(Number(process.env.FIXTURE_EXIT))
`
  fs.writeFileSync(path.join(root, 'bin', 'docker'), docker, { mode: 0o700 })
  const liste = path.join(root, 'tests', '.regression', 'auswahl.txt')
  fs.writeFileSync(liste, 'ControlTest::testControl\n')
  const junit = path.join(root, 'berichte', 'php.xml')
  const argumente = [path.join(root, 'tests', 'php-suite.sh'), name, junit, '--', '--filter', filter]
  const optionen = {
    cwd: root,
    env: { ...process.env, E2E_OWNER: '', COMPOSE_PROJECT_NAME: '', PATH: path.join(root, 'bin') + path.delimiter + process.env.PATH,
      PACTA_LOCK_HOLDER_MACHINE: owner, MACHINE_LOCK_DOCKER_OWNER: queueOwner, PARLWIN_REGRESSION_INTERN: '1',
      NODE_OPTIONS: ((process.env.NODE_OPTIONS || '') + ' --require=' + preload).trim(), FIXTURE_QUEUE: queue,
      PARLWIN_REGRESSION_ABLAGE: path.join(root, 'tests', '.regression'),
      PARLWIN_PHP_TEST_GEBAUT: gebaut ? '1' : '0', PARLWIN_PHP_AUSWAHL_DATEI: auswahl ? liste : '',
      PARLWIN_PHP_TEST_MEMORY_LIMIT: speicher, PARLWIN_PHP_TEST_CPUS: cpus,
      FIXTURE_DOCKER_LOG: protokoll, FIXTURE_EXIT: String(code),
      FIXTURE_DOCKER_CONFIG: path.join(root, 'docker-config.json'), FIXTURE_BELEGT: belegt ? '1' : '0' },
    encoding: 'utf8', timeout: 10000,
  }
  return { root, protokoll, junit, liste, argumente, optionen }
}

function auswerten({ root, protokoll, junit, liste }, ergebnis) {
  expect(ergebnis.error, ergebnis.stdout + ergebnis.stderr).toBeUndefined()
  const aufrufe = fs.readFileSync(protokoll, 'utf8').trim().split('\n').map(JSON.parse)
  const start = aufrufe.find(a => ['run', 'create'].includes(a[0]))
  const composeStart = aufrufe.find(a => a[0] === 'compose' && a.includes('create'))
  const config = aufrufe.find(a => a[0] === 'compose-config')?.[1]
  const dienst = config?.services['php-test']
  const labels = dienst?.labels || Object.fromEntries((start || []).flatMap((wert, index) => wert === '--label'
    ? [start[index + 1].split(/=(.*)/s).slice(0, 2)] : []))
  return { root, ergebnis, aufrufe, start, labels, junit, liste, composeStart, dienst,
    projekt: config?.name || labels['com.docker.compose.project'] }
}

function suite(optionen) {
  const b = bereiten(optionen)
  return auswerten(b, spawnSync('bash', b.argumente, b.optionen))
}

function suitenParallel(...optionen) {
  return Promise.all(optionen.map((o) => {
    const b = bereiten(o)
    return new Promise((fertig) => {
      let ausgabe = ''
      const kind = spawn('bash', b.argumente, { cwd: b.optionen.cwd, env: b.optionen.env, timeout: b.optionen.timeout })
      kind.stdout.on('data', (d) => { ausgabe += d })
      kind.stderr.on('data', (d) => { ausgabe += d })
      kind.on('close', (status) => fertig(auswerten(b, { status, stdout: ausgabe, stderr: ausgabe })))
    })
  }))
}

function pruefeEigenenLauf(lauf, owner) {
  expect(lauf.labels['claude.machine-run']).toBe(owner)
  const projekt = lauf.projekt
  expect(projekt).toMatch(/^parlwin-php-test-[a-z0-9-]+$/)
  expect(projekt).not.toBe('parlwin-php-test')
  let name
  if (lauf.dienst) {
    expect(lauf.composeStart).toEqual(expect.arrayContaining(['--project-directory', lauf.root, '-p', projekt, 'create', '--no-build', '--pull', 'never', 'php-test']))
    expect(lauf.labels).toEqual({ 'claude.machine-run': owner })
    expect(lauf.dienst.init).toBe(true)
    expect(lauf.dienst.user).toBe('somebody')
    expect(lauf.dienst.image).toBe(bild(lauf.root))
    expect(lauf.dienst.command).toEqual(expect.arrayContaining(['--filter', 'ControlTest', '--log-junit', '/test/parlwin/junit.xml']))
    name = lauf.dienst.container_name
  } else {
    expect(lauf.labels['com.docker.compose.project.working_dir']).toBe(lauf.root)
    expect(lauf.start).toContain('--init')
    expect(lauf.start).toContain(bild(lauf.root))
    expect(lauf.start).toEqual(expect.arrayContaining(['--filter', 'ControlTest', '--log-junit', '/test/parlwin/junit.xml']))
    name = lauf.start[lauf.start.indexOf('--name') + 1]
  }
  expect(name).toMatch(/^parlwin-php-test-php-(unit|pdf)-[0-9]+$/)
  expect(lauf.aufrufe.filter(a => a[0] === 'rm')).toEqual([['rm', '-f', name]])
  expect(lauf.aufrufe).toContainEqual(['cp', name + ':/test/parlwin/junit.xml', lauf.junit])
  expect(lauf.aufrufe.flat()).not.toContain('parlwin-php-test-php-pdf-1583555')
}

describe('PHP-Testcontainer gehören zu ihrem eigenen verwalteten Lauf', () => {
  it.each(['', 'fremde-queue'])('verweigert den tatsächlichen Containerstart bei Queue-Zuordnung %j', queueOwner => {
    const lauf = suite({ owner: 'fixture-queue', queueOwner })
    expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(1)
    expect(lauf.ergebnis.stderr).toMatch(/Queue.*Zuordnung|Queue.*Aufrufer/)
    expect(lauf.aufrufe.filter(a => ['start', 'run'].includes(a[0]))).toEqual([])
  })

  it('erhält Dollarzeichen in PHPUnit-Argumenten durch die Compose-Interpolation', () => {
    const lauf = suite({ owner: 'fixture-dollar', filter: 'ControlTest::$erwartung' })
    expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(0)
    expect(lauf.dienst.command).toContain('ControlTest::$$erwartung')
  })

  it('kennzeichnet auch das eigene reguläre Compose-Netz mit seinem tatsächlichen Owner', () => {
    const lauf = suite({ owner: 'fixture-netz' })
    expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(0)
    const config = lauf.aufrufe.find(a => a[0] === 'compose-config')[1]
    expect(config.networks?.default?.labels).toEqual({ 'claude.machine-run': 'fixture-netz' })
  })

  it('erhält vorhandene Container und startet bei einem belegten Namen keinen verwalteten PHP-Test', () => {
    const lauf = suite({ owner: 'fixture-belegt', belegt: true })
    expect(lauf.ergebnis.status).toBe(1)
    expect(lauf.ergebnis.stderr).toContain('wird bereits verwendet')
    expect(lauf.aufrufe.some(a => ['create', 'run', 'start', 'rm'].includes(a[0]) || a.includes('down'))).toBe(false)
  })
  it('verwendet für zwei PHP-Suiten desselben Owners verschiedene Projekte', async () => {
    const [a, b] = await suitenParallel({ owner: 'fixture-parallel' }, { owner: 'fixture-parallel', name: 'php-pdf' })
    pruefeEigenenLauf(a, 'fixture-parallel')
    pruefeEigenenLauf(b, 'fixture-parallel')
    expect(a.projekt).not.toBe(b.projekt)
  })

  for (const auswahl of [false, true]) {
    it(`erstellt den verwalteten PHP-Testcontainer bei ${auswahl ? 'genauer Auswahl' : 'normalem Start'} als regulären Compose-Dienst`, () => {
      const lauf = suite({ owner: 'fixture-compose', auswahl })
      expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(0)
      expect(lauf.aufrufe.some(a => a[0] === 'compose' && a.includes('create'))).toBe(true)
      expect(lauf.aufrufe.some(a => a[0] === 'compose' && a.includes('down'))).toBe(true)
      expect(lauf.aufrufe.some(a => a[0] === 'run' || a[0] === 'create')).toBe(false)
      pruefeEigenenLauf(lauf, 'fixture-compose')
    })
  }

  for (const auswahl of [false, true]) {
    it(`begrenzt den PHP-Testcontainer bei ${auswahl ? 'genauer Auswahl' : 'normalem Start'} auf 3GiB ohne zusätzlichen Swap und eine CPU`, () => {
      const lauf = suite({ owner: 'fixture-grenzen', auswahl })
      expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(0)
      expect(lauf.dienst?.mem_limit || lauf.start[lauf.start.indexOf('--memory') + 1]).toBe('3g')
      expect(lauf.dienst?.memswap_limit || lauf.start[lauf.start.indexOf('--memory-swap') + 1]).toBe('3g')
      expect(String(lauf.dienst?.cpus || lauf.start[lauf.start.indexOf('--cpus') + 1])).toBe('1')
      pruefeEigenenLauf(lauf, 'fixture-grenzen')
    })

    it(`übernimmt die konfigurierten PHP-Ressourcengrenzen bei ${auswahl ? 'genauer Auswahl' : 'normalem Start'}`, () => {
      const lauf = suite({ owner: 'fixture-grenzen-konfiguriert', auswahl, speicher: '2g', cpus: '0.5' })
      expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(0)
      expect(lauf.dienst?.mem_limit || lauf.start[lauf.start.indexOf('--memory') + 1]).toBe('2g')
      expect(lauf.dienst?.memswap_limit || lauf.start[lauf.start.indexOf('--memory-swap') + 1]).toBe('2g')
      expect(String(lauf.dienst?.cpus || lauf.start[lauf.start.indexOf('--cpus') + 1])).toBe('0.5')
      pruefeEigenenLauf(lauf, 'fixture-grenzen-konfiguriert')
    })
  }

  it('kennzeichnet den normalen PHPUnit-Container mit eigenem Projekt, Arbeitsverzeichnis und tatsächlichem Owner', () => {
    const lauf = suite({ owner: 'fixture-unit' })
    expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(0)
    pruefeEigenenLauf(lauf, 'fixture-unit')
  })

  it('kennzeichnet den präzise ausgewählten PDF-Container und erhält create, cp, start und Bericht', () => {
    const lauf = suite({ owner: 'fixture-pdf', name: 'php-pdf', auswahl: true })
    expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(0)
    pruefeEigenenLauf(lauf, 'fixture-pdf')
    expect(lauf.composeStart).toContain('create')
    const name = lauf.dienst.container_name
    expect(lauf.aufrufe).toContainEqual(['cp', lauf.liste, name + ':/test/phpunit-auswahl.txt'])
    expect(lauf.aufrufe).toContainEqual(['start', '--attach', name])
  })

  it('verwendet für verschiedene verwaltete Owner verschiedene Projekte', async () => {
    const [a, b] = await suitenParallel({ owner: 'fixture-owner-a' }, { owner: 'fixture-owner-b' })
    pruefeEigenenLauf(a, 'fixture-owner-a')
    pruefeEigenenLauf(b, 'fixture-owner-b')
    expect(a.projekt).not.toBe(b.projekt)
  })

  it('erhält den ursprünglichen direkten Aufruf mit Standardimage, Namen, automatischem Bau und Bericht', () => {
    const lauf = suite({ gebaut: false })
    expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(0)
    expect(lauf.labels).toEqual({})
    expect(lauf.start[lauf.start.indexOf('--name') + 1]).toMatch(/^parlwin-php-test-php-unit-[0-9]+$/)
    expect(lauf.start).toContain(bild(lauf.root))
    expect(lauf.aufrufe[0]).toEqual(['compose', '--file', 'tests/docker-compose.php-test.yml', 'build', 'php-test'])
    // Die Fixture ist eine Kopie ohne .git: Das Skript räumt das Image auf, das es selbst gebaut hat.
    expect(lauf.aufrufe).toContainEqual(['image', 'ls', '--quiet', '--filter', 'reference=' + bild(lauf.root)])
  })

  it('lässt im Haupt-Checkout das selbst gebaute Image als Cache stehen', () => {
    const lauf = suite({ gebaut: false, haupt: true })
    expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(0)
    expect(lauf.aufrufe[0]).toEqual(['compose', '--file', 'tests/docker-compose.php-test.yml', 'build', 'php-test'])
    expect(lauf.aufrufe.some(a => a[0] === 'image'), 'im Haupt-Checkout bleibt das Image').toBe(false)
  })

  it('räumt in einer Kopie kein Image auf, das es nicht selbst gebaut hat', () => {
    const lauf = suite({ owner: 'fixture-fremdes-bild' })
    expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(0)
    expect(lauf.aufrufe.some(a => a[0] === 'image')).toBe(false)
  })

  it('erhält einen fehlgeschlagenen PHPUnit-Exitcode und räumt ausschliesslich den eigenen Container auf', () => {
    const lauf = suite({ owner: 'fixture-failure', code: 17 })
    expect(lauf.ergebnis.status, lauf.ergebnis.stderr).toBe(17)
    pruefeEigenenLauf(lauf, 'fixture-failure')
  })
})
