// Verwaltete PHP-Tests erhalten reguläre Compose-Dienste und eigene Projekte.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { setTimeout } from 'node:timers/promises'
import { execFileSync } from 'node:child_process'

const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))))
const base = path.join(root, 'tests', '.regression')
const owner = process.env.PACTA_LOCK_HOLDER_MACHINE || ''
const [mode, ...args] = process.argv.slice(2)
const containerPrefix = process.env.PARLWIN_TEST_CONTAINER_PREFIX || 'parlwin-php-test-'
const projectPrefix = process.env.PARLWIN_TEST_PROJECT_PREFIX || 'parlwin-php-test-'
for (const prefix of [containerPrefix, projectPrefix]) if (!/^[a-z][a-z0-9-]*-$/.test(prefix)) throw Error('Das Testpräfix ist ungültig')
const namePattern = new RegExp('^' + containerPrefix + '[A-Za-z0-9_.-]+$')
const projectPattern = new RegExp('^' + projectPrefix + '[a-f0-9]{24}$')
const literal = value => String(value).replaceAll('$', () => '$$')

function checkBase() {
  if (fs.realpathSync(root) !== root || fs.realpathSync(path.join(root, 'tests')) !== path.join(root, 'tests')) throw Error('Die PHP-Testquelle enthält einen symbolischen Link')
  if (fs.existsSync(base)) {
    if (!fs.lstatSync(base).isDirectory() || fs.realpathSync(base) !== base) throw Error('Die PHP-Testablage ist kein eigenes Verzeichnis')
  } else fs.mkdirSync(base, { mode: 0o700 })
}

function docker(...arguments_) {
  const timeout = Number(process.env.PARLWIN_TEST_DOCKER_TIMEOUT_MS || 30000)
  if (!Number.isSafeInteger(timeout) || timeout <= 0) throw Error('Die Frist für den Docker-Client muss eine positive ganze Anzahl Millisekunden sein')
  return execFileSync('docker', arguments_, { encoding: 'utf8', maxBuffer: 1024 * 1024, timeout }).trim()
}

function cidPath(file) {
  checkBase()
  const directory = path.dirname(file || '')
  if (path.dirname(directory) !== base || !path.basename(directory).startsWith('php-cid-') || path.basename(file || '') !== 'container.id' || fs.realpathSync(directory) !== directory || fs.statSync(directory).uid !== process.getuid()) throw Error('Die CID-Datei liegt ausserhalb der eigenen Testablage')
  return directory
}

function cidValue(file) {
  cidPath(file)
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.uid !== process.getuid() || stat.size > 128) throw Error('Der tatsächliche Erstellungsnachweis fehlt')
  const id = fs.readFileSync(file, 'utf8').trim()
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error('Der tatsächliche Erstellungsnachweis enthält keine gültige Container-ID')
  return id
}

function networkCheck(value) {
  if (value === 'none') return value
  if (!value.startsWith('container:')) throw Error('Der Testcontainer darf nur ein eigenes Container-Netz oder kein Netz verwenden')
  const target = value.slice('container:'.length)
  if (!namePattern.test(target) && !/^[a-f0-9]{64}$/.test(target)) throw Error('Das eigene Ziel des Container-Netzes fehlt')
  const [container] = JSON.parse(docker('inspect', '--type', 'container', target))
  const labels = container?.Config?.Labels || {}
  if (!owner || labels['claude.machine-run'] !== owner || !projectPattern.test(labels['com.docker.compose.project'] || '') || labels['com.docker.compose.project.working_dir'] !== root || !labels['com.docker.compose.config-hash'] || labels['com.docker.compose.oneoff'] !== 'False' || container.State?.Running !== true || container.State?.Paused !== false) throw Error('Das Container-Netz gehört keinem laufenden eigenen regulären Compose-Dienst')
  return value
}

function unprivileged(user) {
  if (typeof user !== 'string' || !user || /^root(?::|$)/i.test(user) || /^0+(?::|$)/.test(user)) throw Error('Der Testcontainer benötigt einen ausdrücklich unprivilegierten Benutzer')
  return user
}

async function limits(memory, swap, cpus) {
  const { bytes } = await import('./ressourcen.mjs')
  if (bytes(memory) !== bytes(swap)) throw Error('Die Swap-Grenze muss der positiven RAM-Speichergrenze entsprechen')
  if (!Number.isFinite(Number(cpus)) || Number(cpus) <= 0) throw Error('Die CPU-Grenze muss eine positive endliche Zahl sein')
}

function serviceSpec() {
  const spec = JSON.parse(process.env.PARLWIN_TEST_SERVICE_SPEC || 'null')
  if (!spec || Array.isArray(spec) || typeof spec !== 'object' || typeof spec.image !== 'string' || !spec.image) throw Error('Der tatsächlich gerenderte Compose-Dienst fehlt')
  unprivileged(spec.user)
  return spec
}

