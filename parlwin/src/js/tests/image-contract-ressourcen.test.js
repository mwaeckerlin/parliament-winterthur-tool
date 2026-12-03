import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'

const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
if (!quelle || !path.isAbsolute(quelle)) throw Error('Die private Quellvariante fehlt')
const ablagen = []
const SHELL_TEST_TIMEOUT = 20_000

// Der Ersatz für `docker` ist ein Bash-Skript: Der Vertrag ruft Docker fünfundzwanzig
// bis siebenunddreissig Mal auf, und jeder Aufruf eines Node-Skripts kostete
// unter Last rund 0,3 Sekunden, zusammen bis zu 11 von 15 erlaubten Sekunden.
// Das Skript trägt jeden Aufruf mit dem Trennzeichen U+001F in sein Protokoll ein.
const DOCKER_ERSATZ = String.raw`#!/bin/bash
printf '%s\037' "$@" >> "$FIXTURE_LOG"
printf '\n' >> "$FIXTURE_LOG"
has() { local gesucht=$1; shift; local x; for x in "$@"; do [ "$x" = "$gesucht" ] && return 0; done; return 1; }
listed() { case "$1" in /bin/sh|/bin/bash|/bin/busybox|/usr/bin/perl) return 0;; esac; return 1; }
entrypoint() { ep=''; local weiter=0 x; for x in "$@"; do if [ "$weiter" = 1 ]; then ep=$x; return; fi; [ "$x" = --entrypoint ] && weiter=1; done; }
case "$1" in
  image)
    has '{{.Config.User}}' "$@" && printf '%s\n' "$FIXTURE_USER"
    exit 0;;
  inspect)
    ep=''
    [ -f "$FIXTURE_LOG.entry" ] && read -r ep < "$FIXTURE_LOG.entry"
    missing=0
    if [ "$FIXTURE_MISSING" = 1 ]; then missing=1; elif [ "$FIXTURE_EXIT" = 0 ] && listed "$ep"; then missing=1; fi
    if [ "$missing" = 1 ]; then code=127; else code=$FIXTURE_EXIT; fi
    if has '{{.State.ExitCode}}' "$@"; then
      printf '%s\n' "$code"
    else
      fehler=''
      if [ "$missing" = 1 ]; then fehler="exec: stat $ep: no such file or directory"; elif [ "$code" = 125 ]; then fehler=fixture-infrastructure-failure; fi
      oom=false
      [ "$FIXTURE_OOM" = 1 ] && oom=true
      printf '{"ExitCode":%s,"OOMKilled":%s,"Error":"%s"}\n' "$code" "$oom" "$fehler"
    fi
    exit 0;;
  create)
    entrypoint "$@"
    printf '%s\n' "$ep" > "$FIXTURE_LOG.entry"
    exit 0;;
  run|start)
    ep=''
    if [ "$1" = run ]; then entrypoint "$@"; printf '%s\n' "$ep" > "$FIXTURE_LOG.entry"; fi
    cid=''; weiter=0
    for x in "$@"; do if [ "$weiter" = 1 ]; then cid=$x; weiter=0; fi; [ "$x" = --cidfile ] && weiter=1; done
    if [ -n "$cid" ]; then ( set -C; printf '%s' 1111111111111111111111111111111111111111111111111111111111111111 > "$cid" ) || exit 1; fi
    if [ "$FIXTURE_EXIT" = 0 ]; then
      listed "$ep" && exit 127
      has -tt "$@" && printf 'session.upload_progress.enabled] = off\nfatal_error_backtraces] = off\n'
      has -i "$@" && printf 'session.upload_progress.enabled => Off\n'
    fi
    exit "$FIXTURE_EXIT";;
  *) exit 0;;
esac
`

function aufrufeLesen(log) {
  if (!fs.existsSync(log)) return []
  return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((zeile) => zeile.split('\x1f').slice(0, -1))
}

// Der Vertrag mit denselben Eingaben läuft einmal je Datei: Zwei Fälle, die dieselbe
// Ausführung (Exit 125, Benutzer «somebody») prüfen, teilen sich ihr Ergebnis.
const bekannt = new Map()
function ausfuehren(exitcode, oom = false, entrypointFehlt = false, user = 'somebody') {
  const schluessel = JSON.stringify([exitcode, oom, entrypointFehlt, user])
  if (!bekannt.has(schluessel)) bekannt.set(schluessel, ausfuehrenEinmal(exitcode, oom, entrypointFehlt, user))
  return bekannt.get(schluessel)
}

