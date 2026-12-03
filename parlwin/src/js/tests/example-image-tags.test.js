// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const wurzel = [0, 1, 2, 3].reduce(ort => path.dirname(ort), path.dirname(fileURLToPath(import.meta.url)))
const ablagen = []
afterEach(() => { for (const p of ablagen.splice(0)) fs.rmSync(p, { recursive: true, force: true }) })

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-example-tags-'))
  ablagen.push(root)
  fs.mkdirSync(path.join(root, 'example'))
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '9.8.7' }))
  fs.writeFileSync(path.join(root, 'example/docker-compose.yml'), 'services:\n  frontend:\n    image: mwaeckerlin/parliament-winterthur-tool:nginx-v1.1.15\n  backend:\n    image: mwaeckerlin/parliament-winterthur-tool:php-fpm-nc33-v1.1.15\n  realtime:\n    image: mwaeckerlin/parliament-winterthur-tool:realtime\n  janus:\n    image: mwaeckerlin/nextcloud:janus\n  database:\n    image: mariadb:latest\n')
  return root
}

function aufruf(root, branch, check = false) {
  return spawnSync('python3', [path.join(wurzel, 'scripts/sync-example-images.py'), '--root', root, '--branch', branch, ...(check ? ['--check'] : [])], { cwd: root, encoding: 'utf8', timeout: 20_000 })
}

function versionFixture() {
  const root = fixture()
  const scripts = JSON.parse(fs.readFileSync(path.join(wurzel, 'package.json'), 'utf8')).scripts
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'isolated-parlwin-version-fixture', version: '9.8.7', scripts: { version: scripts.version, 'sync:examples': scripts['sync:examples'] } }))
  fs.mkdirSync(path.join(root, 'scripts'))
  fs.copyFileSync(path.join(wurzel, 'scripts/sync-example-images.py'), path.join(root, 'scripts/sync-example-images.py'))
  fs.writeFileSync(path.join(root, 'notizen.txt'), 'Unveränderter Ausgang\n')
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-npm-cache-'))
  ablagen.push(cache)
  const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1', GIT_CEILING_DIRECTORIES: path.dirname(root), npm_config_cache: cache, npm_config_update_notifier: 'false' }
  const git = args => {
    const r = spawnSync('git', args, { cwd: root, env, encoding: 'utf8', timeout: 10_000 })
    expect(r.status, r.stdout + r.stderr).toBe(0)
    return r.stdout.trim()
  }
  return { root, env, git }
}

function gitFixture(f) {
  f.git(['init', '--quiet', '-b', 'master'])
  f.git(['config', 'user.name', 'Isolierter Test'])
  f.git(['config', 'user.email', 'fixture@example.test'])
  f.git(['add', 'package.json', 'example/docker-compose.yml', 'scripts/sync-example-images.py', 'notizen.txt'])
  f.git(['commit', '--quiet', '-m', 'Isolierter Ausgangsstand'])
}

function npmVersion(f, extra = []) {
  return spawnSync('npm', ['version', 'patch', '--no-commit-hooks', ...extra], { cwd: f.root, env: f.env, encoding: 'utf8', timeout: 30_000 })
}

