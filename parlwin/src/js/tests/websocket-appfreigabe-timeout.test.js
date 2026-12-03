// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const verzeichnisse = []
afterEach(() => {
  for (const verzeichnis of verzeichnisse.splice(0)) fs.rmSync(verzeichnis, { recursive: true, force: true })
})

function beobachten(timeout, verzug = 0, erwartet = '200', status = '200') {
  const quelle = fs.readFileSync(path.resolve('tests/e2e/run-compose-e2e.sh'), 'utf8')
  const anfang = quelle.indexOf('  ws_app_http_status() {')
  const ende = quelle.indexOf('  ws_freigabe_zuruecksetzen() {', anfang)
  expect(anfang).toBeGreaterThan(-1)
  expect(ende).toBeGreaterThan(anfang)
  const verzeichnis = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-ws-frist-'))
  verzeichnisse.push(verzeichnis)
  const docker = path.join(verzeichnis, 'docker')
  fs.writeFileSync(docker, `#!${process.execPath}
const fs = require('node:fs')
fs.appendFileSync(process.env.WS_FIXTURE_LOG, 'docker\\n')
setTimeout(() => {
  fs.writeFileSync(process.env.WS_FIXTURE_FERTIG, 'beendet')
  process.stdout.write(process.env.WS_FIXTURE_STATUS)
}, Number(process.env.WS_FIXTURE_VERZUG))
`)
  fs.chmodSync(docker, 0o700)
  const skript = path.join(verzeichnis, 'aufruf.sh')
  const originalHttp = quelle.slice(quelle.indexOf('http_status_as() {'), quelle.indexOf('\nwebsocket_expect_denied()'))
  fs.writeFileSync(skript, 'set -euo pipefail\n' + originalHttp + '\n' + quelle.slice(anfang, ende) +
    '\nws_app_http_warten mitglied synthetisch "$WS_FIXTURE_ERWARTET"\n')
  const log = path.join(verzeichnis, 'docker.log')
  const fertig = path.join(verzeichnis, 'fertig')
  const ergebnis = spawnSync('bash', [skript], {
    encoding: 'utf8', timeout: 5000,
    env: { ...process.env, PATH: verzeichnis + path.delimiter + process.env.PATH,
      PARLWIN_E2E_APPFREIGABE_TIMEOUT: timeout, WS_FIXTURE_LOG: log,
      WS_FIXTURE_FERTIG: fertig, WS_FIXTURE_VERZUG: String(verzug),
      WS_FIXTURE_ERWARTET: erwartet, WS_FIXTURE_STATUS: status },
  })
  return { ...ergebnis, aufgerufen: fs.existsSync(log), beendet: fs.existsSync(fertig) }
}

describe('WebSocket-Appfreigabe: Gesamtfrist des HTTP-Helfers', () => {
  it('weist ungültige Timeouts vor einem Docker-Aufruf zurück', () => {
    for (const timeout of ['0', '-1', 'NaN', 'Infinity', '']) {
      const r = beobachten(timeout)
      expect(r.error).toBeUndefined()
      expect(r.status, timeout + ': ' + r.stdout + r.stderr).not.toBe(0)
      expect(r.aufgerufen, timeout).toBe(false)
    }
  })

  it('erhält eine rechtzeitige passende HTTP-Antwort als Kontrolle', () => {
    const r = beobachten('2')
    expect(r.error).toBeUndefined()
    expect(r.status, r.stdout + r.stderr).toBe(0)
    expect(r.beendet).toBe(true)
  })

  it('verwirft eine erst nach Fristablauf gelieferte passende Antwort und wartet auf den eigenen Prozess', () => {
    const r = beobachten('1', 1300)
    expect(r.error).toBeUndefined()
    expect(r.status, r.stdout + r.stderr).not.toBe(0)
    expect(r.stderr).toContain('Gesamtfrist')
    expect(r.beendet).toBe(true)
  })

  it('erhält einen unerwarteten tatsächlich gelieferten HTTP-Status im Protokoll', () => {
    const r = beobachten('2', 0, '403', '404')
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.stdout + r.stderr).toContain('404')
    expect(r.beendet).toBe(true)
  })
})
