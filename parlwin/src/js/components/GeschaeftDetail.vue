<template>
  <div class="pw-geschaeft-detail">
    <div v-if="laden" class="pw-laden">Geschäft wird geladen…</div>
    <div v-else-if="!geschaeft" class="pw-fehler">Das Geschäft konnte nicht geladen werden.</div>

    <template v-else>
      <header class="pw-detail-header">
        <div>
          <p class="pw-detail-kicker">{{ geschaeft.nummer || 'Eigenes Geschäft' }}</p>
          <!-- Selbst angelegte Geschäfte sind vollständig bearbeitbar; bei
               Parlamentsgeschäften stammt der Titel von der Webseite. -->
          <input
            v-if="istEigenes"
            v-model="geschaeft.titel"
            type="text"
            class="pw-detail-titel-input"
            placeholder="Titel des Geschäfts"
            aria-label="Titel"
            @change="stammdatenSpeichern"
          />
          <h3 v-else>{{ geschaeft.titel }}</h3>
        </div>
        <span :class="'pw-status-' + fraktionsstatusKlasse(geschaeft.fraktionsstatus)">
          {{ fraktionsstatusLabel(geschaeft.fraktionsstatus) }}
        </span>
      </header>

      <!-- Eigene Geschäfte haben einen editierbaren Beschreibungstext unter dem Titel. -->
      <div v-if="istEigenes" class="pw-detail-inhalt">
        <PwWysiwyg
          :model-value="geschaeft.inhalt || ''"
          aria-label="Inhalt"
          placeholder="Worum geht es?"
          @update:model-value="inhaltGeaendert"
          @blur="stammdatenSpeichern"
        />
      </div>

      <div class="pw-detail-abschnitt pw-oeffentlich">
        <h4>Öffentliche Informationen</h4>
        <table class="pw-info-tabelle">
          <tbody>
            <tr><th>Nummer</th><td>{{ geschaeft.nummer }}</td></tr>
            <tr>
              <th>Typ</th>
              <td>
                <!-- Die Typen für eigene Geschäfte pflegt die Administration. -->
                <PwTypSelect
                  v-if="istEigenes"
                  :model-value="geschaeft.typ"
                  :options="typOptionen"
                  aria-label="Typ"
                  @update:model-value="typGewaehlt"
                />
                <template v-else>{{ geschaeft.typ }}</template>
              </td>
            </tr>
            <tr>
              <th>Status</th>
              <td>
                <!-- Vorgeschlagen wird, was es bereits gibt; ein eigener Status
                     lässt sich jederzeit eintippen (gleiches Widget wie beim
                     Beschluss). -->
                <BeschlussWidget
                  v-if="istEigenes"
                  :model-value="{ label: geschaeft.status || '', value: geschaeft.status || '' }"
                  :options="statusWidgetOptionen"
                  input-class="pw-status-input"
                  aria-label="Status"
                  placeholder="Status wählen oder eingeben …"
                  @update:model-value="statusGeaendert($event && $event.label)"
                />
                <template v-else>{{ kuerze(geschaeft.status) }}</template>
              </td>
            </tr>
            <tr><th>Fraktionsstatus</th><td>{{ fraktionsstatusLabel(geschaeft.fraktionsstatus) }}</td></tr>
            <tr>
              <th>Datum</th>
              <td>
                <PwDatumInput
                  v-if="istEigenes"
                  :model-value="geschaeft.datum"
                  class="pw-input"
                  aria-label="Datum"
                  @update:model-value="datumGeaendert"
                />
                <template v-else>{{ formatieredatum(geschaeft.datum) }}</template>
              </td>
            </tr>
            <tr v-if="istEigenes">
              <th>Kommission</th>
              <td>
                <!-- Höchstens eine Kommission; keine ist ebenfalls gültig.
                     Gekürzte Anzeige, voller Name gespeichert (PwKommissionSelect). -->
                <PwKommissionSelect
                  :model-value="geschaeft.kommission"
                  :options="kommissionsOptionen"
                  aria-label="Kommission"
                  @update:model-value="kommissionGewaehlt"
                />
              </td>
            </tr>
            <tr v-else-if="geschaeft.kommission">
              <th>Kommission</th>
              <td>{{ kuerze(geschaeft.kommission) }}</td>
            </tr>
            <tr v-if="geschaeft.einreicher && geschaeft.einreicher.length">
              <th>Einreicher</th>
              <td>
                <span
                  v-for="(p, i) in geschaeft.einreicher"
                  :key="i"
                  class="pw-einreicher-person"
                >{{ p.name }}<span class="pw-einreicher-rolle"> ({{ p.rolle }})</span><span v-if="i < geschaeft.einreicher.length - 1">, </span></span>
              </td>
            </tr>
            <tr><th>Letzte externe Änderung</th><td>{{ formatiereZeitpunkt(geschaeft.letzteExterneAenderungAm) }}</td></tr>
            <tr><th>Letzte Fraktionsentscheidung</th><td>{{ formatiereZeitpunkt(geschaeft.letzteFraktionsentscheidungAm) }}</td></tr>
            <tr v-if="geschaeft.url">
              <th>Link</th>
              <td><a :href="geschaeft.url" target="_blank">Auf Parlamentswebseite öffnen ↗</a></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="pw-detail-abschnitt pw-fraktion">
        <h4>Fraktionsinterne Bearbeitung</h4>

        <div class="pw-form-zeile">
          <label>Priorität</label>
          <PwPrioritaetSelect
            :model-value="geschaeft.prioritaet"
            @update:model-value="prioritaetGewaehlt"
          />
        </div>

        <div class="pw-form-zeile">
          <label>Zuständigkeit</label>
          <PwMultiSelect
            class="pw-zustaendigkeit-select"
            :model-value="zustaendigOptionenAusgewaehlt"
            :options="zustaendigOptionen"
            :clearable="true"
            placeholder="—"
            label="label"
            @update:model-value="aenderungZustaendig($event || [])"
          />
          <small class="pw-hinweis">
            Falls mehrere Personen ausgewählt sind, wird die erste Auswahl intern als Hauptzuständigkeit geführt.
          </small>
        </div>

        <!-- Das Verknüpfen schliesst das eigene Geschäft ab. Der Server
             übernimmt Angaben nach seinen Regeln für leere Zielfelder. -->
        <div v-if="istEigenes && !istNeu" class="pw-form-zeile">
          <label>Offizielles Geschäft</label>
          <div v-if="geschaeft.verknuepftGeschaeftId && geschaeft.verknuepftGeschaeft" class="pw-hinweis">
            Mit dem offiziellen Geschäft
            <button type="button" class="pw-verweis-knopf" @click="$emit('oeffneGeschaeft', geschaeft.verknuepftGeschaeft.id)"><strong>{{ geschaeft.verknuepftGeschaeft.nummer || '—' }}</strong> «{{ geschaeft.verknuepftGeschaeft.titel }}»</button>
            verknüpft und abgeschlossen.
          </div>
          <div v-else-if="geschaeft.verknuepftGeschaeftId" class="pw-hinweis">Mit einem offiziellen Geschäft verknüpft und abgeschlossen.</div>
          <NcButton v-else type="secondary" @click="verknuepfenOeffnen">Mit offiziellem Geschäft verknüpfen</NcButton>
        </div>

        <!-- Beschluss, Votum, Notizen, Dokumente und Verlauf hängen an einer
             bestehenden ID und erscheinen deshalb erst nach dem Speichern. -->
        <template v-if="!istNeu">
        <div class="pw-form-zeile">
          <label>Beschluss erfassen</label>
          <BeschlussWidget
            :model-value="beschlussWert"
            :options="beschlussOptionen"
            :disabled="!geschaeft.fraktionssitzung?.beschlussSchreibbar"
            @update:model-value="beschlussNachWahl"
            @blur="beschlussSessionBeenden"
          />
          <small v-if="!geschaeft.fraktionssitzung?.beschlussSchreibbar" class="pw-hinweis">
            Im Fraktionssitzungsmodus darf nur der Protokollführer Beschlüsse erfassen.
          </small>
        </div>

        <!-- Votum im Rat: die zuständige Person erfasst den Wortlaut; das PDF
             steht bereit, sobald etwas erfasst ist. Für Nicht-Zuständige ist das
             Feld nur sichtbar, wenn ein Votum vorliegt (kein leerer Kasten). -->
        <div v-if="votumSchreibbar || votumHatInhalt" class="pw-form-zeile pw-votum">
          <label>Votum im Rat</label>
          <PwWysiwyg
            :model-value="votumHtml"
            :editable="votumSchreibbar"
            aria-label="Votum im Rat"
            placeholder="Wortlaut des Votums"
            :status="votumStatus"
            :pdf-href="votumPdfUrl"
            pdf-title="Votum als PDF drucken"
            @update:model-value="votumGeaendert"
            @blur="votumSofortSpeichern"
          />
          <small v-if="!votumSchreibbar" class="pw-hinweis">
            Das Votum erfasst die für dieses Geschäft zuständige Person.
          </small>
          <NcButton
            v-if="votumSchreibbar && votumHatInhalt"
            type="secondary"
            class="pw-votum-archivieren"
            @click="votumArchivieren"
          >
            Votum archivieren
          </NcButton>
        </div>

        <div class="pw-form-zeile">
          <label>Notizen</label>
          <NotizenListe
            ref="notizenListe"
            :basis-url="'geschaefte/' + geschaeftId"
            :notizen="notizAktionen"
            :aktuelle-uid="aktuelleUid"
            @geaendert="onNotizenGeaendert"
          />
          <!-- Sitzungsnotizen: in Sitzungen erfasste, am Geschäft haftende Notizen.
               Separat und ausklappbar, standardmässig eingeklappt. -->
          <details class="pw-sitzungsnotizen-details">
            <summary>Sitzungsnotizen<span v-if="sitzungsnotizAktive.length" class="pw-sitzungsnotizen-zahl">{{ sitzungsnotizAktive.length }}</span></summary>
            <NotizenListe
              ref="sitzungsnotizenListe"
              :basis-url="'geschaefte/' + geschaeftId"
              :notizen="sitzungsnotizAktionen"
              :aktuelle-uid="aktuelleUid"
              kategorie="sitzungsnotiz"
              @geaendert="onSitzungsnotizenGeaendert"
            />
          </details>
        </div>

        <div v-if="(geschaeft.amtlicheDokumente || []).length" class="pw-form-zeile">
          <label>Amtliche Dokumente</label>
          <!-- F121, F149: Dokumenttitel öffnen bei Bedarf das Original-PDF. -->
          <PwAmtlicheDokumente
            :geschaeft-id="geschaeftId"
            :dokumente="geschaeft.amtlicheDokumente"
          />
        </div>

        <div class="pw-form-zeile">
          <label>Dokumente zum Geschäft</label>
          <GeschaeftDokumente
            :geschaeft-id="geschaeftId"
            :geschaeft-nummer="geschaeft.nummer || ''"
            :titel="geschaeft.titel || ''"
            objekt-typ="geschaeft"
            :objekt-id="geschaeftId"
            :start-pfad="'Fraktion/20_Geschäfte/' + ((geschaeft.datum || '').slice(0, 4) || '')"
          />
        </div>
        </template>
        <small v-else class="pw-hinweis">
          Beschluss, Votum, Notizen, Dokumente und der Verlauf stehen bereit, sobald das Geschäft gespeichert ist.
        </small>
      </div>

      <div v-if="istNeu" class="pw-modal-footer">
        <NcButton type="primary" :disabled="!(geschaeft.titel || '').trim() || speichernLaeuft" @click="neuesGeschaeftSpeichern">Speichern</NcButton>
        <NcButton @click="$emit('abbrechen')">Abbrechen</NcButton>
      </div>

      <Aktionszeitleiste
        v-if="!istNeu"
        :aktionen="geschaeft.aktionen || []"
        :traktandum-kontext="traktandumKontext"
        :basis-url="'geschaefte/' + geschaeftId"
        :aktuelle-uid="aktuelleUid"
        @oeffne-traktandum="id => $emit('oeffneTraktandum', id)"
        @notiz-wiederhergestellt="onNotizWiederhergestellt"
      />

      <GeschaeftVerknuepfenDialog
        v-if="verknuepfenDialog"
        :titel="geschaeft.titel || ''"
        :ausschluss-id="geschaeftId"
        :nur-offizielle="true"
        :inklusive-erledigt="true"
        kopf="Mit offiziellem Geschäft verknüpfen"
        @verknuepfen="verknuepfen"
        @schliessen="verknuepfenDialog = false"
      />

      <div v-if="verknuepfteVorstoesse.length" class="pw-detail-abschnitt">
        <h4>Verknüpfte Vorstösse</h4>
        <div v-for="v in verknuepfteVorstoesse" :key="v.id" class="pw-verknuepfter-eintrag">
          <h5>{{ v.titel }}<span v-if="v.art"> · {{ v.art }}</span></h5>
          <div class="pw-data-card-grid">
            <div v-if="v.beschluss" class="pw-data-pair"><span>Haltung</span><strong>{{ v.beschluss }}</strong></div>
            <div v-if="vorstossZustaendigkeit(v)" class="pw-data-pair"><span>Zuständigkeit</span><strong>{{ vorstossZustaendigkeit(v) }}</strong></div>
          </div>
          <div v-for="n in vorstossNotizen(v)" :key="n.id" class="pw-notiz-eintrag">
            <div class="pw-notiz-kopf"><span class="pw-notiz-autor">{{ n.autorName || n.autorUid }}</span></div>
            <div class="pw-notiz-inhalt" v-html="markdownZuHtml(n.text)" />
          </div>
        </div>
      </div>

      <!-- Verknüpfte eigene Geschäfte bleiben über ihren Titel erreichbar. -->
      <div v-if="verknuepfteEigene.length" class="pw-detail-abschnitt">
        <h4>Verknüpfte eigene Geschäfte</h4>
        <div v-for="e in verknuepfteEigene" :key="e.id" class="pw-verknuepfter-eintrag">
          <h5><button type="button" class="pw-verweis-knopf" @click="$emit('oeffneGeschaeft', e.id)">{{ e.titel }}</button></h5>
          <div class="pw-data-card-grid">
            <div v-if="prioritaetLabel(e.prioritaet)" class="pw-data-pair"><span>Priorität</span><strong>{{ prioritaetLabel(e.prioritaet) }}</strong></div>
          </div>
        </div>
      </div>

    </template>
  </div>
