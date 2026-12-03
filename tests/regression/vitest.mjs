import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { WURZEL, LaufFehler, quelleUnter, ablagePruefen } from './hilfen.mjs'
import { laufzeitIdentitaet } from './hash.mjs'
import { vorStart, LOKAL_BEDARF } from './speicher.mjs'

const muster = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const require = createRequire(import.meta.url)
const sha = (datei) => createHash('sha256').update(fs.readFileSync(datei)).digest('hex')

/** Dieselben Resolver und dieselbe Suchreihenfolge wie im geladenen createVitest. */
async function konfigurationsQuellePruefen(options, laufzeit) {
  const root = quelleUnter(WURZEL, path.relative(WURZEL, path.resolve(options.root || process.cwd())))
  const implementierung = JSON.parse(laufzeit).vitest_implementierung.pfad
  const quelle = fs.readFileSync(implementierung, 'utf8')
  const nativerImport = async (name) => {
    for (const fund of quelle.matchAll(/^import \{([^}]+)\} from ['"]([^'"]+)['"];?$/gm)) {
      for (const eintrag of fund[1].split(',')) {
        const [exportiert, lokal = exportiert] = eintrag.trim().split(/\s+as\s+/)
        if (lokal === name) return (await import(pathToFileURL(path.resolve(path.dirname(implementierung), fund[2])).href))[exportiert]
      }
    }
    throw new LaufFehler(`Der native Vitest-Resolver fehlt: ${name}`)
  }
  const [resolveModule, any, configFiles] = await Promise.all(['resolveModule', 'any', 'configFiles'].map(nativerImport))
  const config = options.config === false ? false : options.config
    ? resolveModule(options.config, { paths: [root] }) ?? path.resolve(root, options.config)
    : any(configFiles, { cwd: root })
  options.root = root
  options.config = config ? quelleUnter(WURZEL, path.relative(WURZEL, config)) : false
}

/** Grosse Auswahlen bleiben in einer Datei unter der Ablage dieses Prozesses. */
export function auswahlAusUmgebung(env = process.env) {
  const datei = env.PARLWIN_VITEST_AUSWAHL_DATEI
  const ids = JSON.parse(datei ? fs.readFileSync(ablagePruefen(path.resolve(datei)), 'utf8') : env.PARLWIN_VITEST_AUSWAHL || '[]')
  if (!Array.isArray(ids)) throw new LaufFehler('Die JavaScript-Auswahl enthält keine Liste von Fallkennungen')
  return ids
}

export function auswahlLesen(ids) {
  const dateien = new Map()
  for (const id of ids) {
    const at = id.indexOf('::')
    if (!id.startsWith('js:') || at < 4) throw new LaufFehler('Die JavaScript-Auswahl enthält keine gültige Fallkennung')
    const datei = quelleUnter(WURZEL, id.slice(3, at))
    const namen = dateien.get(datei) || []
    namen.push(id.slice(at + 2).replaceAll(' > ', ' '))
    dateien.set(datei, namen)
  }
  return dateien
}

/** TestSpecification bindet den nativen Namensfilter an genau seine Datei. */
export function spezifikationenWaehlen(specs, ids) {
  if (!ids.length) return specs
  const dateien = auswahlLesen(ids)
  const gewaehlt = specs.filter((spec) => dateien.has(path.resolve(spec.moduleId)))
  for (const [datei, namen] of dateien) {
    const passend = gewaehlt.filter((spec) => path.resolve(spec.moduleId) === datei)
    if (!passend.length) throw new LaufFehler(`Vitest sammelte die ausgewählte Datei nicht: ${datei}`)
    for (const spec of passend) spec.testNamePattern = new RegExp('^(?:' + namen.map(muster).join('|') + ')$')
  }
  return gewaehlt
}

