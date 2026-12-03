// Der Compose-Stack eines Laufs gehört dem Checkout (tests/stack.sh): Projekt
// mit dem Hash des Checkouts, Label parlwin.e2e-owner auf Diensten, Volumes und
// Netzen, eine Sperre je Stack, ein Abbau erst nach der Auflistung von
// Containern, Volumes und Netzen, und ein fehlschlagender Abbau färbt den Lauf
// rot. Ein Docker-Ersatz im PATH zeichnet seine Aufrufe auf; kein Stack startet.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const wurzel = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..'))
const owner = createHash('sha256').update(wurzel).digest('hex').slice(0, 8)
const projekt = `parlwin_e2e-${owner}`

const DOCKER_ERSATZ = `#!/usr/bin/env bash
echo "$* [project=\${COMPOSE_PROJECT_NAME:-}]" >> "$FAKE_DOCKER_LOG"
case "$1" in
  ps)
    if [[ " $* " == *" --filter ancestor="* ]]; then
      case "\${FAKE_ANCESTOR:-none}" in
        fail) exit 1 ;;
        present) echo "c9" ;;
      esac
      exit 0
    fi
    case "\${FAKE_PS:-empty}" in
      fail) exit 1 ;;
      own) echo "c1 $FAKE_OWNER" ;;
      foreign) echo "c1 ffffffff" ;;
      unlabelled) echo "c1 " ;;
      mixed) echo "c1 $FAKE_OWNER"; echo "c2 " ;;
    esac ;;
  volume | network)
    if [[ "$2" == ls ]]; then
      # Zeilen, die nur der Filter nach Label oder nur der Filter nach Namen liefert
      case "$4" in label=*) which=LABEL ;; name=*) which=NAME ;; esac
      rows="FAKE_\${1^^}_\${which}"
      [[ -n "\${!rows:-}" ]] && printf '%b\\n' "\${!rows}"
      mode="\${FAKE_VOLUMES:-absent}"
      [[ "$1" == network ]] && mode="\${FAKE_NETWORKS:-absent}"
      case "$mode" in
        fail) exit 1 ;;
        own) echo "\${COMPOSE_PROJECT_NAME}_x $FAKE_OWNER" ;;
        foreign) echo "\${COMPOSE_PROJECT_NAME}_x ffffffff" ;;
        unlabelled) echo "\${COMPOSE_PROJECT_NAME}_x " ;;
        mixed) echo "\${COMPOSE_PROJECT_NAME}_x $FAKE_OWNER"; echo "\${COMPOSE_PROJECT_NAME}_y " ;;
      esac
    fi ;;
  image)
    if [[ "$2" == ls ]]; then
      case "\${FAKE_IMAGE_LS:-present}" in
        fail) exit 1 ;;
        absent) ;;
        *) echo "0123456789ab" ;;
      esac
    fi
    if [[ "$2" == rm && "\${FAKE_RM:-ok}" == fail ]]; then exit 1; fi ;;
  compose)
    if [[ " $* " == *" down "* && "\${FAKE_DOWN:-ok}" == fail ]]; then exit 1; fi ;;
esac
exit 0
`

let arbeit
let protokoll
let sperren

beforeAll(() => {
  arbeit = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-stack-'))
  fs.mkdirSync(path.join(arbeit, 'bin'))
  fs.writeFileSync(path.join(arbeit, 'bin', 'docker'), DOCKER_ERSATZ, { mode: 0o755 })
  protokoll = path.join(arbeit, 'docker.log')
  sperren = path.join(arbeit, 'sperren')
})
afterAll(() => fs.rmSync(arbeit, { recursive: true, force: true }))

function umgebung(zusatz = {}) {
  return {
    ...process.env,
    PATH: `${path.join(arbeit, 'bin')}${path.delimiter}${process.env.PATH}`,
    FAKE_DOCKER_LOG: protokoll,
    FAKE_OWNER: owner,
    E2E_LOCK_DIR: sperren,
    NEXTCLOUD_HTTP_PORT: '0',
    ...zusatz,
  }
}

function aufrufe() {
  return fs.existsSync(protokoll) ? fs.readFileSync(protokoll, 'utf8') : ''
}