</template>

<script>
import { generateUrl } from '@nextcloud/router'
import { getCurrentUser } from '@nextcloud/auth'
import { showSuccess, showError } from '@nextcloud/dialogs'
import { vollerName, personKey, markdownZuHtml, kuerze, prioritaetLabel, formatiereDatum, formatiereZeitpunkt } from '../utils'
import axios from '@nextcloud/axios'
import NcButton from '@nextcloud/vue/components/NcButton'
import PwPrioritaetSelect from './PwPrioritaetSelect.vue'
import PwKommissionSelect from './PwKommissionSelect.vue'
import PwTypSelect from './PwTypSelect.vue'
import PwDatumInput from './PwDatumInput.vue'
import PwWysiwyg from './PwWysiwyg.vue'
import PwMultiSelect from './PwMultiSelect.vue'
import GeschaeftDokumente from './GeschaeftDokumente.vue'
import PwAmtlicheDokumente from './PwAmtlicheDokumente.vue'
import BeschlussWidget from './BeschlussWidget.vue'
import NotizenListe from './NotizenListe.vue'
import Aktionszeitleiste from './Aktionszeitleiste.vue'
import GeschaeftVerknuepfenDialog from './GeschaeftVerknuepfenDialog.vue'
import { subscribeRealtime } from '../realtime'
import { ABGLEICH_ENDE, BESTAND_SCHLUESSEL } from '../geschaefte-bestand.js'