function kind(befehl, argumente, optionen = {}) {
  const prozess = spawn(befehl, argumente, { ...optionen, stdio: ['ignore', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  prozess.stdout.on('data', x => { stdout += x })
  prozess.stderr.on('data', x => { stderr += x })
  const ende = new Promise((resolve, reject) => {
    prozess.on('error', reject)
    prozess.on('close', code => resolve({ code, stdout, stderr }))
  })
  return { prozess, ende }
}

async function warten(bedingung, diagnose) {
  const frist = Date.now() + 15_000
  while (!bedingung()) {
    if (Date.now() >= frist) throw new Error(diagnose)
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

describe('Eigene Image-Tags der Auslieferung', () => {
  it('nimmt aktualisierte Image-Tags in den tatsächlichen npm-Versionstag auf', () => {
    const f = versionFixture()
    gitFixture(f)
    const r = npmVersion(f)
    expect(r.status, r.stdout + r.stderr).toBe(0)
    expect(JSON.parse(f.git(['show', 'v9.8.8:package.json'])).version).toBe('9.8.8')
    const beispiel = f.git(['show', 'v9.8.8:example/docker-compose.yml'])
    for (const rolle of ['nginx', 'php-fpm', 'realtime']) expect(beispiel).toContain(`mwaeckerlin/parliament-winterthur-tool:${rolle}-v9.8.8`)
    expect(f.git(['diff', '--name-only', 'v9.8.8^', 'v9.8.8']).split('\n').sort()).toEqual(['example/docker-compose.yml', 'package.json'])
    expect(f.git(['status', '--porcelain'])).toBe('')
  }, 40_000)

  it('erhält beim manuellen Image-Abgleich den vorhandenen Git-Index', () => {
    const f = versionFixture()
    gitFixture(f)
    fs.writeFileSync(path.join(f.root, 'notizen.txt'), 'Bereits gestagte fremde Änderung\n')
    f.git(['add', 'notizen.txt'])
    const vorher = f.git(['diff', '--cached', '--binary'])
    const r = spawnSync('npm', ['run', 'sync:examples'], { cwd: f.root, env: f.env, encoding: 'utf8', timeout: 30_000 })
    expect(r.status, r.stdout + r.stderr).toBe(0)
    expect(f.git(['diff', '--cached', '--binary'])).toBe(vorher)
    expect(f.git(['show', ':example/docker-compose.yml'])).toContain('nginx-v1.1.15')
    expect(fs.readFileSync(path.join(f.root, 'example/docker-compose.yml'), 'utf8')).toContain('nginx-v9.8.7')
  }, 40_000)

  it('erhält bei npm version ohne Git-Tag den bisherigen Commit und den Git-Index', () => {
    const f = versionFixture()
    gitFixture(f)
    const vorher = f.git(['rev-parse', 'HEAD'])
    const r = npmVersion(f, ['--no-git-tag-version'])
    expect(r.status, r.stdout + r.stderr).toBe(0)
    expect(f.git(['rev-parse', 'HEAD'])).toBe(vorher)
    expect(f.git(['diff', '--cached', '--binary'])).toBe('')
    expect(f.git(['tag', '--list'])).toBe('')
    expect(fs.readFileSync(path.join(f.root, 'example/docker-compose.yml'), 'utf8')).toContain('nginx-v9.8.8')
  }, 40_000)

  it('erhält npm version auch in einer eigenen Quelle ohne Git-Repository', () => {
    const f = versionFixture()
    const r = npmVersion(f)
    expect(r.status, r.stdout + r.stderr).toBe(0)
    expect(JSON.parse(fs.readFileSync(path.join(f.root, 'package.json'), 'utf8')).version).toBe('9.8.8')
    expect(fs.readFileSync(path.join(f.root, 'example/docker-compose.yml'), 'utf8')).toContain('nginx-v9.8.8')
    expect(fs.existsSync(path.join(f.root, '.git'))).toBe(false)
  }, 40_000)

  it('erhält den Bau auf einem anderen Entwicklungszweig ohne Nextcloud-Zusatz', () => {
    const root = fixture()
    const r = aufruf(root, 'feature/talk-backend')
    expect(r.status, r.stdout + r.stderr).toBe(0)
    const text = fs.readFileSync(path.join(root, 'example/docker-compose.yml'), 'utf8')
    for (const rolle of ['nginx', 'php-fpm', 'realtime']) expect(text).toContain(`mwaeckerlin/parliament-winterthur-tool:${rolle}-v9.8.7`)
    expect(text).not.toContain('-nc33-v')
  })

  it('erhält auf einem Entwicklungszweig die tatsächlich verwendete Nextcloud-Basislinie', () => {
    const root = fixture()
    fs.writeFileSync(path.join(root, 'Dockerfile.php-fpm'), 'FROM mwaeckerlin/nextcloud:php-fpm-nc35\n')
    const r = aufruf(root, 'feature/talk-backend')
    expect(r.status, r.stdout + r.stderr).toBe(0)
    const text = fs.readFileSync(path.join(root, 'example/docker-compose.yml'), 'utf8')
    for (const rolle of ['nginx', 'php-fpm', 'realtime']) expect(text).toContain(`mwaeckerlin/parliament-winterthur-tool:${rolle}-nc35-v9.8.7`)
  })

  it.each([['v9.8.7', 'tag', ''], ['nc35-v9.8.7', 'tag', '-nc35'], ['nc35', 'branch', '-nc35']])('ermittelt bei detached HEAD die tatsächliche Zuordnung %s', (referenz, art, zusatz) => {
    const root = fixture()
    const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1' }
    const git = args => {
      const r = spawnSync('git', args, { cwd: root, env, encoding: 'utf8', timeout: 10_000 })
      expect(r.status, r.stdout + r.stderr).toBe(0)
      return r.stdout.trim()
    }
    git(['init', '--quiet', '-b', 'master'])
    git(['config', 'user.name', 'Isolierter Test'])
    git(['config', 'user.email', 'fixture@example.test'])
    git(['add', 'package.json', 'example/docker-compose.yml'])
    git(['commit', '--quiet', '-m', 'Isolierter Ausgangsstand'])
    git([art, referenz])
    git(['checkout', '--quiet', '--detach', 'HEAD'])
    expect(git(['branch', '--show-current'])).toBe('')
    const r = spawnSync('python3', [path.join(wurzel, 'scripts/sync-example-images.py'), '--root', root], { cwd: root, env, encoding: 'utf8', timeout: 20_000 })
    expect(r.status, r.stdout + r.stderr).toBe(0)
    const text = fs.readFileSync(path.join(root, 'example/docker-compose.yml'), 'utf8')
    for (const rolle of ['nginx', 'php-fpm', 'realtime']) expect(text).toContain(`mwaeckerlin/parliament-winterthur-tool:${rolle}${zusatz}-v9.8.7`)
  })

  it.each([['master', ''], ['new', ''], ['nc33', '-nc33'], ['nc35', '-nc35'], ['nc35-v9.8.7', '-nc35']])('aktualisiert Version und Nextcloud-Linie für %s', (branch, suffix) => {
    const root = fixture()
    const datei = path.join(root, 'example/docker-compose.yml')
    const vorher = fs.readFileSync(datei, 'utf8')
    const veraltet = aufruf(root, branch, true)
    expect(veraltet.status, veraltet.stdout + veraltet.stderr).toBe(1)
    expect(fs.readFileSync(datei, 'utf8')).toBe(vorher)
    const geaendert = aufruf(root, branch)
    expect(geaendert.status, geaendert.stdout + geaendert.stderr).toBe(0)
    for (const rolle of ['nginx', 'php-fpm', 'realtime']) expect(fs.readFileSync(datei, 'utf8')).toContain(`mwaeckerlin/parliament-winterthur-tool:${rolle}${suffix}-v9.8.7`)
    expect(fs.readFileSync(datei, 'utf8')).toContain('mwaeckerlin/nextcloud:janus')
    expect(fs.readFileSync(datei, 'utf8')).toContain('mariadb:latest')
    expect(aufruf(root, branch, true).status).toBe(0)
    const stand = fs.readFileSync(datei, 'utf8')
    expect(aufruf(root, branch).status).toBe(0)
    expect(fs.readFileSync(datei, 'utf8')).toBe(stand)
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '9.8.8' }))
    expect(aufruf(root, branch).status).toBe(0)
    expect(fs.readFileSync(datei, 'utf8').match(/-v9\.8\.8/g)).toHaveLength(3)
  })

  it('verweigert eine ungültige Version vor jeder Änderung', () => {
    const root = fixture()
    const datei = path.join(root, 'example/docker-compose.yml')
    const vorher = fs.readFileSync(datei, 'utf8')
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: 'ungueltig' }))
    const r = aufruf(root, 'master')
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('semantische Version')
    expect(fs.readFileSync(datei, 'utf8')).toBe(vorher)
  })

  it('die Erzeugung der Nextcloud-Zweige aktualisiert das Beispiel vor dem Commit', () => {
    const skript = fs.readFileSync(path.join(wurzel, 'create-branches.sh'), 'utf8')
    const root = fixture()
    const bin = path.join(root, 'bin')
    fs.mkdirSync(bin)
    fs.mkdirSync(path.join(root, 'scripts'))
    fs.copyFileSync(path.join(wurzel, 'scripts/sync-example-images.py'), path.join(root, 'scripts/sync-example-images.py'))
    fs.writeFileSync(path.join(root, 'create-branches.sh'), skript)
    fs.writeFileSync(path.join(root, 'Dockerfile.php-fpm'), 'FROM mwaeckerlin/nextcloud:php-fpm\n')
    fs.writeFileSync(path.join(root, 'Dockerfile.nginx'), 'FROM mwaeckerlin/nextcloud:nginx\n')
    const protokoll = path.join(root, 'git-aufrufe.jsonl')
    fs.writeFileSync(path.join(bin, 'git'), `#!/usr/bin/env python3\nimport json\nimport os\nfrom pathlib import Path\nimport sys\nargs = sys.argv[1:]\nrecord = {'args': args}\nif args and args[0] == 'add':\n    record['compose'] = Path('example/docker-compose.yml').read_text()\nwith open(os.environ['TEST_GIT_PROTOKOLL'], 'a') as output:\n    output.write(json.dumps(record) + chr(10))\n`)
    fs.chmodSync(path.join(bin, 'git'), 0o755)
    const r = spawnSync('bash', [path.join(root, 'create-branches.sh'), '35'], {
      cwd: root, encoding: 'utf8', timeout: 20_000,
      env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH, BASE_COMMIT: 'synthetischer-stand', BASE_BRANCH: 'master', TEST_GIT_PROTOKOLL: protokoll },
    })
    expect(r.status, r.stdout + r.stderr).toBe(0)
    const aufrufe = fs.readFileSync(protokoll, 'utf8').trim().split('\n').map(x => JSON.parse(x))
    const hinzufuegen = aufrufe.find(x => x.args[0] === 'add')
    expect(hinzufuegen.args).toContain('example/docker-compose.yml')
    for (const rolle of ['nginx', 'php-fpm', 'realtime']) expect(hinzufuegen.compose).toContain(`mwaeckerlin/parliament-winterthur-tool:${rolle}-nc35-v9.8.7`)
    expect(aufrufe.some(x => x.args[0] === 'push')).toBe(true)
    const scripts = JSON.parse(fs.readFileSync(path.join(wurzel, 'package.json'), 'utf8')).scripts
    expect(scripts['sync:examples']).toBe('python3 scripts/sync-example-images.py')
    expect(scripts.version).toBe('npm run sync:examples -- --stage')
    for (const hook of ['prebuild', 'predeploy']) expect(scripts[hook]).toBe('npm run sync:examples')
  })

  it('serialisiert konkurrierende tatsächliche CLI-Aufrufe vor dem ersten Lesen', async () => {
    const root = fixture()
    const bereit = path.join(root, 'gesperrt')
    const freigabe = path.join(root, 'freigabe')
    const halter = path.join(root, 'halter.py')
    fs.writeFileSync(halter, `import fcntl\nimport os\nfrom pathlib import Path\nimport sys\nimport time\nroot = Path(sys.argv[1])\nfd = os.open(root, os.O_RDONLY | os.O_DIRECTORY)\nfcntl.flock(fd, fcntl.LOCK_EX)\n(root / 'gesperrt').write_text('bereit')\nfrist = time.monotonic() + 15\nwhile not (root / 'freigabe').exists():\n    if time.monotonic() >= frist:\n        raise RuntimeError('Freigabe fehlt')\n    time.sleep(0.01)\nos.close(fd)\n`)
    const eigentuemer = kind('python3', [halter, root])
    const kinder = []
    try {
      await warten(() => fs.existsSync(bereit) || eigentuemer.prozess.exitCode !== null, 'Die eigene Verzeichnissperre wurde nicht erreicht')
      expect(fs.existsSync(bereit)).toBe(true)
      for (const branch of ['master', 'nc35']) kinder.push(kind('python3', [path.join(wurzel, 'scripts/sync-example-images.py'), '--root', root, '--branch', branch]))
      await warten(() => kinder.every(k => {
        if (k.prozess.exitCode !== null) { k.entkommen = true; return true }
        try {
          return /locks_lock_inode_wait/.test(fs.readFileSync(`/proc/${k.prozess.pid}/wchan`, 'utf8'))
        } catch (fehler) {
          if (fehler.code !== 'ENOENT') throw fehler
          k.entkommen = true
          return true
        }
      }), 'Die tatsächlichen CLI-Aufrufer warten nicht auf der Verzeichnissperre')
      expect(kinder.every(k => !k.entkommen && k.prozess.exitCode === null), 'Ein Aufrufer hat trotz gehaltener Sperre gelesen und geschrieben').toBe(true)
      expect(fs.readFileSync(path.join(root, 'example/docker-compose.yml'), 'utf8')).toContain('nginx-v1.1.15')
    } finally {
      fs.writeFileSync(freigabe, 'weiter')
      await eigentuemer.ende
      const ergebnisse = await Promise.all(kinder.map(k => k.ende))
      for (const r of ergebnisse) expect(r.code, r.stdout + r.stderr).toBe(0)
    }
    const bilder = fs.readFileSync(path.join(root, 'example/docker-compose.yml'), 'utf8').match(/mwaeckerlin\/parliament-winterthur-tool:[^\n]+/g)
    expect(bilder.every(b => b.endsWith('-nc35-v9.8.7')) || bilder.every(b => /:(nginx|php-fpm|realtime)-v9\.8\.7$/.test(b))).toBe(true)
  }, 30_000)

  it('erhält eine nach dem Lesen geänderte Benutzerdatei und verweigert die veraltete Veröffentlichung', async () => {
    const root = fixture()
    const datei = path.join(root, 'example/docker-compose.yml')
    const bereit = path.join(root, 'vor-veroeffentlichung')
    const freigabe = path.join(root, 'freigabe')
    const audit = path.join(root, 'sitecustomize.py')
    fs.writeFileSync(audit, `from pathlib import Path\nimport os\nimport sys\nimport time\nroot = Path(os.environ['BEOBACHTUNG_WURZEL'])\ngemeldet = False\ndef beobachten(event, args):\n    global gemeldet\n    if event != 'tempfile.mkstemp' or gemeldet:\n        return\n    gemeldet = True\n    (root / 'vor-veroeffentlichung').write_text('bereit')\n    frist = time.monotonic() + 15\n    while not (root / 'freigabe').exists():\n        if time.monotonic() >= frist:\n            raise RuntimeError('Freigabe fehlt')\n        time.sleep(0.01)\nsys.addaudithook(beobachten)\n`)
    const lauf = kind('python3', [path.join(wurzel, 'scripts/sync-example-images.py'), '--root', root, '--branch', 'master'], { env: { ...process.env, PYTHONPATH: root, BEOBACHTUNG_WURZEL: root } })
    let bearbeitet
    try {
      await warten(() => fs.existsSync(bereit) || lauf.prozess.exitCode !== null, 'Der tatsächliche Schreibpfad wurde nicht erreicht')
      expect(fs.existsSync(bereit)).toBe(true)
      bearbeitet = fs.readFileSync(datei, 'utf8') + '# Eine zwischenzeitliche Benutzereingabe\n'
      fs.writeFileSync(datei, bearbeitet)
    } finally {
      fs.writeFileSync(freigabe, 'weiter')
    }
    const r = await lauf.ende
    expect(r.code, r.stdout + r.stderr).toBe(1)
    expect(r.stderr).toContain('inzwischen geändert und bleibt erhalten')
    expect(fs.readFileSync(datei, 'utf8')).toBe(bearbeitet)
    expect(fs.readdirSync(path.dirname(datei))).toEqual(['docker-compose.yml'])
  }, 30_000)
})