function lauf(befehl, args, zusatz = {}) {
  fs.writeFileSync(protokoll, '')
  const r = spawnSync(befehl, args, { cwd: wurzel, env: umgebung(zusatz), encoding: 'utf8' })
  return { status: r.status, ausgabe: `${r.stdout}${r.stderr}`, log: aufrufe() }
}

const HILFE = 'source "$1/tests/stack.sh"; stack_use parlwin_e2e; COMPOSE=(docker compose -f x.yml); stack_down'
const stackDown = (zusatz, skriptwurzel = wurzel) => lauf('bash', ['-c', HILFE, '_', skriptwurzel], zusatz)
const verändert = (log) => /^compose .* down /m.test(log)

describe('Eigentümer des Compose-Stacks (tests/stack.sh)', () => {
  it.each(['own', 'empty'])('entfernt einen %s Stack unter dem Projekt des Checkouts', (liste) => {
    const r = stackDown({ FAKE_PS: liste })
    expect(r.status, r.ausgabe).toBe(0)
    expect(r.log).toContain(`compose -f x.yml --profile tools --profile werkzeug down --volumes --remove-orphans [project=${projekt}]`)
  })

  it.each(['fail', 'foreign', 'unlabelled', 'mixed'])('lässt einen Stack mit %s Container-Auflistung stehen', (liste) => {
    const r = stackDown({ FAKE_PS: liste })
    expect(r.status).not.toBe(0)
    expect(verändert(r.log), r.log).toBe(false)
    expect(r.ausgabe).toMatch(/could not be listed|another owner or without an owner label/)
  })

  it.each(['volume', 'network'])('lässt einen Stack ohne Container mit fremden, unmarkierten, gemischten oder nicht auflistbaren %ss stehen', (art) => {
    const variable = art === 'volume' ? 'FAKE_VOLUMES' : 'FAKE_NETWORKS'
    for (const zustand of ['foreign', 'unlabelled', 'mixed', 'fail']) {
      const r = stackDown({ FAKE_PS: 'empty', [variable]: zustand })
      expect(r.status, `${art} ${zustand}`).not.toBe(0)
      expect(verändert(r.log), `${art} ${zustand}: ${r.log}`).toBe(false)
      expect(r.ausgabe, `${art} ${zustand}`).toMatch(new RegExp(`the ${art}s? .*(another owner or without an owner label|could not be listed)|holds the ${art} .* of another owner or without an owner label`))
    }
  })

  it('entfernt eigene Volumes und Netze mit dem Stack und findet sie über Projekt-Label und Namenspräfix', () => {
    const r = stackDown({ FAKE_PS: 'empty', FAKE_VOLUMES: 'own', FAKE_NETWORKS: 'own' })
    expect(r.status, r.ausgabe).toBe(0)
    expect(verändert(r.log)).toBe(true)
    expect(r.log).toContain(`volume ls --filter label=com.docker.compose.project=${projekt}`)
    expect(r.log).toContain(`network ls --filter name=${projekt}_`)
  })

  it.each(['volume', 'network'])('ein fremdes %s, das nur der Filter nach Label findet, lässt den Stack stehen', (art) => {
    const r = stackDown({ FAKE_PS: 'empty', [`FAKE_${art.toUpperCase()}_LABEL`]: 'anderer_name ffffffff' })
    expect(r.status, r.ausgabe).not.toBe(0)
    expect(verändert(r.log)).toBe(false)
    expect(r.ausgabe).toContain(`holds the ${art} anderer_name of another owner`)
  })

  it.each(['volume', 'network'])('ein fremdes %s, das nur der Filter nach dem Namenspräfix findet, lässt den Stack stehen', (art) => {
    const r = stackDown({ FAKE_PS: 'empty', [`FAKE_${art.toUpperCase()}_NAME`]: `${projekt}_x ffffffff` })
    expect(r.status, r.ausgabe).not.toBe(0)
    expect(verändert(r.log)).toBe(false)
    expect(r.ausgabe).toContain(`holds the ${art} ${projekt}_x of another owner`)
  })

  it.each(['volume', 'network'])('ein %s, dessen Name den Projektnamen nur in der Mitte trägt, zählt nicht zum Stack', (art) => {
    const r = stackDown({ FAKE_PS: 'empty', [`FAKE_${art.toUpperCase()}_NAME`]: `vor_${projekt}_x ffffffff` })
    expect(r.status, r.ausgabe).toBe(0)
    expect(verändert(r.log)).toBe(true)
  })

  it('meldet einen fehlschlagenden Abbau als Fehler', () => {
    const r = stackDown({ FAKE_PS: 'own', FAKE_DOWN: 'fail' })
    expect(r.status).not.toBe(0)
    expect(r.ausgabe).toContain('failed, so it may still stand')
  })

  it('bricht ab, solange die Sperre des Stacks gehalten wird, und fasst docker nicht an', () => {
    fs.mkdirSync(sperren, { recursive: true })
    fs.writeFileSync(protokoll, '')
    const gehalten = spawnSync('bash', ['-c', `exec 8> "${sperren}/e2e-${projekt}.lock"; flock -n 8; bash -c 'source "$1/tests/stack.sh"; stack_use parlwin_e2e; echo laeuft' _ "$1"`, '_', wurzel], { env: umgebung(), encoding: 'utf8' })
    expect(gehalten.status).toBe(1)
    expect(gehalten.stderr).toContain(`another command of the stack ${projekt}`)
    expect(aufrufe()).toBe('')
  })

  it('stack_finish behält den Status der Arbeit und färbt einen grünen Lauf rot, wenn das Aufräumen fehlschlägt', () => {
    const kette = (arbeitStatus, down) => lauf('bash', ['-c', 'source "$1/tests/stack.sh"; stack_use parlwin_e2e; COMPOSE=(docker compose -f x.yml); cleanup() { stack_down; }; STACK_CLEANUP=cleanup; trap stack_finish EXIT; exit "$2"', '_', wurzel, String(arbeitStatus)], { FAKE_PS: 'own', FAKE_DOWN: down })
    expect(kette(0, 'ok').status).toBe(0)
    expect(kette(0, 'fail').status).not.toBe(0)
    expect(kette(3, 'fail').status).toBe(3)
  })

  it('der Lauf des Skripts --abbau entfernt nur einen eigenen Stack', () => {
    const eigen = lauf('bash', ['tests/e2e/run-compose-e2e.sh', '--abbau'], { FAKE_PS: 'own', PARLWIN_REGRESSION_INTERN: '1' })
    expect(eigen.status, eigen.ausgabe).toBe(0)
    expect(eigen.log).toContain(`down --volumes --remove-orphans [project=${projekt}]`)
    for (const liste of ['foreign', 'unlabelled', 'mixed', 'fail']) {
      const fremd = lauf('bash', ['tests/e2e/run-compose-e2e.sh', '--abbau'], { FAKE_PS: liste, PARLWIN_REGRESSION_INTERN: '1' })
      expect(fremd.status, liste).not.toBe(0)
      expect(verändert(fremd.log), `${liste}: ${fremd.log}`).toBe(false)
    }
  })

  it('--nur und --abbau nehmen die Sperre des Stacks, --liste und --umgebung nehmen keine', () => {
    fs.mkdirSync(sperren, { recursive: true })
    const unterSperre = (argumente) => {
      fs.writeFileSync(protokoll, '')
      const r = spawnSync('bash', ['-c', `exec 8> "${sperren}/e2e-${projekt}.lock"; flock -n 8; bash tests/e2e/run-compose-e2e.sh ${argumente}`], { cwd: wurzel, env: umgebung({ PARLWIN_REGRESSION_INTERN: '1' }), encoding: 'utf8' })
      return { status: r.status, ausgabe: `${r.stdout}${r.stderr}`, log: aufrufe() }
    }
    for (const argumente of ['--nur aufbau:start', '--abbau']) {
      const r = unterSperre(argumente)
      expect(r.status, argumente).not.toBe(0)
      expect(r.ausgabe, argumente).toContain(`another command of the stack ${projekt}`)
      expect(r.log, `${argumente} fasst docker nicht an`).toBe('')
    }
    for (const argumente of ['--liste', '--umgebung']) {
      const r = unterSperre(argumente)
      expect(r.status, `${argumente}: ${r.ausgabe.slice(0, 300)}`).toBe(0)
    }
  })

  it('der volle Lauf beginnt nicht, wenn der alte Stack nicht entfernt werden kann', () => {
    const r = lauf('bash', ['tests/e2e/run-compose-e2e.sh', '--nur', 'aufbau:start'], { FAKE_PS: 'own', FAKE_DOWN: 'fail', PARLWIN_REGRESSION_INTERN: '1' })
    expect(r.status).not.toBe(0)
    expect(r.log).not.toMatch(/^compose .* up /m)
  })

  it('Negativ in einer Kopie: ohne die Prüfung der Volumes und Netze fällt der fremde Stack', () => {
    const kopie = path.join(arbeit, 'kopie')
    fs.mkdirSync(path.join(kopie, 'tests'), { recursive: true })
    const quelle = fs.readFileSync(path.join(wurzel, 'tests/stack.sh'), 'utf8')
    const schleife = 'for kind in volume network; do'
    expect(quelle).toContain(schleife)
    fs.writeFileSync(path.join(kopie, 'tests/stack.sh'), quelle.replace(schleife, 'for kind in; do'))
    const r = stackDown({ FAKE_PS: 'empty', FAKE_VOLUMES: 'foreign' }, kopie)
    expect(r.status, r.ausgabe).toBe(0)
    expect(verändert(r.log)).toBe(true)
  })

  it('Negativ in einer Kopie: ohne die Prüfung der Container fällt der fremde Stack', () => {
    const kopie = path.join(arbeit, 'kopie2')
    fs.mkdirSync(path.join(kopie, 'tests'), { recursive: true })
    const quelle = fs.readFileSync(path.join(wurzel, 'tests/stack.sh'), 'utf8')
    const bedingung = 'if [[ "${owner}" != "${E2E_OWNER}" ]]; then\n            echo "the stack ${COMPOSE_PROJECT_NAME} holds the container'
    expect(quelle).toContain(bedingung)
    fs.writeFileSync(path.join(kopie, 'tests/stack.sh'), quelle.replace(bedingung, 'if false; then\n            echo "the stack ${COMPOSE_PROJECT_NAME} holds the container'))
    const r = stackDown({ FAKE_PS: 'foreign' }, kopie)
    expect(r.status, r.ausgabe).toBe(0)
    expect(verändert(r.log)).toBe(true)
  })
})

