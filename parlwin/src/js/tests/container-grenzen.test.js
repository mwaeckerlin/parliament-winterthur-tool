// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
const ablagen = []

function projekt() {
  const base = path.join(quelle, 'tests/.regression')
  fs.mkdirSync(base, { recursive: true })
  const dir = fs.mkdtempSync(path.join(base, 'grenzen-fixture-'))
  ablagen.push(dir)
  const root = path.join(dir, 'project')
  fs.mkdirSync(path.join(root, 'tests/regression'), { recursive: true })
  fs.mkdirSync(path.join(root, 'tests/.regression'))
  for (const file of ['php-container.mjs', 'ressourcen.mjs']) fs.copyFileSync(path.join(quelle, 'tests/regression', file), path.join(root, 'tests/regression', file))
  fs.copyFileSync(path.join(quelle, 'tests/php-suite.sh'), path.join(root, 'tests/php-suite.sh'))
  fs.copyFileSync(path.join(quelle, 'tests/stack.sh'), path.join(root, 'tests/stack.sh'))
  const log = path.join(dir, 'docker.jsonl')
  fs.writeFileSync(path.join(dir, 'docker'), `#!${process.execPath}\nconst fs = require('node:fs')\nconst args = process.argv.slice(2)\nfs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n')\nif (args.includes('--cidfile')) fs.writeFileSync(args[args.indexOf('--cidfile') + 1], 'a'.repeat(64))\nprocess.exit(0)\n`, { mode: 0o700 })
  const env = { ...process.env, PATH: dir + path.delimiter + process.env.PATH, PACTA_LOCK_HOLDER_MACHINE: 'fixture-grenzen', MACHINE_LOCK_DOCKER_OWNER: '', PARLWIN_TEST_CONTAINER_PREFIX: '', PARLWIN_TEST_PROJECT_PREFIX: '', PARLWIN_TEST_IMAGE: '', PARLWIN_TEST_ENTRYPOINT: '', PARLWIN_TEST_WORKDIR: '', PARLWIN_TEST_USER: '', PARLWIN_TEST_ENV_JSON: '', PARLWIN_TEST_SERVICE_SPEC: '', PARLWIN_TEST_NETWORK_MODE: '', PARLWIN_TEST_INHERIT_COMMAND: '0', PARLWIN_PHP_TEST_GEBAUT: '1', PARLWIN_REGRESSION_INTERN: '1' }
  return { root, dir, log, env }
}

function konfiguration(memory, swap, cpus) {
  const f = projekt()
  const args = [path.join(f.root, 'tests/regression/php-container.mjs'), 'parlwin-php-test-' + 'a'.repeat(24), 'parlwin-php-test-grenzen', 'fixture-image', '--memory', memory, '--memory-swap', swap, '--cpus', cpus, '--', 'true']
  const result = spawnSync(process.execPath, args, { cwd: f.root, env: f.env, encoding: 'utf8', timeout: 15000 })
  expect(result.error).toBeUndefined()
  return { ...result, root: f.root }
}

afterEach(() => { for (const dir of ablagen.splice(0)) fs.rmSync(dir, { recursive: true, force: true }) })

describe('Positive RAM-Grenzen im tatsächlichen generischen Konstruktor', () => {
  it.each([
    ['0', '0'],
    ['-1', '-1'],
    ['unbounded', 'unbounded'],
    ['3g', '4g'],
  ])('verweigert RAM %s und Swap %s vor jeder Compose-Ablage', (memory, swap) => {
    const r = konfiguration(memory, swap, '1')
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/Speichergrenze|Swap/)
    expect(r.stdout).toBe('')
    expect(fs.readdirSync(path.join(r.root, 'tests/.regression'))).toEqual([])
  })

  it.each(['0', 'NaN'])('erhält die bestehende Verweigerung einer ungültigen CPU-Grenze %s', cpus => {
    const r = konfiguration('3g', '3g', cpus)
    expect(r.status).not.toBe(0)
    expect(r.stdout).toBe('')
    expect(fs.readdirSync(path.join(r.root, 'tests/.regression'))).toEqual([])
  })

  it.each([['3g', '1'], ['2g', '0.5']])('erhält RAM %s ohne zusätzlichen Swap und CPU %s', (memory, cpus) => {
    const r = konfiguration(memory, memory, cpus)
    expect(r.status, r.stderr).toBe(0)
    const service = JSON.parse(fs.readFileSync(r.stdout.trim(), 'utf8')).services['php-test']
    expect(service.mem_limit).toBe(memory)
    expect(service.memswap_limit).toBe(memory)
    expect(service.cpus).toBe(Number(cpus))
  })

  it('verweigert RAM null auch am direkten menschlichen PHP-Shellpfad vor Docker', () => {
    const f = projekt()
    const r = spawnSync('bash', [path.join(f.root, 'tests/php-suite.sh'), 'grenzen-fixture', '--', '--list-tests'], { cwd: f.root, env: { ...f.env, PACTA_LOCK_HOLDER_MACHINE: '', PARLWIN_PHP_TEST_MEMORY_LIMIT: '0', PARLWIN_PHP_TEST_CPUS: '1' }, encoding: 'utf8', timeout: 15000 })
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain('Speichergrenze')
    expect(fs.existsSync(f.log) ? fs.readFileSync(f.log, 'utf8') : '').toBe('')
    expect(fs.readdirSync(path.join(f.root, 'tests/.regression'))).toEqual([])
  })
})

describe('RAM-Grenzen am vorhandenen Quellen-Gate ohne Queue-Owner', () => {
  it.each(['0', 'unbounded'])('verweigert die Quellen-RAM-Grenze %s auch vor dem menschlichen Start', memory => {
    const f = projekt()
    const r = spawnSync(process.execPath, [path.join(quelle, 'tests/regression/quelle-container.mjs'), '--gate', 'runtime'], { cwd: quelle, env: { ...f.env, PARLWIN_REGRESSION_ABLAGE: path.join(f.root, 'tests/.regression'), PACTA_LOCK_HOLDER_MACHINE: '', PARLWIN_QUELLE_MEMORY_LIMIT: memory, PARLWIN_CURL_MEMORY_LIMIT: '64m', PARLWIN_QUELLE_TEST_CPUS: '1' }, encoding: 'utf8', timeout: 15000 })
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain('Speichergrenze')
  })

  it('erhält positive Quellen- und Curl-Grenzen für den menschlichen Start', () => {
    const f = projekt()
    const r = spawnSync(process.execPath, [path.join(quelle, 'tests/regression/quelle-container.mjs'), '--gate', 'runtime'], { cwd: quelle, env: { ...f.env, PARLWIN_REGRESSION_ABLAGE: path.join(f.root, 'tests/.regression'), PACTA_LOCK_HOLDER_MACHINE: '', PARLWIN_QUELLE_MEMORY_LIMIT: '64m', PARLWIN_CURL_MEMORY_LIMIT: '64m', PARLWIN_QUELLE_TEST_CPUS: '0.5' }, encoding: 'utf8', timeout: 15000 })
    expect(r.error).toBeUndefined()
    expect(r.status, r.stderr).toBe(0)
  })
})
