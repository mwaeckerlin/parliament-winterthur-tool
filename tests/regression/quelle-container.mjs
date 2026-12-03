// Startentscheidung und ausschliesslich eigene Ressourcen des Quellenvertrags.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { Waechter } from './speicher.mjs'
import { bytes, buildBudget } from './ressourcen.mjs'

const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))))
const shared = path.join(root, 'tests', 'regression', 'php-container.mjs')
const owner = process.env.PACTA_LOCK_HOLDER_MACHINE || ''
const [mode, ...args] = process.argv.slice(2)
const sourceLimit = process.env.PARLWIN_QUELLE_MEMORY_LIMIT || '64m'
const curlLimit = process.env.PARLWIN_CURL_MEMORY_LIMIT || '64m'
const cpus = Number(process.env.PARLWIN_QUELLE_TEST_CPUS || '1')
if (!Number.isFinite(cpus) || cpus <= 0) throw Error('Die CPU-Grenze des Quellenvertrags ist ungültig')

function docker(...argv) {
  const timeout = Number(process.env.PARLWIN_TEST_DOCKER_TIMEOUT_MS || 30000)
  if (!Number.isSafeInteger(timeout) || timeout <= 0) throw Error('Die Frist für den Docker-Client muss eine positive ganze Anzahl Millisekunden sein')
  return execFileSync('docker', argv, { encoding: 'utf8', maxBuffer: 1024 * 1024, timeout }).trim()
}

function inspect(id, type = 'container') {
  try { return JSON.parse(docker(type, 'inspect', '--format', '{{json .}}', id)) } catch (error) {
    const diagnostic = String(error.stderr || '')
    if (/no such (?:container|object)/i.test(diagnostic) && type === 'container') return null
    throw error
  }
}

function caller() {
  if (!owner) return
  if (process.env.MACHINE_LOCK_DOCKER_OWNER !== owner) throw Error('Der Quellenvertrag benötigt seinen tatsächlichen Docker-Aufrufer der Queue')
  const file = path.join(os.homedir(), '.claude', 'locks', 'runs', owner.replace(/[^A-Za-z0-9._-]/g, '_') + '.json')
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.uid !== process.getuid() || stat.size > 1024 * 1024) throw Error('Der eigene Ressourcenstand der Queue fehlt')
  const record = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (record.who !== owner || !record.dir || (root !== record.dir && !root.startsWith(record.dir + path.sep)) || !Number.isSafeInteger(record.pid) || !fs.existsSync('/proc/' + record.pid)) throw Error('Der Ressourcenstand gehört einem anderen Aufrufer')
}

function ownLabels(labels, project, container = false) {
  if (labels?.['claude.machine-run'] !== owner || labels?.['com.docker.compose.project'] !== project) return false
  return !container || (labels['com.docker.compose.project.working_dir'] === root
    && labels['com.docker.compose.oneoff'] === 'False' && Boolean(labels['com.docker.compose.config-hash']))
}

function projectIds(project, type = 'container') {
  const prefix = type === 'container' ? ['ps', '-a', '--no-trunc'] : [type, 'ls']
  return docker(...prefix, '--filter', 'label=com.docker.compose.project=' + project, '--format', type === 'volume' ? '{{.Name}}' : '{{.ID}}').split('\n').filter(Boolean)
}

