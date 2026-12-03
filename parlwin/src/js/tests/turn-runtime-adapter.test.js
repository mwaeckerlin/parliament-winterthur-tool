// @vitest-environment node
import { afterEach, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'

const temporary = []
afterEach(() => {
  for (const directory of temporary.splice(0)) fs.rmSync(directory, { recursive: true, force: true })
})

function adapter(selected, { failure = false, changed = false } = {}) {
  const directory = fs.mkdtempSync(path.join(process.cwd(), 'tests', '.regression', 'turn-unit-'))
  temporary.push(directory)
  const canonical = [
    'import os, unittest',
    'from pathlib import Path',
    'class TurnTransport(unittest.TestCase):',
    '    def record(self, selected):',
    '        Path(os.environ["UNIT_TURN_CALL"]).write_text(selected)',
    '        if os.environ.get("UNIT_TURN_FAILURE") == "1": self.fail("native-turn-counterpart-failure")',
    '    def test_udp_allocation_relays_payload_in_both_directions(self): self.record("udp")',
    '    def test_tcp_allocation_relays_payload_in_both_directions(self): self.record("tcp")',
    '    def test_wrong_credentials_cannot_allocate_a_relay(self): self.record("authentication")',
  ].join('\n') + '\n'
  fs.writeFileSync(path.join(directory, 'talk_transport.py'), canonical)
  fs.writeFileSync(path.join(directory, 'worker.py'), '# controlled unit source\n')
  fs.writeFileSync(path.join(directory, 'janus_client.js'), '// controlled unit source\n')
  const hashes = Object.fromEntries(['worker.py', 'janus_client.js', 'talk_transport.py'].map(name => [name,
    createHash('sha256').update(fs.readFileSync(path.join(directory, name))).digest('hex')]))
  if (changed) fs.appendFileSync(path.join(directory, 'talk_transport.py'), '# changed after its binding\n')
  const source = fs.readFileSync(path.resolve('tests/e2e/talk-runtime.py'), 'utf8')
  const anchor = "MEDIA = Path('/work/talk-media')"
  expect(source.split(anchor)).toHaveLength(2)
  const executable = path.join(directory, 'adapter.py')
  fs.writeFileSync(executable, source.replace(anchor, 'MEDIA = Path(' + JSON.stringify(directory) + ')'))
  const call = path.join(directory, 'call')
  const result = spawnSync('python3', [executable], { cwd: directory, encoding: 'utf8', timeout: 10000,
    env: { PATH: process.env.PATH, TMPDIR: directory, PARLWIN_TALK_CASE: selected,
      PARLWIN_TALK_SOURCE_HASHES: JSON.stringify(hashes), PARLWIN_TALK_IMAGE_ID: 'sha256:' + 'a'.repeat(64),
      UNIT_TURN_CALL: call, UNIT_TURN_FAILURE: failure ? '1' : '0', TURN_TEST_SHARED_SECRET: 'synthetic-unit-secret' } })
  expect(result.error, result.stdout + result.stderr).toBeUndefined()
  return { result, called: fs.existsSync(call) ? fs.readFileSync(call, 'utf8') : null }
}

it.each(['udp', 'tcp', 'authentication'])('führt die kanonische TURN-Prüfung %s über den tatsächlichen Adapter aus', selected => {
  const observed = adapter('turn-' + selected)
  expect(observed.called).toBe(selected)
  expect(observed.result.status, observed.result.stdout + observed.result.stderr).toBe(0)
  expect(JSON.parse(observed.result.stdout.trim().split('\n').at(-1))).toMatchObject({ case: 'turn-' + selected, passed: true, tests: 1 })
})

it('erhält den tatsächlichen Fehler der kanonischen TURN-Prüfung', () => {
  const observed = adapter('turn-udp', { failure: true })
  expect(observed.called).toBe('udp')
  expect(observed.result.status).toBe(1)
  expect(observed.result.stderr).toContain('native-turn-counterpart-failure')
})

it('verweigert geänderte kanonische TURN-Quellen vor ihrem Import', () => {
  const observed = adapter('turn-udp', { changed: true })
  expect(observed.result.status).toBe(1)
  expect(observed.result.stderr).toContain('actual media worker differs from its prepared source: talk_transport.py')
  expect(observed.called).toBe(null)
})