function ausfuehrenEinmal(exitcode, oom, entrypointFehlt, user) {
  fs.mkdirSync(path.join(quelle, 'tests/.regression'), { recursive: true })
  const ablage = fs.mkdtempSync(path.join(quelle, 'tests/.regression/image-fixture-'))
  ablagen.push(ablage)
  const docker = path.join(ablage, 'docker')
  const log = path.join(ablage, 'docker.log')
  fs.writeFileSync(docker, DOCKER_ERSATZ, { mode: 0o700 })
  const env = { ...process.env, PATH: ablage + path.delimiter + process.env.PATH, FIXTURE_LOG: log, FIXTURE_EXIT: String(exitcode), FIXTURE_OOM: oom ? '1' : '0', FIXTURE_MISSING: entrypointFehlt ? '1' : '0', FIXTURE_USER: user, PARLWIN_TEST_USER: '', PARLWIN_TEST_WORKDIR: '', PARLWIN_TEST_ENV_JSON: '', PARLWIN_PHP_TEST_MEMORY_LIMIT: '3g', PARLWIN_PHP_TEST_CPUS: '1', PACTA_LOCK_HOLDER_MACHINE: '', MACHINE_LOCK_DOCKER_OWNER: '', PARLWIN_PHP_TEST_GEBAUT: '1', PARLWIN_REGRESSION_ABLAGE: path.join(ablage, 'output') }
  const result = spawnSync('bash', [path.join(quelle, 'tests/image-contract.sh'), 'fixture-image'], { cwd: quelle, env, encoding: 'utf8', timeout: 15_000 })
  return { ...result, aufrufe: aufrufeLesen(log) }
}

afterEach(() => { for (const ablage of ablagen.splice(0)) fs.rmSync(ablage, { recursive: true, force: true }) })

describe('Image-Vertrag mit tatsächlichen Container-Fehlercodes', () => {
  it('meldet Exit 137 mit gemessenem OOM statt einen fehlenden Interpreter zu behaupten', () => {
    const r = ausfuehren(137, true)
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.stdout + r.stderr).toContain('137')
    expect(r.stdout + r.stderr).toContain('OOMKilled=true')
  }, SHELL_TEST_TIMEOUT)

  it('meldet Exit 137 ohne OOM als Fehler und erhält die gemessene Unterscheidung', () => {
    const r = ausfuehren(137, false)
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.stdout + r.stderr).toContain('137')
    expect(r.stdout + r.stderr).toContain('OOMKilled=false')
  }, SHELL_TEST_TIMEOUT)

  it('meldet Infrastrukturfehler 125 statt den Image-Vertrag grün zu beenden', () => {
    const r = ausfuehren(125, false)
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.stdout + r.stderr).toContain('125')
  }, SHELL_TEST_TIMEOUT)

  it('erhält Docker-Grenzen und die ursprünglichen Interpreterprüfungen', () => {
    const r = ausfuehren(125, false)
    const starts = r.aufrufe.filter((a) => a[0] === 'run')
    expect(starts.length).toBeGreaterThan(0)
    for (const a of starts) {
      expect(a).toContain('--memory')
      expect(a[a.indexOf('--memory') + 1]).toBe('3g')
      expect(a[a.indexOf('--memory-swap') + 1]).toBe('3g')
      expect(a[a.indexOf('--cpus') + 1]).toBe('1')
    }
  }, SHELL_TEST_TIMEOUT)

  it.each(['', 'root', '0'])('verweigert einen Teststart für den Image-Benutzer %j', (user) => {
    const r = ausfuehren(0, false, false, user)
    expect(r.error).toBeUndefined()
    expect(r.status).not.toBe(0)
    expect(r.aufrufe.filter((a) => a[0] === 'run' || a[0] === 'start')).toEqual([])
  }, SHELL_TEST_TIMEOUT)

  it('erhält den tatsächlichen unprivilegierten Benutzer des geprüften Images', () => {
    const r = ausfuehren(125, false, false, 'worker')
    const starts = r.aufrufe.filter((a) => a[0] === 'run')
    expect(starts.length).toBeGreaterThan(0)
    for (const a of starts) expect(a[a.indexOf('--user') + 1]).toBe('worker')
  }, SHELL_TEST_TIMEOUT)

  it('erhält den vollständigen erfolgreichen Image-Vertrag mit tatsächlich fehlenden Werkzeugen', () => {
    const r = ausfuehren(0)
    expect(r.error).toBeUndefined()
    expect(r.status, r.stdout + r.stderr).toBe(0)
    expect(r.stdout).toContain('no_sh')
    expect(r.stdout).toContain('iconv_macroman')
    expect(r.stdout).toContain('fatal_error_backtraces_locked')
  }, SHELL_TEST_TIMEOUT)
})
