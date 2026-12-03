import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
const ablagen = []

function konfiguration() {
  fs.mkdirSync(path.join(quelle, 'tests/.regression'), { recursive: true })
  const dir = fs.mkdtempSync(path.join(quelle, 'tests/.regression/owner-fixture-'))
  ablagen.push(dir)
  fs.writeFileSync(path.join(dir, 'docker'), `#!${process.execPath}\nprocess.exit(0)\n`, { mode: 0o700 })
  const env = { ...process.env, PATH: dir + path.delimiter + process.env.PATH, PACTA_LOCK_HOLDER_MACHINE: 'fixture-$inhalt', PARLWIN_TEST_CONTAINER_PREFIX: '', PARLWIN_TEST_PROJECT_PREFIX: '', PARLWIN_TEST_ENTRYPOINT: '', PARLWIN_TEST_WORKDIR: '', PARLWIN_TEST_USER: '', PARLWIN_TEST_ENV_JSON: '', PARLWIN_TEST_SERVICE_SPEC: '', PARLWIN_TEST_NETWORK_MODE: '', PARLWIN_TEST_INHERIT_COMMAND: '0' }
  const helper = path.join(quelle, 'tests/regression/php-container.mjs')
  const r = spawnSync(process.execPath, [helper, 'parlwin-php-test-' + 'a'.repeat(24), 'parlwin-php-test-owner-fixture', 'fixture-image', '--memory', '3g', '--memory-swap', '3g', '--cpus', '1', '--', '--filter', 'ControlTest'], { cwd: quelle, env, encoding: 'utf8', timeout: 15_000 })
  expect(r.error).toBeUndefined()
  expect(r.status, r.stderr).toBe(0)
  const file = r.stdout.trim()
  const config = JSON.parse(fs.readFileSync(file, 'utf8'))
  const cleanup = () => spawnSync(process.execPath, [helper, '--cleanup', file], { cwd: quelle, env, encoding: 'utf8', timeout: 15_000 })
  return { file, config, cleanup }
}

afterEach(() => { for (const dir of ablagen.splice(0)) fs.rmSync(dir, { recursive: true, force: true }) })

describe('Queue-Owner als wörtlicher Compose-Wert', () => {
  it('schützt Dollarzeichen im tatsächlichen Owner für Dienst und Standardnetz', () => {
    const r = konfiguration()
    try {
      expect(r.config.services['php-test'].labels['claude.machine-run']).toBe('fixture-$$inhalt')
      expect(r.config.networks.default.labels['claude.machine-run']).toBe('fixture-$$inhalt')
    } finally {
      const cleanup = r.cleanup()
      expect(cleanup.status, cleanup.stderr).toBe(0)
    }
  })

  it('erkennt den eigenen Owner beim Aufräumen auch mit Dollarzeichen', () => {
    const r = konfiguration()
    const cleanup = r.cleanup()
    expect(cleanup.status, cleanup.stderr).toBe(0)
    expect(fs.existsSync(r.file)).toBe(false)
  })
})
