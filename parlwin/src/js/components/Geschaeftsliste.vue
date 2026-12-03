<template>
  <Teleport v-if="filterReady" to="#pw-search-slot">
    <NcTextField v-model="suche" label="Suche" placeholder="Nr., Titel, Namen, Dokumente" trailing-button-icon="close" :show-trailing-button="!!suche" @trailing-button-click="suche = ''" />
  </Teleport>
  <Teleport v-if="filterReady" to="#pw-filter-slot">
    <FilterPanel @reset="resetFilter">
      <PwMultiSelect :model-value="filterStatus" :options="alleStatus" input-label="Status" placeholder="Alle" @update:model-value="filterStatus = $event || []" />
      <PwMultiSelect :model-value="filterTyp" :options="alleTypen" input-label="Typ" placeholder="Alle" @update:model-value="filterTyp = $event || []" />
      <PwMultiSelect :model-value="filterZustaendigeOptions" :options="zustaendigeOptionen" input-label="Zuständigkeit" placeholder="Alle" @update:model-value="filterZustaendige = ($event || []).map(o => o.value)" />
      <PwMultiSelect :model-value="filterBeschlussOptions" :options="beschlussOptionsList" input-label="Beschluss" placeholder="Alle" @update:model-value="filterBeschluss = ($event || []).map(o => o.value)" />
      <PwMultiSelect :model-value="filterPrioritaetOptions" :options="prioritaetOptionen" input-label="Priorität" placeholder="Alle" @update:model-value="filterPrioritaet = ($event || []).map(o => o.value)" />
      <PwMultiSelect :model-value="filterEinreicher" :options="einreicherOptionen" input-label="Einreicher" placeholder="Alle" @update:model-value="filterEinreicher = $event || []" />
      <NcCheckboxRadioSwitch v-model="nurErsteinreicher" type="switch">
        Nur Ersteinreicher
      </NcCheckboxRadioSwitch>
      <PwMultiSelect :model-value="filterPartei" :options="parteiOptionen" input-label="Partei" placeholder="Alle" @update:model-value="filterPartei = $event || []" />
      <NcCheckboxRadioSwitch v-model="zeigeErledigte" type="switch">
        Erledigte anzeigen
      </NcCheckboxRadioSwitch>
    </FilterPanel>
  </Teleport>

  <section ref="geschaeftsliste" class="pw-view-content pw-geschaefte">
      <header class="pw-view-header">
        <h2 class="pw-view-title">Geschäfte</h2>
        <span class="pw-view-count">{{ gefilterteGeschaefte.length }}</span>
        <NcButton type="primary" @click="neuesGeschaeftOeffnen">+ Eigenes Geschäft</NcButton>
      </header>

      <div v-if="bestand?.zustand.fehler" class="pw-fehler" role="alert">
        <p>{{ bestand.zustand.fehler }}</p>
        <button type="button" class="button" :disabled="bestand.zustand.laden" :aria-busy="bestand.zustand.laden" @click="geschaefteErneutLaden">Erneut versuchen</button>
      </div>

      <div v-if="laden" class="pw-laden"><NcLoadingIcon :size="32" /></div>

      <template v-else>
        <div v-if="!breiteBekannt || !schmal || drucken" class="pw-table-wrap pw-table-desktop">
          <table class="pw-tabelle pw-tabelle-geschaefte" :class="{ 'pw-tabelle-mit-status': statusSpalteAnzeigen }" lang="de">
        <thead>
          <tr>
            <th @click="sortiereNach('nummer')" class="pw-sortierbar pw-col-nr">Nr.</th>
            <th @click="sortiereNach('titel')" class="pw-sortierbar pw-col-titel">Titel</th>
            <th class="pw-col-prio">Prio</th>
            <th v-if="statusSpalteAnzeigen" @click="sortiereNach('status')" class="pw-sortierbar pw-col-status">Status</th>
            <th class="pw-col-zustaendig">Zuständig</th>
            <th class="pw-col-beschluss">Beschluss</th>
          </tr>
        </thead>
          <tbody>
            <template v-for="g in gefilterteGeschaefte" :key="g.id">
            <tr
              :class="['pw-table-row-clickable', { 'pw-geloescht': g.geloescht, 'pw-prio-hoch': prioritaetEffektiv(g) === 'hoch', 'pw-prio-tief': prioritaetEffektiv(g) === 'tief' }]"
              tabindex="0"
              role="button"
              :aria-label="`Geschäft ${g.nummer || ''} öffnen`"
              @click="oeffneDetail(g.id)"
              @keydown="zeilenKeydown($event, g.id)"
            >
              <td data-label="Nr." class="pw-col-nr">
                <strong>{{ g.nummer }}</strong>
                <span class="pw-col-nr-datum">{{ formatieredatumKurz(g.datum) }}</span>
                <span class="pw-col-nr-typ">{{ g.typ }}</span>
              </td>
              <td class="pw-titel pw-col-titel" data-label="Titel">
                <a v-if="g.url" :href="g.url" target="_blank" @click.stop class="pw-inline-link" title="Extern öffnen">↗</a>
                {{ g.titel }}
                <span v-if="erstunterzeichner(g)" class="pw-col-einreicher">{{ erstunterzeichner(g) }}</span>
                <!-- Erste Stufe (F121): Das Dreieck zeigt, dass das Geschäft
                     amtliche Dokumente hat; erst ein Klick darauf bringt ihre
                     Liste hervor, und erst ein Klick auf einen Titel das
                     Dokument selbst. -->
                <button
                  v-if="(g.amtlicheDokumente || []).length"
                  type="button"
                  class="pw-dokumente-schalter"
                  :aria-expanded="String(dokumenteOffen.includes(g.id))"
                  :title="`Amtliche Dokumente (${g.amtlicheDokumente.length})`"
                  @click.stop="dokumenteUmschalten(g.id)"
                >{{ dokumenteOffen.includes(g.id) ? '▲' : '▼' }}</button>
              </td>
              <td data-label="Prio" class="pw-col-inline-edit pw-col-prio" @click.stop>
                <PwPrioritaetSelect
                  class="pw-inline-select"
                  :model-value="g.prioritaet"
                  @update:model-value="aenderungPrioritaet(g, $event)"
                />
              </td>
              <td v-if="statusSpalteAnzeigen" data-label="Status" class="pw-col-status">
                <span :class="['pw-status-' + statusKlasse(g.status), 'pw-status-text']" :title="g.status">{{ statusKuerzen(g.status) }}</span>
              </td>
              <td data-label="Zuständig" class="pw-col-inline-edit pw-col-zustaendig" @click.stop>
                <PwMultiSelect
                  class="pw-inline-select"
                  :model-value="zustaendigOptionenFuer(g)"
                  :options="zustaendigeOptionenFuerSelect"
                  :clearable="true"
                  placeholder="—"
                  label="label"
                  @update:model-value="aenderungZustaendig(g, $event || [])"
                />
              </td>
              <td data-label="Beschluss" class="pw-col-inline-edit pw-col-beschluss" @click.stop>
                <BeschlussWidget
                  class="pw-inline-beschluss"
                  :model-value="beschlussOptionFuer(g)"
                  :options="beschlussOptionenFuer(g)"
                  placeholder="—"
                  @update:model-value="aenderungBeschluss(g, $event)"
                />
              </td>
            </tr>
            <!-- Die amtlichen Dokumente des Geschäfts stehen direkt unter ihm,
                 eingeklappt mit ihrem Titel (F121). Der Klick darauf öffnet das
                 Dokument und nicht das Geschäft. -->
            <tr v-if="(g.amtlicheDokumente || []).length && dokumenteOffen.includes(g.id)" class="pw-dokumente-zeile">
              <td :colspan="spaltenzahl" @click.stop>
                <PwAmtlicheDokumente :geschaeft-id="g.id" :dokumente="g.amtlicheDokumente" />
              </td>
            </tr>
            </template>
          </tbody>
          </table>
        </div>

        <div v-if="!breiteBekannt || schmal || drucken" v-card-grid class="pw-card-grid pw-card-mobile">
          <article
            v-for="g in gefilterteGeschaefte"
            :key="`card-${g.id}`"
            class="pw-data-card pw-geschaeft-card"
            :class="{ 'pw-geloescht': g.geloescht, 'pw-prio-hoch': prioritaetEffektiv(g) === 'hoch', 'pw-prio-tief': prioritaetEffektiv(g) === 'tief' }"
            tabindex="0"
            role="button"
            @click="oeffneDetail(g.id)"
            @keydown="zeilenKeydown($event, g.id)"
          >
            <div class="pw-data-card-header">
              <div>
                <p class="pw-data-card-kicker">
                  <a v-if="g.url" :href="g.url" target="_blank" @click.stop class="pw-inline-link" title="Extern öffnen">↗</a>
                  {{ g.nummer || 'Ohne Nummer' }}
                </p>
                <h3>{{ g.titel }}</h3>
              </div>
              <span :class="'pw-status-' + statusKlasse(g.status)">{{ statusKuerzen(g.status) || '—' }}</span>
            </div>

            <div class="pw-data-card-grid">
              <div class="pw-data-pair">
                <span>Typ</span>
                <strong>{{ g.typ || '—' }}</strong>
              </div>
              <div class="pw-data-pair">
                <span>Datum</span>
                <strong>{{ formatieredatum(g.datum) || '—' }}</strong>
              </div>
              <div class="pw-data-pair">
                <span>Zuständigkeit</span>
                <strong>{{ g.hauptZustaendigePerson || '—' }}</strong>
              </div>
            </div>

            <div class="pw-card-prio" @click.stop>
              <PwPrioritaetSelect
                class="pw-inline-select"
                :model-value="g.prioritaet"
                input-label="Priorität"
                @update:model-value="aenderungPrioritaet(g, $event)"
              />
            </div>

            <div class="pw-card-beschluss" @click.stop>
              <BeschlussWidget
                input-label="Beschluss"
                :model-value="beschlussOptionFuer(g)"
                :options="beschlussOptionenFuer(g)"
                placeholder="—"
                @update:model-value="aenderungBeschluss(g, $event)"
              />
            </div>

            <div v-if="(g.amtlicheDokumente || []).length" class="pw-card-dokumente" @click.stop>
              <button
                type="button"
                class="pw-dokumente-schalter"
                :aria-expanded="String(dokumenteOffen.includes(g.id))"
                @click.stop="dokumenteUmschalten(g.id)"
              >{{ dokumenteOffen.includes(g.id) ? '▲' : '▼' }} Amtliche Dokumente ({{ g.amtlicheDokumente.length }})</button>
              <PwAmtlicheDokumente
                v-if="dokumenteOffen.includes(g.id)"
                :geschaeft-id="g.id"
                :dokumente="g.amtlicheDokumente"
              />
            </div>
          </article>
        </div>

        <NcEmptyContent v-if="gefilterteGeschaefte.length === 0 && !bestand?.zustand.fehler" name="Keine Geschäfte gefunden" />
      </template>
    </section>

    <GeschaeftMaske
      :geschaeft-id="ausgewaehlteGeschaeftId"
      :bestand="bestand"
      :mitglieder="mitglieder"
      @schliessen="schliesseDetail"
      @erstellt="nachErstellen"
      @gespeichert="nachSpeichern"
      @oeffne-geschaeft="oeffneDetail"
    />
