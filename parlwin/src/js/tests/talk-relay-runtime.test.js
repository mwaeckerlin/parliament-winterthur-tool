// @vitest-environment node
import { afterEach, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'

const temporary = []
afterEach(() => {
  for (const directory of temporary.splice(0)) fs.rmSync(directory, { recursive: true, force: true })
})

function adapter(selected, candidate = 'relay') {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-talk-relay-'))
  temporary.push(directory)
  const worker = [
    'import json, os',
    'from pathlib import Path',
    'class Context:',
    '    def __enter__(self): return self',
    '    def __exit__(self, *args): pass',
    'def sync_playwright(): return Context()',
    'def fixture_from(file): return json.loads(file.read_text())',
    'class BrowserWorker:',
    '    def __init__(self, fixture, playwright): pass',
    '    def close(self): Path(os.environ["UNIT_CALLS"] + ".closed").write_text("closed")',
    '    def redact(self, text): return text',
    '    def stats(self): return {"sentBytes":1,"receivedBytes":2,"receivedSamples":3,"audioEnergy":4,"remoteAddresses":["172.20.0.2"],"localCandidateTypes":[os.environ["UNIT_CANDIDATE"]]}',
    '    def janus(self):',
    '        Path(os.environ["UNIT_CALLS"]).write_text(json.dumps({"case":"janus"}))',
    '        return self.stats()',
    '    def talk(self, relay=False):',
    '        Path(os.environ["UNIT_CALLS"]).write_text(json.dumps({"case":"talk","relay":relay}))',
    '        return {"participants":[self.stats(),self.stats()],"authenticatedMediaHandshakes":2,"relayRequired":relay}',
  ].join('\n') + '\n'
  fs.writeFileSync(path.join(directory, 'worker.py'), worker)
  fs.writeFileSync(path.join(directory, 'janus_client.js'), '/* controlled unit counterpart */\n')
  let source = fs.readFileSync(path.resolve('tests/e2e/talk-runtime.py'), 'utf8')
  const old = "MEDIA = Path('/work/talk-media')"
  expect(source.split(old)).toHaveLength(2)
  source = source.replace(old, 'MEDIA = Path(' + JSON.stringify(directory) + ')')
  const executable = path.join(directory, 'adapter.py')
  fs.writeFileSync(executable, source)
  const hashes = Object.fromEntries(['worker.py', 'janus_client.js'].map(name => [name, createHash('sha256').update(fs.readFileSync(path.join(directory, name))).digest('hex')]))
  const calls = path.join(directory, 'calls.json')
  const result = spawnSync('python3', [executable], {
    cwd: directory, encoding: 'utf8', timeout: 10000,
    env: { PATH: process.env.PATH, PARLWIN_TALK_CASE: selected, PARLWIN_TALK_SOURCE_HASHES: JSON.stringify(hashes),
      PARLWIN_TALK_OWNER: 'controlled-owner', COMPOSE_PROJECT_NAME: 'controlled-project',
      PARLWIN_TALK_IMAGE_ID: 'sha256:' + 'a'.repeat(64), PARLWIN_TALK_ADMIN_PASSWORD: 'synthetic-only',
      PARLWIN_TALK_JANUS_IPS: '["172.20.0.2"]', UNIT_CALLS: calls, UNIT_CANDIDATE: candidate },
  })
  expect(result.error, result.stdout + result.stderr).toBeUndefined()
  return { result, call: fs.existsSync(calls) ? JSON.parse(fs.readFileSync(calls, 'utf8')) : null,
    closed: fs.existsSync(calls + '.closed') }
}

it('ruft für talk-relay den kanonischen Talk-Worker mit relay=True auf und erhält beide gemessenen Teilnehmer', () => {
  const value = adapter('talk-relay')
  expect(value.call).toEqual({ case: 'talk', relay: true })
  expect(value.result.status, value.result.stdout + value.result.stderr).toBe(0)
  const measurement = value.result.stdout.trim().split('\n').map(JSON.parse).at(-1)
  expect(measurement).toMatchObject({ case: 'talk-relay', passed: true, measurement: { relayRequired: true, authenticatedMediaHandshakes: 2 } })
  expect(measurement.measurement.participants).toHaveLength(2)
  expect(value.closed).toBe(true)
})

it('verweigert beim erzwungenen Talk-Relay tatsächliche Teilnehmerwerte mit Host-Kandidaten', () => {
  const value = adapter('talk-relay', 'host')
  expect(value.call).toEqual({ case: 'talk', relay: true })
  expect(value.result.status).toBe(1)
  expect(value.result.stderr).toContain('TURN relay candidates')
  expect(value.result.stdout).not.toContain('"passed": true')
  expect(value.closed).toBe(true)
})

it.each(['janus', 'talk'])('erhält den vorhandenen %s-Medienaufruf und dessen Cleanup', selected => {
  const value = adapter(selected)
  expect(value.result.status, value.result.stdout + value.result.stderr).toBe(0)
  expect(value.call).toEqual(selected === 'talk' ? { case: 'talk', relay: false } : { case: 'janus' })
  expect(value.closed).toBe(true)
})