describe('Images eines Checkouts', () => {
  const imageRm = (zusatz) => lauf('bash', ['-c', 'source "$1/tests/stack.sh"; stack_image_rm img:1 img:2', '_', wurzel], zusatz)

  it('findet ein vorhandenes Image über die Referenz, entfernt nur dieses und räumt nichts auf', () => {
    const r = imageRm({ FAKE_IMAGE_LS: 'present' })
    expect(r.status, r.ausgabe).toBe(0)
    expect(r.log).toContain('image ls --quiet --filter reference=img:1')
    expect(r.log).toContain('image rm img:1')
    expect(r.log).toContain('image rm img:2')
    expect(r.log).not.toContain('prune')
  })

  it('lässt ein fehlendes Image unberührt', () => {
    const r = imageRm({ FAKE_IMAGE_LS: 'absent' })
    expect(r.status, r.ausgabe).toBe(0)
    expect(r.log).not.toContain('image rm')
  })

  it('eine fehlschlagende Auflistung lässt die Funktion fehlschlagen und entfernt nichts', () => {
    const r = imageRm({ FAKE_IMAGE_LS: 'fail' })
    expect(r.status).not.toBe(0)
    expect(r.ausgabe).toContain('could not be listed')
    expect(r.log).not.toContain('image rm')
  })

  it('ein fehlschlagendes Entfernen lässt die Funktion fehlschlagen', () => {
    expect(imageRm({ FAKE_IMAGE_LS: 'present', FAKE_RM: 'fail' }).status).not.toBe(0)
  })

  it('ein Image, von dem noch ein Container abstammt, bleibt stehen, weil ein anderer Lauf es nutzt', () => {
    const r = imageRm({ FAKE_IMAGE_LS: 'present', FAKE_ANCESTOR: 'present' })
    expect(r.status, r.ausgabe).toBe(0)
    expect(r.log).toContain('ps -a --quiet --filter ancestor=img:1')
    expect(r.log).not.toContain('image rm')
  })

  it('eine fehlschlagende Auflistung der Container eines Images lässt es stehen und die Funktion fehlschlagen', () => {
    const r = imageRm({ FAKE_IMAGE_LS: 'present', FAKE_ANCESTOR: 'fail' })
    expect(r.status).not.toBe(0)
    expect(r.ausgabe).toContain('could not be listed')
    expect(r.log).not.toContain('image rm')
  })

  it('ein vererbter E2E_OWNER, der keine Kennung ist, gilt nicht; eine gültige Kennung bleibt', () => {
    const lesen = (owner) => spawnSync('bash', ['-c', 'source "$1/tests/stack.sh"; printf "%s %s" "${E2E_OWNER}" "${STACK_EIGENTUEMER}"', '_', wurzel], { env: { ...umgebung(), E2E_OWNER: owner }, encoding: 'utf8' }).stdout
    expect(lesen('../../etc'), 'ein Wert mit Pfadzeichen wird ersetzt').toBe(`${owner} ${owner}`)
    expect(lesen('ZZZZZZZZ')).toBe(`${owner} ${owner}`)
    expect(lesen('abcd1234'), 'eine gültige Kennung gibt ein Aufrufer wie stack.mjs vor').toBe(`abcd1234 ${owner}`)
  })

  it('eine Variante der Doppelprüfung unter tests/.regression/ gilt als Kopie, auch mit eigenem .git-Verzeichnis', async () => {
    const h = await import('../../../../tests/regression/hilfen.mjs')
    const variante = path.join(arbeit, 'tests', '.regression', 'variante-1')
    fs.mkdirSync(path.join(variante, 'tests'), { recursive: true })
    fs.mkdirSync(path.join(variante, '.git'))
    fs.copyFileSync(path.join(wurzel, 'tests/stack.sh'), path.join(variante, 'tests/stack.sh'))
    const status = spawnSync('bash', ['-c', 'source "$1/tests/stack.sh"; stack_ist_kopie', '_', variante], { env: umgebung(), encoding: 'utf8' }).status
    expect(status, 'stack_ist_kopie').toBe(0)
    expect(h.istKopie(variante), 'istKopie').toBe(true)
  })

  it('nur der Haupt-Checkout (.git als Verzeichnis) ist keine Kopie', async () => {
    const h = await import('../../../../tests/regression/hilfen.mjs')
    const pruefen = (verzeichnis) => spawnSync('bash', ['-c', 'source "$1/tests/stack.sh"; stack_ist_kopie', '_', verzeichnis], { env: umgebung(), encoding: 'utf8' }).status === 0
    const haupt = path.join(arbeit, 'haupt')
    const worktree = path.join(arbeit, 'worktree')
    const kopie = path.join(arbeit, 'kopie-ohne-git')
    for (const d of [haupt, worktree, kopie]) {
      fs.mkdirSync(path.join(d, 'tests'), { recursive: true })
      fs.copyFileSync(path.join(wurzel, 'tests/stack.sh'), path.join(d, 'tests/stack.sh'))
    }
    fs.mkdirSync(path.join(haupt, '.git'))
    fs.writeFileSync(path.join(worktree, '.git'), 'gitdir: /irgendwo\n')
    expect([pruefen(haupt), pruefen(worktree), pruefen(kopie)]).toEqual([false, true, true])
    expect([h.istKopie(haupt), h.istKopie(worktree), h.istKopie(kopie)]).toEqual([false, true, true])
  })

  it('bilderEntfernen findet, entfernt und meldet Fehler wie stack_image_rm', async () => {
    const h = await import('../../../../tests/regression/hilfen.mjs')
    const alt = { ...process.env }
    Object.assign(process.env, umgebung())
    try {
      const bilder = h.testBilder()
      expect(bilder).toEqual([`parlwin-php-test:${owner}`, `parlwin-composer-audit:${owner}`])
      fs.writeFileSync(protokoll, '')
      process.env.FAKE_IMAGE_LS = 'present'
      expect(h.bilderEntfernen(bilder)).toEqual([])
      expect(aufrufe()).toContain(`image ls --quiet --filter reference=parlwin-php-test:${owner}`)
      expect(aufrufe()).toContain(`image rm parlwin-composer-audit:${owner}`)
      fs.writeFileSync(protokoll, '')
      process.env.FAKE_IMAGE_LS = 'absent'
      expect(h.bilderEntfernen(bilder)).toEqual([])
      expect(aufrufe()).not.toContain('image rm')
      process.env.FAKE_IMAGE_LS = 'fail'
      expect(h.bilderEntfernen(bilder)).toHaveLength(2)
      process.env.FAKE_IMAGE_LS = 'present'
      process.env.FAKE_RM = 'fail'
      expect(h.bilderEntfernen(bilder)).toHaveLength(2)
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in alt)) delete process.env[k]
      Object.assign(process.env, alt)
    }
  })

  it('php-suite.sh und die Gruppe composer-audit entfernen ihr Image nur in einer Kopie', () => {
    const suite = fs.readFileSync(path.join(wurzel, 'tests/php-suite.sh'), 'utf8')
    expect(suite).toContain('[[ "$PHP_BILD_GEBAUT" == 1 ]] && stack_ist_kopie && ! stack_image_rm "parlwin-php-test:${STACK_EIGENTUEMER}"')
    const alle = fs.readFileSync(path.join(wurzel, 'tests/run-all.sh'), 'utf8')
    expect(alle).toContain('stack_ist_kopie && ! stack_image_rm "parlwin-composer-audit:${STACK_EIGENTUEMER}"')
  })
})

