// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const WURZEL = path.dirname(path.dirname(path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))))))
const QUELLE = fs.readFileSync(path.join(WURZEL, 'tests/e2e/run-compose-e2e.sh'), 'utf8')
const funktion = name => {
  const fund = QUELLE.match(new RegExp(`^${name}\\(\\) \\{\\n[\\s\\S]*?^\\}`, 'm'))
  if (!fund) throw new Error(`Die tatsächliche Shellfunktion ${name} fehlt`)
  return fund[0]
}
const FUNKTIONEN = ['sql', 'occ', 'pr_amtliche_dokumente'].map(funktion).join('\n\n')
let basis

beforeEach(() => { basis = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-f121-sql-')) })
afterEach(() => { fs.rmSync(basis, { recursive: true, force: true }) })

function pruefen({ text = '2027\nbetreffend ' + '123 '.repeat(70), ids = [42], mehrere = false, aufruf = 'pr_amtliche_dokumente' } = {}) {
  const bin = path.join(basis, 'bin')
  fs.mkdirSync(bin)
  const daten = [{ id: 7, geschaeft: 42, markdown: 'Gelesenes Dokument', text }]
  if (mehrere) daten.unshift(
    { id: 10, geschaeft: 11, markdown: 'Kurz', text: 'kurz' },
    { id: 9, geschaeft: 22, markdown: null, text: ' Andereswort ' + '123 '.repeat(70) },
    { id: 8, geschaeft: 33, markdown: 'Gelesen', text: ' Andereswort ' + '123 '.repeat(70) },
  )
  fs.writeFileSync(path.join(basis, 'daten.json'), JSON.stringify(daten))
  fs.writeFileSync(path.join(bin, 'docker'), `#!${process.execPath}
const fs = require('node:fs')
const path = require('node:path')
const args = process.argv.slice(2)
const basis = process.env.F121_FIXTURE
fs.appendFileSync(path.join(basis, 'docker.jsonl'), JSON.stringify(args) + '\\n')
if (args.slice(0, 4).join(' ') !== 'compose exec -T nextcloud-db') {
  if (args.slice(0, 7).join(' ') === 'compose exec -T nextcloud-php-fpm php occ parlwin:dokumente-lesen') process.exit(0)
  throw new Error('Die Docker-Fixture verweigert jeden anderen Befehl')
}
if (args[4] !== 'mariadb') throw new Error('Nur der ersetzte MariaDB-Client ist erlaubt')
const query = args[args.indexOf('-e') + 1]
let rows = JSON.parse(fs.readFileSync(path.join(basis, 'daten.json'), 'utf8'))
if (/markdown IS NOT NULL/.test(query)) rows = rows.filter(r => r.markdown !== null && r.markdown !== '')
if (/CHAR_LENGTH\\(volltext\\) > 200/.test(query)) rows = rows.filter(r => r.text.length > 200)
if (/ORDER BY id(?: ASC)? LIMIT 1/i.test(query)) rows.sort((a, b) => a.id - b.id)
let value
if (/SELECT COUNT\\(\\*\\)/.test(query)) value = String(rows.length)
else if (/SELECT geschaeft_id/.test(query)) value = String(rows[0]?.geschaeft ?? '')
else if (/SELECT LEFT\\(volltext, 2000\\)/.test(query)) value = rows[0]?.text.slice(0, 2000) ?? ''
else throw new Error('Nicht unterstützte SELECT-Anweisung in der Fixture')
if (!args.includes('--raw')) value = value.replaceAll('\\\\', '\\\\\\\\').replaceAll('\\n', '\\\\n').replaceAll('\\t', '\\\\t').replaceAll('\\0', '\\\\0')
process.stdout.write(value + '\\n')
`, { mode: 0o755 })
  const skript = path.join(basis, 'pruefung.sh')
  fs.writeFileSync(skript, `set -euo pipefail
TABLE_PREFIX=fixture_
NEXTCLOUD_DB_PASSWORD=synthetisch
MITGLIED_TOKEN=synthetisch
LAST_BODY=''
fail() { printf '%s\\n' "$1" >&2; exit 41; }
api_expect_status() {
  printf '%s\\n' "$4" >> "$F121_FIXTURE/api.txt"
  case "$4" in
    */amtliche-dokumente) LAST_BODY='[{"titel":"Amtliches Dokument"}]' ;;
    */dokumentsuche?*) LAST_BODY="$F121_IDS" ;;
    *) exit 73 ;;
  esac
}
${FUNKTIONEN}
${aufruf}
`)
  const r = spawnSync('bash', [skript], {
    cwd: basis, encoding: 'utf8', timeout: 5000,
    env: { PATH: bin + path.delimiter + process.env.PATH, F121_FIXTURE: basis, F121_IDS: JSON.stringify(ids), LANG: 'C.UTF-8' },
  })
  const apiDatei = path.join(basis, 'api.txt')
  const api = fs.existsSync(apiDatei) ? fs.readFileSync(apiDatei, 'utf8').trim().split('\n') : []
  const docker = fs.readFileSync(path.join(basis, 'docker.jsonl'), 'utf8').trim().split('\n').map(z => JSON.parse(z))
  return { ...r, api, docker, suche: api.filter(p => p.startsWith('/geschaefte/dokumentsuche?')) }
}

describe('F121-Prüfskript: gespeicherter Dokumenttext und Ursprungsgeschäft', () => {
  it('behält unveränderte SQL-Aufrufe im bisherigen Batchformat (F121)', () => {
    const r = pruefen({ aufruf: 'sql "SELECT LEFT(volltext, 2000) FROM fixture_pw_geschaeft_dokumente"' })
    expect(r.status, r.stderr).toBe(0)
    expect(r.docker).toHaveLength(1)
    expect(r.docker[0]).toContain('-N')
    expect(r.docker[0]).toContain('-B')
    expect(r.docker[0]).not.toContain('--raw')
    expect(r.stdout).toContain('2027\\nbetreffend')
    expect(r.stdout).not.toContain('2027\nbetreffend')
  })

  it('erhält SQL-Defaults und reicht --raw ausschliesslich beim ausdrücklich gewählten Aufruf weiter (F121)', () => {
    const r = pruefen({ aufruf: 'sql "SELECT LEFT(volltext, 2000) FROM fixture_pw_geschaeft_dokumente"\nsql "SELECT LEFT(volltext, 2000) FROM fixture_pw_geschaeft_dokumente" --raw' })
    expect(r.status, r.stderr).toBe(0)
    expect(r.docker).toHaveLength(2)
    expect(r.docker[0]).toContain('-N')
    expect(r.docker[0]).toContain('-B')
    expect(r.docker[0]).not.toContain('--raw')
    expect(r.docker[1]).toContain('--raw')
    expect(r.stdout).toContain('2027\\nbetreffend')
    expect(r.stdout).toContain('2027\nbetreffend')
  })

  for (const [name, trenner] of [['Zeilenumbruch', '\n'], ['Tabulator', '\t']]) {
    it(`sucht einen vorhandenen Begriff nach echtem ${name} und weist das Ursprungsgeschäft nach (F121)`, () => {
      const r = pruefen({ text: `2027${trenner}betreffend${trenner}` + '123 '.repeat(70) })
      expect(r.status, r.stderr).toBe(0)
      expect(r.suche).toHaveLength(1)
      expect(new URL(r.suche[0], 'http://fixture').searchParams.get('begriff')).toBe('betreffend')
      const sql = r.docker.filter(a => a.includes('mariadb'))
      expect(sql.filter(a => a.includes('--raw'))).toHaveLength(1)
      expect(sql.find(a => a.includes('--raw')).at(-1)).toContain('SELECT LEFT(volltext, 2000)')
    })
  }

  it('lässt einen fehlenden langen Buchstabenbegriff scheitern und überspringt die Suche nicht erfolgreich (F121)', () => {
    const r = pruefen({ text: '123 kurz '.repeat(40) })
    expect(r.status, r.stdout + r.stderr).toBe(41)
    expect(r.stderr).toContain('Suchbegriff')
    expect(r.suche).toHaveLength(0)
  })

  it('weist fremde Suchtreffer ohne das tatsächliche Ursprungsgeschäft zurück (F121)', () => {
    const r = pruefen({ text: ' betreffend ' + '123 '.repeat(70), ids: [999] })
    expect(r.status, r.stdout + r.stderr).toBe(41)
    expect(r.suche).toHaveLength(1)
    expect(r.stderr).toContain('42')
  })

  it('liest Geschäft-ID und Text aus derselben nach id geordneten qualifizierenden Dokumentmenge (F121)', () => {
    const r = pruefen({ text: ' betreffend ' + '123 '.repeat(70), mehrere: true })
    expect(r.status, r.stderr).toBe(0)
    expect(r.api).toContain('/geschaefte/42/amtliche-dokumente')
    expect(new URL(r.suche[0], 'http://fixture').searchParams.get('begriff')).toBe('betreffend')
    const queries = r.docker.filter(a => a.includes('mariadb')).map(a => a.at(-1))
    for (const q of queries.filter(q => /SELECT geschaeft_id|SELECT LEFT\(volltext/.test(q))) {
      expect(q).toContain("markdown IS NOT NULL AND markdown <> ''")
      expect(q).toContain('CHAR_LENGTH(volltext) > 200')
      expect(q).toMatch(/ORDER BY id(?: ASC)? LIMIT 1/i)
    }
  })
})
