import fs from 'node:fs'
import path from 'node:path'
import { ablagePruefen } from './hilfen.mjs'

/** Native PHPUnit-Kennung aus dem gesammelten Klassen- und Anzeigenamen. */
export function phpunitKennung(klasse, name) {
  const datensatz = name.match(/^(.*?) with data set (?:#(\d+)|"(.*)")$/)
  return klasse + '::' + (datensatz ? datensatz[1] + '#' + (datensatz[2] ?? datensatz[3]) : name)
}

/** Vor dem Lesen durch den Container gelten dieselben Grenzen wie fürs Journal. */
export function phpunitAuswahlPruefen(datei) {
  const ziel = ablagePruefen(datei)
  if (!fs.statSync(ziel).isFile()) throw new Error('Die PHPUnit-Auswahl ist keine Datei')
  return ziel
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  try {
    phpunitAuswahlPruefen(process.argv[2])
  } catch (fehler) {
    console.error('PHPUnit-Auswahl: ' + fehler.message)
    process.exit(1)
  }
}