if (mode === '--service-from-json') {
  const json = fs.readFileSync(0, 'utf8')
  if (json.length > 2 * 1024 * 1024) throw Error('Die gerenderte Compose-Konfiguration ist zu gross')
  const spec = JSON.parse(json).services?.[args[0]]
  if (!spec) throw Error('Der verlangte Compose-Dienst fehlt')
  process.stdout.write(JSON.stringify(spec))
} else if (mode === '--service-image') {
  process.stdout.write(serviceSpec().image + '\n')
} else if (mode === '--service-user') {
  process.stdout.write(serviceSpec().user + '\n')
} else if (mode === '--limits-check') {
  await limits(...args)
} else if (mode === '--user-check') {
  unprivileged(args[0])
} else if (mode === '--network-check') {
  networkCheck(args[0] || '')
} else if (mode === '--cid-path') {
  checkBase()
  const directory = fs.mkdtempSync(path.join(base, 'php-cid-'))
  process.stdout.write(path.join(directory, 'container.id') + '\n')
} else if (mode === '--cid-value') {
  process.stdout.write(cidValue(args[0]) + '\n')
} else if (mode === '--cid-cleanup') {
  const [file] = args
  const directory = cidPath(file)
  if (fs.existsSync(file)) { cidValue(file); fs.unlinkSync(file) }
  fs.rmdirSync(directory)
} else if (mode === '--image-user') {
  const [image] = args
  if (!image) throw Error('Das tatsächlich geprüfte Image fehlt')
  const user = docker('image', 'inspect', '--format', '{{.Config.User}}', image)
  if (!user || /^root(?::|$)/i.test(user) || /^0+(?::|$)/.test(user)) throw Error('Das geprüfte Image benötigt einen ausdrücklich unprivilegierten USER')
  if (process.env.PARLWIN_TEST_USER && process.env.PARLWIN_TEST_USER !== user) throw Error('Der Testbenutzer stimmt nicht mit dem tatsächlichen Image-USER überein')
  process.stdout.write(user + '\n')
} else if (mode === '--state') {
  const [name] = args
  if (!namePattern.test(name || '') && !/^[a-f0-9]{64}$/.test(name || '')) throw Error('Der eigene Testcontainer fehlt')
  const state = JSON.parse(docker('inspect', '--format', '{{json .State}}', name))
  if (!Number.isInteger(state.ExitCode) || typeof state.OOMKilled !== 'boolean' || typeof state.Error !== 'string') throw Error('Der tatsächliche Container-Endstand ist unvollständig')
  process.stdout.write('##CONTAINER_STATE ' + JSON.stringify(state) + '\n')
  if (state.OOMKilled || state.Error) throw Error(`Container-Fehler: tatsächlicher Exit ${state.ExitCode}; OOMKilled=${state.OOMKilled}; ${state.Error}`)
} else if (mode === '--image-result') {
  const [codeText, executable, inputFile] = args
  const { ablagePruefen } = await import('./hilfen.mjs')
  const file = ablagePruefen(path.resolve(inputFile))
  const code = Number(codeText)
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.uid !== process.getuid() || stat.size > 2 * 1024 * 1024) throw Error('Das eigene Containerprotokoll fehlt oder ist zu gross')
  const text = fs.readFileSync(file, 'utf8')
  const line = text.split('\n').filter(line => line.startsWith('##CONTAINER_STATE ')).at(-1)
  if (!line) throw Error(`Container-Endstand fehlt bei Exit ${code}: ${text}`)
  const state = JSON.parse(line.slice('##CONTAINER_STATE '.length))
  if (code === 0 && state.ExitCode === 0 && state.OOMKilled === false && state.Error === '') process.exit(0)
  const escaped = executable.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const missing = new RegExp('stat ' + escaped + ': no such file or directory')
  if ([126, 127, 128].includes(code) && state.OOMKilled === false && missing.test(state.Error)) process.exit(127)
  // Mit Init-Prozess (docker-init, tini) meldet nicht die Laufzeit, sondern der Init-Prozess das fehlende Programm.
  const initFehlt = new RegExp('\\[FATAL tini \\(\\d+\\)\\] exec ' + escaped + ' failed: No such file or directory')
  if (code === 127 && state.ExitCode === 127 && state.OOMKilled === false && state.Error === '' && initFehlt.test(text)) process.exit(127)
  process.stderr.write(`Container-Fehler: Exit ${code}; tatsächlicher Exit ${state.ExitCode}; OOMKilled=${state.OOMKilled}; ${state.Error}\n${text}`)
  process.exit(1)
} else if (mode === '--verify') {
  const [project, name] = args
  if (!owner || !projectPattern.test(project || '') || !namePattern.test(name || '')) throw Error('Der eigene PHP-Testcontainer fehlt')
  const [container] = JSON.parse(docker('inspect', '--type', 'container', name))
  const labels = container?.Config?.Labels || {}
  if (!/^[a-f0-9]{64}$/.test(container?.Id || '') || labels['claude.machine-run'] !== owner || labels['com.docker.compose.project'] !== project || labels['com.docker.compose.project.working_dir'] !== root || !labels['com.docker.compose.config-hash'] || labels['com.docker.compose.oneoff'] !== 'False' || container.State?.Running || container.State?.Paused) throw Error('Der erzeugte PHP-Testcontainer gehört keinem regulären eigenen Compose-Dienst')
} else if (mode === '--wait') {
  const [project] = args
  if (!projectPattern.test(project || '') || !owner) throw Error('Das eigene PHP-Testprojekt fehlt')
  if (process.env.MACHINE_LOCK_DOCKER_OWNER !== owner) throw Error('Die Queue-Zuordnung passt nicht zum eigenen PHP-Testaufrufer')
  {
    const file = path.join(os.homedir(), '.claude', 'locks', 'runs', owner.replace(/[^A-Za-z0-9._-]/g, '_') + '.json')
    const deadline = Date.now() + 45000
    let registered = false
    while (Date.now() < deadline) {
      if (fs.existsSync(file)) {
        const stat = fs.lstatSync(file)
        if (!stat.isFile() || stat.uid !== process.getuid() || stat.size > 1024 * 1024) throw Error('Der Ressourcenstand der Queue gehört einem anderen Aufrufer')
        const record = JSON.parse(fs.readFileSync(file, 'utf8'))
        if (record.who !== owner || !record.dir || !(root === record.dir || root.startsWith(record.dir + path.sep)) || !Number.isSafeInteger(record.pid) || !fs.existsSync('/proc/' + record.pid)) throw Error('Der Ressourcenstand passt nicht zum eigenen Queue-Aufrufer')
        if (record.projects?.includes(project)) { registered = true; break }
      }
      await setTimeout(1000)
    }
    if (!registered) throw Error('Die Queue hat das PHP-Testprojekt nicht registriert: ' + project)
  }
} else if (mode === '--cleanup') {
  checkBase()
  const [file] = args
  const directory = path.dirname(file || '')
  if (path.dirname(directory) !== base || !path.basename(directory).startsWith('php-compose-') || path.basename(file || '') !== 'compose.json' || fs.realpathSync(directory) !== directory) throw Error('Die Compose-Datei liegt ausserhalb der eigenen PHP-Testablage')
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.uid !== process.getuid()) throw Error('Die Compose-Datei gehört einem anderen Aufrufer')
  const config = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (config.services?.['php-test']?.labels?.['claude.machine-run'] !== literal(owner)) throw Error('Die Compose-Datei gehört einem anderen Lauf')
  fs.unlinkSync(file)
  fs.rmdirSync(directory)
} else {
  const [project, name, image, memoryFlag, memory, swapFlag, swap, cpuFlag, cpus, separator, ...command] = [mode, ...args]
  if (!owner || !projectPattern.test(project || '') || !namePattern.test(name || '')) throw Error('Aufrufer, Projekt oder Name des PHP-Testcontainers fehlt')
  if (!image || memoryFlag !== '--memory' || swapFlag !== '--memory-swap' || cpuFlag !== '--cpus' || separator !== '--' || !memory || !swap || !Number.isFinite(Number(cpus)) || Number(cpus) <= 0) throw Error('Die Ressourcengrenzen des PHP-Testcontainers sind ungültig')
  await limits(memory, swap, cpus)
  const spec = process.env.PARLWIN_TEST_SERVICE_SPEC ? serviceSpec() : null
  if (spec && spec.image !== image) throw Error('Das gerenderte Compose-Image stimmt nicht mit dem tatsächlich geprüften Image überein')
  for (const query of [
    ['ps', '--all', '--filter', 'name=^/' + name + '$', '--format', '{{.ID}}'],
    ['ps', '--all', '--filter', 'label=com.docker.compose.project=' + project, '--format', '{{.ID}}'],
    ['network', 'ls', '--filter', 'label=com.docker.compose.project=' + project, '--format', '{{.ID}}'],
    ['volume', 'ls', '--filter', 'label=com.docker.compose.project=' + project, '--format', '{{.Name}}'],
  ]) if (docker(...query)) throw Error('Das PHP-Testprojekt oder sein Containername wird bereits verwendet: ' + project)
  const config = { name: project, services: { 'php-test': {
    image, pull_policy: 'never', container_name: name, init: true, user: 'somebody',
    mem_limit: memory, memswap_limit: swap, cpus: Number(cpus), command: command.map(value => value.replaceAll('$', () => '$$')),
    labels: { 'claude.machine-run': literal(owner) },
  } }, networks: { default: { labels: { 'claude.machine-run': literal(owner) } } } }
  const service = config.services['php-test']
  if (spec) {
    const allowed = new Set(['image', 'user', 'working_dir', 'environment', 'command', 'entrypoint', 'build', 'networks', 'mem_limit', 'memswap_limit', 'cpus', 'labels', 'init', 'read_only', 'cap_drop', 'security_opt', 'pids_limit', 'pull_policy', 'stop_signal', 'stop_grace_period', 'tmpfs', 'ulimits', 'shm_size'])
    for (const key of Object.keys(spec)) if (!allowed.has(key)) throw Error('Die Compose-Einstellung muss vor der Übernahme geprüft werden: ' + key)
    if (spec.networks && (Object.keys(spec.networks).some(name => name !== 'default') || spec.networks.default && Object.keys(spec.networks.default).length)) throw Error('Der einzelne Testdienst benötigt ein eigenes Standardnetz')
    if (spec.labels && Object.entries(spec.labels).some(([key, value]) => key.startsWith('com.docker.compose.') || key === 'claude.machine-run' && String(value).replaceAll('$$', () => '$') !== owner)) throw Error('Die gerenderte Compose-Konfiguration enthält eine fremde Erstellerzuordnung')
    if (spec.security_opt?.some(value => !/^no-new-privileges(?::true)?$/.test(value))) throw Error('Die Compose-Sicherheitsoption benötigt eine ausdrückliche Prüfung')
    const { networks, labels, ...settings } = spec
    // Der kanonische Compose-Export schützt seine Dollarzeichen bereits.
    Object.assign(service, settings)
    service.labels = { ...labels, 'claude.machine-run': literal(owner) }
    service.mem_limit = Number(spec.mem_limit)
    service.memswap_limit = Number(spec.memswap_limit)
    service.cpus = Number(spec.cpus)
    if (!Number.isSafeInteger(service.mem_limit) || service.mem_limit <= 0 || service.memswap_limit !== service.mem_limit || !Number.isFinite(service.cpus) || service.cpus <= 0) throw Error('Der gerenderte Testdienst benötigt begrenzten RAM ohne zusätzlichen Swap und eine CPU-Grenze')
  }
  if (process.env.PARLWIN_TEST_INHERIT_COMMAND === '1') {
    if (command.length || process.env.PARLWIN_TEST_SERVICE_SPEC) throw Error('Der geerbte Image-Cmd darf keine zusätzlichen Kommandoargumente erhalten')
    delete service.command
  }
  if (process.env.PARLWIN_TEST_ENTRYPOINT) service.entrypoint = [literal(process.env.PARLWIN_TEST_ENTRYPOINT)]
  if (process.env.PARLWIN_TEST_NETWORK_MODE) service.network_mode = networkCheck(process.env.PARLWIN_TEST_NETWORK_MODE)
  if (process.env.PARLWIN_TEST_WORKDIR) service.working_dir = literal(process.env.PARLWIN_TEST_WORKDIR)
  if (process.env.PARLWIN_TEST_USER) {
    const user = process.env.PARLWIN_TEST_USER
    service.user = unprivileged(user)
  }
  if (process.env.PARLWIN_TEST_ENV_JSON) {
    const environment = JSON.parse(process.env.PARLWIN_TEST_ENV_JSON)
    if (!environment || Array.isArray(environment) || typeof environment !== 'object' || Object.entries(environment).some(([name, value]) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || typeof value !== 'string')) throw Error('Die ausdrückliche Testumgebung ist ungültig')
    service.environment = Object.fromEntries(Object.entries(environment).map(([name, value]) => [name, literal(value)]))
  }
  const content = JSON.stringify(config) + '\n'
  checkBase()
  const directory = fs.mkdtempSync(path.join(base, 'php-compose-'))
  const file = path.join(directory, 'compose.json')
  let ownFile = false
  try {
    const descriptor = fs.openSync(file, 'wx', 0o600)
    ownFile = true
    try { fs.writeFileSync(descriptor, content) } finally { fs.closeSync(descriptor) }
  } catch (error) {
    const errors = [error]
    if (ownFile) {
      try { fs.unlinkSync(file) } catch (cleanupError) { errors.push(cleanupError) }
    }
    try { fs.rmdirSync(directory) } catch (cleanupError) { errors.push(cleanupError) }
    if (errors.length > 1) throw new AggregateError(errors, 'Die eigene Compose-Publikation ist fehlgeschlagen; verbliebene Ablage: ' + directory)
    throw error
  }
  process.stdout.write(file + '\n')
}
