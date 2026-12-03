<template>
  <div class="pw-notizen-liste">
    <div v-if="aktiveNotizen.length === 0 && !editorOffen" class="pw-hinweis">
      Noch keine Notizen vorhanden.
    </div>
    <div
      v-for="n in sichtbareNotizen"
      :key="n.id"
      class="pw-notiz-eintrag"
    >
      <div class="pw-notiz-kopf">
        <span class="pw-notiz-autor">{{ n.autorName || n.autorUid }}</span>
        <span class="pw-notiz-datum">{{ formatieredatum(n.erstelltAm) }} {{ formatiereUhrzeit(n.erstelltAm) }}</span>
        <PwLoeschen
          v-if="!readonly && istEigeneAktion(n) && aktiveNotizId !== n.id"
          class="pw-notiz-loeschen"
          label="Notiz löschen"
          @click="notizLoeschen(n)"
        />
      </div>
      <div v-if="editorOffen && editorModus === 'edit' && aktiveNotizId === n.id" class="pw-notiz-bearbeiten-zeile">
        <PwWysiwyg
          :model-value="aktiveNotizText"
          :revisionen="aktiveNotizRevisionen"
          aria-label="Notiz"
          placeholder="Notiz bearbeiten…"
          @update:model-value="notizEingabe"
          @version-angezeigt="v => angezeigteVersion = v"
        />
        <div class="pw-notiz-bearbeiten-aktionen">
          <button type="button" class="button pw-btn-mini" title="Speichern" @mousedown.prevent @click="notizBestaetigen">✓</button>
          <button type="button" class="button pw-btn-mini" title="Abbrechen" @mousedown.prevent @click="notizVerwerfen">✕</button>
        </div>
      </div>
      <div
        v-else
        class="pw-notiz-inhalt"
        :class="{ 'pw-notiz-text-klickbar': darfBearbeiten(n) }"
        :role="darfBearbeiten(n) ? 'button' : null"
        :tabindex="darfBearbeiten(n) ? 0 : null"
        :title="darfBearbeiten(n) ? 'Klicken zum Bearbeiten' : ''"
        @click="darfBearbeiten(n) && notizBearbeitenStarten(n, $event)"
        @keydown.enter.prevent="darfBearbeiten(n) && notizBearbeitenStarten(n)"
        v-html="markdownZuHtml(n.text)"
      />
    </div>

    <!-- Gelöschte Notizen werden hier ausgeblendet. Die Aktionszeitleiste
         eines Geschäfts oder Vorstosses bietet ihre Wiederherstellung an. -->

    <div v-if="editorOffen && editorModus === 'neu'" class="pw-notiz-bearbeiten-zeile">
      <PwWysiwyg
        :model-value="aktiveNotizText"
        aria-label="Notiz"
        placeholder="Kommentar, Beobachtung, Hinweis"
        @update:model-value="notizEingabe"
      />
      <div class="pw-notiz-bearbeiten-aktionen">
        <button type="button" class="button pw-btn-mini" title="Speichern" @mousedown.prevent @click="notizBestaetigen">✓</button>
        <button type="button" class="button pw-btn-mini" title="Abbrechen" @mousedown.prevent @click="notizVerwerfen">✕</button>
      </div>
    </div>
    <button
      v-if="!readonly"
      type="button"
      class="button pw-btn-neue-notiz"
      title="Neue Notiz"
      @click="notizNeuOeffnen"
    >+ Neue Notiz</button>
  </div>
</template>

<script>
import { generateUrl } from '@nextcloud/router'
import { showSuccess, showError } from '@nextcloud/dialogs'
import { markdownZuHtml, formatiereDatum, formatiereUhrzeit } from '../utils'
import axios from '@nextcloud/axios'
import PwWysiwyg from './PwWysiwyg.vue'
import PwLoeschen from './PwLoeschen.vue'