/** Der Schlüssel, unter dem GeschaeftMaske ihre Meldestelle bereitstellt. */
export const MASKE_SCHLUESSEL = 'parlwinGeschaeftMaske'

export default {
  name: 'GeschaeftDetail',
  components: { NcButton, PwWysiwyg, PwMultiSelect, PwPrioritaetSelect, PwKommissionSelect, PwTypSelect, PwDatumInput, GeschaeftDokumente, PwAmtlicheDokumente, BeschlussWidget, NotizenListe, Aktionszeitleiste, GeschaeftVerknuepfenDialog },
  inject: {
    geteilterBestand: { from: BESTAND_SCHLUESSEL, default: null },
    maske: { from: MASKE_SCHLUESSEL, default: null },
  },
  props: {
    geschaeftId: { type: Number, required: true },
    mitglieder: { type: Array, default: () => [] },
    traktandumKontext: { type: Object, default: null },
    // F141: Wird die Maske von einer Kommission aus geöffnet, steht deren Name
    // schon im Feld «Kommission». Beim Bearbeiten eines bestehenden Geschäfts
    // gilt dessen eigene Kommission, nicht diese Vorauswahl.
    vorauswahlKommission: { type: String, default: '' },
  },
  emits: ['gespeichert', 'sitzungsnotizenGeaendert', 'oeffneTraktandum', 'erstellt', 'abbrechen', 'oeffneGeschaeft'],
  data() {
    return {
      laden: false,
      geschaeft: null,
      detailKontextNummer: 0,
      detailAnfrageNummer: 0,
      detailLadeNummer: 0,
      aktionenStand: 0,
      zustaendigkeitenStand: 0,
      vorstoesseLadeNummer: 0,
      eigeneLadeNummer: 0,
      beschlussWert: null,
      beschlussAktionId: null,
      beschlussSchreibNummer: 0,
      // Läuft, während ein neu erfasstes Geschäft angelegt wird.
      speichernLaeuft: false,
      // Dialog «Mit offiziellem Geschäft verknüpfen» (nur eigene Geschäfte).
      verknuepfenDialog: false,
      beschlussZuletztGespeichert: null,
      votumHtml: '',
      votumAktionId: null,
      votumSpeicherTimer: null,
      votumStatus: '',
      votumDirty: false,
      votumSchreibNummer: 0,
      ausgewaehltePersonKeys: [],
      hauptPersonKey: '',
      unsubRealtime: null,
      verknuepfteVorstoesse: [],
      verknuepfteEigene: [],
      // Auswahlwerte der Stammdaten: Typen pflegt der Administrator, die
      // Status-Werte stammen aus den vorhandenen Geschäften, die Kommissionen
      // aus der Synchronisation.
      typOptionen: [],
      statusOptionen: [],
      kommissionen: [],
    }
  },
  created() {
    this.unsubRealtime = subscribeRealtime(this.handleRealtimeEvent)
    this.ladeAuswahllisten()
  },
  beforeUnmount() {
    this.detailKontextNummer++
    if (this.unsubRealtime) {
      this.unsubRealtime()
      this.unsubRealtime = null
    }
    if (this.votumSpeicherTimer) {
      clearTimeout(this.votumSpeicherTimer)
      this.votumSpeicherTimer = null
      // Letzten Stand sofort sichern.
      this.votumSpeichernJetzt(this._votumAuftrag)
    }
  },
  computed: {
    // Neu-Modus: dieselbe Maske, aber es existiert noch kein Geschäft.
    istNeu() {
      return !this.geschaeftId
    },
    // Selbst angelegte Geschäfte tragen die externe ID «eigen:…». Sie stammen
    // nicht von der Parlamentswebseite, werden vom Abgleich nicht überschrieben
    // und sind deshalb in allen Stammdaten bearbeitbar.
    istEigenes() {
      return String(this.geschaeft?.externId || '').startsWith('eigen:')
    },
    // Die Auswahl schliesst ausdrücklich als inaktiv gekennzeichnete Kommissionen aus.
    kommissionsOptionen() {
      return (this.kommissionen || []).filter(k => k.aktiv !== false).map(k => k.name)
    },
    // Das Beschluss-Widget erwartet Paare aus Beschriftung und Wert.
    statusWidgetOptionen() {
      return (this.statusOptionen || []).map(s => ({ label: s, value: s }))
    },
    aktiveMitglieder() {
      // Nur Fraktionsmitglieder, die auch als Nextcloud-Benutzer registriert sind,
      // können als zuständig gewählt werden.
      return this.mitglieder
        .filter((mitglied) => mitglied.aktiv !== false)
        .filter((mitglied) => !!(mitglied.nextcloudUid || mitglied.nextcloud_uid))
        .sort((a, b) => this.vollerName(a).localeCompare(this.vollerName(b)))
    },
    inaktiveMitglieder() {
      // Auch inaktive werden nur dann angeboten, wenn sie einen Nextcloud-Benutzer
      // haben (z.B. ehemalige Mitglieder, die noch zuständig sein können).
      return this.mitglieder
        .filter((mitglied) => mitglied.aktiv === false)
        .filter((mitglied) => !!(mitglied.nextcloudUid || mitglied.nextcloud_uid))
        .sort((a, b) => this.vollerName(a).localeCompare(this.vollerName(b)))
    },
    zustaendigOptionen() {
      const mk = (m, aktiv) => ({
        key: this.personKey(m),
        label: aktiv ? this.vollerName(m) : `${this.vollerName(m)} (inaktiv)`,
      })
      return [
        ...this.aktiveMitglieder.map((m) => mk(m, true)),
        ...this.inaktiveMitglieder.map((m) => mk(m, false)),
      ]
    },
    zustaendigOptionenAusgewaehlt() {
      return this.ausgewaehltePersonKeys
        .map((key) => this.zustaendigOptionen.find((o) => o.key === key))
        .filter(Boolean)
    },
    beschlussOptionen() {
      const erlaubt = Array.isArray(this.geschaeft?.erlaubteBeschluesse) ? this.geschaeft.erlaubteBeschluesse : []
      return erlaubt.map((b) => ({ label: b.label || b.code, value: b.code }))
    },
    /** UID des angemeldeten Benutzers für den Autorenvergleich der Notizkomponente. */
    aktuelleUid() {
      return getCurrentUser()?.uid || ''
    },
    /** Reguläre Notizaktionen einschliesslich der als gelöscht gekennzeichneten. */
    notizAktionen() {
      const alle = this.geschaeft?.aktionen || []
      return alle.filter(a => a.aktionTyp === 'notiz')
    },
    /** Am Geschäft gespeicherte Sitzungsnotizen einschliesslich gelöschter Einträge. */
    sitzungsnotizAktionen() {
      const alle = this.geschaeft?.aktionen || []
      return alle.filter(a => a.aktionTyp === 'sitzungsnotiz')
    },
    /** Nicht gelöschte Sitzungsnotizen für die Zahl im aufklappbaren Titel. */
    sitzungsnotizAktive() {
      return this.sitzungsnotizAktionen.filter(a => !a.geloescht)
    },
    // Die Oberfläche erlaubt eingetragenen Zuständigen das Bearbeiten des aktiven Votums.
    // Andere Benutzer sehen ein vorhandenes Votum schreibgeschützt.
    votumSchreibbar() {
      const key = this.eigenerPersonKey
      return !!key && this.ausgewaehltePersonKeys.includes(key)
    },
    // Der personKey des angemeldeten Mitglieds bestimmt die vorausgewählte
    // Zuständigkeit und die Bearbeitbarkeit des Votums in der Oberfläche.
    eigenerPersonKey() {
      const uid = (getCurrentUser()?.uid || '').toLowerCase()
      if (!uid) return ''
      const ich = this.mitglieder.find(
        (m) => ((m.nextcloudUid || m.nextcloud_uid || '').toLowerCase()) === uid,
      )
      return ich ? personKey(ich) : ''
    },
    votumHatInhalt() {
      const t = (this.votumHtml || '').replace(/<[^>]*>/g, '').trim()
      return t.length > 0 || !!this.votumAktionId
    },
    votumPdfUrl() {
      if (!this.geschaeftId) return ''
      if (!this.votumHatInhalt) return ''
      return generateUrl(`/apps/parlwin/geschaefte/${this.geschaeftId}/votum/pdf`)
    },
  },
  watch: {
    geschaeftId: {
      immediate: true,
      handler() {
        if (this._votumAuftrag && !this._votumAuftrag.begonnen) this.votumSpeichernJetzt(this._votumAuftrag)
        this.detailKontextNummer++
        this.speichernLaeuft = false
        this.votumStatus = ''
        this.ladeDetail()
      },
    },
    ausgewaehltePersonKeys() {
      this.synchronisiereHauptPersonKey()
    },
  },
  methods: {
    schreibKontext() {
      return { id: this.geschaeftId, generation: this.detailKontextNummer }
    },
    istSchreibKontextAktuell(kontext) {
      return this.geschaeftId === kontext.id && this.detailKontextNummer === kontext.generation
    },
    markdownZuHtml,
    vollerName,
    personKey,
    kuerze,
    personLabelByKey(key) {
      const member = this.mitglieder.find(m => this.personKey(m) === key)
      return member ? this.vollerName(member) : key
    },
    /** Aktuelles UTC-Datum als JJJJ-MM-TT für ein neues Geschäft. */
    heute() {
      return new Date().toISOString().slice(0, 10)
    },
    // Die Auswahlwerte der Stammdaten. Der Typ kommt aus der Administration,
    // der Status aus den tatsächlich vorkommenden Werten (bleibt frei
    // überschreibbar), die Kommissionen aus der Synchronisation.
    async ladeAuswahllisten() {
      const [typen, status, kommissionen] = await Promise.all([
        axios.get(generateUrl('/apps/parlwin/settings/eigene-typen')).catch(() => ({ data: [] })),
        axios.get(generateUrl('/apps/parlwin/geschaefte/statuswerte')).catch(() => ({ data: [] })),
        axios.get(generateUrl('/apps/parlwin/kommissionen')).catch(() => ({ data: [] })),
      ])
      this.typOptionen = Array.isArray(typen.data) ? typen.data : []
      this.statusOptionen = Array.isArray(status.data) ? status.data : []
      this.kommissionen = Array.isArray(kommissionen.data) ? kommissionen.data : []
    },
    // Eine Kommission je Geschäft; keine zu wählen ist zulässig.
    kommissionGewaehlt(wahl) {
      if (!this.geschaeft) return
      this.geschaeft.kommission = wahl || ''
      this.stammdatenSpeichern()
    },
    datumGeaendert(wert) {
      if (!this.geschaeft) return
      this.geschaeft.datum = wert || ''
      this.stammdatenSpeichern()
    },
    verknuepfenOeffnen() {
      this.verknuepfenDialog = true
    },
    // Verknüpft das eigene Geschäft mit einem offiziellen und schliesst die Quelle ab.
    async verknuepfen(ziel) {
      if (!this.geschaeftId || !ziel?.id) return
      const kontext = this.schreibKontext()
      try {
        const { data } = await axios.post(
          generateUrl(`/apps/parlwin/geschaefte/${kontext.id}/verknuepfen`),
          { zielGeschaeftId: ziel.id }
        )
        if (this.istSchreibKontextAktuell(kontext) && this.geschaeft) {
          this.geschaeft.verknuepftGeschaeftId = data.verknuepftGeschaeftId || ziel.id
          this.geschaeft.verknuepftGeschaeft = { id: ziel.id, nummer: ziel.nummer || '', titel: ziel.titel || '' }
          this.geschaeft.status = data.status || 'erledigt'
        }
        if (this.istSchreibKontextAktuell(kontext)) this.verknuepfenDialog = false
        showSuccess('Mit dem offiziellen Geschäft verknüpft')
        // Das offizielle Geschäft trägt jetzt die übernommenen Angaben; das eigene
        // Ereignis lädt es nicht nach, und die Ansicht lädt nur dieses Geschäft (F150).
        if (this.geteilterBestand) { await this.geteilterBestand.nachladen([ziel.id]) }
        this.melden('gespeichert', kontext.id)
      } catch (e) {
        showError('Das Geschäft konnte nicht verknüpft werden: ' + (e?.response?.data?.fehler || e?.message || ''))
      }
    },
    statusGeaendert(wert) {
      if (!this.geschaeft) return
      this.geschaeft.status = wert || ''
      this.stammdatenSpeichern()
    },
    // Der Beschreibungstext speichert wie jede Eingabe beim Verlassen; während
    // des Tippens wird nur der Stand gehalten.
    inhaltGeaendert(html) {
      if (!this.geschaeft) return
      this.geschaeft.inhalt = html || ''
    },
    typGewaehlt(wahl) {
      if (!this.geschaeft) return
      this.geschaeft.typ = wahl || ''
      this.stammdatenSpeichern()
    },
    // Legt das in der Maske erfasste eigene Geschäft an. Danach übernimmt die
    // Liste die neue Nummer und öffnet dieselbe Maske als Bearbeitung, sodass
    // sich Dokumente und Notizen direkt anschliessen lassen.
    async neuesGeschaeftSpeichern() {
      const titel = (this.geschaeft?.titel || '').trim()
      if (!titel || this.speichernLaeuft) return
      const kontext = this.schreibKontext()
      const zustaendigkeiten = this._zustaendigkeitenBody()
      this.speichernLaeuft = true
      try {
        const { data } = await axios.post(generateUrl('/apps/parlwin/geschaefte'), {
          titel,
          typ: this.geschaeft.typ || 'Eigenes Geschäft',
          status: this.geschaeft.status || 'Pendent',
          inhalt: this.geschaeft.inhalt || '',
          kommission: this.geschaeft.kommission || '',
          datum: this.geschaeft.datum || '',
        })
        const neueId = data?.id || 0
        // Die vorausgewählte Zuständigkeit (standardmässig der Erzeuger) am neu
        // angelegten Geschäft mit derselben Datenbildung wie bei Änderungen speichern.
        if (neueId && zustaendigkeiten.zustaendigkeiten.length) {
          try {
            await axios.put(generateUrl(`/apps/parlwin/geschaefte/${neueId}`), zustaendigkeiten)
          } catch (e) { /* Ein Fehler der zusätzlichen Zuständigkeit verwirft das angelegte Geschäft nicht. */ }
        }
        showSuccess('Gespeichert')
        if (this.istSchreibKontextAktuell(kontext)) this.$emit('erstellt', neueId)
        else this.melden('gespeichert', neueId)
      } catch (e) {
        showError('Das Geschäft konnte nicht erstellt werden: ' + (e?.response?.data?.fehler || e?.message || ''))
      } finally {
        if (this.istSchreibKontextAktuell(kontext)) this.speichernLaeuft = false
      }
    },
    // Speichert abgeschlossene Stammdatenänderungen eines bestehenden eigenen Geschäfts.
    async stammdatenSpeichern() {
      if (!this.istEigenes || !this.geschaeft?.id) return
      const id = this.geschaeft.id
      try {
        await axios.put(generateUrl(`/apps/parlwin/geschaefte/${id}/stammdaten`), {
          titel: this.geschaeft.titel || '',
          typ: this.geschaeft.typ || '',
          status: this.geschaeft.status || '',
          datum: this.geschaeft.datum || '',
          inhalt: this.geschaeft.inhalt || '',
          kommission: this.geschaeft.kommission || '',
        })
        showSuccess('Gespeichert')
        this.melden('gespeichert', id)
      } catch (e) {
        showError('Das Geschäft konnte nicht gespeichert werden: ' + (e?.response?.data?.fehler || e?.message || ''))
      }
    },
    aenderungZustaendig(options) {
      const keys = (Array.isArray(options) ? options : [])
        .map((o) => (o && typeof o === 'object' ? o.key : ''))
        .filter(Boolean)
      // Wenn unverändert: nicht speichern (verhindert Loop nach ladeDetail).
      const gleich = keys.length === this.ausgewaehltePersonKeys.length
        && keys.every((k, i) => k === this.ausgewaehltePersonKeys[i])
      if (gleich) return
      this.ausgewaehltePersonKeys = keys
      this.synchronisiereHauptPersonKey()
      this.speichereZustaendigkeiten()
    },
    async ladeDetail() {
      const id = this.geschaeftId
      const kontext = this.detailKontextNummer
      const ladung = ++this.detailLadeNummer
      const nummer = ++this.detailAnfrageNummer
      const votumNummer = this.votumSchreibNummer
      const votumOffen = this._votumAuftrag && this.istSchreibKontextAktuell(this._votumAuftrag) && !this._votumAuftrag.abgeschlossen
      const beschlussNummer = this.beschlussSchreibNummer
      const beschlussOffen = this._beschlussAuftrag && this.istSchreibKontextAktuell(this._beschlussAuftrag) && this._beschlussAuftrag.offen > 0
      const aktuell = () => this.detailKontextNummer === kontext && this.geschaeftId === id && this.detailLadeNummer === ladung
      // Neu-Modus: es gibt noch nichts zu laden. Dieselbe Maske sammelt die
      // Eingaben, angelegt wird erst beim Speichern.
      if (!this.geschaeftId) {
        this.geschaeft = {
          id: 0,
          externId: 'eigen:neu',
          titel: '',
          nummer: '',
          typ: 'Eigenes Geschäft',
          status: 'Pendent',
          // Änderbare Vorbelegung mit dem aktuellen UTC-Datum.
          datum: this.heute(),
          inhalt: '',
          kommission: this.vorauswahlKommission || '',
          aktionen: [],
          zustaendigkeiten: [],
        }
        // Der Erzeuger ist standardmässig zuständig: als Vorauswahl sichtbar und
        // beim Speichern übernommen; vor dem Speichern noch änderbar.
        const eigen = this.eigenerPersonKey
        this.ausgewaehltePersonKeys = eigen ? [eigen] : []
        this.hauptPersonKey = eigen || ''
        this.laden = false
        return
      }
      this.laden = true
      try {
        const { data } = await axios.get(generateUrl(`/apps/parlwin/geschaefte/${id}`))
        if (!aktuell()) return
        const vorher = this.geschaeft?.id === id ? this.geschaeft : null
        const wert = this.beschlussWert
        const beschlussSchluessel = wert ? (wert.freitext ? '' : (wert.value || '')) + '\n' + (wert.freitext ? (wert.label || '') : '') : null
        const beschlussEntwurf = vorher && (beschlussSchluessel !== this.beschlussZuletztGespeichert
          || this.beschlussSchreibNummer > beschlussNummer || beschlussOffen
          || (this._beschlussAuftrag && this.istSchreibKontextAktuell(this._beschlussAuftrag) && this._beschlussAuftrag.offen > 0))
        const votumEntwurf = vorher && (this.votumDirty || this.votumSchreibNummer > votumNummer || votumOffen || (this._votumAuftrag
          && this.istSchreibKontextAktuell(this._votumAuftrag) && !this._votumAuftrag.abgeschlossen))
        const prioritaetEntwurf = vorher && this._prioritaetAuftrag && this.istSchreibKontextAktuell(this._prioritaetAuftrag)
          && (this._prioritaetAuftrag.offen || this._prioritaetAuftrag.nummer > nummer)
        this.geschaeft = {
          ...data,
          ...(vorher ? { aktionen: vorher.aktionen, zustaendigkeiten: vorher.zustaendigkeiten } : {}),
          ...(prioritaetEntwurf ? { prioritaet: vorher.prioritaet } : {}),
          ...(beschlussEntwurf ? {
            letzterBeschluss: vorher.letzterBeschluss, fraktionsstatus: vorher.fraktionsstatus,
            letzteFraktionsentscheidungAm: vorher.letzteFraktionsentscheidungAm,
          } : {}),
        }
        this.uebernehmeNachladeFelder(data, nummer, true)
        this.ladeVerknuepfteVorstoesse()
        this.ladeVerknuepfteEigene()

        this.synchronisiereHauptPersonKey()
        const lb = data.letzterBeschluss || null
        if (!beschlussEntwurf) {
          this.beschlussAktionId = null
          if (!lb) {
            this.beschlussWert = null
            this.beschlussZuletztGespeichert = null
          } else if (lb.aktionCode) {
            this.beschlussWert = { label: lb.titel || lb.aktionCode, value: lb.aktionCode }
            this.beschlussZuletztGespeichert = lb.aktionCode + '\n'
          } else {
            this.beschlussWert = { label: lb.text || '', value: '', freitext: true }
            this.beschlussZuletztGespeichert = '\n' + (lb.text || '')
          }
        }
        const av = data.aktuellesVotum || null
        if (!votumEntwurf) {
          this.votumHtml = av?.text || ''
          this.votumAktionId = av?.id || null
          this.votumDirty = false
        }
      } catch (e) {
        if (!aktuell()) return
        this.geschaeft = null
        console.error(e)
      } finally {
        if (aktuell()) this.laden = false
      }
    },
    async ladeVerknuepfteVorstoesse() {
      const id = this.geschaeftId
      const kontext = this.detailKontextNummer
      const nummer = ++this.vorstoesseLadeNummer
      const aktuell = () => this.geschaeftId === id && this.detailKontextNummer === kontext && this.vorstoesseLadeNummer === nummer
      try {
        const { data } = await axios.get(generateUrl(`/apps/parlwin/vorstoesse/geschaeft/${id}`))
        if (!aktuell()) return
        this.verknuepfteVorstoesse = Array.isArray(data) ? data : []
      } catch (e) {
        if (!aktuell()) return
        this.verknuepfteVorstoesse = []
      }
    },
    async ladeVerknuepfteEigene() {
      const id = this.geschaeftId
      const kontext = this.detailKontextNummer
      const nummer = ++this.eigeneLadeNummer
      const aktuell = () => this.geschaeftId === id && this.detailKontextNummer === kontext && this.eigeneLadeNummer === nummer
      try {
        const { data } = await axios.get(generateUrl(`/apps/parlwin/geschaefte/${id}/verknuepfte-eigene`))
        if (!aktuell()) return
        this.verknuepfteEigene = Array.isArray(data) ? data : []
      } catch (e) {
        if (!aktuell()) return
        this.verknuepfteEigene = []
      }
    },
    prioritaetLabel,
    vorstossZustaendigkeit(vorstoss) {
      const liste = Array.isArray(vorstoss.zustaendigkeit) ? vorstoss.zustaendigkeit : []
      return liste.map(z => z.name).filter(Boolean).join(', ')
    },
    /** Aktive (nicht gelöschte) Notizen eines verknüpften Vorstosses (geteilter Notiz-Speicher: aktionen). */
    vorstossNotizen(vorstoss) {
      const liste = Array.isArray(vorstoss.aktionen) ? vorstoss.aktionen : []
      return liste.filter(n => n.aktionTyp === 'notiz' && !n.geloescht)
    },
    handleRealtimeEvent(event) {
      const type = event?.type || ''
      const changedId = Number(event?.payload?.id || 0)
      if (type === 'fraktionssitzung.updated' || type === 'fraktion.roles.updated') {
        // Änderungen an Sitzungsmodus oder Rollen erfordern den vollständigen Detailstand.
        this.ladeDetail()
        return
      }
      if (ABGLEICH_ENDE.includes(type)) {
        // Sync: nur Aktionen und öffentliche Felder aktualisieren
        this._ladeAktionenNur()
        return
      }
      if (type === 'geschaefte.action' && (changedId === 0 || changedId === this.geschaeftId)) {
        // Notiz/Beschluss/Votum: nur Aktionen-Liste aktualisieren
        this._ladeAktionenNur()
        return
      }
      if (type === 'geschaefte.updated' && (changedId === 0 || changedId === this.geschaeftId)) {
        // Zuständigkeiten, Status: Aktionen + Zuständigkeiten aktualisieren
        this._ladeZustaendigkeitenUndAktionen()
        return
      }
    },
    // Übernimmt die neu geladenen Aktionen, ohne den Beschlussentwurf zu ersetzen.
    async _ladeAktionenNur() {
      const id = this.geschaeftId
      const kontext = this.detailKontextNummer
      const nummer = ++this.detailAnfrageNummer
      const aktuell = () => this.geschaeftId === id && this.detailKontextNummer === kontext
      try {
        const { data } = await axios.get(generateUrl(`/apps/parlwin/geschaefte/${id}`))
        if (!aktuell() || this.geschaeft?.id !== id) return
        this.uebernehmeNachladeFelder(data, nummer, false)
      } catch (e) {
        if (!aktuell() || nummer < this.aktionenStand) return
        console.error('Die Aktionen konnten nicht nachgeladen werden:', e)
      }
    },
    // Übernimmt Aktionen und Zuständigkeiten, ohne den Beschlussentwurf zu ersetzen.
    async _ladeZustaendigkeitenUndAktionen() {
      const id = this.geschaeftId
      const kontext = this.detailKontextNummer
      const nummer = ++this.detailAnfrageNummer
      const aktuell = () => this.geschaeftId === id && this.detailKontextNummer === kontext
      try {
        const { data } = await axios.get(generateUrl(`/apps/parlwin/geschaefte/${id}`))
        if (!aktuell() || this.geschaeft?.id !== id) return
        this.uebernehmeNachladeFelder(data, nummer, true)
      } catch (e) {
        if (!aktuell() || nummer < Math.max(this.aktionenStand, this.zustaendigkeitenStand)) return
        console.error('Die Geschäftsdaten konnten nicht nachgeladen werden:', e)
      }
    },
    uebernehmeNachladeFelder(data, nummer, mitZustaendigkeiten) {
      if (Array.isArray(data?.aktionen) && nummer >= this.aktionenStand) {
        this.geschaeft.aktionen = data.aktionen
        this.aktionenStand = nummer
      }
      const zustaendigkeitOffen = this._zustaendigkeitenAuftrag && this.istSchreibKontextAktuell(this._zustaendigkeitenAuftrag) && this._zustaendigkeitenAuftrag.offen
      if (mitZustaendigkeiten && !zustaendigkeitOffen && Array.isArray(data?.zustaendigkeiten) && nummer >= this.zustaendigkeitenStand) {
        this.geschaeft.zustaendigkeiten = data.zustaendigkeiten
        this.ausgewaehltePersonKeys = data.zustaendigkeiten.map(z => z.personKey)
        const haupt = data.zustaendigkeiten.find(z => z.istHaupt)
        this.hauptPersonKey = haupt?.personKey || ''
        this.zustaendigkeitenStand = nummer
      }
    },
    // Fügt eine Aktion zur lokalen Liste hinzu
    _aktionHinzufuegen(aktion) {
      if (!this.geschaeft || !aktion) return
      if (!Array.isArray(this.geschaeft.aktionen)) this.geschaeft.aktionen = []
      this.geschaeft.aktionen.push(aktion)
      this.aktionenStand = ++this.detailAnfrageNummer
    },
    // Aktualisiert eine bestehende Aktion in der lokalen Liste (in-place)
    _aktionAktualisieren(aktion) {
      if (!this.geschaeft || !aktion?.id) return
      const aktionen = this.geschaeft.aktionen || []
      const idx = aktionen.findIndex(a => a.id === aktion.id)
      if (idx >= 0) {
        aktionen[idx] = aktion
        this.aktionenStand = ++this.detailAnfrageNummer
      }
    },
    // Entfernt eine Aktion aus der lokalen Liste (in-place)
    _aktionEntfernen(aktionId) {
      if (!this.geschaeft) return
      const aktionen = this.geschaeft.aktionen || []
      const idx = aktionen.findIndex(a => a.id === aktionId)
      if (idx >= 0) {
        aktionen.splice(idx, 1)
        this.aktionenStand = ++this.detailAnfrageNummer
      }
    },
    // Eine Auswahl speichert die Priorität; ein leerer Wert bedeutet «nicht gesetzt».
    async prioritaetGewaehlt(wert) {
      const prioritaet = wert || ''
      const kontext = this.schreibKontext()
      const auftrag = { ...kontext, nummer: ++this.detailAnfrageNummer, offen: true }
      this._prioritaetAuftrag = auftrag
      try {
        await axios.put(generateUrl(`/apps/parlwin/geschaefte/${kontext.id}/prioritaet`), { prioritaet })
        if (this.istSchreibKontextAktuell(kontext) && this._prioritaetAuftrag === auftrag && this.geschaeft) {
          this.geschaeft.prioritaet = prioritaet
          auftrag.nummer = ++this.detailAnfrageNummer
        }
        showSuccess('Priorität gespeichert')
        this.melden('gespeichert', kontext.id)
      } catch (e) {
        showError('Die Priorität konnte nicht gespeichert werden: ' + (e?.response?.data?.fehler || e?.message || ''))
      } finally {
        auftrag.offen = false
      }
    },
    // Baut den Zuständigkeits-Payload aus der aktuellen Auswahl. Eine Stelle,
    // gemeinsam genutzt von der Sofort-Speicherung und der Neuanlage.
    _zustaendigkeitenBody() {
      this.synchronisiereHauptPersonKey()
      const zustaendigkeiten = this.ausgewaehltePersonKeys.map(key => {
        const member = this.mitglieder.find(m => this.personKey(m) === key)
        return {
          mitgliedExternId: member?.externId || member?.extern_id || '',
          personName: member ? this.vollerName(member) : this.personLabelByKey(key),
        }
      })
      return { zustaendigkeiten, haupt_person_key: this.hauptPersonKey }
    },
    async speichereZustaendigkeiten() {
      const kontext = this.schreibKontext()
      const body = this._zustaendigkeitenBody()
      const auftrag = { ...kontext, nummer: ++this.detailAnfrageNummer, offen: true }
      this._zustaendigkeitenAuftrag = auftrag
      this.zustaendigkeitenStand = auftrag.nummer
      try {
        const { data } = await axios.put(generateUrl(`/apps/parlwin/geschaefte/${kontext.id}`), body)
        if (this.istSchreibKontextAktuell(kontext) && this._zustaendigkeitenAuftrag === auftrag && this.geschaeft && Array.isArray(data?.zustaendigkeiten)) {
          this.geschaeft.zustaendigkeiten = data.zustaendigkeiten
          this.zustaendigkeitenStand = ++this.detailAnfrageNummer
        }
        // Den neuen Verlaufseintrag über die Aktionsliste nachladen.
        if (this.istSchreibKontextAktuell(kontext) && this._zustaendigkeitenAuftrag === auftrag) await this._ladeAktionenNur()
        showSuccess('Zuständigkeiten gespeichert')
        this.melden('gespeichert', kontext.id)
      } catch (e) {
        showError('Die Zuständigkeiten konnten nicht gespeichert werden')
      } finally {
        auftrag.offen = false
      }
    },
    /**
     * Übernimmt die von der geteilten NotizenListe gemeldete, vollständige
     * Notizen-Liste: ersetzt die Notiz-Aktionen in der lokalen Aktionsliste
     * (Nicht-Notiz-Aktionen bleiben), damit Zeitleiste und Realtime konsistent bleiben.
     */
    onNotizenGeaendert(neu) {
      if (!this.geschaeft) return
      const andere = (this.geschaeft.aktionen || []).filter(a => a.aktionTyp !== 'notiz')
      this.geschaeft.aktionen = [...andere, ...(Array.isArray(neu) ? neu : [])]
      this.aktionenStand = ++this.detailAnfrageNummer
    },
    /** Wie onNotizenGeaendert, aber für die Sitzungsnotizen-Kategorie. */
    onSitzungsnotizenGeaendert(neu) {
      if (!this.geschaeft) return
      const liste = Array.isArray(neu) ? neu : []
      const andere = (this.geschaeft.aktionen || []).filter(a => a.aktionTyp !== 'sitzungsnotiz')
      this.geschaeft.aktionen = [...andere, ...liste]
      this.aktionenStand = ++this.detailAnfrageNummer
      // Die Sitzung zeigt dieselben Sitzungsnotizen in der Zeile des Traktandums.
      this.melden('sitzungsnotizenGeaendert', this.geschaeftId, liste)
    },
    /**
     * Meldet, was die Maske gespeichert hat. Ein ✕ kann die Maske schliessen,
     * bevor der Server antwortet; Vue gibt ein Ereignis einer abgehängten
     * Komponente nicht mehr weiter. Darum geht die Meldung an GeschaeftMaske,
     * die eingehängt bleibt, und nur ohne sie als Ereignis.
     */
    melden(ereignis, ...daten) {
      if (this.maske) { this.maske.melden(ereignis, ...daten) } else { this.$emit(ereignis, ...daten) }
    },
    /**
     * Eine in der Aktionszeitleiste wiederhergestellte Notiz zurück in die
     * Aktionsliste übernehmen (geloescht=false). Die Notiz erscheint wieder
     * in ihrer Notizliste.
     */
    onNotizWiederhergestellt(data) {
      if (!this.geschaeft || !data?.id) return
      const idx = (this.geschaeft.aktionen || []).findIndex(a => a.id === data.id)
      if (idx < 0) return
      const kopie = [...this.geschaeft.aktionen]
      kopie[idx] = data
      this.geschaeft.aktionen = kopie
      this.aktionenStand = ++this.detailAnfrageNummer
    },
    /**
     * Ob eine der Notizen-Listen einen offenen Editor mit ungespeicherten
     * Änderungen hat. Die Elternansicht prüft das, bevor sie den Dialog schliesst.
     */
    hatUngespeicherteNotizen() {
      return [this.$refs.notizenListe, this.$refs.sitzungsnotizenListe]
        .filter(Boolean)
        .some(r => typeof r.hatUngespeicherteAenderungen === 'function' && r.hatUngespeicherteAenderungen())
    },
    async beschlussNachWahl(val) {
      const hatteWert = !!this.beschlussWert
      this.beschlussWert = val
      if (!val) {
        if (hatteWert) await this.beschlussZuruecknehmen()
      } else {
        await this.beschlussSpeichern()
      }
    },
    beschlussSpeichern() {
      // Den aktuellen Wert vor dem Einreihen kopieren, damit Nachladen ihn nicht ersetzt.
      const wert = this.beschlussWert ? { ...this.beschlussWert } : null
      const auftrag = this.beschlussAuftrag()
      this.beschlussSchreibNummer++
      auftrag.offen++
      // Nacheinander ausgeführte Aufträge verwenden die zuerst gespeicherte Aktions-ID weiter.
      this._beschlussKette = (this._beschlussKette || Promise.resolve()).then(() => this._beschlussSpeichernIntern(wert, auftrag)).finally(() => { auftrag.offen-- })
      return this._beschlussKette
    },
    beschlussAuftrag() {
      const gleicheErfassung = this._beschlussAuftrag && this.istSchreibKontextAktuell(this._beschlussAuftrag)
      if (!this._beschlussAuftrag || this._beschlussAuftrag.beendet || !this.istSchreibKontextAktuell(this._beschlussAuftrag)) {
        this._beschlussAuftrag = {
          ...this.schreibKontext(), aktionId: gleicheErfassung && this._beschlussAuftrag.beendet ? null : this.beschlussAktionId,
          gespeichert: gleicheErfassung && this._beschlussAuftrag.offen > 0 ? null : this.beschlussZuletztGespeichert, beendet: false, offen: 0,
        }
      }
      return this._beschlussAuftrag
    },
    async _beschlussSpeichernIntern(wert, auftrag = this.beschlussAuftrag()) {
      if (!wert) return
      const code = wert.freitext ? '' : (wert.value || '')
      const text = wert.freitext ? (wert.label || '') : ''
      const schluessel = code + '\n' + text
      if (schluessel === auftrag.gespeichert) return
      try {
        let data
        if (auftrag.aktionId) {
          // Innerhalb derselben Eingabe die bestehende Aktion aktualisieren.
          const antwort = await axios.put(
            generateUrl(`/apps/parlwin/geschaefte/${auftrag.id}/beschluesse/${auftrag.aktionId}`),
            { code, text }
          )
          data = antwort.data
          if (this.istSchreibKontextAktuell(auftrag)) this._aktionAktualisieren(data)
        } else {
          const antwort = await axios.post(
            generateUrl(`/apps/parlwin/geschaefte/${auftrag.id}/beschluesse`),
            { code, text }
          )
          data = antwort.data
          auftrag.aktionId = data?.id || null
          if (this.istSchreibKontextAktuell(auftrag)) this._aktionHinzufuegen(data)
        }
        auftrag.gespeichert = schluessel
        if (this.istSchreibKontextAktuell(auftrag)) {
          this.beschlussAktionId = auftrag.aktionId
          this.beschlussZuletztGespeichert = schluessel
        }
        if (this.istSchreibKontextAktuell(auftrag) && this.geschaeft) {
          this.geschaeft.letzterBeschluss = data
            ? { aktionCode: code, titel: data.titel || wert.label || code, text }
            : null
          this.geschaeft.fraktionsstatus = 'entschieden'
        }
        showSuccess('Beschluss gespeichert')
        this.melden('gespeichert', auftrag.id)
      } catch (e) {
        showError('Der Beschluss konnte nicht gespeichert werden')
      }
    },
    async beschlussSessionBeenden() {
      // Der Fokusverlust beendet die Eingabe nach der laufenden Speicherung.
      // Eine spätere Änderung beginnt eine neue Aktion für den Verlauf.
      const auftrag = this._beschlussAuftrag
      const kontext = auftrag || this.schreibKontext()
      if (auftrag) auftrag.beendet = true
      await this._beschlussKette
      if (this.istSchreibKontextAktuell(kontext) && this._beschlussAuftrag === auftrag) this.beschlussAktionId = null
    },
    async beschlussZuruecknehmen() {
      const kontext = this.schreibKontext()
      const vorher = this._beschlussKette
      const auftrag = this.beschlussAuftrag()
      auftrag.beendet = true
      auftrag.offen++
      const nummer = ++this.beschlussSchreibNummer
      const lauf = async () => {
        try {
          const { data } = await axios.delete(
            generateUrl(`/apps/parlwin/geschaefte/${kontext.id}/beschluesse`)
          )
          if (this.istSchreibKontextAktuell(kontext)) {
            if (this.beschlussSchreibNummer === nummer) this.beschlussWert = null
            this.beschlussAktionId = null
            this.beschlussZuletztGespeichert = null
            if (data) this._aktionHinzufuegen(data)
          }
          if (this.istSchreibKontextAktuell(kontext) && this.geschaeft) {
            this.geschaeft.letzterBeschluss = null
            this.geschaeft.fraktionsstatus = null
          }
          showSuccess('Beschluss zurückgenommen')
          this.melden('gespeichert', kontext.id)
        } catch (e) {
          showError('Der Beschluss konnte nicht zurückgenommen werden')
        }
      }
      this._beschlussKette = (vorher || Promise.resolve()).then(lauf).finally(() => { auftrag.offen-- })
      await this._beschlussKette
    },
    async votumSpeichern() {
      // Bestehender Einstieg in die sofortige Speicherung des Votums.
      await this.votumSofortSpeichern()
    },
    votumGeaendert(neuerHtml) {
      // Übernimmt den Editorwert und plant die automatische Speicherung nach 800ms.
      if (typeof neuerHtml === 'string') {
        this.votumHtml = neuerHtml
      }
      this.votumDirty = true
      this.votumStatus = ''
      if (this.votumSpeicherTimer) clearTimeout(this.votumSpeicherTimer)
      const auftrag = { ...this.schreibKontext(), text: this.votumHtml, nummer: ++this.votumSchreibNummer, begonnen: false }
      this._votumAuftrag = auftrag
      this.votumSpeicherTimer = setTimeout(() => this.votumSpeichernJetzt(auftrag), 800)
    },
    async votumSofortSpeichern() {
      if (!this.votumDirty) {
        if (this._votumAuftrag && this.istSchreibKontextAktuell(this._votumAuftrag)) return this._votumAuftrag.lauf
        return
      }
      if (this.votumSpeicherTimer) {
        clearTimeout(this.votumSpeicherTimer)
        this.votumSpeicherTimer = null
      }
      if (!this._votumAuftrag || !this.istSchreibKontextAktuell(this._votumAuftrag) || this._votumAuftrag.text !== this.votumHtml) {
        this._votumAuftrag = { ...this.schreibKontext(), text: this.votumHtml, nummer: ++this.votumSchreibNummer, begonnen: false }
      }
      await this.votumSpeichernJetzt(this._votumAuftrag)
    },
    async votumSpeichernJetzt(auftrag = this._votumAuftrag) {
      if (!auftrag) {
        if (!this.votumDirty) return
        auftrag = { ...this.schreibKontext(), text: this.votumHtml, nummer: ++this.votumSchreibNummer, begonnen: false }
        this._votumAuftrag = auftrag
      }
      if (auftrag.begonnen) return auftrag.lauf
      auftrag.begonnen = true
      auftrag.abgeschlossen = false
      auftrag.fehlgeschlagen = false
      if (this._votumAuftrag === auftrag) {
        if (this.votumSpeicherTimer) clearTimeout(this.votumSpeicherTimer)
        this.votumSpeicherTimer = null
      }
      const aktuell = () => this.istSchreibKontextAktuell(auftrag) && this._votumAuftrag === auftrag
      if (aktuell()) this.votumDirty = false
      this._votumKetten ||= new Map()
      const lauf = async () => {
        try {
          const { data } = await axios.put(generateUrl(`/apps/parlwin/geschaefte/${auftrag.id}/votum`), {
            text: auftrag.text,
          })
          if (aktuell()) {
            this.votumAktionId = data?.id || this.votumAktionId
            this.votumStatus = 'Gespeichert'
          }
          auftrag.abgeschlossen = true
          this.melden('gespeichert', auftrag.id)
        } catch (e) {
          auftrag.abgeschlossen = true
          auftrag.fehlgeschlagen = true
          if (aktuell()) {
            this.votumStatus = 'Speichern fehlgeschlagen'
            this.votumDirty = true
            auftrag.begonnen = false
          }
          showError('Das Votum konnte nicht gespeichert werden')
        }
      }
      auftrag.lauf = (this._votumKetten.get(auftrag.id) || Promise.resolve()).then(lauf)
      this._votumKetten.set(auftrag.id, auftrag.lauf)
      try { return await auftrag.lauf }
      finally { if (this._votumKetten.get(auftrag.id) === auftrag.lauf) this._votumKetten.delete(auftrag.id) }
    },
    async votumArchivieren() {
      const kontext = this.schreibKontext()
      const speichern = this.votumSofortSpeichern()
      const auftrag = this._votumAuftrag && this.istSchreibKontextAktuell(this._votumAuftrag) ? this._votumAuftrag : null
      const aktuell = () => this.istSchreibKontextAktuell(kontext) && (auftrag
        ? this._votumAuftrag === auftrag
        : !this._votumAuftrag || !this.istSchreibKontextAktuell(this._votumAuftrag))
      this._votumKetten ||= new Map()
      const vorher = this._votumKetten.get(kontext.id) || Promise.resolve()
      const archivieren = async () => {
        await speichern
        if (auftrag?.fehlgeschlagen) return
        try {
          await axios.post(generateUrl(`/apps/parlwin/geschaefte/${kontext.id}/votum/archivieren`))
          if (aktuell()) {
            this.votumHtml = ''
            this.votumAktionId = null
            this.votumDirty = false
            this.votumStatus = 'Votum archiviert'
          }
          showSuccess('Votum archiviert')
          if (aktuell()) await this.ladeDetail()
          this.melden('gespeichert', kontext.id)
        } catch (e) {
          showError('Das Votum konnte nicht archiviert werden')
        }
      }
      const lauf = vorher.then(archivieren)
      this._votumKetten.set(kontext.id, lauf)
      try { return await lauf }
      finally { if (this._votumKetten.get(kontext.id) === lauf) this._votumKetten.delete(kontext.id) }
    },
    _scrollContainer() {
      let el = this.$el?.parentElement
      while (el && el !== document.documentElement) {
        const { overflowY } = window.getComputedStyle(el)
        if (overflowY === 'auto' || overflowY === 'scroll') return el
        el = el.parentElement
      }
      return null
    },
    async _mitScrollSchutz(fn) {
      const kontext = this.schreibKontext()
      const c = this._scrollContainer()
      const top = c ? c.scrollTop : window.scrollY
      await fn()
      if (!this.istSchreibKontextAktuell(kontext)) return
      await this.$nextTick()
      if (!this.istSchreibKontextAktuell(kontext)) return
      if (c) c.scrollTop = top
      else window.scrollTo({ top, behavior: 'instant' })
    },
    formatieredatum(datum) {
      return formatiereDatum(datum)
    },
    formatiereZeitpunkt(wert) {
      return formatiereZeitpunkt(wert)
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
    synchronisiereHauptPersonKey() {
      if (this.ausgewaehltePersonKeys.includes(this.hauptPersonKey)) {
        return
      }
      this.hauptPersonKey = this.ausgewaehltePersonKeys[0] || ''
    },
  },
}
</script>
