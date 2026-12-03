<template>
  <div class="pw-erfassen">
    <!-- Was bei allen Anträgen gleich ist, steht einmal hier und gilt für jede
         neue Zeile. -->
    <div class="pw-erfassen-vorgaben">
      <NcSelect
        :model-value="herkunftOption"
        :options="herkunftOptionen"
        :clearable="false"
        input-label="Herkunft"
        @update:model-value="opt => vorgaben.herkunft = opt ? opt.value : 'eigene'"
      />
      <NcSelect
        v-model="antragstellerOption"
        :options="antragstellerOptionen"
        input-label="Antragsteller"
        placeholder="Person"
      />
      <PwMultiSelect
        :model-value="unterstuetzerOptionen"
        :options="fraktionOptionen"
        input-label="Unterstützende Fraktionen"
        @update:model-value="liste => vorgaben.unterstuetzer = Array.isArray(liste) ? liste : []"
      />
    </div>

    <table class="pw-erfassen-tabelle">
      <thead>
        <tr>
          <th>Position</th>
          <th>Richtung</th>
          <th>Betrag CHF</th>
          <th>Betrag %</th>
          <th>Begründung</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(z, i) in zeilen" :key="i" class="pw-erfassen-zeile">
          <td data-label="Position">
            <NcSelect
              :model-value="positionOption(z)"
              :options="positionOptionen"
              input-label="Position"
              placeholder="Nummer oder Name"
              @update:model-value="opt => z.position = opt ? opt.value : ''"
            />
            <p v-if="z.fehler" class="pw-erfassen-zeilenfehler" role="alert">{{ z.fehler }}</p>
            <NcButton v-if="z.unbekannt" type="tertiary" class="pw-erfassen-freigeben" @click="erneutFreigeben(z)">Geprüft, erneut senden</NcButton>
          </td>
          <td data-label="Richtung">
            <NcCheckboxRadioSwitch :model-value="z.mehrausgabe" type="switch" @update:model-value="w => z.mehrausgabe = w">
              {{ z.mehrausgabe ? 'Mehrausgabe' : 'Reduktion' }}
            </NcCheckboxRadioSwitch>
          </td>
          <td data-label="Betrag CHF">
            <NcTextField :model-value="z.betrag" type="number" label="CHF" @update:model-value="w => betragGesetzt(z, w)" @keydown.enter="zeileSpeichern(i)" />
          </td>
          <td data-label="Betrag %">
            <NcTextField :model-value="z.prozent" type="number" label="%" @update:model-value="w => prozentGesetzt(z, w)" @keydown.enter="zeileSpeichern(i)" />
          </td>
          <!-- Die Begründung verwendet denselben Editor wie das Einzelformular. -->
          <td data-label="Begründung">
            <PwWysiwyg
              :model-value="z.begruendung"
              aria-label="Begründung"
              placeholder="Warum dieser Antrag?"
              @update:model-value="w => z.begruendung = w"
            />
          </td>
          <td>
            <NcButton type="tertiary" @click="zeileEntfernen(i)">✕</NcButton>
          </td>
        </tr>
      </tbody>
    </table>

    <div class="pw-erfassen-aktionen">
      <NcButton type="secondary" @click="zeileAnhaengen">+ Zeile</NcButton>
      <NcButton type="primary" :disabled="!speicherbar || laeuft" @click="alleSpeichern">{{ speicherbareZahl }} {{ speicherbareZahl === 1 ? 'Antrag' : 'Anträge' }} anlegen</NcButton>
    </div>
    <p v-if="meldung" class="pw-erfassen-meldung">{{ meldung }}</p>
  </div>
</template>

<script>
import NcButton from '@nextcloud/vue/components/NcButton'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import PwMultiSelect from './PwMultiSelect.vue'
import PwWysiwyg from './PwWysiwyg.vue'

const HERKUNFT = [
  { value: 'eigene', label: 'Eigen' },
  { value: 'fremde', label: 'Fremd' },
]

/**
 * F126: Erfasst mehrere Anträge mit gemeinsamen Angaben für Herkunft,
 * Antragsteller und unterstützende Fraktionen. In der letzten vollständigen
 * Zeile öffnet die Eingabetaste eine weitere Zeile. Erst «Anträge anlegen»
 * übergibt die vollständigen Zeilen an die Elternansicht.
 */
