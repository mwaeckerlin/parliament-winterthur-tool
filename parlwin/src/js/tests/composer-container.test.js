import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
if (!quelle || !path.isAbsolute(quelle)) throw Error('Die private Quellvariante fehlt')
const ablagen = []

function aufruf({ owner = 'private-composer-fixture', code = 0, dollar = false } = {}) {
  fs.mkdirSync(path.join(quelle, 'tests/.regression'), { recursive: true })
  const dir = fs.mkdtempSync(path.join(quelle, 'tests/.regression/composer-fixture-'))
  ablagen.push(dir)
  const log = path.join(dir, 'docker.jsonl')
  const config = path.join(dir, 'effective.json')
  // Die Queue registriert das Compose-Projekt des Laufs; die Attrappe von docker trägt es in den Ressourcenstand ein.
  const fixtureHome = path.join(dir, 'fixture-home')
  const queue = path.join(fixtureHome, '.claude', 'locks', 'runs', owner.replace(/[^A-Za-z0-9._-]/g, '_') + '.json')
  fs.mkdirSync(path.dirname(queue), { recursive: true })
  fs.writeFileSync(queue, JSON.stringify({ who: owner, dir: quelle, pid: process.pid, projects: [] }))
  const preload = path.join(dir, 'fixture-home.cjs')
  fs.writeFileSync(preload, 'require("node:os").homedir = () => ' + JSON.stringify(fixtureHome) + '\nrequire("node:module").syncBuiltinESMExports()\n')
  fs.writeFileSync(path.join(dir, 'docker'), `#!${process.execPath}\n` + String.raw`
const fs = require('node:fs')
const a = process.argv.slice(2)
fs.appendFileSync(process.env.FIXTURE_LOG, JSON.stringify(a) + '\n')
if (a[0] === 'compose' && a.includes('config')) {
  console.log(JSON.stringify({ services: { 'composer-audit': { image: 'fixture-composer:local', user: 'somebody', working_dir: '/deps', environment: { COMPOSER_HOME: process.env.FIXTURE_DOLLAR === '1' ? '/tmp/$$composer' : '/tmp/composer' }, command: ['composer', 'audit', '--no-dev', '--locked', '--no-interaction'], mem_limit: 3221225472, memswap_limit: 3221225472, cpus: 1, networks: { default: null } } } }))
  process.exit(0)
}
if (a[0] === 'compose' && a.includes('create')) {
  const file = a[a.indexOf('--file') + 1]
  const value = JSON.parse(fs.readFileSync(file, 'utf8'))
  fs.writeFileSync(process.env.FIXTURE_CONFIG, JSON.stringify(value))
  const record = JSON.parse(fs.readFileSync(process.env.FIXTURE_QUEUE, 'utf8'))
  record.projects.push(value.name)
  fs.writeFileSync(process.env.FIXTURE_QUEUE, JSON.stringify(record))
  process.exit(0)
}
if (a[0] === 'inspect') {
  if (a.includes('{{.State.ExitCode}}')) console.log(process.env.FIXTURE_EXIT)
  else {
    const value = JSON.parse(fs.readFileSync(process.env.FIXTURE_CONFIG, 'utf8'))
    const service = value.services['php-test']
    const state = { Running: false, Paused: false, ExitCode: Number(process.env.FIXTURE_EXIT), OOMKilled: false, Error: '' }
    if (a.includes('{{json .State}}')) console.log(JSON.stringify(state))
    else console.log(JSON.stringify([{ Id: '1'.repeat(64), Config: { Labels: { ...service.labels, 'com.docker.compose.project': value.name, 'com.docker.compose.project.working_dir': process.cwd(), 'com.docker.compose.config-hash': 'fixture-compose-generated', 'com.docker.compose.oneoff': 'False' } }, State: state }]))
  }
  process.exit(0)
}
if (a[0] === 'image') { console.log('somebody'); process.exit(0) }
if (a[0] === 'start' || a[0] === 'compose' && a.includes('run')) process.exit(Number(process.env.FIXTURE_EXIT))
process.exit(0)
`, { mode: 0o700 })
  const env = { ...process.env, PATH: dir + path.delimiter + process.env.PATH, FIXTURE_LOG: log, FIXTURE_CONFIG: config, FIXTURE_EXIT: String(code), FIXTURE_DOLLAR: dollar ? '1' : '0', PACTA_LOCK_HOLDER_MACHINE: owner, MACHINE_LOCK_DOCKER_OWNER: owner, NODE_OPTIONS: ((process.env.NODE_OPTIONS || '') + ' --require=' + preload).trim(), FIXTURE_QUEUE: queue, PARLWIN_REGRESSION_INTERN: '1', PARLWIN_PHP_TEST_GEBAUT: '1', PARLWIN_PHP_AUSWAHL_DATEI: '', PARLWIN_JUNIT_DIR: path.join(dir, 'junit'), PARLWIN_REGRESSION_ABLAGE: path.join(dir, 'output'), PARLWIN_PHP_TEST_MEMORY_LIMIT: '3g', PARLWIN_PHP_TEST_CPUS: '1' }
  const result = spawnSync('bash', [path.join(quelle, 'tests/run-all.sh'), 'composer-audit'], { cwd: quelle, env, encoding: 'utf8', timeout: 20_000 })
  return { ...result, aufrufe: fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse) : [], config: fs.existsSync(config) ? JSON.parse(fs.readFileSync(config, 'utf8')) : null, junit: fs.existsSync(path.join(dir, 'junit/composer-audit.xml')) ? fs.readFileSync(path.join(dir, 'junit/composer-audit.xml'), 'utf8') : '' }
}

