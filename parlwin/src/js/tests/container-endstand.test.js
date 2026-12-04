import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
const ablagen = []

function fixture({ state = { ExitCode: 0, OOMKilled: false, Error: '' }, delay = 0, spec, helperName = 'php-container.mjs', eigenesProjekt = false, environment = '' } = {}) {
  const base = path.join(quelle, 'tests/.regression')
  fs.mkdirSync(base, { recursive: true })
  const dir = fs.mkdtempSync(path.join(base, 'endstand-fixture-'))
  ablagen.push(dir)
  const docker = `#!${process.execPath}\nconst state = ${JSON.stringify(state)}\nsetTimeout(() => { if (process.argv.includes('inspect')) process.stdout.write(JSON.stringify(process.argv[2] === 'container' ? { State: state } : state)); process.exit(0) }, ${delay})\n`
  fs.writeFileSync(path.join(dir, 'docker'), docker, { mode: 0o700 })
  const env = { ...process.env, PATH: dir + path.delimiter + process.env.PATH, PARLWIN_REGRESSION_ABLAGE: path.join(dir, 'output'), PACTA_LOCK_HOLDER_MACHINE: 'fixture-endstand', PARLWIN_TEST_DOCKER_TIMEOUT_MS: delay ? '100' : '30000', PARLWIN_TEST_CONTAINER_PREFIX: '', PARLWIN_TEST_PROJECT_PREFIX: '', PARLWIN_TEST_ENTRYPOINT: '', PARLWIN_TEST_WORKDIR: '', PARLWIN_TEST_USER: '', PARLWIN_TEST_ENV_JSON: environment, PARLWIN_TEST_SERVICE_SPEC: spec ? JSON.stringify(spec) : '', PARLWIN_TEST_NETWORK_MODE: '', PARLWIN_TEST_INHERIT_COMMAND: '0' }
  let helper = path.join(quelle, 'tests/regression', helperName)
  const project = eigenesProjekt ? path.join(dir, 'project') : quelle
  if (eigenesProjekt) {
    const target = path.join(project, 'tests/regression', helperName)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.mkdirSync(path.join(project, 'tests/.regression'))
    fs.copyFileSync(helper, target)
    const resources = path.join(quelle, 'tests/regression/ressourcen.mjs')
    if (fs.existsSync(resources)) fs.copyFileSync(resources, path.join(project, 'tests/regression/ressourcen.mjs'))
    helper = target
  }
  const run = args => spawnSync(process.execPath, [helper, ...args], { cwd: project, env, encoding: 'utf8', timeout: 15_000 })
  run.ablage = path.join(project, 'tests/.regression')
  run.ausgabe = path.join(dir, 'output')
  return run
}

afterEach(() => { for (const dir of ablagen.splice(0)) fs.rmSync(dir, { recursive: true, force: true }) })

