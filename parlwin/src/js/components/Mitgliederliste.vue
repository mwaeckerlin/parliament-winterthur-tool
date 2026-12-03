<template>
  <Teleport v-if="filterReady" to="#pw-search-slot">
    <NcTextField v-model="suche" label="Suche" placeholder="Name, Partei, Fraktion, Kommission, E-Mail" trailing-button-icon="close" :show-trailing-button="!!suche" @trailing-button-click="suche = ''" />
  </Teleport>
  <Teleport v-if="filterReady" to="#pw-filter-slot">
    <FilterPanel @reset="filterZuruecksetzen">
      <section class="pw-filter-panel pw-filter-gruppe">
        <div class="pw-filter-header"><h3>Sortieren</h3></div>
        <NcSelect v-model="sortierModusOption" :options="sortierOptions" :clearable="false" input-label="Sortieren nach" :calculate-position="filterDropdownPosition" />
      </section>
      <section class="pw-filter-panel pw-filter-gruppe">
        <div class="pw-filter-header"><h3>Filter</h3></div>
        <NcSelect v-model="filterFraktionOption" :options="fraktionOptions" :clearable="false" input-label="Fraktion" :calculate-position="filterDropdownPosition" />
        <NcSelect v-model="filterParteiOption" :options="parteiOptions" :clearable="false" input-label="Partei" :calculate-position="filterDropdownPosition" />
        <NcSelect v-model="filterKommissionOption" :options="kommissionOptions" :clearable="false" input-label="Kommission" :calculate-position="filterDropdownPosition" />
        <NcSelect v-model="funktionFilterOption" :options="funktionFilterOptions" :clearable="false" input-label="Funktion" :calculate-position="filterDropdownPosition" />
        <NcCheckboxRadioSwitch v-model="nurAktive" type="switch">
          Nur aktive Mitglieder
        </NcCheckboxRadioSwitch>
      </section>
    </FilterPanel>
  </Teleport>

  <section class="pw-view-content pw-mitglieder">
      <header class="pw-view-header">
        <h2 class="pw-view-title">Mitglieder</h2>
        <span class="pw-view-count">{{ gefilterteMitglieder.length }}</span>
      </header>
      <div v-card-grid class="pw-mitglieder-grid pw-card-grid">
      <div
        v-for="m in gefilterteMitglieder"
        :key="m.id"
        class="pw-mitglied-karte"
        :class="{ inaktiv: !m.aktiv }"
      >
        <div class="pw-mitglied-kopf">
          <div class="pw-mitglied-kopftext">
            <strong>{{ m.vorname }} {{ m.name }}</strong>
            <span class="pw-mitglied-partei">{{ kuerze(m.partei) || 'Ohne Partei' }}</span>
            <span v-if="fraktionsRolle(m)" class="pw-mitglied-fraktionsrolle">{{ fraktionsRolle(m) }}</span>
          </div>
        </div>
        <div class="pw-mitglied-info">
          <div class="pw-data-pair">
            <span>Fraktion</span>
            <strong>{{ kuerze(m.fraktion) || '—' }}</strong>
          </div>
          <div v-if="kommissionenVon(m).length" class="pw-data-pair pw-mitglied-kommissionen">
            <span>Kommission</span>
            <strong>
              <span
                v-for="(k, idx) in kommissionenVon(m)"
                :key="idx"
                class="pw-mitglied-kommission-eintrag"
              >
                <span class="pw-mitglied-kommission-name">{{ kuerze(k.name) }}</span>
                <span v-if="k.rolle" class="pw-mitglied-kommission-rolle">{{ k.rolle }}</span>
              </span>
            </strong>
          </div>
          <a v-if="m.email" :href="'mailto:' + m.email" class="pw-mitglied-email">{{ m.email }}</a>
          <span v-if="!m.aktiv" class="pw-badge inaktiv">Ehemaliges Mitglied</span>
        </div>
      </div>
      </div>

      <NcEmptyContent v-if="gefilterteMitglieder.length === 0" name="Keine Mitglieder gefunden" />
    </section>
</template>

<script>
import NcTextField from '@nextcloud/vue/components/NcTextField'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import FilterPanel from './FilterPanel.vue'
import { filterDropdownPosition } from '../filter-dropdown'
import { kuerze } from '../utils'
import { enthaeltBegriff } from '../geschaeft-filter.js'
import cardGrid from './card-grid'