afterEach(() => { for (const dir of ablagen.splice(0)) fs.rmSync(dir, { recursive: true, force: true }) })

describe('Composer-Audit im regulären eigenen Compose-Dienst', () => {
  it('erstellt einen verwalteten regulären Dienst und verwendet keinen Compose-Oneoff', () => {
    const r = aufruf()
    expect(r.error).toBeUndefined()
    expect(r.status, r.stdout + r.stderr).toBe(0)
    expect(r.aufrufe.some((a) => a[0] === 'compose' && a.includes('create'))).toBe(true)
    expect(r.aufrufe.some((a) => a[0] === 'compose' && a.includes('run'))).toBe(false)
    expect(r.config).not.toBeNull()
    expect(r.config.services['php-test'].labels).toEqual({ 'claude.machine-run': 'private-composer-fixture' })
    expect(r.config.networks.default.labels).toEqual({ 'claude.machine-run': 'private-composer-fixture' })
  })

  it('erhält tatsächliche Compose-Einstellungen, Kommando, Benutzer und Ressourcengrenzen', () => {
    const r = aufruf()
    expect(r.error).toBeUndefined()
    expect(r.status, r.stdout + r.stderr).toBe(0)
    expect(r.config).not.toBeNull()
    expect(r.config.services['php-test']).toMatchObject({ image: 'fixture-composer:local', user: 'somebody', working_dir: '/deps', environment: { COMPOSER_HOME: '/tmp/composer' }, command: ['composer', 'audit', '--no-dev', '--locked', '--no-interaction'], mem_limit: 3221225472, memswap_limit: 3221225472, cpus: 1 })
  })

  it('erhält den tatsächlichen fehlgeschlagenen Audit-Exitcode im Bericht', () => {
    const r = aufruf({ code: 17 })
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.junit).toContain('Exit-Code 17')
  })

  it('erhält den bisherigen menschlichen Compose-Aufruf ohne Queue-Owner', () => {
    const r = aufruf({ owner: '' })
    expect(r.error).toBeUndefined()
    expect(r.status, r.stdout + r.stderr).toBe(0)
    expect(r.aufrufe.some((a) => a[0] === 'compose' && a.includes('run'))).toBe(true)
    expect(r.config).toBeNull()
  })

  it('übernimmt den kanonischen Dollar-Schutz des tatsächlichen Compose-Exports genau einmal', () => {
    const r = aufruf({ dollar: true })
    expect(r.error).toBeUndefined()
    expect(r.status, r.stdout + r.stderr).toBe(0)
    expect(r.config).not.toBeNull()
    expect(r.config.services['php-test'].environment.COMPOSER_HOME).toBe('/tmp/$$composer')
  })
})
