import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
if (!quelle || !path.isAbsolute(quelle)) throw Error('Die private Quellvariante fehlt')
const ablagen = []
const composeDateien = []
const MANAGED_SHELL_TIMEOUT = 50_000

function preloadRuntime() {
  const fs = require('node:fs')
  const { syncBuiltinESMExports } = require('node:module')
  const read = fs.readFileSync.bind(fs)
  fs.readFileSync = (file, ...args) => {
    const name = String(file)
    if (name === '/proc/meminfo') return 'MemAvailable: ' + process.env.FIXTURE_FREE_KIB + ' kB\n'
    if (name === '/proc/self/cgroup') return '0::/source-contract-fixture\n'
    if (name.startsWith('/sys/fs/cgroup/source-contract-fixture/')) {
      if (name.endsWith('memory.current') || name.endsWith('memory.peak')) return String(1024**3)
      if (name.endsWith('memory.high') || name.endsWith('memory.max')) return String(24*1024**3)
      if (name.endsWith('memory.events')) return 'high 0\noom 0\noom_kill 0\n'
    }
    const value = read(file,...args)
    if (name.endsWith('/source-contract-fixture.json') && process.argv[1] !== process.env.FIXTURE_DOCKER) {
      fs.appendFileSync(process.env.FIXTURE_LOG,JSON.stringify(['queue-read',JSON.parse(String(value)).projects])+'\n')
    }
    return value
  }
  syncBuiltinESMExports()
}

function dockerDouble() {
  const fs = require('node:fs')
  const crypto = require('node:crypto')
  const a = process.argv.slice(2)
  const state = JSON.parse(fs.readFileSync(process.env.FIXTURE_STATE,'utf8'))
  const log = value => fs.appendFileSync(process.env.FIXTURE_LOG,JSON.stringify(value)+'\n')
  const save = () => fs.writeFileSync(process.env.FIXTURE_STATE,JSON.stringify(state))
  const idFor = name => crypto.createHash('sha256').update(name).digest('hex')
  const byName = name => state.containers.find(c => c.Id === name || c.Name === '/'+name)
  log(a)
  if (a[0] === 'build' || a[0] === 'pull') process.exit(0)
  if (a[0] === 'image') {
    if (a.includes('{{.Config.User}}')) console.log(a.at(-1).startsWith('curlimages/') ? 'curl_user' : 'somebody')
    else console.log(JSON.stringify([{Config:{User:'somebody'}}]))
    process.exit(0)
  }
  if (a[0] === 'ps') {
    let selected = state.containers
    if (a.includes('--filter')) {
      const f = a[a.indexOf('--filter')+1]
      if (f.startsWith('name=')) selected = selected.filter(c => c.Name === '/'+f.slice(7,-1))
      else if (f.startsWith('label=')) selected = selected.filter(c => c.Config.Labels['com.docker.compose.project'] === f.split('=').at(-1))
      else selected = []
    }
    for (const c of selected) console.log(c.Id)
    process.exit(0)
  }
  if (a[0] === 'network' || a[0] === 'volume') process.exit(0)
  if (a[0] === 'inspect' || a.slice(0,2).join(' ') === 'container inspect') {
    const c = byName(a.at(-1))
    if (!c) { console.error('Error: No such container: '+a.at(-1)); process.exit(1) }
    const format = a.includes('--format') ? a[a.indexOf('--format')+1] : ''
    if (format === '{{json .State}}') console.log(JSON.stringify(c.State))
    else if (format === '{{.State.ExitCode}}') console.log(c.State.ExitCode)
    else console.log(JSON.stringify(a.includes('--type') ? [c] : c))
    process.exit(0)
  }
  if (a[0] === 'compose') {
    const project = a[a.indexOf('-p')+1]
    if (a.includes('create')) {
      const file = a[a.indexOf('--file')+1]
      const spec = JSON.parse(fs.readFileSync(file,'utf8'))
      const service = spec.services['php-test']
      log(['compose-spec',project,service])
      if (Object.keys(service.labels).some(key => key !== 'claude.machine-run')) throw Error('Caller forged Compose labels')
      const labels = {...service.labels,'com.docker.compose.project':project,
        'com.docker.compose.project.working_dir':a[a.indexOf('--project-directory')+1],
        'com.docker.compose.config-hash':idFor(JSON.stringify(spec)),'com.docker.compose.oneoff':'False'}
      if (process.env.FIXTURE_FOREIGN === '1') labels['claude.machine-run'] = 'foreign'
      state.containers.push({Id:idFor(service.container_name),Name:'/'+service.container_name,Config:{Labels:labels,User:service.user},
        State:{Running:false,Paused:false,ExitCode:0,OOMKilled:false,Error:''},project,spec:service})
      const record = JSON.parse(fs.readFileSync(process.env.FIXTURE_QUEUE,'utf8'))
      record.projects.push(project)
      fs.writeFileSync(process.env.FIXTURE_QUEUE,JSON.stringify(record))
      save()
      process.exit(0)
    }
    if (a.includes('down')) {
      if (process.env.FIXTURE_RETAIN_CURL === '1' && state.containers.some(c => c.project === project && c.Name.includes('holer'))) process.exit(0)
      state.containers = state.containers.filter(c => c.project !== project)
      save()
      process.exit(0)
    }
    if (a.includes('ps')) { for (const c of state.containers.filter(c => c.project === project)) console.log(c.Id); process.exit(0) }
    throw Error('Unexpected controlled Compose operation')
  }
  if (a[0] === 'start') {
    const c = byName(a.at(-1))
    const fail = process.env.FIXTURE_STAGE === 'source' || c.Name.includes('holer')
    c.State = {Running:!fail,Paused:false,ExitCode:fail ? 125 : 0,OOMKilled:false,Error:fail ? 'controlled startup failure' : ''}
    save()
    process.exit(fail ? 125 : 0)
  }
  if (a[0] === 'run') {
    const name = a[a.indexOf('--name')+1]
    if (process.env.FIXTURE_FOREIGN === '1') {
      state.containers.push({Id:'f'.repeat(64),Name:'/'+name,Config:{Labels:{'claude.machine-run':'foreign'}},
        State:{Running:true,Paused:false,ExitCode:0,OOMKilled:false,Error:''}})
      save()
      process.exit(125)
    }
    if (process.env.FIXTURE_COLLISION === '1') {
      state.containers.push({Id:'f'.repeat(64),Name:'/'+name,Config:{Labels:{owner:'foreign'}},State:{Running:true,Paused:false}})
      save()
      process.exit(125)
    }
    if (process.env.PACTA_LOCK_HOLDER_MACHINE) process.exit(125)
    const id = idFor(name)
    const fail = name.includes('holer')
    state.containers.push({Id:id,Name:'/'+name,Config:{Labels:{}},
      State:{Running:!fail,Paused:false,ExitCode:fail?125:0,OOMKilled:false,Error:fail?'controlled startup failure':''}})
    if (a.includes('--cidfile')) fs.writeFileSync(a[a.indexOf('--cidfile')+1],id+'\n')
    save()
    process.exit(name.includes('holer') ? 125 : 0)
  }
  if (a[0] === 'rm') {
    state.containers = state.containers.filter(c => !a.includes(c.Id) && !a.includes(c.Name.slice(1)))
    save()
    process.exit(0)
  }
  throw Error('Unexpected controlled Docker call: '+JSON.stringify(a))
}

