// Die Gruppenbefehle verwenden dasselbe Inventar und Journal wie npm test.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { WURZEL } from './hilfen.mjs'

export function auswahl(argumente) {
  const gruppen = []
  const optionen = []
  const werkzeug = []
  let abschnitte
  let nachTrenner = false
  for (let i = 0; i < argumente.length; i++) {
    const arg = argumente[i]
    if (arg === '--') { nachTrenner = true; continue }
    if (arg === '--nur') {
      const wert = argumente[++i]
      if (!wert || wert.startsWith('-')) throw new Error('--nur braucht einen Wert')
      abschnitte = wert.split(',')
      if (abschnitte.some((id) => !/^(int|aufbau):[^,\s]+$/.test(id))) throw new Error('--nur erwartet Abschnitts-IDs aus --liste')
    } else if (['--from', '--to', '--match'].includes(arg)) {
      if (!argumente[i + 1]) throw new Error(`${arg} braucht einen Wert`)
      optionen.push(arg, argumente[++i])
    } else if (['--neu', '--resume', '--behalten'].includes(arg)) {
      if (arg !== '--resume') optionen.push(arg)
    } else if (!nachTrenner && !arg.startsWith('-')) gruppen.push(arg)
    else werkzeug.push(arg)
  }
  if (!gruppen.length) throw new Error('Mindestens eine Testgruppe ist erforderlich')
  for (let i = 0; i < werkzeug.length; i++) {
    if (['--filter', '-t', '--testNamePattern'].includes(werkzeug[i]) && !werkzeug[i + 1]) throw new Error('Der Testfilter braucht einen Wert')
  }
  if (werkzeug.includes('--list-tests') || werkzeug.includes('--list')) optionen.push('--list')
  return { gruppen, optionen, werkzeug, ...(abschnitte ? { abschnitte } : {}) }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  try {
    const { gruppen, optionen, werkzeug, abschnitte } = auswahl(process.argv.slice(2))
    const ausfuehrungsGruppen = gruppen.flatMap((g) => g === 'e2e' ? ['int', 'pw', 'pwlauf', ...(abschnitte ? ['aufbau'] : [])] : [g])
    const r = spawnSync(process.execPath, [path.join(WURZEL, 'tests', 'regression.mjs'), '--groups', ausfuehrungsGruppen.join(','), '--ohne-bild', ...optionen], {
      cwd: WURZEL, stdio: 'inherit', env: {
        ...process.env,
        PARLWIN_TEST_WERKZEUG: JSON.stringify(gruppen.includes('pw') ? [] : werkzeug),
        PARLWIN_DIREKT_GRUPPEN: gruppen.join(','),
        PARLWIN_DIREKT_ABSCHNITTE: abschnitte ? JSON.stringify(abschnitte) : '',
        PARLWIN_DIREKT_PLAYWRIGHT: gruppen.includes('pw') ? JSON.stringify(werkzeug.filter((a) => a !== '--list')) : '',
      },
    })
    if (r.error) throw r.error
    const ziel = process.env.PARLWIN_DIREKT_JUNIT
    if (ziel) fs.copyFileSync(path.resolve(WURZEL, process.env.PARLWIN_JUNIT_DIR || 'tests/.junit', `${gruppen[0]}.xml`), path.resolve(ziel))
    process.exit(r.status ?? 1)
  } catch (e) {
    console.error(`Testauswahl: ${e.message}`)
    process.exit(2)
  }
}
