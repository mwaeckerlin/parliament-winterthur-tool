// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const verzeichnisse = []
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  for (const dir of verzeichnisse.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

it('jede JS-Phase besitzt eine eigene Git-Wurzel, erhält Indexmodi und kopiert ihre tatsächliche vollständige Quelle erneut', async () => {
  const app = process.cwd()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-js-git-'))
  verzeichnisse.push(dir)
  const privat = path.join(dir, 'projekt')
  fs.mkdirSync(path.join(privat, 'tests/regression'), { recursive: true })
  fs.mkdirSync(path.join(privat, 'parlwin/vendor'), { recursive: true })
  fs.copyFileSync(path.join(app, 'tests/regression.mjs'), path.join(privat, 'tests/regression.mjs'))
  for (const name of fs.readdirSync(path.join(app, 'tests/regression')).filter(name => name.endsWith('.mjs'))) {
    fs.copyFileSync(path.join(app, 'tests/regression', name), path.join(privat, 'tests/regression', name))
  }
  fs.symlinkSync(fs.realpathSync(path.join(app, 'node_modules')), path.join(privat, 'node_modules'))
  fs.writeFileSync(path.join(privat, '.gitignore'), '/node_modules\n/parlwin/vendor/\n/tests/.regression/\n')
  fs.writeFileSync(path.join(privat, '.gitattributes'), '* filter=foreign text eol=crlf ident\n')
  fs.writeFileSync(path.join(privat, 'tests/run-all.sh'), '#!/usr/bin/env bash\nexec node tests/phase-probe.mjs\n', { mode: 0o755 })
  fs.chmodSync(path.join(privat, 'tests/run-all.sh'), 0o755)
  fs.writeFileSync(path.join(privat, 'tests/phase-probe.mjs'), `
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { projektKopie, kopiePruefen } from './regression/kopie.mjs'
import { gitDateien } from './regression/hash.mjs'
const id = 'js:phase-probe::eigene Git-Wurzel'
console.log('##VTJ ' + JSON.stringify({ ereignis: 'beginn', id }))
try {
  const root = fs.realpathSync(process.cwd())
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', timeout: 5000, maxBuffer: 4 * 1024 * 1024 })
    assert.equal(result.error, undefined, result.error?.stack)
    assert.equal(result.status, 0, result.stderr)
    return result.stdout.trim()
  }
  assert.equal(git('rev-parse', '--show-toplevel'), root)
  assert.equal(git('remote'), '')
  assert(!fs.existsSync('.git/foreign-template'))
  assert.equal(git('ls-files', '--stage', '--', 'tests/run-all.sh').split(' ')[0], '100755')
  assert.equal(git('show', ':tests/run-all.sh') + '\\n', fs.readFileSync('tests/run-all.sh', 'utf8'))
  assert(fs.lstatSync('node_modules').isSymbolicLink())
  assert.equal(fs.realpathSync('node_modules'), ${JSON.stringify(fs.realpathSync(path.join(app, 'node_modules')))})
  const names = gitDateien()
  assert(names.includes('tests/phase-probe.mjs'))
  assert(!names.some(name => name === 'node_modules' || name.startsWith('node_modules/')))
  const nested = path.join(root, 'tests/.regression/erneut')
  const manifest = projektKopie(nested)
  kopiePruefen(manifest)
  assert.deepEqual(manifest.map(entry => entry.datei).sort(), [...names].sort())
  for (const entry of manifest) {
    assert.deepEqual(fs.readFileSync(entry.geladen), fs.readFileSync(entry.quelle))
    assert.equal(fs.statSync(entry.geladen).mode & 0o777, fs.statSync(entry.quelle).mode & 0o777)
  }
  assert.equal(fs.statSync(path.join(nested, 'tests/run-all.sh')).mode & 0o777, 0o755)
  fs.rmSync(nested, { recursive: true })
  console.log('##VTJ ' + JSON.stringify({ ereignis: 'ende', id, ergebnis: 'bestanden' }))
} catch (error) {
  console.log('##VTJ ' + JSON.stringify({ ereignis: 'ende', id, ergebnis: 'rot', fehler: [error.stack] }))
  process.exitCode = 1
}
`)
  const gitEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_COUNT: '0' }
  for (const args of [['init', '--quiet', '--template='], ['config', 'core.fileMode', 'true']]) {
    const r = spawnSync('git', args, { cwd: privat, env: gitEnv, encoding: 'utf8', timeout: 5000, maxBuffer: 4 * 1024 * 1024 })
    expect(r.error).toBeUndefined()
    expect(r.status, r.stderr).toBe(0)
  }
  fs.mkdirSync(path.join(privat, '.git/info'), { recursive: true })
  fs.writeFileSync(path.join(privat, '.git/info/attributes'), '* -text -filter -ident -eol\n')
  const added = spawnSync('git', ['add', '--', '.'], { cwd: privat, env: gitEnv, encoding: 'utf8', timeout: 5000, maxBuffer: 4 * 1024 * 1024 })
  expect(added.error).toBeUndefined()
  expect(added.status, added.stderr).toBe(0)
  const initialIndex = spawnSync('git', ['ls-files', '--stage', '--', 'node_modules', 'tests/run-all.sh'], { cwd: privat, env: gitEnv, encoding: 'utf8', timeout: 5000, maxBuffer: 4 * 1024 * 1024 })
  expect(initialIndex.error).toBeUndefined()
  expect(initialIndex.status, initialIndex.stderr).toBe(0)
  expect(initialIndex.stdout).not.toContain('node_modules')
  expect(initialIndex.stdout.trim()).toMatch(/^100755 [a-f0-9]+ 0\ttests\/run-all\.sh$/)
  const poison = path.join(dir, 'foreign-config')
  const touched = path.join(dir, 'foreign-effect')
  const filter = path.join(dir, 'foreign-filter')
  fs.writeFileSync(filter, '#!/usr/bin/env bash\nprintf affected > ' + JSON.stringify(touched) + '\nexit 99\n', { mode: 0o755 })
  const hooks = path.join(dir, 'foreign-hooks')
  const template = path.join(dir, 'foreign-template')
  fs.mkdirSync(hooks)
  fs.mkdirSync(template)
  fs.copyFileSync(filter, path.join(hooks, 'post-index-change'))
  fs.chmodSync(path.join(hooks, 'post-index-change'), 0o755)
  fs.writeFileSync(path.join(template, 'foreign-template'), 'foreign template')
  fs.writeFileSync(poison, '[core]\n\tfileMode = false\n\thooksPath = ' + hooks + '\n[init]\n\ttemplateDir = ' + template + '\n[filter "foreign"]\n\trequired = true\n\tclean = ' + filter + '\n')
  vi.stubEnv('GIT_CONFIG_GLOBAL', poison)
  vi.stubEnv('PARLWIN_REGRESSION_ABLAGE', path.join(privat, 'tests/.regression/lauf'))
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.resetModules()
  const m = await import(/* @vite-ignore */ pathToFileURL(path.join(privat, 'tests/regression.mjs')).href)
  m.abh.quellIdentitaet = () => 'eigene Fixture'
  m.abh.laufzeitIdentitaet = () => 'eigene JS-Fixture'
  const aufrufe = []
  m.abh.ausfuehren = async (command, args, options = {}) => {
    expect(['git', 'bash']).toContain(command)
    const result = spawnSync(command, args, { cwd: options.cwd, env: { ...process.env, ...options.env }, encoding: 'utf8', timeout: 10000, maxBuffer: 4 * 1024 * 1024 })
    aufrufe.push({ command, args, cwd: options.cwd, stdout: result.stdout, stderr: result.stderr, code: result.status, error: result.error?.stack })
    if (options.protokoll) {
      fs.mkdirSync(path.dirname(options.protokoll), { recursive: true })
      fs.appendFileSync(options.protokoll, (result.stdout || '') + (result.stderr || ''))
    }
    for (const channel of ['stdout', 'stderr']) {
      for (const line of (result[channel] || '').split('\n').filter(Boolean)) options.zeile?.(line, channel)
    }
    if (result.error) throw result.error
    return { code: result.status ?? 1, signal: result.signal }
  }
  const plan = path.join(dir, 'plan.json')
  fs.writeFileSync(plan, JSON.stringify({ name: 'JS-Git-Kontext', schalter: [], phasen: [
    { name: 'eins', vitest: {}, gruen: ['js:phase-probe::eigene Git-Wurzel', 'js:gruppe'] },
    { name: 'zwei', vitest: {}, gruen: ['js:phase-probe::eigene Git-Wurzel', 'js:gruppe'] },
  ] }))
  const sauber = await m.doppelpruefung(plan, {}, { quelle: 'eigene Fixture' })
  const stand = JSON.parse(fs.readFileSync(path.join(privat, 'tests/.regression/lauf/doppelpruefung-ergebnis.json'), 'utf8'))
  expect(sauber, JSON.stringify({ stand, aufrufe })).toBe(true)
  expect(stand.phasen).toHaveLength(2)
  expect(stand.phasen.map(phase => phase.befunde)).toEqual([[], []])
  expect(fs.existsSync(touched)).toBe(false)
  const finalRoot = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: privat, env: gitEnv, encoding: 'utf8', timeout: 5000, maxBuffer: 4 * 1024 * 1024 })
  expect(finalRoot.error).toBeUndefined()
  expect(finalRoot.status, finalRoot.stderr).toBe(0)
  expect(finalRoot.stdout.trim()).toBe(privat)
}, 40000)