async function haupt() {
  if (process.env.PARLWIN_REGRESSION_INTERN !== '1') {
    const r = spawnSync(process.execPath, [path.join(WURZEL, 'tests', 'regression', 'direkt.mjs'), 'js', '--', ...process.argv.slice(2)], { stdio: 'inherit' })
    if (r.error) throw r.error
    process.exitCode = r.status ?? 1
    return
  }
  const ids = auswahlAusUmgebung()
  const dateien = auswahlLesen(ids)
  const quellen = new Map([...dateien.keys()].map((datei) => [datei, { datei, sha: sha(datei), modus: fs.statSync(datei).mode & 0o777 }]))
  const args = process.argv.slice(2)
  const modus = args[0] === 'list' ? args.shift() : 'run'
  const api = fs.realpathSync(require.resolve('vitest/node'))
  const laufzeit = laufzeitIdentitaet('js')
  const { createVitest, parseCLI } = await import(api)
  const { options, filter } = parseCLI(['vitest', modus, ...args])
  if (process.env.PACTA_LOCK_HOLDER_MACHINE) {
    if (options.maxWorkers !== undefined && (!Number.isInteger(options.maxWorkers) || options.maxWorkers < 1 || options.maxWorkers > 2)) throw new LaufFehler('Verwaltete Vitest-Läufe erlauben höchstens zwei Worker')
    options.maxWorkers ??= 2
    await vorStart('Vitest', LOKAL_BEDARF, { lokal: true })
  }
  await konfigurationsQuellePruefen(options, laufzeit)
  // Dieselbe CLI-Normalisierung wie im nativen Vitest-Einstieg.
  if (options.exclude) {
    options.cliExclude = Array.isArray(options.exclude) ? options.exclude : [options.exclude]
    delete options.exclude
  }
  if (filter.some((name) => name.includes(':'))) options.includeTaskLocation ??= true
  if (typeof options.typecheck?.only === 'boolean') options.typecheck.enabled ??= true
  process.env.TEST = 'true'
  process.env.VITEST = 'true'
  process.env.NODE_ENV ??= 'test'
  const ctx = await createVitest('test', modus === 'list' ? { ...options, run: true, watch: false } : options, { envDir: false })
  try {
    await ctx.standalone()
    ctx.filenamePattern = filter.length ? filter : undefined
    const specs = spezifikationenWaehlen(await ctx.globTestSpecifications(filter), ids)
    if (!specs.length) throw new LaufFehler('Vitest sammelte keine ausgewählte Testdatei')
    for (const spec of specs) {
      const datei = quelleUnter(WURZEL, path.relative(WURZEL, spec.moduleId))
      if (!quellen.has(datei)) quellen.set(datei, { datei, sha: sha(datei), modus: fs.statSync(datei).mode & 0o777 })
    }
    for (const stand of quellen.values()) {
      const datei = quelleUnter(WURZEL, path.relative(WURZEL, stand.datei))
      if (sha(datei) !== stand.sha || (fs.statSync(datei).mode & 0o777) !== stand.modus) throw new LaufFehler(`Die ausgewählte Testquelle änderte sich vor der Ausführung: ${datei}`)
    }
    console.log('##VTL ' + JSON.stringify({ api, laufzeit: JSON.parse(laufzeit), quellen: [...quellen.values()], spezifikationen: specs.map((spec) => ({ datei: spec.moduleId, muster: String(spec.testNamePattern || '') })) }))
    const r = modus === 'list' ? await ctx.collectTests(specs) : await ctx.runTestSpecifications(specs)
    const tests = r.testModules.flatMap((modul) => [...modul.children.allTests()])
    if (modus === 'list') {
      // Dasselbe JSON-Format wie Vitests native list-Ausgabe.
      const sammlung = tests.filter((test) => test.result().state !== 'skipped').map((test) => ({
        name: test.fullName, file: test.module.moduleId,
        ...(test.project.name ? { projectName: test.project.name } : {}),
        ...(test.location ? { location: test.location } : {}),
      }))
      if (typeof options.json === 'string') {
        const ziel = ablagePruefen(path.resolve(options.root || process.cwd(), options.json))
        fs.mkdirSync(path.dirname(ziel), { recursive: true })
        fs.writeFileSync(ziel, JSON.stringify(sammlung, null, 2))
      } else console.log(JSON.stringify(sammlung, null, 2))
      if (!sammlung.length) process.exitCode = 1
    }
    if (r.unhandledErrors.length || r.testModules.some((modul) => !modul.ok()) || (modus !== 'list' && !tests.some((test) => ['passed', 'failed'].includes(test.result().state)))) process.exitCode = 1
    if (laufzeitIdentitaet('js') !== laufzeit) throw new LaufFehler('Die tatsächliche JavaScript-Laufzeit änderte sich während der Ausführung')
  } finally {
    if (modus === 'list' || !ctx.shouldKeepServer()) await ctx.close()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) haupt().catch((e) => {
  console.error(e.stack || `Vitest-Auswahl: ${e.message}`)
  process.exitCode = 1
})