function ownedProject(file, project) {
  const directory = path.dirname(file || '')
  if (!owner || path.dirname(directory) !== path.join(root, 'tests', '.regression') || !path.basename(directory).startsWith('php-compose-') || path.basename(file) !== 'compose.json' || fs.realpathSync(directory) !== directory) throw Error('Die eigene Compose-Datei des Quellenvertrags fehlt')
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.uid !== process.getuid()) throw Error('Die Compose-Datei gehört einem anderen Quellenlauf')
  const spec = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (spec.name !== project || spec.services?.['php-test']?.labels?.['claude.machine-run'] !== owner.replaceAll('$', () => '$$')) throw Error('Die Compose-Datei gehört einem anderen Quellenlauf')
  const ids = projectIds(project)
  for (const id of ids) {
    const info = inspect(id)
    if (!info || info.Id !== id || !ownLabels(info.Config?.Labels, project, true)) throw Error('Ein Container des Quellenprojekts gehört einem anderen Aufrufer und bleibt erhalten')
  }
  for (const type of ['network', 'volume']) {
    for (const id of projectIds(project, type)) {
      const info = inspect(id, type)
      if (!ownLabels(info.Labels, project)) throw Error('Eine Ressource des Quellenprojekts hat keinen eigenen Erstellerbeleg und bleibt erhalten')
      const users = docker('ps', '-a', '--no-trunc', '--filter', type + '=' + id, '--format', '{{.ID}}').split('\n').filter(Boolean)
      if (users.some(user => !ids.includes(user))) throw Error('Eine Ressource des Quellenprojekts hat einen fremden Nutzer und bleibt erhalten')
    }
  }
}

if (mode === '--state-if-present') {
  const info = inspect(args[0])
  if (info) {
    const state = info.State
    if (!Number.isInteger(state?.ExitCode) || typeof state.OOMKilled !== 'boolean' || typeof state.Error !== 'string') throw Error('Der tatsächliche Endstand des Quellencontainers ist unvollständig')
    process.stdout.write('##CONTAINER_STATE ' + JSON.stringify(state) + '\n')
    if (state.OOMKilled || state.Error || state.ExitCode !== 0) throw Error('Der Quellencontainer endete mit OOM oder einem Fehler: '+JSON.stringify(state))
  }
} else if (mode === '--running') {
  const info = inspect(args[0])
  if (!info || info.State?.Running !== true || info.State?.Paused !== false || info.State.OOMKilled || info.State.Error) throw Error('Der tatsächliche Quellencontainer läuft nicht fehlerfrei: ' + JSON.stringify(info?.State ?? null))
} else if (mode === '--gate') {
  if (!['build', 'runtime'].includes(args[0])) throw Error('Der zusätzliche Bedarf des Quellenvertrags fehlt')
  const runtime = bytes(sourceLimit) + bytes(curlLimit)
  if (!owner) process.exit(0)
  caller()
  const amount = args[0] === 'build' ? buildBudget() : runtime
  const decision = new Waechter().startErlaubt(amount)
  if (!decision.erlaubt) throw Error('Quellenvertrag: vor dem Start fehlen Bedarf und 8GiB Reserve: ' + decision.grund)
} else if (mode === '--project-end') {
  const [file, project] = args
  ownedProject(file, project)
  docker('compose', '--project-directory', root, '--file', file, '-p', project, 'down', '--volumes', '--remove-orphans')
  if (['container', 'network', 'volume'].some(type => projectIds(project, type).length)) throw Error('Das eigene Quellenprojekt ist nach Compose down noch vorhanden; seine Erstellungsdatei bleibt erhalten')
  execFileSync(process.execPath, [shared, '--cleanup', file], { stdio: 'inherit', timeout: 45000 })
} else if (mode === '--human-end') {
  const [file, name] = args
  if (fs.existsSync(file)) {
    const id = execFileSync(process.execPath, [shared, '--cid-value', file], { encoding: 'utf8', timeout: 45000 }).trim()
    const info = inspect(id)
    if (info) {
      if (info.Id !== id || info.Name !== '/' + name) throw Error('Der tatsächlich erzeugte Quellencontainer hat eine andere Identität und bleibt erhalten')
      docker('rm', '-f', id)
      if (inspect(id)) throw Error('Der eigene Quellencontainer ist nach Docker rm noch vorhanden; sein Erstellungsnachweis bleibt erhalten')
    }
  }
  execFileSync(process.execPath, [shared, '--cid-cleanup', file], { stdio: 'inherit', timeout: 45000 })
} else {
  throw Error('Unbekannter Aufruf des Quellenvertrags')
}
