<template>
  <section class="pw-view-content pw-changelog">
    <header class="pw-view-header">
      <h2 class="pw-view-title">Änderungsverlauf</h2>
      <span class="pw-view-count">{{ versionen.length }}</span>
    </header>
    <div v-card-grid class="pw-card-grid">
      <div v-for="v in versionen" :key="v.version" class="pw-data-card">
        <div
          class="pw-data-card-header"
          role="button"
          tabindex="0"
          @click="toggle(v.version)"
          @keydown.enter.prevent="toggle(v.version)"
        >
          <h3>{{ v.version }}</h3>
          <span class="pw-view-count">{{ v.datum }}</span>
          <span class="pw-toggle">{{ offen.includes(v.version) ? '▲' : '▼' }}</span>
        </div>
        <div v-if="offen.includes(v.version)" class="pw-changelog-eintraege" v-html="v.html" />
      </div>
    </div>
  </section>
</template>

<script>
import changelogText from '@changelog'
import { markdownZuHtml } from '../utils'
import cardGrid from './card-grid'

function parseChangelog(text) {
  const versionen = []
  let aktuelle = null
  for (const zeile of String(text).split('\n')) {
    const vMatch = zeile.match(/^-\s+(\d{4}-\d{2}-\d{2})\s+\*\*(.+?)\*\*/)
    if (vMatch) {
      aktuelle = { datum: vMatch[1], version: vMatch[2], mdZeilen: [] }
      versionen.push(aktuelle)
      continue
    }
    if (!aktuelle) continue
    // Eine Einrückungsebene entfällt, damit Markdown die Einträge als eigene Liste darstellt.
    if (/^\s+-\s+/.test(zeile)) {
      aktuelle.mdZeilen.push(zeile.replace(/^ {4}/, ''))
    }
  }
  return versionen.map(v => ({
    version: v.version,
    datum: v.datum,
    html: markdownZuHtml(v.mdZeilen.join('\n')),
  }))
}

/** Die ersten beiden Versionszahlen bestimmen die gemeinsame Gruppe. */
function minorVon(version) {
  const treffer = String(version).match(/^(\d+)\.(\d+)/)
  return treffer ? `${treffer[1]}.${treffer[2]}` : ''
}

export default {
  name: 'Changelog',
  directives: { cardGrid },
  data() {
    const versionen = parseChangelog(changelogText)
    // Die aktuelle Gruppe ist beim Öffnen aufgeklappt.
    const aktuelleMinor = versionen.length ? minorVon(versionen[0].version) : ''
    return {
      versionen,
      offen: versionen
        .filter(v => minorVon(v.version) === aktuelleMinor)
        .map(v => v.version),
    }
  },
  methods: {
    toggle(version) {
      this.offen = this.offen.includes(version)
        ? this.offen.filter(v => v !== version)
        : [...this.offen, version]
    },
  },
}
</script>
