// Varianten der Doppelprüfung entstehen in eigenen Kopien; der Arbeitsbaum bleibt bestehen.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { WURZEL, LaufFehler, quelleUnter } from './hilfen.mjs'
import { gitDateien } from './hash.mjs'

export const dateiUnter = quelleUnter

const hash = (datei) => createHash('sha256').update(fs.readFileSync(datei)).digest('hex')

export function projektKopie(ziel, { quelle = WURZEL, dateien = gitDateien(), pakete = true } = {}) {
  if (!dateien?.length) throw new LaufFehler('Für die Doppelprüfung fehlt die Liste der Quelldateien')
  fs.mkdirSync(ziel, { recursive: true })
  const manifest = []
  for (const datei of dateien) {
    const von = dateiUnter(quelle, datei)
    const nach = path.join(ziel, datei)
    if (!fs.statSync(von).isFile()) throw new LaufFehler(`Die Quelle ist keine Datei: ${von}`)
    fs.mkdirSync(path.dirname(nach), { recursive: true })
    fs.copyFileSync(von, nach)
    const modus = fs.statSync(von).mode & 0o777
    fs.chmodSync(nach, modus)
    const sha = hash(von)
    if (hash(nach) !== sha) throw new LaufFehler(`Die Kopie weicht von ihrer Quelle ab: ${datei}`)
    manifest.push({ datei, quelle: von, geladen: nach, wurzel: ziel, quellSha: sha, sha, modus })
  }
  if (pakete) {
    // Die Bibliotheken sind gemeinsam und unverändert, sämtliche Projektquellen eigene Dateien.
    fs.symlinkSync(fs.realpathSync(path.join(quelle, 'node_modules')), path.join(ziel, 'node_modules'))
    fs.cpSync(path.join(quelle, 'parlwin', 'vendor'), path.join(ziel, 'parlwin', 'vendor'), { recursive: true })
  }
  return manifest
}

export function schalterAnwenden(wurzel, schalter, manifest) {
  for (const [kennung, datei, zeile, alt, neu] of schalter) {
    const pfad = dateiUnter(wurzel, datei)
    const stand = manifest.find((d) => d.datei === datei)
    if (!stand || hash(pfad) !== stand.sha) throw new LaufFehler(`Die Quelle des Schalters änderte sich: ${kennung}`)
    const zeilen = fs.readFileSync(pfad, 'utf8').split('\n')
    if (!zeilen[zeile - 1]?.includes(alt)) throw new LaufFehler(`Schalter ${kennung}: ${datei}:${zeile} trägt «${alt}» nicht`)
    zeilen[zeile - 1] = zeilen[zeile - 1].replace(alt, () => neu)
    fs.writeFileSync(pfad, zeilen.join('\n'))
    stand.sha = hash(pfad)
  }
}

export function kopiePruefen(manifest) {
  for (const stand of manifest) {
    const pfad = dateiUnter(stand.wurzel, stand.datei)
    if (hash(pfad) !== stand.sha || (fs.statSync(pfad).mode & 0o777) !== stand.modus) throw new LaufFehler(`Die Variante änderte sich vor ihrer Ausführung: ${stand.datei}`)
  }
}