</template>

<script>
import { computed, markRaw } from 'vue'
import { generateUrl } from '@nextcloud/router'
import { getCurrentUser } from '@nextcloud/auth'
import axios from '@nextcloud/axios'
import {
  zustaendigkeitOptionen, geschaeftSuchtexte, enthaeltBegriff, SERVERSUCHE_AB, typOptionen, prioritaetOptionen,
  beschlussOptionen, einreicherOptionen, parteiIndex, parteiOptionen, passtGeschaeftFilter, BESCHLUSS_OFFEN, BESCHLUSS_NEU,
  einreicherNamen, ersteinreicherName, einreicherParteien,
} from '../geschaeft-filter.js'
import '@nextcloud/dialogs/style.css'
import { subscribeRealtime } from '../realtime'
import { listeAbgleichen } from '../nachladen'
import { BESTAND_SCHLUESSEL, bestandAnbinden, istErledigt } from '../geschaefte-bestand.js'

/** Höchstzahl der angezeigten Treffer nach der Auswahl der neuesten Geschäfte. */
const GESCHAEFTE_ANZEIGE = 500
// Derselbe Grenzwert wie die Container-Abfrage pw-geschaefte in style.scss.
const KARTEN_BREITE_EM = 60
const neuesteZuerst = (a, b) => String(b.datum || '').localeCompare(String(a.datum || ''))
import { vollerName, personKey, kuerze, formatiereDatum } from '../utils'
import GeschaeftMaske from './GeschaeftMaske.vue'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import PwMultiSelect from './PwMultiSelect.vue'
import PwPrioritaetSelect from './PwPrioritaetSelect.vue'
import BeschlussWidget from './BeschlussWidget.vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import FilterPanel from './FilterPanel.vue'
import PwAmtlicheDokumente from './PwAmtlicheDokumente.vue'
import cardGrid from './card-grid'