export default {
  name: 'BudgetAntraegeErfassen',
  components: { NcButton, NcSelect, NcTextField, NcCheckboxRadioSwitch, PwMultiSelect, PwWysiwyg },
  props: {
    /** Wählbare Positionen: `{ value, label, basis }` je Produktegruppe und Vorhaben. */
    positionOptionen: { type: Array, default: () => [] },
    antragstellerOptionen: { type: Array, default: () => [] },
    fraktionOptionen: { type: Array, default: () => [] },
    /** Vorbelegter Antragsteller (zuletzt verwendet). */
    letzterAntragsteller: { type: String, default: '' },
  },
  emits: ['anlegen'],
  data() {
    return {
      herkunftOptionen: HERKUNFT,
      vorgaben: { herkunft: 'eigene', antragsteller: this.letzterAntragsteller, unterstuetzer: [] },
      zeilen: [this.leereZeile()],
      meldung: '',
      laeuft: false,
    }
  },
  watch: {
    // Einen nachgeladenen Antragsteller nur übernehmen, solange keiner gewählt ist.
    letzterAntragsteller(neu) {
      if (!this.vorgaben.antragsteller) { this.vorgaben.antragsteller = neu }
    },
  },
  computed: {
    herkunftOption() {
      return HERKUNFT.find(h => h.value === this.vorgaben.herkunft) || HERKUNFT[0]
    },
    antragstellerOption: {
      get() {
        const wert = this.vorgaben.antragsteller
        return this.antragstellerOptionen.find(o => o.value === wert)
          || (wert ? { value: wert, label: wert } : null)
      },
      set(opt) { this.vorgaben.antragsteller = opt ? opt.value : '' },
    },
    unterstuetzerOptionen() {
      return (this.vorgaben.unterstuetzer || []).map(u => (u && u.value) ? u : { value: u, label: u })
    },
    speicherbareZeilen() {
      // Eine Zeile mit unbekanntem Ergebnis geht nicht noch einmal hinaus, bevor
      // der Benutzer sie freigibt.
      return this.zeilen.filter(z => this.zeileVollstaendig(z) && !z.unbekannt)
    },
    speicherbareZahl() {
      return this.speicherbareZeilen.length
    },
    speicherbar() {
      return this.speicherbareZahl > 0
    },
  },
  methods: {
    leereZeile() {
      return { position: '', mehrausgabe: false, betrag: '', prozent: '', begruendung: '', fehler: '', unbekannt: false }
    },
    zeileVollstaendig(z) {
      return !!z.position && String(z.betrag) !== '' && !isNaN(Number(z.betrag))
    },
    positionOption(z) {
      return this.positionOptionen.find(o => o.value === z.position) || null
    },
    basisVon(z) {
      const opt = this.positionOption(z)
      return opt && opt.basis ? Number(opt.basis) : 0
    },
    // CHF und Prozent rechnen sich wechselseitig um, wie im Einzelformular (F95).
    betragGesetzt(z, wert) {
      z.betrag = wert
      const basis = this.basisVon(z)
      if (basis > 0 && wert !== '' && wert !== null) {
        z.prozent = String(Math.round(Math.abs(Number(wert)) / basis * 10000) / 100)
      } else if (wert === '' || wert === null) {
        z.prozent = ''
      }
    },
    prozentGesetzt(z, wert) {
      z.prozent = wert
      const basis = this.basisVon(z)
      if (basis > 0 && wert !== '' && wert !== null) {
        z.betrag = String(Math.round(basis * Math.abs(Number(wert)) / 100))
      } else if (wert === '' || wert === null) {
        z.betrag = ''
      }
    },
    zeileAnhaengen() {
      this.zeilen.push(this.leereZeile())
    },
    zeileEntfernen(i) {
      this.zeilen.splice(i, 1)
      if (this.zeilen.length === 0) { this.zeilen.push(this.leereZeile()) }
    },
    // Die letzte vollständige Zeile erhält eine nachfolgende Leerzeile.
    zeileSpeichern(i) {
      const z = this.zeilen[i]
      if (!this.zeileVollstaendig(z)) { return }
      if (i === this.zeilen.length - 1) { this.zeileAnhaengen() }
    },
    alleSpeichern() {
      if (this.laeuft) { return }
      const zeilen = this.speicherbareZeilen
      const antraege = zeilen.map(z => this.alsAntrag(z))
      if (antraege.length === 0) { return }
      // Der Stand jeder Zeile beim Senden: Was der Benutzer danach noch ändert,
      // gehört nicht zum gesendeten Antrag und bleibt in der Zeile.
      const staende = zeilen.map(z => this.stand(z))
      this.laeuft = true
      this.meldung = ''
      zeilen.forEach(z => { z.fehler = '' })
      // Die Eltern speichern und melden das Ergebnis je Zeile zurück; vorher
      // bleibt jede Zeile stehen.
      this.$emit('anlegen', antraege, ergebnisse => this.ergebnisseUebernehmen(zeilen, staende, ergebnisse))
    },
    /** Die Eingaben einer Zeile, die einen Antrag ausmachen. */
    stand(z) {
      return JSON.stringify([z.position, z.mehrausgabe, z.betrag, z.prozent, z.begruendung])
    },
    /**
     * Eine bestätigte Zeile verschwindet, wenn sie sich seit dem Senden nicht
     * geändert hat; hat der Benutzer sie inzwischen weiter bearbeitet, bleibt sie
     * mit ihrer neuen Eingabe stehen. Eine abgelehnte Zeile bleibt mit ihrem
     * Grund stehen. Eine Zeile ohne Antwort des Servers bleibt als «Ergebnis
     * unbekannt» stehen und wird nicht noch einmal gesendet, bevor der
     * gespeicherte Stand geprüft ist. Die Meldung nennt alle drei Zahlen.
     */
    ergebnisseUebernehmen(zeilen, staende, ergebnisse) {
      this.laeuft = false
      const entfernen = new Set()
      let gespeichert = 0
      let abgelehnt = 0
      let unbekannt = 0
      zeilen.forEach((z, i) => {
        const e = ergebnisse && ergebnisse[i]
        if (e && e.ok) {
          gespeichert += 1
          z.fehler = ''
          if (this.stand(z) === staende[i]) { entfernen.add(z) }
        } else if (!e || e.unbekannt) {
          unbekannt += 1
          z.unbekannt = true
          z.fehler = (e && e.grund) || 'Ergebnis unbekannt: Zu dieser Zeile kam keine Antwort. Unter «Anträge» prüfen, bevor die Zeile noch einmal gesendet wird.'
        } else {
          abgelehnt += 1
          z.fehler = e.grund || 'Der Server hat den Antrag abgelehnt.'
        }
      })
      this.zeilen = this.zeilen.filter(z => !entfernen.has(z))
      if (this.zeilen.length === 0) { this.zeilen.push(this.leereZeile()) }
      this.meldung = gespeichert + (gespeichert === 1 ? ' Antrag gespeichert' : ' Anträge gespeichert')
        + (abgelehnt > 0 ? ', ' + abgelehnt + ' nicht gespeichert (Grund in der Zeile)' : '')
        + (unbekannt > 0 ? ', ' + unbekannt + ' Ergebnis unbekannt (Zeile prüfen)' : '')
        + '.'
    },
    /** Gibt eine Zeile mit unbekanntem Ergebnis zum erneuten Senden frei, nachdem der Benutzer den gespeicherten Stand geprüft hat. */
    erneutFreigeben(z) {
      z.unbekannt = false
      z.fehler = ''
    },
    /** Eine Zeile als Antrag, wie ihn das Einzelformular abschickt. */
    alsAntrag(z) {
      const vorzeichen = z.mehrausgabe ? 1 : -1
      return {
        position: z.position,
        herkunft: this.vorgaben.herkunft,
        antragsteller: this.vorgaben.antragsteller,
        unterstuetzer: (this.vorgaben.unterstuetzer || []).map(u => (u && u.value) ? u.value : u),
        mehrausgabe: z.mehrausgabe,
        betragDelta: vorzeichen * Math.abs(Math.round(Number(z.betrag))),
        begruendung: z.begruendung,
      }
    },
  },
}
</script>