export default {
  name: 'Mitgliederliste',
  directives: { cardGrid },
  components: { NcTextField, NcSelect, NcCheckboxRadioSwitch, NcEmptyContent, FilterPanel },
  props: {
    mitglieder: { type: Array, default: () => [] },
    fraktionen: { type: Array, default: () => [] },
    kommissionen: { type: Array, default: () => [] },
  },
  data() {
    return {
      filterReady: false,
      suche: '',
      filterFraktion: '',
      filterPartei: '',
      filterKommission: '',
      nurAktive: true,
      filterFunktion: '',
      sortierModus: 'funktion',
    }
  },
  computed: {
    alleFraktionen() {
      return [...new Set(this.basisMitglieder.map(m => m.fraktion).filter(Boolean))].sort()
    },
    alleParteien() {
      return [...new Set(this.basisMitglieder.map(m => m.partei).filter(Boolean))].sort()
    },
    fraktionOptions() {
      return [{ label: 'Alle Fraktionen', value: '' }, ...this.alleFraktionen.map(f => ({ label: kuerze(f), value: f }))]
    },
    parteiOptions() {
      return [{ label: 'Alle Parteien', value: '' }, ...this.alleParteien.map(p => ({ label: kuerze(p), value: p }))]
    },
    filterFraktionOption: {
      get() { return this.fraktionOptions.find(o => o.value === this.filterFraktion) || this.fraktionOptions[0] },
      set(v) { this.filterFraktion = v ? v.value : '' },
    },
    filterParteiOption: {
      get() { return this.parteiOptions.find(o => o.value === this.filterPartei) || this.parteiOptions[0] },
      set(v) { this.filterPartei = v ? v.value : '' },
    },
    sortierOptions() {
      return [
        { label: 'Funktion', value: 'funktion' },
        { label: 'Fraktion', value: 'fraktion' },
        { label: 'Partei', value: 'partei' },
        { label: 'Name', value: 'name' },
      ]
    },
    sortierModusOption: {
      get() { return this.sortierOptions.find(o => o.value === this.sortierModus) || this.sortierOptions[0] },
      set(v) { this.sortierModus = v ? v.value : 'funktion' },
    },
    alleKommissionen() {
      // Kommissionen der aktiven beziehungsweise aller Mitglieder anbieten,
      // unabhängig von den übrigen gesetzten Filtern.
      const namen = new Set()
      this.basisMitglieder.forEach((m) => this.kommissionenVon(m).forEach((k) => {
        if (k?.name) namen.add(k.name)
      }))
      return [...namen].sort((a, b) => a.localeCompare(b, 'de'))
    },
    kommissionOptions() {
      return [{ label: 'Alle Kommissionen', value: '' }, ...this.alleKommissionen.map(k => ({ label: kuerze(k), value: k }))]
    },
    filterKommissionOption: {
      get() { return this.kommissionOptions.find(o => o.value === this.filterKommission) || this.kommissionOptions[0] },
      set(v) { this.filterKommission = v ? v.value : '' },
    },
    funktionFilterOptions() {
      // Funktionen anhand derselben Mitgliederbasis wie die Kommissionen anbieten.
      const optionen = [{ label: 'Alle Funktionen', value: '' }]
      if (this.basisMitglieder.some((m) => this.fraktionsRolle(m) === 'Fraktionspräsident')) {
        optionen.push({ label: 'Fraktionspräsident', value: 'fraktionspraesident' })
      }
      if (this.basisMitglieder.some((m) => this.kommissionenVon(m).some((k) => k.rolle === 'Präsident'))) {
        optionen.push({ label: 'Kommissionspräsident', value: 'kommissionspraesident' })
      }
      return optionen
    },
    funktionFilterOption: {
      get() { return this.funktionFilterOptions.find(o => o.value === this.filterFunktion) || this.funktionFilterOptions[0] },
      set(v) { this.filterFunktion = v ? v.value : '' },
    },
    basisMitglieder() {
      return this.nurAktive ? this.mitglieder.filter(m => m.aktiv) : this.mitglieder
    },
    gefilterteMitglieder() {
      let liste = [...this.basisMitglieder]
      if (this.suche) {
        // Alles, was die Karte eines Mitglieds zeigt.
        liste = liste.filter(m => enthaeltBegriff([
          `${m.name} ${m.vorname}`, `${m.vorname} ${m.name}`, m.partei, kuerze(m.partei), m.fraktion, kuerze(m.fraktion),
          m.email, this.fraktionsRolle(m),
          ...this.kommissionenVon(m).flatMap(k => [k.name, kuerze(k.name), k.rolle]),
        ], this.suche))
      }
      if (this.filterFraktion) {
        liste = liste.filter(m => m.fraktion === this.filterFraktion)
      }
      if (this.filterPartei) {
        liste = liste.filter(m => m.partei === this.filterPartei)
      }
      if (this.filterKommission) {
        liste = liste.filter(m => this.kommissionenVon(m).some(k => k.name === this.filterKommission))
      }
      if (this.filterFunktion === 'fraktionspraesident') {
        liste = liste.filter(m => this.fraktionsRolle(m) === 'Fraktionspräsident')
      } else if (this.filterFunktion === 'kommissionspraesident') {
        liste = liste.filter(m => this.kommissionenVon(m).some(k => k.rolle === 'Präsident'))
      }
      return liste.sort(this.sortierVergleich)
    },
    sortierVergleich() {
      const name = m => `${m.name} ${m.vorname}`
      const cmpName = (a, b) => name(a).localeCompare(name(b), 'de')
      const cmpPartei = (a, b) => (a.partei || '').localeCompare(b.partei || '', 'de')
      const cmpFraktion = (a, b) => (a.fraktion || '').localeCompare(b.fraktion || '', 'de')
      switch (this.sortierModus) {
        case 'name':
          return cmpName
        case 'partei':
          return (a, b) => cmpPartei(a, b) || cmpName(a, b)
        case 'fraktion':
          return (a, b) => cmpFraktion(a, b) || cmpName(a, b)
        case 'funktion':
        default:
          // Funktions-Reihenfolge: Fraktionspräsident, Stellvertreter,
          // Kommissionspräsident, Kommissionsmitglied, dann Partei, Name.
          return (a, b) => this.funktionsRang(a) - this.funktionsRang(b) || cmpPartei(a, b) || cmpName(a, b)
      }
    },
    fraktionsrolleNachExternId() {
      const map = new Map()
      for (const f of this.fraktionen || []) {
        if (f?.aktiv === false) continue
        const eintraege = this.parseBehoerdenMitglieder(f?.mitglieder)
        for (const e of eintraege) {
          if (!e.externId || e.aktiv === false) continue
          const rolle = this.kategorisiereFraktionsfunktion(e.funktion)
          if (rolle) {
            map.set(e.externId, rolle)
          }
        }
      }
      return map
    },
    kommissionenNachExternId() {
      const map = new Map()
      for (const k of this.kommissionen || []) {
        if (k?.aktiv === false) continue
        const name = k?.name || ''
        const eintraege = this.parseBehoerdenMitglieder(k?.mitglieder)
        for (const e of eintraege) {
          if (!e.externId || e.aktiv === false) continue
          const rolle = this.kategorisiereKommissionsfunktion(e.funktion)
          const liste = map.get(e.externId) || []
          liste.push({ name, rolle })
          map.set(e.externId, liste)
        }
      }
      // Sortierung: Präsident zuerst, dann Vize, dann alphabetisch
      const rang = (eintrag) => {
        if (eintrag.rolle === 'Präsident') return 0
        if (eintrag.rolle === 'Vizepräsident') return 1
        return 2
      }
      for (const [k, v] of map) {
        v.sort((a, b) => rang(a) - rang(b) || a.name.localeCompare(b.name, 'de'))
        map.set(k, v)
      }
      return map
    },
  },
  methods: {
    // Die Positionierung berücksichtigt den von der Bildschirmtastatur freien Bereich.
    filterDropdownPosition,
    kuerze,
    filterZuruecksetzen() {
      this.suche = ''
      this.filterFraktion = ''
      this.filterPartei = ''
      this.filterKommission = ''
      this.filterFunktion = ''
      this.nurAktive = true
    },
    parseBehoerdenMitglieder(raw) {
      if (!raw) return []
      let arr
      try {
        arr = typeof raw === 'string' ? JSON.parse(raw) : raw
      } catch {
        return []
      }
      if (!Array.isArray(arr)) return []
      return arr.map((e) => {
        if (e && typeof e === 'object') {
          return {
            externId: String(e.externId ?? e.extern_id ?? e.id ?? ''),
            funktion: String(e.funktion ?? ''),
            aktiv: e.aktiv !== false,
          }
        }
        return { externId: String(e ?? ''), funktion: '', aktiv: true }
      })
    },
    kategorisiereFraktionsfunktion(funktion) {
      const v = (funktion || '').toLowerCase()
      if (!v) return ''
      const istPraesident = v.includes('präsiden') || v.includes('praesiden')
      if (!istPraesident) return ''
      const istVize = v.includes('vize') || v.includes('stellvert')
      return istVize ? 'Vize Fraktionspräsident' : 'Fraktionspräsident'
    },
    kategorisiereKommissionsfunktion(funktion) {
      const v = (funktion || '').toLowerCase()
      if (!v) return ''
      const istPraesident = v.includes('präsiden') || v.includes('praesiden')
      if (!istPraesident) return ''
      const istVize = v.includes('vize') || v.includes('stellvert')
      return istVize ? 'Vizepräsident' : 'Präsident'
    },
    fraktionsRolle(m) {
      const id = String(m?.externId || m?.extern_id || '')
      return id ? (this.fraktionsrolleNachExternId.get(id) || '') : ''
    },
    funktionsRang(m) {
      const fr = this.fraktionsRolle(m)
      if (fr === 'Fraktionspräsident') return 0
      if (fr === 'Vize Fraktionspräsident') return 1
      const koms = this.kommissionenVon(m)
      if (koms.some(k => k.rolle === 'Präsident')) return 2
      if (koms.length > 0) return 3
      return 4
    },
    kommissionenVon(m) {
      const id = String(m?.externId || m?.extern_id || '')
      return id ? (this.kommissionenNachExternId.get(id) || []) : []
    },
  },
  mounted() {
    this.$nextTick(() => { this.filterReady = true })
  },
}
</script>