describe('Labels und Projektnamen in den Compose-Dateien', () => {
  const lesen = (datei) => fs.readFileSync(path.join(wurzel, datei), 'utf8')
  const namen = (quelle, abschnitt) => {
    const block = quelle.split(new RegExp(`^${abschnitt}:\\s*\\n`, 'm'))[1]?.split(/^\S/m)[0] || ''
    return [...block.matchAll(/^ {2}([a-z][a-z0-9-]*):\s*$/gm)].map((t) => t[1])
  }

  it.each(['services', 'volumes', 'networks'])('jede Ressource der Art %s trägt in docker-compose.e2e.yml das Label des Eigentümers', (abschnitt) => {
    const e2e = lesen('tests/e2e/docker-compose.e2e.yml')
    const alle = new Set([...namen(lesen('docker-compose.yml'), abschnitt), ...namen(e2e, abschnitt)])
    expect(alle.size).toBeGreaterThan(5)
    const block = e2e.split(new RegExp(`^${abschnitt}:\\s*\\n`, 'm'))[1]?.split(/^\S/m)[0] || ''
    for (const name of alle) {
      const eintrag = block.split(new RegExp(`^ {2}${name}:\\s*\\n`, 'm'))[1]?.split(/^ {2}\S/m)[0] || ''
      expect(eintrag, `${abschnitt} ${name} ohne Label parlwin.e2e-owner`).toMatch(/^ {4}labels: \*eigentuemer$/m)
    }
    expect(e2e).toMatch(/^x-eigentuemer: &eigentuemer\n {2}parlwin\.e2e-owner: "\$\{E2E_OWNER:-\}"$/m)
  })

  it('die zusammengeführte Compose-Konfiguration des E2E-Stacks trägt auf jedem Dienst, Volume und Netz das Label des Eigentümers', () => {
    const umgebung = spawnSync('bash', ['tests/e2e/run-compose-e2e.sh', '--umgebung'], { cwd: wurzel, env: { ...process.env, NEXTCLOUD_HTTP_PORT: '0' }, encoding: 'utf8' })
    expect(umgebung.status, umgebung.stderr).toBe(0)
    const werte = Object.fromEntries(umgebung.stdout.split('\n').filter((z) => z.includes('=')).map((z) => [z.slice(0, z.indexOf('=')), z.slice(z.indexOf('=') + 1)]))
    expect(werte.E2E_OWNER).toBe(owner)
    expect(werte.COMPOSE_PROJECT_NAME).toBe(projekt)
    const r = spawnSync('docker', ['compose', '--profile', 'tools', '--profile', 'werkzeug', 'config', '--format', 'json'], { cwd: wurzel, env: { ...process.env, ...werte }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    expect(r.status, r.stderr).toBe(0)
    const konfiguration = JSON.parse(r.stdout)
    const e2eDatei = lesen('tests/e2e/docker-compose.e2e.yml')
    for (const art of ['services', 'volumes', 'networks']) {
      const eintraege = Object.entries(konfiguration[art] || {})
      expect(eintraege.length, art).toBeGreaterThan(5)
      for (const [name, eintrag] of eintraege) expect(eintrag.labels?.['parlwin.e2e-owner'], `${art} ${name}`).toBe(owner)
    }
    // Compose lässt ein ungenutztes Netz «default» weg. Wird es genutzt, trägt es das Label; sonst läge ein
    // Dienst ohne eigene Netze in einem Netz, das der Abbau nicht als eigenes erkennt.
    expect(e2eDatei, 'Das Netz «default» ist mit Label deklariert').toMatch(/^networks:\n(?: {2}#.*\n)* {2}default:\n {4}labels: \*eigentuemer$/m)
    if (konfiguration.networks.default) expect(konfiguration.networks.default.labels?.['parlwin.e2e-owner'], 'networks default').toBe(owner)
    // Die zusammengeführte Konfiguration kennt für jeden Dienst mindestens ein Netz oder `network_mode`.
    const ohneNetz = Object.entries(konfiguration.services).filter(([, d]) => !d.network_mode && Object.keys(d.networks || {}).length === 0).map(([n]) => n)
    expect(ohneNetz, 'Dienste ohne eigenes Netz liegen im Netz «default»').toEqual([])
  })

  it.each(['tests/docker-compose.php-test.yml', 'tests/regression/docker-compose.composer-audit.yml'])('%s trägt den Eigentümer im Projektnamen und im Label', (datei) => {
    const aufruf = (zusatz) => spawnSync('docker', ['compose', '--file', datei, 'config', '--format', 'json'], { cwd: wurzel, env: { ...process.env, COMPOSE_DISABLE_ENV_FILE: '1', ...zusatz }, encoding: 'utf8' })
    const ohne = { ...process.env }
    delete ohne.E2E_OWNER
    const ohneOwner = spawnSync('docker', ['compose', '--file', datei, 'config', '--format', 'json'], { cwd: wurzel, env: { ...ohne, COMPOSE_DISABLE_ENV_FILE: '1' }, encoding: 'utf8' })
    expect(ohneOwner.status, 'ohne E2E_OWNER bricht Compose ab').not.toBe(0)
    expect(ohneOwner.stderr).toContain('E2E_OWNER fehlt')
    const mit = aufruf({ E2E_OWNER: 'abcd1234' })
    expect(mit.status, mit.stderr).toBe(0)
    const konfiguration = JSON.parse(mit.stdout)
    expect(konfiguration.name).toMatch(/^parlwin-(php-test|composer-audit)-abcd1234$/)
    for (const dienst of Object.values(konfiguration.services)) expect(dienst.labels['parlwin.e2e-owner']).toBe('abcd1234')
    expect(konfiguration.networks.default.labels['parlwin.e2e-owner']).toBe('abcd1234')
  })

  it('stop:e2e ruft den geprüften Abbau des Skripts auf und kein docker compose down mit festem Projekt', () => {
    const paket = JSON.parse(lesen('package.json'))
    expect(paket.scripts['stop:e2e']).toBe('COMPOSE_DISABLE_ENV_FILE=1 bash tests/e2e/run-compose-e2e.sh --abbau')
    const ausfuehrend = lesen('tests/e2e/run-compose-e2e.sh').split('\n').filter((z) => /^\s*(docker compose|"\$\{COMPOSE\[@\]\}")[^#]*\bdown\b/.test(z))
    expect(ausfuehrend, 'ein ungeprüfter docker compose down im Skript').toEqual([])
  })
})