describe('Tatsächlicher gemeinsamer Container-Endstand', () => {
  it('meldet OOM auch bei ExitCode null nach Ausgabe des gemessenen Endstands als Fehler', () => {
    const r = fixture({ state: { ExitCode: 0, OOMKilled: true, Error: '' } })(['--state', 'parlwin-php-test-endstand'])
    expect(r.error).toBeUndefined()
    expect(r.stdout).toContain('"OOMKilled":true')
    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain('OOMKilled=true')
  })

  it('meldet den tatsächlichen Runtimefehler nach Ausgabe des Endstands als Fehler', () => {
    const r = fixture({ state: { ExitCode: 125, OOMKilled: false, Error: 'runtime fixture failure' } })(['--state', 'parlwin-php-test-endstand'])
    expect(r.error).toBeUndefined()
    expect(r.stdout).toContain('runtime fixture failure')
    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain('runtime fixture failure')
  })

  it('erhält den gesondert ausgewerteten ExitCode eines beendeten Programms', () => {
    const r = fixture({ state: { ExitCode: 17, OOMKilled: false, Error: '' } })(['--state', 'parlwin-php-test-endstand'])
    expect(r.error).toBeUndefined()
    expect(r.status, r.stderr).toBe(0)
    expect(r.stdout).toContain('"ExitCode":17')
  })

  it('wertet das fehlende Programm als nicht vorhanden, ob die Laufzeit oder der Init-Prozess es meldet', () => {
    const run = fixture({ state: { ExitCode: 127, OOMKilled: false, Error: '' } })
    fs.mkdirSync(run.ausgabe, { recursive: true })
    const mitInit = path.join(run.ausgabe, 'init.log')
    fs.writeFileSync(mitInit, '##CONTAINER_STATE {"ExitCode":127,"OOMKilled":false,"Error":""}\n[FATAL tini (8)] exec /bin/sh failed: No such file or directory\n')
    expect(run(['--image-result', '127', '/bin/sh', mitInit]).status).toBe(127)
    const anderesProgramm = path.join(run.ausgabe, 'anders.log')
    fs.writeFileSync(anderesProgramm, '##CONTAINER_STATE {"ExitCode":127,"OOMKilled":false,"Error":""}\n[FATAL tini (8)] exec /bin/bash failed: No such file or directory\n')
    expect(run(['--image-result', '127', '/bin/sh', anderesProgramm]).status).toBe(1)
    const ohneInit = path.join(run.ausgabe, 'ohne.log')
    fs.writeFileSync(ohneInit, '##CONTAINER_STATE {"ExitCode":127,"OOMKilled":false,"Error":""}\n')
    expect(run(['--image-result', '127', '/bin/sh', ohneInit]).status).toBe(1)
  })

  it('beendet einen eigenen blockierten Docker-Client innerhalb der konfigurierten Frist', () => {
    const r = fixture({ delay: 600 })(['--state', 'parlwin-php-test-endstand'])
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.stdout).not.toContain('##CONTAINER_STATE')
    expect(r.stderr).toContain('ETIMEDOUT')
  })

  it('beendet auch den eigenen Docker-Client des Quellen-Endstands innerhalb der Frist', () => {
    const r = fixture({ delay: 600, helperName: 'quelle-container.mjs' })(['--state-if-present', 'a'.repeat(64)])
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.stdout).not.toContain('##CONTAINER_STATE')
    expect(r.stderr).toContain('ETIMEDOUT')
  })

  it('verweigert eine Compose-Spezifikation mit anderem Image als dem geprüften CLI-Image', () => {
    const spec = { image: 'other-image', user: 'somebody', mem_limit: 3221225472, memswap_limit: 3221225472, cpus: 1 }
    const run = fixture({ spec, eigenesProjekt: true })
    const vorher = fs.readdirSync(run.ablage).filter(name => name.startsWith('php-compose-'))
    const r = run(['parlwin-php-test-' + 'a'.repeat(24), 'parlwin-php-test-endstand', 'checked-image', '--memory', '3g', '--memory-swap', '3g', '--cpus', '1', '--', 'true'])
    try {
      expect(r.error).toBeUndefined()
      expect(r.status).not.toBe(0)
      expect(r.stderr).toContain('Image')
      expect(r.stdout).toBe('')
      expect(fs.readdirSync(run.ablage).filter(name => name.startsWith('php-compose-'))).toEqual(vorher)
    } finally {
      if (r.status === 0 && r.stdout.trim()) {
        const file = r.stdout.trim()
        fs.unlinkSync(file)
        fs.rmdirSync(path.dirname(file))
      }
    }
  })

  it('hinterlässt nach ungültiger ENV-Konfiguration bei identischem Image keine Compose-Ablage', () => {
    const spec = { image: 'checked-image', user: 'somebody', mem_limit: 3221225472, memswap_limit: 3221225472, cpus: 1 }
    const run = fixture({ spec, eigenesProjekt: true, environment: '[]' })
    const vorher = fs.readdirSync(run.ablage).filter(name => name.startsWith('php-compose-'))
    const r = run(['parlwin-php-test-' + 'a'.repeat(24), 'parlwin-php-test-endstand', 'checked-image', '--memory', '3g', '--memory-swap', '3g', '--cpus', '1', '--', 'true'])
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain('Testumgebung ist ungültig')
    expect(r.stdout).toBe('')
    expect(fs.readdirSync(run.ablage).filter(name => name.startsWith('php-compose-'))).toEqual(vorher)
  })
})
