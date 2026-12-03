<template>
  <details class="pw-ebene-notizen" @toggle="aufgeklappt($event)">
    <summary>{{ titel }}<span v-if="anzahl"> ({{ anzahl }})</span></summary>
    <NotizenListe
      v-if="offen"
      ref="notizenListe"
      :basis-url="basisUrl"
      :notizen="notizen"
      :schluessel="schluessel"
      :aktuelle-uid="aktuelleUid"
      @geaendert="laden"
    />
  </details>
</template>

<script>
import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import NotizenListe from './NotizenListe.vue'

// F124: Jahr, Departement und Tab verwenden dieselbe Notizenliste mit unterschiedlichen Adressen.
export default {
  name: 'BudgetEbeneNotizen',
  components: { NotizenListe },
  props: {
    /** `budget_jahr`, `budget_departement` oder `budget_tab`. */
    ebene: { type: String, required: true },
    jahr: { type: [Number, String], required: true },
    /** Name des Departements oder des Tabs; beim ganzen Budget leer. */
    schluessel: { type: String, default: '' },
    titel: { type: String, default: 'Notizen' },
    aktuelleUid: { type: String, default: '' },
  },
  data() {
    return { offen: false, notizen: [], notizenLadeNummer: 0, notizAbgehaengt: false }
  },
  watch: {
    _zielKennung() {
      this.notizenLadeNummer++
      this.notizen = []
      if (this.offen) this.laden()
    },
  },
  beforeUnmount() {
    this.notizAbgehaengt = true
    this.notizenLadeNummer++
  },
  computed: {
    _zielKennung() {
      return JSON.stringify([this.basisUrl, this.schluessel])
    },
    basisUrl() {
      return `budget/${this.jahr}/ebene/${this.ebene}`
    },
    anzahl() {
      return this.notizen.filter(n => !n.geloescht).length
    },
  },
  methods: {
    hatUngespeicherteAenderungen() {
      return !!this.$refs.notizenListe?.hatUngespeicherteAenderungen()
    },
    aufgeklappt(ereignis) {
      const offen = !!(ereignis && ereignis.target && ereignis.target.open)
      if (!offen && this.hatUngespeicherteAenderungen() && !this.$refs.notizenListe.darfEditorSchliessen(true)) {
        ereignis.target.open = true
        return
      }
      this.offen = offen
      if (offen) { this.laden() }
    },
    async laden() {
      const ziel = this._zielKennung
      const anfrage = ++this.notizenLadeNummer
      const istAktuell = () => !this.notizAbgehaengt && this._zielKennung === ziel && this.notizenLadeNummer === anfrage
      try {
        const { data } = await axios.get(generateUrl(`/apps/parlwin/${this.basisUrl}/notizen`), {
          params: { schluessel: this.schluessel },
        })
        if (istAktuell()) this.notizen = Array.isArray(data) ? data : []
      } catch (e) {
        if (istAktuell()) this.notizen = []
      }
    },
  },
}
</script>

<style scoped lang="scss">
.pw-ebene-notizen > summary {
  cursor: pointer;
  font-weight: 600;
  padding-block: var(--pw-space-xs);
}
</style>
