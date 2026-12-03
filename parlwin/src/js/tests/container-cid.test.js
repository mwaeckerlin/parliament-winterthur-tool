import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
if (!quelle || !path.isAbsolute(quelle)) throw Error('Die private Quellvariante fehlt')
const ablagen = []
const cidAblagen = []

function aufruf({ code = 17, collision = false, invalid = false } = {}) {
  fs.mkdirSync(path.join(quelle, 'tests/.regression'), { recursive: true })
  const dir = fs.mkdtempSync(path.join(quelle, 'tests/.regression/cid-fixture-'))
  ablagen.push(dir)
  const log = path.join(dir, 'docker.jsonl')
  fs.writeFileSync(path.join(dir, 'docker'), `#!${process.execPath}\n` + String.raw`
const fs = require('node:fs')
const a = process.argv.slice(2)
fs.appendFileSync(process.env.FIXTURE_LOG, JSON.stringify(a) + '\n')
if (a[0] === 'run' || a[0] === 'create') {
  if (process.env.FIXTURE_COLLISION === '1') process.exit(125)
  const i = a.indexOf('--cidfile')
  if (i !== -1) fs.writeFileSync(a[i + 1], process.env.FIXTURE_INVALID === '1' ? 'invalid' : '1'.repeat(64), { flag: 'wx' })
  process.exit(a[0] === 'create' ? 0 : Number(process.env.FIXTURE_EXIT))
}
if (a[0] === 'start') process.exit(Number(process.env.FIXTURE_EXIT))
if (a[0] === 'inspect') console.log(process.env.FIXTURE_EXIT)
process.exit(0)
`, { mode: 0o700 })
  const env = { ...process.env, PATH: dir + path.delimiter + process.env.PATH, FIXTURE_LOG: log, FIXTURE_EXIT: String(code), FIXTURE_COLLISION: collision ? '1' : '0', FIXTURE_INVALID: invalid ? '1' : '0', PACTA_LOCK_HOLDER_MACHINE: '', MACHINE_LOCK_DOCKER_OWNER: '', PARLWIN_TEST_IMAGE: '', PARLWIN_TEST_USER: '', PARLWIN_TEST_ENTRYPOINT: '', PARLWIN_TEST_ENV_JSON: '', PARLWIN_PHP_TEST_GEBAUT: '1', PARLWIN_PHP_AUSWAHL_DATEI: '', PARLWIN_REGRESSION_INTERN: '1' }
  const result = spawnSync('bash', [path.join(quelle, 'tests/php-suite.sh'), 'cid-fixture', path.join(dir, 'junit.xml'), '--', '--list-tests'], { env, cwd: quelle, encoding: 'utf8', timeout: 15_000 })
  const aufrufe = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse) : []
  for (const args of aufrufe.filter(args => args.includes('--cidfile'))) cidAblagen.push(args[args.indexOf('--cidfile') + 1])
  return { ...result, aufrufe }
}

afterEach(() => {
  for (const file of new Set(cidAblagen.splice(0))) {
    const dir = path.dirname(file)
    if (path.dirname(dir) !== path.join(quelle, 'tests/.regression') || !path.basename(dir).startsWith('php-cid-') || path.basename(file) !== 'container.id') throw Error('Die CID-Fixture liegt ausserhalb ihrer eigenen Ablage')
    if (!fs.existsSync(dir)) continue
    if (fs.realpathSync(dir) !== dir || fs.statSync(dir).uid !== process.getuid()) throw Error('Die CID-Fixture gehört einem anderen Aufrufer')
    if (fs.existsSync(file)) fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
  for (const dir of ablagen.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('Direkter Containerstart mit tatsächlichem Erstellungsnachweis', () => {
  it('entfernt nach einem belegten Namen keinen fremden Container', () => {
    const r = aufruf({ code: 125, collision: true })
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.aufrufe.filter((a) => a[0] === 'rm')).toEqual([])
    expect(r.aufrufe.filter((a) => a[0] === 'cp')).toEqual([])
  })

  it('erhält Exit 17 und entfernt ausschliesslich die aufgezeichnete Container-ID', () => {
    const r = aufruf({ code: 17 })
    expect(r.error).toBeUndefined()
    expect(r.status).toBe(17)
    expect(r.aufrufe.filter((a) => a[0] === 'rm')).toEqual([['rm', '-f', '1'.repeat(64)]])
  })

  it('entfernt ohne lesbaren Erstellungsnachweis keinen Container auf Verdacht', () => {
    const r = aufruf({ code: 17, invalid: true })
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.aufrufe.filter((a) => a[0] === 'rm')).toEqual([])
    expect(r.aufrufe.filter((a) => a[0] === 'cp')).toEqual([])
  })
})