<style scoped lang="scss">
.pw-erfassen { display: flex; flex-direction: column; gap: var(--pw-gap-1); }
.pw-erfassen-vorgaben { display: flex; gap: var(--pw-gap-1); flex-wrap: wrap; }
.pw-erfassen-vorgaben > * { flex: 1 1 14rem; min-inline-size: 0; }
.pw-erfassen-tabelle { inline-size: 100%; border-collapse: collapse; }
.pw-erfassen-tabelle th { text-align: start; font-weight: 400; font-size: var(--pw-font-sm); color: var(--pw-muted); }
.pw-erfassen-zeilenfehler { margin: 0; font-size: var(--pw-font-sm); color: var(--color-error, #c0392b); }
.pw-erfassen-tabelle td { vertical-align: top; padding-block: var(--pw-space-2xs); padding-inline-end: var(--pw-space-xs); min-inline-size: 0; }
.pw-erfassen-aktionen { display: flex; gap: var(--pw-gap-1); flex-wrap: wrap; }

/* Am Telefon steht jede Zeile als Block, jedes Feld mit seiner Beschriftung. */
@media (max-width: 54rem) {
  .pw-erfassen-tabelle thead { display: none; }
  .pw-erfassen-tabelle tr { display: block; margin-block-end: var(--pw-gap-1); }
  .pw-erfassen-tabelle td { display: block; padding-inline-end: 0; }
  .pw-erfassen-tabelle td::before { content: attr(data-label); display: block; font-size: var(--pw-font-sm); color: var(--pw-muted); }
}
</style>
