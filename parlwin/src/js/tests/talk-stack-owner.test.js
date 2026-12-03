// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = process.cwd()
const project = 'parlwin_e2e_chromium'
const localOwner = 'local-e2e-' + 'a'.repeat(32)
let directory
let savedEnvironment

function stateFile() { return path.join(directory, project, 'stack.json') }
function writeState(value) {
  fs.mkdirSync(path.dirname(stateFile()), { recursive: true })
  fs.writeFileSync(stateFile(), JSON.stringify(value))
}
function state() { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')) }
function labels(owner = localOwner) {
  return { 'com.docker.compose.project': project,
    'com.docker.compose.project.working_dir': root, 'claude.machine-run': owner }
}
function retained() {
  return { owner: localOwner, local_creator: { uid: process.getuid(), id: localOwner },
    s1: true, nutzer: '1000:1000', eigenerWert: { erhalten: true } }
}

function cliEnvironment({ downCode = 0 } = {}) {
  const bin = path.join(directory, 'bin')
  fs.mkdirSync(bin, { recursive: true })
  const log = path.join(directory, 'docker.jsonl')
  fs.writeFileSync(path.join(bin, 'docker'), '#!/usr/bin/env node\n' +
    'const fs = require("node:fs")\n' +
    'const args = process.argv.slice(2)\n' +
    'fs.appendFileSync(process.env.TALK_DOCKER_LOG, JSON.stringify(args) + "\\n")\n' +
    'if (args.includes("down") && Number(process.env.TALK_DOWN_CODE)) { process.stderr.write("native-down-diagnostic"); process.exit(Number(process.env.TALK_DOWN_CODE)) }\n' +
    'if (args.includes("inspect")) { process.stderr.write("Error: No such " + args[0]); process.exitCode = 1 }\n', { mode: 0o700 })
  fs.writeFileSync(path.join(bin, 'bash'), '#!/usr/bin/env node\n' +
    'if (process.argv.at(-1) !== "--umgebung") process.exit(29)\n' +
    'process.stdout.write("NEXTCLOUD_DB_PASSWORD=synthetic\\n")\n', { mode: 0o700 })
  const env = { ...process.env, PATH: bin + path.delimiter + process.env.PATH, TALK_DOCKER_LOG: log, TALK_DOWN_CODE: String(downCode) }
  delete env.PACTA_LOCK_HOLDER_MACHINE
  delete env.MACHINE_LOCK_DOCKER_OWNER
  return { log, env }
}

async function fixture({ resources = [], failure = null, needsBuild = false, leaveVolume = false } = {}) {
  vi.resetModules()
  vi.doMock(path.join(root, 'tests/regression/hash.mjs'), async () => ({
    ...await vi.importActual(path.join(root, 'tests/regression/hash.mjs')),
    bildHash: () => 'kontrollierter-hash', bildId: () => !needsBuild,
  }))
  const stack = await import(pathToFileURL(path.join(root, 'tests/regression/stack.mjs')).href)
  const current = new Map(resources.map(value => [value.kind + ':' + value.id, value]))
  const calls = []
  stack.werkzeug.lesen = (command, args) => {
    calls.push({ command, args: [...args], read: true })
    if (command === 'bash') return { code: 0, stdout: 'NEXTCLOUD_DB_PASSWORD=synthetic\n', stderr: '' }
    if (command !== 'docker') throw new Error('Unexpected program: ' + command)
    if (args.length === 4 && args[0] === 'compose' && args[1] === 'ps' && args[2] === '-aq' && args[3] === 'janus') return { code: 0, stdout: '', stderr: '' }
    const kind = args[0] === 'network' || args[0] === 'volume' ? args[0] : 'container'
    if (failure?.kind === kind && args.includes(failure.action)) return { code: 17, stdout: '', stderr: failure.diagnostic }
    if (args[0] === 'ps' || args[1] === 'ls') {
      return { code: 0, stdout: [...current.values()].filter(value => value.kind === kind && value.labels['com.docker.compose.project'] === project).map(value => value.id).join('\n'), stderr: '' }
    }
    if (args.includes('inspect')) {
      const id = args.at(-1)
      const value = current.get(kind + ':' + id)
      return value
        ? { code: 0, stdout: JSON.stringify(value.labels), stderr: '' }
        : { code: 1, stdout: '', stderr: 'Error: No such ' + kind + ': ' + id }
    }
    throw new Error('Unexpected Docker observation: ' + args.join(' '))
  }
  stack.werkzeug.ausfuehren = async (command, args, options = {}) => {
    calls.push({ command, args: [...args], options, read: false,
      stateBefore: fs.existsSync(stateFile()) ? state() : null })
    if (args.includes('down')) {
      for (const [key, value] of current) if (!leaveVolume || value.kind !== 'volume') current.delete(key)
    }
    return { code: 0 }
  }
  return { stack, calls, current }
}

describe('Talk: tatsächlicher lokaler oder Queue-Ersteller des bestehenden Stacks', () => {
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-talk-owner-'))
    savedEnvironment = { ablage: process.env.PARLWIN_REGRESSION_ABLAGE, owner: process.env.PACTA_LOCK_HOLDER_MACHINE }
    process.env.PARLWIN_REGRESSION_ABLAGE = directory
    delete process.env.PACTA_LOCK_HOLDER_MACHINE
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })
  afterEach(() => {
    for (const [name, value] of [['PARLWIN_REGRESSION_ABLAGE', savedEnvironment.ablage], ['PACTA_LOCK_HOLDER_MACHINE', savedEnvironment.owner]]) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
    vi.doUnmock(path.join(root, 'tests/regression/hash.mjs'))
    vi.restoreAllMocks()
    fs.rmSync(directory, { recursive: true, force: true })
  })

  it('speichert den lokalen UUID-Ersteller vor dem eigenen ersten Bau und beschriftet Dienste, Netzwerke und Volumes ohne Queue', async () => {
    const { stack, calls } = await fixture({ needsBuild: true })
    await stack.imagesBauen('chromium')
    expect(fs.existsSync(stateFile()), 'Der Ersteller muss vor dem ersten eigenen Bau dauerhaft gespeichert sein').toBe(true)
    expect(state().owner).toMatch(/^local-e2e-[a-f0-9]{32}$/)
    expect(state().local_creator).toEqual({ uid: process.getuid(), id: state().owner })
    const builds = calls.filter(call => !call.read)
    expect(builds.length).toBeGreaterThan(0)
    for (const call of builds) expect(call.stateBefore.owner).toBe(state().owner)
    expect(builds.every(call => call.command === 'docker')).toBe(true)
    const overlay = fs.readFileSync(path.join(directory, 'compose.regression.yml'), 'utf8')
    for (const section of ['services:', 'networks:', 'volumes:']) expect(overlay).toContain(section)
    expect(overlay).toContain('claude.machine-run: "' + state().owner + '"')
    expect(overlay.split('\nnetworks:\n')[1].split('\nvolumes:\n')[0]).toContain('  nginx-php:\n    labels:\n      claude.machine-run: "' + state().owner + '"')
    expect(overlay.split('\nvolumes:\n')[1]).toContain('  data:\n    labels:\n      claude.machine-run: "' + state().owner + '"')
  })

  it('verwendet den gespeicherten menschlichen Ersteller weiter und erhält alle bisherigen Standfelder', async () => {
    writeState(retained())
    const { stack } = await fixture({ resources: [{ kind: 'container', id: 'c1', labels: labels() }] })
    await stack.imagesBauen('chromium')
    expect(state()).toEqual(retained())
  })

  async function appBuild({ createCode = 0, cleanupCode = 0, foreign = false, copyCode = 0, cidMissing = false, retainedContainer = false } = {}) {
    const { stack, calls } = await fixture()
    const id = 'b'.repeat(64)
    let createdLabels
    let removed = false
    stack.werkzeug.ausfuehren = async (command, args) => {
      calls.push({ command, args: [...args], read: false })
      if (args[0] === 'create') {
        createdLabels = Object.fromEntries(args.flatMap((value, index) => value === '--label' ? [args[index + 1].split(/=(.*)/s).slice(0, 2)] : []))
        if (!createCode && !cidMissing && args.includes('--cidfile')) fs.writeFileSync(args[args.indexOf('--cidfile') + 1], id + '\n')
        return { code: createCode, stderr: createCode ? 'native-create-collision' : '' }
      }
      if (args[0] === 'cp') return { code: copyCode, stderr: 'native-copy-failure' }
      if (args[0] === 'rm') { removed = cleanupCode === 0 && !retainedContainer; return { code: cleanupCode, stderr: 'native-cleanup-failure' } }
      return { code: 0 }
    }
    stack.werkzeug.lesen = (command, args) => {
      calls.push({ command, args: [...args], read: true })
      if (args[0] !== 'inspect') throw Error('Unexpected app-build inspection')
      if (removed) return { code: 1, stderr: 'Error: No such container: ' + id }
      return { code: 0, stdout: JSON.stringify([{ Id: id, Config: { Labels: { ...createdLabels, ...(foreign ? { 'parlwin.app-build': 'foreign' } : {}) } } }]) }
    }
    const run = () => stack.oberflaecheBauen('chromium', path.join(directory, 'output'), path.join(directory, 'source'))
    const evidence = () => fs.readdirSync(directory).filter(name => name.startsWith('app-bau-')).map(name => JSON.parse(fs.readFileSync(path.join(directory, name, 'resource.json'), 'utf8')))
    return { calls, id, run, evidence }
  }

  it('kopiert und entfernt nach einer Create-Kollision keinen bereits vorhandenen Container', async () => {
    const f = await appBuild({ createCode: 17 })
    await expect(f.run()).rejects.toThrow(/17|native-create-collision/)
    expect(f.calls.filter(call => ['cp', 'rm', 'inspect'].includes(call.args[0]))).toEqual([])
    expect(f.evidence()[0]).toMatchObject({ state: 'create_failed', create_code: 17 })
  })

  it('kopiert und entfernt ausschliesslich die erfolgreich erzeugte und nachgewiesen eigene ID', async () => {
    const f = await appBuild()
    await f.run()
    expect(f.calls.filter(call => call.args[0] === 'cp').map(call => call.args[1])).toEqual([f.id + ':/build/parlwin/js', f.id + ':/build/parlwin/css'])
    expect(f.calls.filter(call => call.args[0] === 'rm').map(call => call.args)).toEqual([['rm', '-f', f.id]])
    expect(f.evidence()[0]).toMatchObject({ state: 'cleaned', id: f.id, uid: process.getuid(), root })
  })

  it('erhält eine ID mit abweichenden Erstellerlabels und ihren fehlgeschlagenen Cleanup-Nachweis', async () => {
    const f = await appBuild({ foreign: true })
    await expect(f.run()).rejects.toThrow(/Ersteller|Zuordnung|gehört/)
    expect(f.calls.filter(call => ['cp', 'rm'].includes(call.args[0]))).toEqual([])
    expect(f.evidence()[0]).toMatchObject({ state: 'cleanup_failed', id: f.id })
  })

  it('erhält Copy-Fehler und fehlgeschlagenen Cleanup samt eigener ID', async () => {
    const f = await appBuild({ copyCode: 23, cleanupCode: 19 })
    await expect(f.run()).rejects.toThrow(/23.*19|native-copy-failure.*native-cleanup-failure/)
    expect(f.evidence()[0]).toMatchObject({ state: 'cleanup_failed', id: f.id, copy_code: 23, cleanup_code: 19 })
  })

  it('erhält einen erfolgreichen Create ohne tatsächliche CID-Datei zur Nachprüfung', async () => {
    const f = await appBuild({ cidMissing: true })
    await expect(f.run()).rejects.toThrow(/Erstellungsnachweis/)
    expect(f.calls.filter(call => ['cp', 'rm'].includes(call.args[0]))).toEqual([])
    expect(f.evidence()[0]).toMatchObject({ state: 'cleanup_failed', create_code: 0 })
  })

  it('erhält den Cleanup-Fehler nach erfolgreichem Kopieren', async () => {
    const f = await appBuild({ cleanupCode: 19 })
    await expect(f.run()).rejects.toThrow(/19/)
    expect(f.evidence()[0]).toMatchObject({ state: 'cleanup_failed', id: f.id, cleanup_code: 19 })
  })

  it('bestätigt eine Entfernung erst nach der tatsächlichen Abwesenheit der ID', async () => {
    const f = await appBuild({ retainedContainer: true })
    await expect(f.run()).rejects.toThrow(/Entfernung.*nicht bestätigt/)
    expect(f.evidence()[0]).toMatchObject({ state: 'cleanup_failed', id: f.id, cleanup_code: 0 })
  })

  it.each(['container', 'network', 'volume'])('erhält eine vorhandene unbekannte %s-Ressource vor dem Aufbau', async kind => {
    const { stack, calls, current } = await fixture({ resources: [{ kind, id: 'unbekannt', labels: { 'com.docker.compose.project': project } }] })
    await expect(stack.imagesBauen('chromium')).rejects.toThrow(/Ersteller|Aufrufer|gehört/)
    expect(current.has(kind + ':unbekannt')).toBe(true)
    expect(calls.filter(call => !call.read)).toEqual([])
    expect(fs.existsSync(stateFile())).toBe(false)
  })

  it('erhält eine unbekannte Ressource mit dem tatsächlichen erwarteten Compose-Namen auch ohne Projektlabel', async () => {
    const { stack, calls, current } = await fixture({ resources: [{ kind: 'volume', id: project + '_data', labels: {} }] })
    await expect(stack.imagesBauen('chromium')).rejects.toThrow(/Ersteller|Aufrufer|gehört/)
    expect(current.has('volume:' + project + '_data')).toBe(true)
    expect(calls.filter(call => !call.read)).toEqual([])
  })

  it('beschriftet einen neuen Queue-Aufbau mit dem wirklichen Queue-Owner', async () => {
    process.env.PACTA_LOCK_HOLDER_MACHINE = 'wirklicher-queue-owner'
    const { stack } = await fixture()
    await stack.imagesBauen('chromium')
    expect(fs.readFileSync(path.join(directory, 'compose.regression.yml'), 'utf8')).toContain('claude.machine-run: "wirklicher-queue-owner"')
  })

  it('verweigert einen gespeicherten Ersteller eines anderen Benutzers', async () => {
    const original = { ...retained(), local_creator: { uid: process.getuid() + 1, id: localOwner } }
    writeState(original)
    const { stack, calls } = await fixture()
    await expect(stack.imagesBauen('chromium')).rejects.toThrow(/Ersteller|Benutzer/)
    expect(state()).toEqual(original)
    expect(calls.filter(call => !call.read)).toEqual([])
  })

  it('erhält fremde Ressourcen und den vollständigen Stand beim Abbau', async () => {
    writeState(retained())
    const { stack, calls, current } = await fixture({ resources: [{ kind: 'container', id: 'fremd', labels: labels('anderer-owner') }] })
    await expect(stack.abbauen('chromium')).rejects.toThrow(/Ersteller|Aufrufer|gehört/)
    expect(state()).toEqual(retained())
    expect(current.has('container:fremd')).toBe(true)
    expect(calls.filter(call => !call.read)).toEqual([])
  })

  it('baut ausschliesslich den nachweislich eigenen lokalen Stack ab und entfernt erst danach den Stand', async () => {
    writeState(retained())
    const { stack, calls, current } = await fixture({ resources: [
      { kind: 'container', id: 'c1', labels: labels() },
      { kind: 'network', id: project + '_nginx-php', labels: labels() },
      { kind: 'volume', id: project + '_data', labels: labels() },
    ] })
    await stack.abbauen('chromium')
    expect(calls.filter(call => !call.read && call.args.includes('down'))).toHaveLength(1)
    expect(current.size).toBe(0)
    expect(fs.existsSync(stateFile())).toBe(false)
  })

  it.each(['container', 'network', 'volume'])('erhält die echte fehlgeschlagene %s-Ermittlung vor dem Abbau', async kind => {
    writeState(retained())
    const diagnostic = 'native-' + kind + '-permission-denied'
    const { stack, calls } = await fixture({ failure: { kind, action: kind === 'container' ? 'ps' : 'ls', diagnostic } })
    await expect(stack.abbauen('chromium')).rejects.toThrow(diagnostic)
    expect(state()).toEqual(retained())
    expect(calls.filter(call => !call.read)).toEqual([])
  })

  it('erhält den tatsächlichen Abbaufehler und den vollständigen Erstellerstand', () => {
    writeState(retained())
    const counterpart = cliEnvironment({ downCode: 17 })
    const result = spawnSync(process.execPath, [path.join(root, 'tests/regression/stack.mjs'), 'ab', '--browser', 'chromium'], {
      cwd: root, env: counterpart.env, encoding: 'utf8', timeout: 10000,
    })
    expect(result.error).toBeUndefined()
    expect(result.status).toBe(1)
    expect(result.stdout + result.stderr).toContain('native-down-diagnostic')
    expect(result.stderr).toContain('17')
    expect(state()).toEqual(retained())
  }, 12_000)

  it('erhält den Erstellerstand wenn nach erfolgreichem Compose-Aufruf ein eigenes Volume bestehen bleibt', async () => {
    writeState(retained())
    const { stack, current } = await fixture({ leaveVolume: true, resources: [
      { kind: 'volume', id: project + '_data', labels: labels() },
    ] })
    await expect(stack.abbauen('chromium')).rejects.toThrow(/nach docker compose down.*volume/)
    expect(current.has('volume:' + project + '_data')).toBe(true)
    expect(state()).toEqual(retained())
  })

  it('bindet tatsächliche Stackwurzel und gespeicherten Ersteller nach der Zusatzumgebung', async () => {
    writeState(retained())
    const { stack, calls } = await fixture()
    await stack.abschnitte('chromium', ['int:talk-audio'], () => {}, {
      PARLWIN_STACK_WURZEL: '/fremd', PARLWIN_STACK_OWNER: 'fremd',
    })
    const call = calls.find(value => !value.read && value.command === 'bash')
    expect(call.options.env.PARLWIN_STACK_WURZEL).toBe(root)
    expect(call.options.env.PARLWIN_STACK_OWNER).toBe(localOwner)
  })

  it('verweigert den echten direkten Stack-Abbau bei bereits gehaltener Testsperre vor dem ersten Docker-Aufruf', async () => {
    vi.resetModules()
    const { sperreNehmen } = await import(pathToFileURL(path.join(root, 'tests/regression/journal.mjs')).href)
    const release = await sperreNehmen()
    const counterpart = cliEnvironment()
    try {
      const result = spawnSync(process.execPath, [path.join(root, 'tests/regression/stack.mjs'), 'ab', '--browser', 'chromium'], {
        cwd: root, env: counterpart.env, encoding: 'utf8', timeout: 10000,
      })
      expect(result.error).toBeUndefined()
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('Ein anderer Lauf dieses Projekts läuft')
      expect(fs.existsSync(counterpart.log)).toBe(false)
    } finally { await release() }
  })

  it('erhält den echten direkten menschlichen Stack-Aufruf ohne Queue bei freier Testsperre', () => {
    const counterpart = cliEnvironment()
    const result = spawnSync(process.execPath, [path.join(root, 'tests/regression/stack.mjs'), 'ab', '--browser', 'chromium'], {
      cwd: root, env: counterpart.env, encoding: 'utf8', timeout: 10000,
    })
    expect(result.error).toBeUndefined()
    expect(result.status, result.stdout + result.stderr).toBe(0)
    const calls = fs.readFileSync(counterpart.log, 'utf8').trim().split('\n').map(JSON.parse)
    expect(calls.some(args => args[0] === 'compose' && args.includes('down'))).toBe(true)
  }, 12_000)
})