/**
 * Gemeinsame Notizkomponente für die verschiedenen Objektarten. Sie verwaltet
 * Liste, Editor und Versionsverlauf. Das Häkchen speichert oder stellt eine
 * angezeigte ältere Fassung wieder her; das Kreuz verwirft die Bearbeitung.
 * Der Fokusverlust speichert nichts. Ungespeicherte Änderungen werden der
 * Elternansicht und beim Verlassen der Seite dem Browser gemeldet.
 * Gelöschte Notizen bleiben als Daten erhalten und werden hier ausgeblendet.
 *
 * Persistiert wird über REST unter `basisUrl` (z.B. `geschaefte/123` oder
 * `vorstoesse/45`). Die Komponente hält eine lokale Arbeitskopie der Notizen
 * (aus der prop synchronisiert) und meldet nach jeder Änderung die vollständige
 * neue Liste über `geaendert` an die Elternansicht.
 */
export default {
  name: 'NotizenListe',
  components: { PwWysiwyg, PwLoeschen },
  inject: { maske: { from: 'parlwinGeschaeftMaske', default: null } },
  props: {
    /** API-Basis ohne führenden Schrägstrich, etwa geschaefte/123 oder vorstoesse/45. */
    basisUrl: { type: String, required: true },
    /** Notizobjekte einschliesslich der als gelöscht gekennzeichneten. */
    notizen: { type: Array, required: true },
    /** UID des angemeldeten Nutzers (für «nur der Autor darf»). */
    aktuelleUid: { type: String, default: '' },
    /**
     * Notiz-Kategorie: `notiz` (Standard) oder `sitzungsnotiz`. Wird bei jeder
     * Anfrage mitgeschickt, sodass dieselbe Komponente reguläre Notizen und
     * Sitzungsnotizen desselben Objekts getrennt verwaltet.
     */
    kategorie: { type: String, default: 'notiz' },
    /**
     * Zweite Kennung für ein Objekt, das keine Zahl hat: der Name eines
     * Departements oder eines Tabs der Budgetansicht. Alle übrigen Objekte
     * lassen ihn leer.
     */
    schluessel: { type: String, default: '' },
    /**
     * Nur-Lese-Modus: zeigt die Notizen an, blendet aber «+ Neue Notiz»,
     * Löschen und das Bearbeiten aus (z.B. Notizen verknüpfter Sitzungen).
     */
    readonly: { type: Boolean, default: false },
  },
  emits: ['geaendert'],
  data() {
    return {
      // Lokale Arbeitskopie der Notizen (aus der prop synchronisiert via watch).
      arbeitsNotizen: [],
      // Neue und bestehende Notizen verwenden denselben Editorzustand.
      // Eine neue Notiz beginnt mit ID null; editorModus hält ihren Editor
      // auch nach der ersten Speicherung an derselben Stelle.
      editorOffen: false,
      editorModus: null,
      aktiveNotizId: null,
      aktiveNotizText: '',
      // Der Text beim Öffnen dient zum Erkennen ungespeicherter Änderungen.
      aktiveNotizOriginal: '',
      aktiveNotizRevisionen: [],
      // Die angezeigte ältere Fassung wird beim Häkchen wiederhergestellt.
      // null bezeichnet den aktuellen Arbeitsstand.
      angezeigteVersion: null,
      notizEditorStand: null,
      notizEntwuerfe: {},
      notizAbgehaengt: false,
    }
  },
  watch: {
    _zielKennung(neu, alt) {
      if (this.editorOffen) {
        this.notizEntwuerfe[alt] = { ...this._editorDaten(),
          notizEditorStand: this.notizEditorStand || { ...JSON.parse(alt), id: this.aktiveNotizId } }
      }
      this._editorAnzeigen(this.notizEntwuerfe[neu])
    },
    notizen: {
      immediate: true,
      handler(neu) {
        this.arbeitsNotizen = Array.isArray(neu) ? neu.map(n => ({ ...n })) : []
      },
    },
  },
  mounted() {
    // Browser-seitige Warnung bei ungespeicherten Notiz-Änderungen (Reload, URL,
    // Tab schliessen). Das Verlassen des Dialogs (X, Klick daneben) prüft die
    // Elternansicht über hatUngespeicherteAenderungen().
    window.addEventListener('beforeunload', this.beforeUnloadWarnung)
  },
  beforeUnmount() {
    this.notizAbgehaengt = true
    window.removeEventListener('beforeunload', this.beforeUnloadWarnung)
  },
  computed: {
    _zielKennung() {
      return JSON.stringify({ basisUrl: this.basisUrl, kategorie: this.kategorie, schluessel: this.schluessel })
    },
    /** Aktive (nicht gelöschte) Notizen. */
    aktiveNotizen() {
      return this.arbeitsNotizen.filter(n => !n.geloescht)
    },
    /** Query-Suffix, der die Kategorie an URL-basierte Anfragen (GET/DELETE/POST-Undo) anhängt. */
    _katParam() {
      const schluessel = this.schluessel
        ? `&schluessel=${encodeURIComponent(this.schluessel)}`
        : ''
      return `?kategorie=${encodeURIComponent(this.kategorie)}${schluessel}`
    },
    /**
     * Notizen für die statische Liste. Eine gerade neu erfasste Notiz (Editor unten,
     * aktiveNotizId zunächst null, nach dem ersten Speichern gesetzt) wird hier
     * ausgeblendet, solange ihr Editor unten offen ist, damit sie nicht doppelt erscheint
     * (einmal als Editor, einmal als fertiger Eintrag). Beim Bearbeiten einer
     * bestehenden Notiz bleibt sie sichtbar; ihr Editor ersetzt dort den Text inline.
     */
    sichtbareNotizen() {
      return this.aktiveNotizen.filter(n =>
        !(this.editorOffen && this.editorModus === 'neu' && n.id === this.aktiveNotizId))
    },
  },
  methods: {
    markdownZuHtml,
    _editorDaten() {
      return Object.fromEntries(['editorOffen', 'editorModus', 'aktiveNotizId', 'aktiveNotizText',
        'aktiveNotizOriginal', 'aktiveNotizRevisionen', 'angezeigteVersion', 'notizEditorStand'].map(name => [name, this[name]]))
    },
    _editorAnzeigen(stand) {
      Object.assign(this, stand || { editorOffen: false, editorModus: null, aktiveNotizId: null,
        aktiveNotizText: '', aktiveNotizOriginal: '', aktiveNotizRevisionen: [], angezeigteVersion: null, notizEditorStand: null })
    },
    _notizAuftrag() {
      if (!this.notizEditorStand) this.notizEditorStand = { ...JSON.parse(this._zielKennung), id: this.aktiveNotizId }
      return { editor: this.notizEditorStand, text: (this.aktiveNotizText || '').trim(),
        eingabe: this.aktiveNotizText, version: this.angezeigteVersion, ziel: this._zielKennung }
    },
    _istNotizZiel(ziel) {
      return !this.notizAbgehaengt && this._zielKennung === ziel
    },
    _editorUngespeichert(stand = this) {
      return stand.editorOffen && ((stand.aktiveNotizText || '').trim() !== (stand.aktiveNotizOriginal || '').trim()
        || stand.angezeigteVersion !== null && stand.angezeigteVersion !== stand.aktiveNotizOriginal)
    },
    _meldeGeschaeft(basisUrl) {
      const id = /^geschaefte\/(\d+)$/.exec(basisUrl)?.[1]
      if (id) this.maske?.melden('gespeichert', Number(id))
    },
    istEigeneAktion(a) {
      const uid = (this.aktuelleUid || '').toLowerCase()
      return !!uid && (a.autorUid || '').toLowerCase() === uid
    },
    /** Die Oberfläche erlaubt dem Autor das Bearbeiten bei ausgeschaltetem readonly. */
    darfBearbeiten(a) {
      return !this.readonly && this.istEigeneAktion(a)
    },
    // Fügt eine Notiz zur lokalen Arbeitskopie hinzu und meldet die neue Liste.
    _lokalHinzufuegen(aktion) {
      if (!aktion) return
      if (this.arbeitsNotizen.some(n => n.id === aktion.id)) return
      this.arbeitsNotizen = [...this.arbeitsNotizen, aktion]
      this._melde()
    },
    // Aktualisiert eine bestehende Notiz in der lokalen Arbeitskopie.
    _lokalAktualisieren(aktion) {
      if (!aktion?.id) return
      const idx = this.arbeitsNotizen.findIndex(a => a.id === aktion.id)
      if (idx < 0) return
      const kopie = [...this.arbeitsNotizen]
      kopie[idx] = aktion
      this.arbeitsNotizen = kopie
      this._melde()
    },
    // Meldet die vollständige aktuelle Notizen-Liste an die Elternansicht.
    _melde() {
      this.$emit('geaendert', this.arbeitsNotizen.map(n => ({ ...n })))
    },
    /** Meldet dem Browser ungespeicherte Änderungen (beforeunload). */
    beforeUnloadWarnung(e) {
      if (!this.hatUngespeicherteAenderungen()) return
      e.preventDefault()
      e.returnValue = ''
      return ''
    },
    /**
     * Es gibt ungespeicherte Änderungen, wenn der Editor offen ist und der Text
     * vom Stand beim Öffnen abweicht. Die Elternansicht ruft das beim Schliessen
     * des Dialogs (X / Klick daneben) ab, um zu warnen.
     */
    hatUngespeicherteAenderungen() {
      return this._editorUngespeichert() || Object.entries(this.notizEntwuerfe).some(([ziel, stand]) => ziel !== this._zielKennung && this._editorUngespeichert(stand))
    },
    /**
     * Fragt bei ungespeicherten Änderungen nach, bevor der offene Editor
     * verworfen wird. Gibt true zurück, wenn fortgefahren werden darf.
     */
    darfEditorSchliessen(alle = false) {
      if (!(alle ? this.hatUngespeicherteAenderungen() : this._editorUngespeichert())) return true
      // eslint-disable-next-line no-alert
      return window.confirm('Die Notiz ist noch nicht gespeichert. Änderungen verwerfen?')
    },
    /**
     * Öffnet einen leeren Editor für eine neue Notiz. Die Notiz wird erst beim
     * Häkchen in der DB angelegt (kein Autosave). Ist bereits ein Editor mit
     * ungespeicherten Änderungen offen, wird zuerst nachgefragt.
     */
    notizNeuOeffnen() {
      if (this.editorOffen && !this.darfEditorSchliessen()) return
      this.notizEditorSchliessen()
      this.editorModus = 'neu'
      this.aktiveNotizId = null
      this.aktiveNotizText = ''
      this.aktiveNotizOriginal = ''
      this.aktiveNotizRevisionen = []
      this.editorOffen = true
      this._notizAuftrag()
    },
    /** Übernimmt Editor-Eingaben in den Arbeitsstand (kein Autosave). */
    notizEingabe(val) {
      this.aktiveNotizText = val
    },
    /** Öffnet denselben Editor für eine bestehende Notiz (inline an ihrer Stelle). */
    async notizBearbeitenStarten(a) {
      if (this.editorOffen && this.aktiveNotizId !== a.id && !this.darfEditorSchliessen()) return
      this.notizEditorSchliessen()
      this.editorModus = 'edit'
      this.aktiveNotizId = a.id
      this.aktiveNotizText = a.text || ''
      this.aktiveNotizOriginal = a.text || ''
      this.aktiveNotizRevisionen = []
      this.editorOffen = true
      const auftrag = this._notizAuftrag()
      // Archivierte Fassungen für den Versionsverlauf nachladen.
      try {
        const { data } = await axios.get(
          generateUrl(`/apps/parlwin/${auftrag.editor.basisUrl}/notizen/${a.id}/revisionen`) + this._katParam
        )
        if (this._istNotizZiel(auftrag.ziel) && this.notizEditorStand === auftrag.editor) this.aktiveNotizRevisionen = Array.isArray(data) ? data : []
      } catch (e) {
        if (this._istNotizZiel(auftrag.ziel) && this.notizEditorStand === auftrag.editor) this.aktiveNotizRevisionen = []
      }
    },
    async notizLoeschen(a) {
      const ziel = this._zielKennung
      const basisUrl = this.basisUrl
      try {
        await axios.delete(generateUrl(`/apps/parlwin/${basisUrl}/notizen/${a.id}`) + this._katParam)
        this._meldeGeschaeft(basisUrl)
        if (!this._istNotizZiel(ziel)) return
        // Die Notiz bleibt als gelöscht gekennzeichnet in der vollständigen
        // Liste, damit die Elternansicht ihren Löschvermerk anzeigen kann.
        const idx = this.arbeitsNotizen.findIndex(n => n.id === a.id)
        if (idx >= 0) {
          const kopie = [...this.arbeitsNotizen]
          kopie[idx] = { ...kopie[idx], geloescht: true }
          this.arbeitsNotizen = kopie
          this._melde()
        }
      } catch (e) {
        showError('Die Notiz konnte nicht gelöscht werden')
      }
    },
    /**
     * Speichert über das Häkchen und archiviert bei Änderungen eine Revision.
     * Wird eine ältere Fassung angezeigt, wird sie als neue aktuelle
     * Version übernommen. Danach schliesst der Editor.
     */
    async notizBestaetigen() {
      if (!this.editorOffen) return
      const auftrag = this._notizAuftrag()
      if (auftrag.version !== null) {
        // Beim Wiederherstellen zuerst den bearbeiteten Arbeitsstand sichern
        // (er wird zur Revision, geht also nicht verloren), dann die angezeigte
        // alte Fassung als neue aktuelle Version übernehmen.
        if (!await this.notizSpeichern(auftrag)) return
        if (!await this.notizSpeichern({ ...auftrag, text: (auftrag.version || '').trim() })) return
      } else {
        if (!await this.notizSpeichern(auftrag)) return
      }
      const unveraendert = stand => stand?.notizEditorStand === auftrag.editor
        && stand.aktiveNotizText === auftrag.eingabe && stand.angezeigteVersion === auftrag.version
      if (this._istNotizZiel(auftrag.ziel) && unveraendert(this)) this.notizEditorSchliessen()
      if (unveraendert(this.notizEntwuerfe[auftrag.ziel])) delete this.notizEntwuerfe[auftrag.ziel]
    },
    /** Verwirft die Bearbeitung und schliesst den Editor. */
    notizVerwerfen() {
      this.notizEditorSchliessen()
    },
    notizEditorSchliessen() {
      delete this.notizEntwuerfe[this._zielKennung]
      this._editorAnzeigen(null)
    },
    /**
     * Persistiert den Arbeitsstand: eine neue Notiz wird angelegt (POST), eine
     * bestehende aktualisiert (PUT, archiviert bei Änderung eine Revision). Ein
     * leerer Text erzeugt/ändert nichts. Serialisiert, damit zwei schnelle
     * Aufrufe nicht zwei Notizen anlegen.
     */
    notizSpeichern(auftrag = this._notizAuftrag()) {
      this._notizKette = (this._notizKette || Promise.resolve()).then(() => this._notizSpeichernIntern(auftrag))
      return this._notizKette
    },
    async _notizSpeichernIntern(auftrag = this._notizAuftrag()) {
      const { editor, text, ziel } = auftrag
      if (!text) return true
      const neu = editor.id === null
      // Der Server archiviert bei einer Textänderung eine Revision.
      // Leerer Text löscht nichts; dafür besteht eine eigene Löschaktion.
      try {
        const { data } = await axios[neu ? 'post' : 'put'](
          generateUrl(`/apps/parlwin/${editor.basisUrl}/notizen${neu ? '' : '/' + editor.id}`),
          { text, kategorie: editor.kategorie, schluessel: editor.schluessel }
        )
        if (neu) editor.id = data.id
        const entwurf = this.notizEntwuerfe[ziel]
        if (entwurf?.notizEditorStand === editor) {
          entwurf.aktiveNotizId = editor.id
          entwurf.aktiveNotizOriginal = text
        }
        if (this._istNotizZiel(ziel)) {
          if (this.notizEditorStand === editor) {
            this.aktiveNotizId = editor.id
            this.aktiveNotizOriginal = text
          }
          if (neu) this._lokalHinzufuegen(data)
          else this._lokalAktualisieren(data)
        }
        this._meldeGeschaeft(editor.basisUrl)
        showSuccess('Notiz gespeichert')
        return true
      } catch (e) {
        showError(neu ? 'Die Notiz konnte nicht gespeichert werden' : 'Die Notiz konnte nicht geändert werden')
        return false
      }
    },
    formatieredatum(datum) {
      return formatiereDatum(datum)
    },
    formatiereUhrzeit(wert) {
      return formatiereUhrzeit(wert)
    },
  },
}
</script>

<style scoped>
/* Die gemeinsamen Notizstile stehen in der globalen style.scss. */
</style>