function ausfuehren({ frei = 32*1024**3, verwaltet = true, stufe = 'curl', fremd = false, kollision = false, curlBleibt = false } = {}) {
  const basis = path.join(quelle,'tests/.regression')
  fs.mkdirSync(basis,{recursive:true})
  const ablage = fs.mkdtempSync(path.join(basis,'quelle-fixture-'))
  ablagen.push(ablage)
  const log = path.join(ablage,'docker.jsonl')
  const state = path.join(ablage,'state.json')
  const home = path.join(ablage,'home')
  const queue = path.join(home,'.claude/locks/runs/source-contract-fixture.json')
  fs.mkdirSync(path.dirname(queue),{recursive:true})
  fs.writeFileSync(queue,JSON.stringify({who:'source-contract-fixture',pid:process.pid,dir:quelle,ownership:'caller-label-v1',projects:[],images:[],paused:[]}))
  fs.writeFileSync(state,JSON.stringify({containers:[]}))
  const loader = path.join(ablage,'preload.cjs')
  fs.writeFileSync(path.join(ablage,'package.json'),'{"type":"commonjs"}\n')
  fs.writeFileSync(loader,'('+preloadRuntime.toString()+')()')
  const docker = path.join(ablage,'docker')
  fs.writeFileSync(docker,'#!'+process.execPath+'\n('+dockerDouble.toString()+')()',{mode:0o700})
  const env = {...process.env,HOME:home,PATH:ablage+path.delimiter+process.env.PATH,
    NODE_OPTIONS:((process.env.NODE_OPTIONS || '')+' --require='+loader).trim(),FIXTURE_DOCKER:docker,FIXTURE_LOG:log,FIXTURE_STATE:state,FIXTURE_QUEUE:queue,
    FIXTURE_FREE_KIB:String(frei/1024),FIXTURE_STAGE:stufe,FIXTURE_FOREIGN:fremd?'1':'0',FIXTURE_COLLISION:kollision?'1':'0',FIXTURE_RETAIN_CURL:curlBleibt?'1':'0',
    PARLWIN_REGRESSION_ABLAGE:path.join(ablage,'output'),PARLWIN_QUELLE_PROJEKT:'',PARLWIN_QUELLE_TEST_GEBAUT:'1',
    PARLWIN_QUELLE_MEMORY_LIMIT:'64m',PARLWIN_CURL_MEMORY_LIMIT:'64m',PARLWIN_QUELLE_TEST_CPUS:'1',
    PARLWIN_TEST_WORKDIR:'',PARLWIN_TEST_ENV_JSON:'',PARLWIN_TEST_SERVICE_SPEC:'',PARLWIN_TEST_PRESERVE_IMAGE_USER:'',
    PACTA_LOCK_HOLDER_MACHINE:verwaltet?'source-contract-fixture':'',MACHINE_LOCK_DOCKER_OWNER:verwaltet?'source-contract-fixture':''}
  const result = spawnSync('bash',[path.join(quelle,'tests/quelle-contract.sh')],{cwd:quelle,env,encoding:'utf8',timeout:45000})
  expect(result.error).toBeUndefined()
  const aufrufe = fs.existsSync(log)?fs.readFileSync(log,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[]
  for (const a of aufrufe.filter(a => a[0] === 'compose' && a.includes('create'))) composeDateien.push(a[a.indexOf('--file')+1])
  return {...result,aufrufe,
    state:JSON.parse(fs.readFileSync(state,'utf8'))}
}

function spaeterEndstand(state) {
  const basis = path.join(quelle,'tests/.regression')
  fs.mkdirSync(basis,{recursive:true})
  const ablage = fs.mkdtempSync(path.join(basis,'quelle-fixture-'))
  ablagen.push(ablage)
  fs.writeFileSync(path.join(ablage,'package.json'),'{"type":"commonjs"}\n')
  const id = 'a'.repeat(64)
  const stateFile = path.join(ablage,'state.json')
  fs.writeFileSync(stateFile,JSON.stringify({containers:[{Id:id,Name:'/owned-source',State:state}]}))
  const docker = path.join(ablage,'docker')
  fs.writeFileSync(docker,'#!'+process.execPath+'\n('+dockerDouble.toString()+')()',{mode:0o700})
  const result = spawnSync(process.execPath,[path.join(quelle,'tests/regression/quelle-container.mjs'),'--state-if-present',id],{
    cwd:quelle,encoding:'utf8',timeout:15000,env:{...process.env,PATH:ablage+path.delimiter+process.env.PATH,FIXTURE_STATE:stateFile,FIXTURE_LOG:path.join(ablage,'docker.jsonl')},
  })
  expect(result.error).toBeUndefined()
  return result
}

afterEach(() => {
  for (const file of new Set(composeDateien.splice(0))) {
    if (!fs.existsSync(file)) continue
    const directory = path.dirname(file)
    if (path.dirname(directory) !== path.join(quelle,'tests/.regression') || !path.basename(directory).startsWith('php-compose-') || !fs.lstatSync(file).isFile()) throw Error('Unbekannte Compose-Datei bleibt erhalten')
    const spec = JSON.parse(fs.readFileSync(file,'utf8'))
    if (spec.services?.['php-test']?.labels?.['claude.machine-run'] !== 'source-contract-fixture') throw Error('Fremde Fixture-Datei bleibt erhalten')
    fs.unlinkSync(file)
    fs.rmdirSync(directory)
  }
  for (const p of ablagen.splice(0)) fs.rmSync(p,{recursive:true,force:true})
})

describe('Quellenserver und Curl mit tatsächlichen Startgrenzen', () => {
  it('erreicht bei fehlender Reserve weder Bau noch Containerstart', () => {
    const r = ausfuehren({frei:8*1024**3})
    expect(r.status).not.toBe(0)
    expect(r.aufrufe.filter(a => ['build','run','start'].includes(a[0]) || a.includes('create'))).toEqual([])
    expect(r.stderr+r.stdout).toContain('8GiB')
  })
  it('erstellt beide verwalteten Dienste regulär mit gemessenem Benutzer und begrenztem RAM, Swap und CPU', () => {
    const r = ausfuehren()
    const creates = r.aufrufe.filter(a => a[0] === 'compose' && a.includes('create'))
    expect(creates).toHaveLength(2)
    expect(r.aufrufe.some(a => a[0] === 'run')).toBe(false)
    for (const c of creates) expect(c).toEqual(expect.arrayContaining(['--no-recreate','--no-build','--pull','never']))
    const starts = r.aufrufe.filter(a => a[0] === 'start')
    expect(starts).toHaveLength(2)
    for (const name of starts.map(a => a.at(-1))) expect(name).toMatch(/^parlwin-quelle-(vertrag|holer)-/)
    const specs = r.aufrufe.filter(a => a[0] === 'compose-spec').map(a => a[2])
    expect(specs).toHaveLength(2)
    for (const spec of specs) {
      expect(spec.mem_limit).toBe('64m')
      expect(spec.memswap_limit).toBe('64m')
      expect(spec.cpus).toBe(1)
      expect(spec.user).toBe(spec.image.startsWith('curlimages/') ? 'curl_user' : 'somebody')
    }
    expect(Object.hasOwn(specs[0],'command')).toBe(false)
    expect(specs[1].entrypoint).toEqual(['sleep'])
    expect(specs[1].command).toEqual(['3600'])
    expect(r.status).not.toBe(0)
    expect(r.state.containers).toEqual([])
  }, MANAGED_SHELL_TIMEOUT)
  it('nimmt die tatsächliche Queue-Aufnahme beider Projekte vor ihrem Start auf', () => {
    const r = ausfuehren()
    const creates = r.aufrufe.filter(a => a[0] === 'compose' && a.includes('create'))
    expect(creates).toHaveLength(2)
    for (const create of creates) {
      const project = create[create.indexOf('-p')+1]
      const createAt = r.aufrufe.indexOf(create)
      const enrolled = r.aufrufe.findIndex((a,i) => i > createAt && a[0] === 'queue-read' && a[1].includes(project))
      const startAt = r.aufrufe.findIndex((a,i) => i > createAt && a[0] === 'start')
      expect(enrolled).toBeGreaterThan(createAt)
      expect(startAt).toBeGreaterThan(enrolled)
    }
  }, MANAGED_SHELL_TIMEOUT)
  it('erhält menschliche Namen und Namespace-Verbindung mit begrenzten direkten Containern', () => {
    const r = ausfuehren({verwaltet:false})
    const runs = r.aufrufe.filter(a => a[0] === 'run')
    expect(runs).toHaveLength(2)
    for (const args of runs) expect(args).toEqual(expect.arrayContaining(['--memory','64m','--memory-swap','64m','--cpus','1','--cidfile']))
    expect(runs[0][runs[0].indexOf('--name')+1]).toMatch(/^parlwin-quelle-vertrag-/)
    expect(runs[1][runs[1].indexOf('--name')+1]).toMatch(/^parlwin-quelle-holer-/)
    expect(runs[1][runs[1].indexOf('--network')+1]).toMatch(/^container:/)
    expect(r.state.containers).toEqual([])
  }, MANAGED_SHELL_TIMEOUT)
  it('erhält den menschlichen Startweg auch unterhalb der AI-Reserve', () => {
    const r = ausfuehren({verwaltet:false,frei:8*1024**3})
    expect(r.aufrufe.filter(a => a[0] === 'run')).toHaveLength(2)
    expect(r.state.containers).toEqual([])
  }, MANAGED_SHELL_TIMEOUT)
  it('erhält einen vor dem eigenen Create gefundenen fremden menschlichen Container', () => {
    const r = ausfuehren({verwaltet:false,kollision:true})
    expect(r.status).not.toBe(0)
    expect(r.state.containers.some(c => c.Id === 'f'.repeat(64))).toBe(true)
    expect(r.aufrufe.filter(a => a[0] === 'rm')).toEqual([])
  })
  it('entfernt nach verlorener tatsächlicher Caller-Zuordnung keinen fremden Compose-Dienst', () => {
    const r = ausfuehren({fremd:true,stufe:'source'})
    expect(r.status).not.toBe(0)
    expect(r.state.containers.some(c => c.Config.Labels['claude.machine-run'] === 'foreign')).toBe(true)
    expect(r.aufrufe.filter(a => a[0] === 'compose' && a.includes('down'))).toEqual([])
  })
  it('erhält den Quellen-Namespace und beide Identitäten, wenn Curl nach Compose down vorhanden bleibt', () => {
    const r = ausfuehren({curlBleibt:true})
    expect(r.status).not.toBe(0)
    expect(r.state.containers).toHaveLength(2)
    const downs = r.aufrufe.filter(a => a[0] === 'compose' && a.includes('down'))
    expect(downs).toHaveLength(1)
    expect(r.stderr).toContain('das Quellenprojekt mit seinem Container-Netz bleibt')
    for (const create of r.aufrufe.filter(a => a[0] === 'compose' && a.includes('create'))) expect(fs.existsSync(create[create.indexOf('--file')+1])).toBe(true)
  }, MANAGED_SHELL_TIMEOUT)
  it('meldet einen späten OOM137 nach dem tatsächlichen Endstand als Fehler', () => {
    const r = spaeterEndstand({Running:false,Paused:false,ExitCode:137,OOMKilled:true,Error:''})
    expect(r.status).not.toBe(0)
    expect(r.stdout).toContain('##CONTAINER_STATE ')
    expect(r.stdout).toContain('"OOMKilled":true')
    expect(r.stderr).toContain('OOM')
  })
})