export default {
  name: 'Geschaeftsliste',
  directives: { cardGrid },
  components: { GeschaeftMaske, NcTextField, PwMultiSelect, PwPrioritaetSelect, NcCheckboxRadioSwitch, NcButton, NcLoadingIcon, NcEmptyContent, BeschlussWidget, FilterPanel, PwAmtlicheDokumente },
  inject: { geteilterBestand: { from: BESTAND_SCHLUESSEL, default: null } },
  props: {
    mitglieder: { type: Array, default: () => [] },
  },
  emits: ['aktualisiert'],
  data() {
    return {
      filterReady: false,
      breiteBekannt: false,
      schmal: false,
      drucken: false,
      zeilenOptionen: markRaw(new WeakMap()),
      geschaefte: [],
      laden: true,
      statusKuerzelListe: window.PARLWIN_CONFIG?.statusKuerzel || [],
      suche: '',
      // Geschäfte, deren amtliche Dokumente den Suchbegriff tragen.
      dokumentTreffer: [],
      dokumentSucheNummer: 0,
      // Geschäfte, deren Dokumentliste aufgeklappt ist (erste Stufe).
      dokumenteOffen: [],
      filterStatus: [],
      filterPrioritaet: [],
      filterTyp: [],
      filterZustaendige: [],
      filterBeschluss: [],
      filterEinreicher: [],
      filterPartei: [],
      nurErsteinreicher: false,
      zeigeErledigte: false,
      sortFeld: 'datum',
      sortRichtung: 'desc',
      // Das Geschäft in der Maske: null bei geschlossener Maske, 0 für ein neues.
      ausgewaehlteGeschaeftId: null,
      unsubRealtime: null,
    }
  },
  computed: {
    alleStatus() {
      return [...new Set(this.geschaefte.map(g => g.status).filter(Boolean))].sort()
        .map(s => ({ label: this.statusKuerzen(s), value: s }))
    },
    statusSpalteAnzeigen() {
      // Wenn genau ein Status gefiltert ist, wäre die Spalte redundant.
      return !(Array.isArray(this.filterStatus) && this.filterStatus.length === 1)
    },
    spaltenzahl() {
      // Fünf feste Spalten, zusätzlich die gegebenenfalls sichtbare Statusspalte.
      return this.statusSpalteAnzeigen ? 6 : 5
    },
    alleTypen() {
      return typOptionen(this.geschaefte)
    },
    einreicherOptionen() {
      return einreicherOptionen(this.geschaefte)
    },
    // Die Parteien der Einreicher, und «Stadtrat» bei einer Vorlage des Stadtrats.
    parteiOptionen() {
      return parteiOptionen(this.geschaefte, this.parteiIndex)
    },
    parteiIndex() {
      return parteiIndex(this.mitglieder)
    },
    prioritaetOptionen() {
      return prioritaetOptionen(this.geschaefte)
    },
    filterPrioritaetOptions() {
      return this.prioritaetOptionen.filter(o => this.filterPrioritaet.includes(o.value))
    },
    // «Offen (noch kein Beschluss)» und «Neu zu entscheiden» (F23), dann die vorkommenden Beschlüsse.
    alleBeschluesse() {
      return beschlussOptionen(this.geschaefte)
    },
    zustaendigeOptionen() {
      return zustaendigkeitOptionen(this.geschaefte, this.mitglieder, getCurrentUser()?.uid || '')
    },
    filterZustaendigeOptions() {
      return this.zustaendigeOptionen.filter((o) => this.filterZustaendige.includes(o.value))
    },
    zustaendigeOptionenFuerSelect() {
      return this.mitglieder
        .filter((m) => m.aktiv !== false && !!(m.nextcloudUid || m.nextcloud_uid))
        .map((member) => ({
          label: this.vollerName(member),
          value: this.personKey(member),
          mitglied: member,
        }))
        .filter((o) => !!o.label)
        .sort((a, b) => a.label.localeCompare(b.label))
    },
    beschlussOptionsList() {
      // alleBeschluesse liefert bereits {value,label} (wie die anderen Filter).
      return this.alleBeschluesse
    },
    filterBeschlussOptions() {
      return this.beschlussOptionsList.filter((o) => this.filterBeschluss.includes(o.value))
    },
    ausgewaehltesGeschaeft() {
      return this.geschaefte.find((geschaeft) => geschaeft.id === this.ausgewaehlteGeschaeftId) || null
    },
    // Die Maske erfasst ein neues Geschäft: Es hat noch keine ID.
    neuesGeschaeft() {
      return this.ausgewaehlteGeschaeftId === 0
    },
    detailOffen() {
      return this.ausgewaehlteGeschaeftId !== null
    },
    // Die gesetzten Filter in der Form, die geschaeft-filter.js prüft.
    filterObjekt() {
      return {
        status: this.filterStatus, typ: this.filterTyp, zustaendige: this.filterZustaendige, beschluss: this.filterBeschluss,
        prioritaet: this.filterPrioritaet, einreicher: this.filterEinreicher, nurErsteinreicher: this.nurErsteinreicher, partei: this.filterPartei,
      }
    },
    gefilterteGeschaefte() {
      let liste = [...this.geschaefte]

      if (!this.zeigeErledigte) {
        liste = liste.filter((g) => !this.istErledigtStatus(g.status || ''))
      }

      if (this.suche) {
        // F121: Serverseitige Dokument- und Notiztreffer ergänzen die lokal
        // durchsuchten Geschäftsdaten über eine Liste von Geschäfts-IDs.
        liste = liste.filter(g =>
          enthaeltBegriff(geschaeftSuchtexte(g), this.suche) ||
          this.dokumentTreffer.includes(g.id)
        )
      }
      liste = liste.filter(g => passtGeschaeftFilter(g, this.filterObjekt, this.parteiIndex))

      // Zunächst die neuesten Treffer begrenzen, dann die gewählte Sortierung anwenden.
      liste.sort(neuesteZuerst)
      liste = liste.slice(0, GESCHAEFTE_ANZEIGE)
      liste.sort((a, b) => {
        const av = this.sortWert(a, this.sortFeld)
        const bv = this.sortWert(b, this.sortFeld)
        return this.sortRichtung === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av)
      })

      return liste
    },
  },
  watch: {
    // Der Schalter wählt aus der geteilten Liste aus; eine Anfrage gibt es
    // nur, solange die Liste noch nicht geladen ist (F150).
    zeigeErledigte() {
      this.filterGewechselt()
    },
    async suche(begriff) {
      const nummer = ++this.dokumentSucheNummer
      const gesucht = String(begriff || '').trim()
      this.dokumentTreffer = []
      // Die Serversuche beginnt ab dem gemeinsamen Mindestwert; die lokale
      // Suche berücksichtigt bereits kürzere Begriffe.
      if (gesucht.length < SERVERSUCHE_AB) {
        this.dokumentTreffer = []
        return
      }
      try {
        const antwort = await axios.get(
          generateUrl('/apps/parlwin/geschaefte/dokumentsuche'),
          { params: { begriff: gesucht } },
        )
        if (nummer !== this.dokumentSucheNummer) return
        this.dokumentTreffer = Array.isArray(antwort.data) ? antwort.data.map(Number) : []
      } catch (e) {
        if (nummer !== this.dokumentSucheNummer) return
        // Bei einem Fehler bleiben die lokalen durchsuchbaren Geschäftsdaten verfügbar.
        this.dokumentTreffer = []
      }
    },
  },
  created() {
    const { bestand, eigener } = bestandAnbinden(this, this.geteilterBestand, () => this.geschaefteUebernehmen())
    this.bestand = bestand
    this.eigenerBestand = eigener
  },
  mounted() {
    this.darstellungBeobachten()
    this.$nextTick(() => { this.filterReady = true })
    this.initialisiereAnsicht()
    this.unsubRealtime = subscribeRealtime(this.handleRealtimeEvent)
  },
  beforeUnmount() {
    this.dokumentSucheNummer++
    this.breitenBeobachter?.disconnect()
    window.removeEventListener('beforeprint', this.vorDruck)
    window.removeEventListener('afterprint', this.nachDruck)
    this.druckMedium?.removeEventListener('change', this.druckGewechselt)
    this.fensterMedium?.removeEventListener('change', this.fensterGewechselt)
    if (this.unsubRealtime) {
      this.unsubRealtime()
      this.unsubRealtime = null
    }
    if (this.eigenerBestand) { this.bestand.abbrechen() }
  },
  methods: {
    darstellungBeobachten() {
      const element = this.$refs.geschaeftsliste
      let zuletztBreite = 0
      this.fensterMedium = window.matchMedia?.('(max-width: 60rem)')
      const messen = (breite) => {
        if (breite > 0) zuletztBreite = breite
        if (!(zuletztBreite > 0)) return
        const schrift = Number.parseFloat(window.getComputedStyle(element).fontSize)
        if (!(schrift > 0)) return
        this.schmal = this.fensterMedium?.matches || zuletztBreite <= KARTEN_BREITE_EM * schrift
        this.breiteBekannt = !!this.fensterMedium
      }
      this.fensterGewechselt = () => messen()
      this.fensterMedium?.addEventListener('change', this.fensterGewechselt)
      const aktuelleBreite = () => {
        const stil = window.getComputedStyle(element)
        messen(element.clientWidth - (Number.parseFloat(stil.paddingLeft) || 0) - (Number.parseFloat(stil.paddingRight) || 0))
      }
      if (typeof ResizeObserver === 'function') {
        this.breitenBeobachter = new ResizeObserver((eintraege) => {
          const eintrag = eintraege.find((e) => e.target === element)
          if (eintrag) messen(eintrag.contentRect.width)
        })
        this.breitenBeobachter.observe(element)
        aktuelleBreite()
      }
      // Beim Drucken entscheiden die bestehenden Container- und Druckregeln.
      this.vorDruck = () => { this.drucken = true }
      this.nachDruck = () => {
        this.drucken = false
        aktuelleBreite()
      }
      this.druckGewechselt = (ereignis) => { this.drucken = ereignis.matches }
      this.druckMedium = window.matchMedia?.('print')
      this.drucken = this.druckMedium?.matches || false
      this.druckMedium?.addEventListener('change', this.druckGewechselt)
      window.addEventListener('beforeprint', this.vorDruck)
      window.addEventListener('afterprint', this.nachDruck)
    },
    optionenFuer(geschaeft) {
      if (!this.zeilenOptionen.has(geschaeft)) {
        const zustaendige = computed(() => {
          const zust = Array.isArray(geschaeft.zustaendigkeiten) ? geschaeft.zustaendigkeiten : []
          return zust.map((z) => this.zustaendigeOptionenFuerSelect.find((o) => o.value === z.personKey)
            || { label: z.personName || z.personKey, value: z.personKey, mitglied: null })
        })
        const beschluesse = computed(() => {
          const erlaubt = Array.isArray(geschaeft.erlaubteBeschluesse) ? geschaeft.erlaubteBeschluesse : []
          return erlaubt.map((b) => ({ label: b.label || b.code, value: b.code }))
        })
        const beschluss = computed(() => {
          const lb = geschaeft.letzterBeschluss
          if (!lb) return null
          const code = lb.aktionCode || ''
          if (!code && lb.text) return { label: lb.text, value: '', freitext: true }
          if (!code) return null
          return beschluesse.value.find((o) => o.value === code) || { label: lb.titel || code, value: code }
        })
        this.zeilenOptionen.set(geschaeft, { zustaendige, beschluesse, beschluss })
      }
      return this.zeilenOptionen.get(geschaeft)
    },
    dokumenteUmschalten(id) {
      this.dokumenteOffen = this.dokumenteOffen.includes(id)
        ? this.dokumenteOffen.filter(offen => offen !== id)
        : [...this.dokumenteOffen, id]
    },
    toggleMehrfachFilter(feld, wert, checked) {
      const liste = Array.isArray(this[feld]) ? [...this[feld]] : []
      const index = liste.indexOf(wert)
      const soll = checked === undefined ? index < 0 : !!checked
      if (soll && index < 0) liste.push(wert)
      else if (!soll && index >= 0) liste.splice(index, 1)
      this[feld] = liste
    },
    vollerName,
    personKey,
    zustaendigOptionenFuer(geschaeft) {
      return this.optionenFuer(geschaeft).zustaendige.value
    },
    zeilenKeydown(event, id) {
      if (event.target.closest('input, select, textarea, [contenteditable], [role="combobox"], [role="listbox"], [role="option"]')) return
      if (event.key === ' ') { event.preventDefault(); this.oeffneDetail(id) }
      else if (event.key === 'Enter') { event.preventDefault(); this.oeffneDetail(id) }
    },
    beschlussOptionenFuer(geschaeft) {
      return this.optionenFuer(geschaeft).beschluesse.value
    },
    beschlussOptionFuer(geschaeft) {
      return this.optionenFuer(geschaeft).beschluss.value
    },
    async aenderungZustaendig(geschaeft, optionen) {
      const optList = Array.isArray(optionen) ? optionen : (optionen ? [optionen] : [])
      const keys = optList.map((o) => o.value).filter(Boolean)
      const vorhandeneHaupt = (geschaeft.zustaendigkeiten || []).find((z) => z.istHaupt)?.personKey || ''
      const haupt = keys.includes(vorhandeneHaupt) ? vorhandeneHaupt : (keys[0] || '')
      const payload = keys.map((key) => {
        const member = this.mitglieder.find((m) => this.personKey(m) === key)
        const fallback = optList.find((o) => o.value === key)
        return {
          mitgliedExternId: member?.externId || member?.extern_id || '',
          personName: member ? this.vollerName(member) : (fallback?.label || ''),
        }
      })
      try {
        await axios.put(generateUrl(`/apps/parlwin/geschaefte/${geschaeft.id}`), {
          zustaendigkeiten: payload,
          haupt_person_key: haupt,
        })
        await this.bestand.nachladen([geschaeft.id])
        this.$emit('aktualisiert')
      } catch (fehler) {
        console.error('Fehler beim Speichern der Zuständigkeit:', fehler)
      }
    },
    prioritaetEffektiv(geschaeft) {
      return geschaeft.prioritaet || 'mittel'
    },
    async aenderungPrioritaet(geschaeft, wert) {
      const prioritaet = ['hoch', 'mittel', 'tief'].includes(wert) ? wert : ''
      try {
        await axios.put(generateUrl(`/apps/parlwin/geschaefte/${geschaeft.id}/prioritaet`), { prioritaet })
        await this.bestand.nachladen([geschaeft.id])
        this.$emit('aktualisiert')
      } catch (fehler) {
        console.error('Fehler beim Speichern der Priorität:', fehler)
      }
    },
    async aenderungBeschluss(geschaeft, option) {
      const code = option?.value || ''
      const text = option?.freitext ? (option.label || '') : ''
      try {
        if (code || text) {
          await axios.post(generateUrl(`/apps/parlwin/geschaefte/${geschaeft.id}/beschluesse`), { code, text })
        } else {
          await axios.delete(generateUrl(`/apps/parlwin/geschaefte/${geschaeft.id}/beschluesse`))
        }
        await this.bestand.nachladen([geschaeft.id])
        this.$emit('aktualisiert')
      } catch (fehler) {
        console.error('Fehler beim Speichern des Beschlusses:', fehler)
      }
    },
    async initialisiereAnsicht() {
      try {
        const { data } = await axios.get(generateUrl('/apps/parlwin/settings/fraktionssitzung'))
        // Im Sitzungsmodus zeigt die Liste beim Öffnen, was einen Entscheid braucht (F23).
        if (data?.modusAktiv && this.filterBeschluss.length === 0) {
          this.filterBeschluss = [BESCHLUSS_OFFEN, BESCHLUSS_NEU]
        }
      } catch (fehler) {
        // Fallback: ohne Kontext lädt die Liste normal.
      }
      this.ladeGeschaefte()
    },
    /**
     * Die Geschäfte kommen aus der Liste, die die Ansichten teilen (F150): Nur
     * das erste Laden zeigt den Lade-Zustand, danach steht die Tabelle, und
     * Änderungen gleichen sie an Ort und Stelle an.
     */
    async ladeGeschaefte() {
      if (!this.bestand.zustand.geladen) this.laden = true
      try {
        await this.bestand.laden()
        this.geschaefteUebernehmen()
      } finally {
        this.laden = false
      }
    },
    async geschaefteErneutLaden() {
      await this.bestand.laden({ neu: true })
      this.geschaefteUebernehmen()
    },
    /**
     * Zeigt den Ladezustand vor dem nächsten Ereignisschleifendurchlauf an,
     * bevor die Auswahl mit ihren Eingabefeldern neu aufgebaut wird.
     */
    async filterGewechselt() {
      this.laden = true
      await new Promise((weiter) => setTimeout(weiter))
      await this.ladeGeschaefte()
    },
    /** Wählt aus der geteilten Liste: ohne «Erledigte anzeigen» die hängigen Geschäfte. */
    geschaefteUebernehmen() {
      const auswahl = this.bestand.zustand.geschaefte.filter(g => this.zeigeErledigte || !istErledigt(g))
      // Suche und Filter laufen über die ganze Auswahl; wie viel gezeichnet
      // wird, begrenzt `gefilterteGeschaefte`.
      auswahl.sort(neuesteZuerst)
      this.mergeGeschaefte(auswahl)
    },
    // Der Abgleich erhält vorhandene Objekte und ihre Vue-Schlüssel nach Möglichkeit.
    mergeGeschaefte(neu) {
      listeAbgleichen(this.geschaefte, neu)
    },
    // Die geteilte Liste bekommt ihre Ereignisse von App.vue; eine eigene Liste
    // bekommt sie von hier und lädt nur die Geschäfte nach, die das Ereignis
    // nennt (geschaefte-bestand.js).
    handleRealtimeEvent(event) {
      if (this.eigenerBestand) { this.bestand.ereignis(event) }
    },
    sortiereNach(feld) {
      if (this.sortFeld === feld) {
        this.sortRichtung = this.sortRichtung === 'asc' ? 'desc' : 'asc'
      } else {
        this.sortFeld = feld
        this.sortRichtung = 'asc'
      }
    },
    sortWert(g, feld) {
      const v = g[feld] || ''
      if (feld === 'nummer') {
        // Zweite Komponente nach dem Punkt auf 4 Stellen mit führenden Nullen
        // auffüllen, damit "2026.9" vor "2026.10" landet.
        return String(v).replace(/^(\d+)\.(\d+)/, (_, jahr, nr) => `${jahr}.${nr.padStart(4, '0')}`)
      }
      return String(v)
    },
    oeffneDetail(geschaeftId) {
      this.ausgewaehlteGeschaeftId = geschaeftId
    },
    statusKuerzen(text) {
      return kuerze(text, this.statusKuerzelListe)
    },
    // «+ Eigenes Geschäft» öffnet die gemeinsame Maske als ungespeicherten Entwurf.
    neuesGeschaeftOeffnen() {
      this.ausgewaehlteGeschaeftId = 0
    },
    // Nach dem Anlegen geht dieselbe Maske in die Bearbeitung über, sodass sich
    // Dokumente und Notizen unmittelbar anschliessen lassen.
    nachErstellen(id) {
      this.ausgewaehlteGeschaeftId = id || null
      this.$emit('aktualisiert')
    },
    resetFilter() {
      this.suche = ''
      this.filterStatus = []
      this.filterPrioritaet = []
      this.filterTyp = []
      this.filterZustaendige = []
      this.filterBeschluss = []
      this.filterEinreicher = []
      this.filterPartei = []
      this.nurErsteinreicher = false
      this.zeigeErledigte = false
      this.ladeGeschaefte()
    },
    schliesseDetail() {
      this.ausgewaehlteGeschaeftId = null
    },
    // Die Maske hat das Geschäft schon in der geteilten Liste nachgeladen.
    nachSpeichern() {
      this.$emit('aktualisiert')
    },
    formatieredatum(datum) {
      return formatiereDatum(datum)
    },
    erstunterzeichner(g) {
      const liste = g.einreicher
      if (!Array.isArray(liste) || liste.length === 0) return ''
      return liste.map(p => p.name).join(', ')
    },
    einreicherNamen,
    ersteinreicherName,
    einreicherParteien(g) {
      return einreicherParteien(g, this.parteiIndex)
    },
    formatieredatumKurz(datum) {
      return formatiereDatum(datum, { day: '2-digit', month: '2-digit', year: '2-digit' })
    },
    statusKlasse(status) {
      if (!status) return ''
      const s = status.toLowerCase()
      if (s.includes('pendent') || s.includes('offen') || s.includes('laufend')) return 'offen'
      if (this.istErledigtStatus(s)) return 'erledigt'
      if (s.includes('abgelehnt') || s.includes('zurückgezogen')) return 'abgelehnt'
      return 'neutral'
    },
    istErledigtStatus(status) {
      const s = (status || '').toLowerCase()
      // Regel: Status gilt als "erledigt", wenn er "erledigt", "abgeschlossen"
      // oder "aufgehoben" enthält (z.B. "Durch Rechtsmittelinstanz aufgehoben").
      return s.includes('erledigt') || s.includes('abgeschlossen') || s.includes('aufgehoben')
    },
    fraktionsstatusLabel(status) {
      if (status === 'neu_zu_entscheiden') return 'Neu zu entscheiden'
      if (status === 'entschieden') return 'Entschieden'
      return 'Offen'
    },
    fraktionsstatusKlasse(status) {
      if (status === 'neu_zu_entscheiden') return 'offen'
      if (status === 'entschieden') return 'erledigt'
      return 'neutral'
    },
  },
}
</script>
