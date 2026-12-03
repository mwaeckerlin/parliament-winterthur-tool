<template>
  <div class="pw-detail-abschnitt">
    <h4>Aktionszeitleiste</h4>
    <div v-if="zeitleisteEintraege.length === 0" class="pw-hinweis">Noch keine Aktionen vorhanden.</div>
    <div
      v-for="(e, idx) in zeitleisteEintraege"
      :key="e._key"
      class="pw-timeline-eintrag"
      :class="{ 'pw-timeline-drag-over': dragZeitleisteUeberIdx === idx }"
      @dragstart="tlDragStart($event, idx)"
      @dragover.prevent="tlDragOver($event, idx)"
      @dragleave="tlDragLeave"
      @drop.prevent="tlDrop($event, idx)"
      @dragend="tlDragEnd"
    >
      <span class="pw-notiz-griff" draggable="true" title="Verschieben" aria-hidden="true">⠿</span>
      <div class="pw-timeline-datum">
        <span class="pw-timeline-datum-tag">{{ formatieredatum(e.erstelltAm) }}</span>
        <span class="pw-timeline-datum-uhrzeit">{{ formatiereUhrzeit(e.erstelltAm) }}</span>
        <small v-if="e._sitzungInfo" class="pw-traktandum-kontext-meta">{{ e._sitzungInfo }}</small>
      </div>
      <span class="pw-timeline-autor">{{ e.autorName || e.autorUid || 'unbekannt' }}</span>
      <div class="pw-timeline-inhalt">
        <template v-if="e._type === 'traktandumNotiz'">
          <span
            v-if="e._sitzungId"
            class="pw-timeline-text pw-notiz-text-klickbar"
            role="button"
            tabindex="0"
            title="Zur Sitzung springen"
            @click="$emit('oeffne-traktandum', e._sitzungId)"
            @keydown.enter.prevent="$emit('oeffne-traktandum', e._sitzungId)"
            v-html="markdownZuHtml(e.text)"
          />
          <span v-else class="pw-timeline-text" v-html="markdownZuHtml(e.text)" />
        </template>
        <!-- Gelöschte Notiz: nur ein Vermerk (der Text bleibt verborgen); der
             Autor kann das Löschen rückgängig machen. -->
        <div v-else-if="e._type === 'notizGeloescht'" class="pw-timeline-geloescht">
          <span class="pw-timeline-geloescht-text">{{ (e.autorName || e.autorUid || 'Jemand') }} hat seine Notiz gelöscht</span>
          <button
            v-if="istEigeneAktion(e)"
            type="button"
            class="button pw-btn-mini"
            title="Löschen rückgängig machen"
            @click="notizWiederherstellen(e)"
          >↺</button>
        </div>
        <div v-else-if="e.text && e.aktionTyp === 'votum'" class="pw-timeline-text pw-timeline-html" v-html="e.text" />
        <template v-else-if="e.titel && e.aktionTyp !== 'notiz'">
          <span class="pw-timeline-text">{{ e.titel }}</span>
          <span v-if="e.text" class="pw-timeline-detail">{{ e.text }}</span>
        </template>
        <span v-else-if="e.text" class="pw-timeline-text">{{ e.text }}</span>
      </div>
    </div>
  </div>
</template>

<script>
import { generateUrl } from '@nextcloud/router'
import { showSuccess, showError } from '@nextcloud/dialogs'
import axios from '@nextcloud/axios'
import { markdownZuHtml, formatiereDatum, formatiereUhrzeit } from '../utils'

// Gemeinsame Aktionszeitleiste für Geschäft und Vorstoss. Eine Änderung der
// Reihenfolge per Drag-and-Drop bleibt lokal und wird nicht gespeichert.
export default {
  name: 'Aktionszeitleiste',
  inject: { maske: { from: 'parlwinGeschaeftMaske', default: null } },
  props: {
    // Aktionen des Objekts (Geschäft: geschaeft.aktionen, Vorstoss: bearbeitung.aktionen).
    aktionen: { type: Array, required: true },
    // Nur das Geschäft übergibt einen Traktandum-Kontext; der Vorstoss lässt ihn weg.
    traktandumKontext: { type: Object, default: null },
    // API-Basis ohne führenden Schrägstrich, etwa geschaefte/123, zur Wiederherstellung.
    basisUrl: { type: String, default: '' },
    // UID des angemeldeten Nutzers (für «nur der Autor darf wiederherstellen»).
    aktuelleUid: { type: String, default: '' },
  },
  emits: ['oeffne-traktandum', 'notiz-wiederhergestellt'],
  data() {
    return {
      zeitleisteReihenfolge: [],
      dragZeitleisteVonIdx: -1,
      dragZeitleisteUeberIdx: -1,
      notizAbgehaengt: false,
    }
  },
  beforeUnmount() {
    this.notizAbgehaengt = true
  },
  computed: {
    zeitleisteAktionen() {
      const alle = this.aktionen || []
      return alle.filter(a => {
        if (a.aktionTyp === 'votum' && a.entscheidGueltig) return false
        const istNotiz = a.aktionTyp === 'notiz' || a.aktionTyp === 'sitzungsnotiz'
        // Aktive Notizen stehen in NotizenListe. Gelöschte Notizen erscheinen
        // hier als Vermerk mit einer Wiederherstellungsaktion für den Autor.
        if (istNotiz && !a.geloescht) return false
        return true
      })
    },
    zeitleisteEintraege() {
      const aktionen = this.zeitleisteAktionen.map(a => {
        const istNotiz = a.aktionTyp === 'notiz' || a.aktionTyp === 'sitzungsnotiz'
        return {
          ...a,
          _key: String(a.id),
          _type: (istNotiz && a.geloescht) ? 'notizGeloescht' : 'aktion',
          _sitzungInfo: null,
          _sitzungId: null,
        }
      })
      const tk = this.traktandumKontext
      const traktandumNotizen = (tk?.notizen || []).map((n, i) => {
        const parts = []
        if (tk.traktandumNummer) parts.push(`Trakt. ${tk.traktandumNummer}`)
        if (tk.sitzungDatum) parts.push(this.formatieredatum(tk.sitzungDatum))
        if (tk.sitzungTitel) parts.push(tk.sitzungTitel)
        return {
          id: null,
          _key: `tk_${i}`,
          _type: 'traktandumNotiz',
          _sitzungId: tk.sitzungId || null,
          aktionTyp: 'notiz',
          titel: '',
          text: n.text,
          autorName: n.displayName || n.uid,
          autorUid: n.uid,
          erstelltAm: n.datum,
          aktionCode: '',
          entscheidGueltig: false,
          _sitzungInfo: parts.join(', '),
        }
      })
      const kombiniert = [...traktandumNotizen, ...aktionen]
      if (this.zeitleisteReihenfolge.length > 0) {
        const indexMap = {}
        this.zeitleisteReihenfolge.forEach((key, i) => { indexMap[key] = i })
        return [...kombiniert].sort((a, b) => {
          const ia = indexMap[a._key] ?? Number.MAX_SAFE_INTEGER
          const ib = indexMap[b._key] ?? Number.MAX_SAFE_INTEGER
          return ia - ib
        })
      }
      return kombiniert
    },
  },
  methods: {
    markdownZuHtml,
    istEigeneAktion(a) {
      const uid = (this.aktuelleUid || '').toLowerCase()
      return !!uid && (a.autorUid || '').toLowerCase() === uid
    },
    /** Stellt die gelöschte Notiz wieder her; den Knopf sieht ihr Autor. */
    async notizWiederherstellen(a) {
      if (!this.basisUrl) return
      const basisUrl = this.basisUrl
      const kat = encodeURIComponent(a.aktionTyp || 'notiz')
      try {
        const { data } = await axios.post(
          generateUrl(`/apps/parlwin/${basisUrl}/notizen/${a.id}/wiederherstellen`) + `?kategorie=${kat}`
        )
        if (!this.notizAbgehaengt && this.basisUrl === basisUrl) this.$emit('notiz-wiederhergestellt', data)
        const id = /^geschaefte\/(\d+)$/.exec(basisUrl)?.[1]
        if (id) this.maske?.melden('gespeichert', Number(id))
        showSuccess('Notiz wiederhergestellt')
      } catch (e) {
        showError('Die Notiz konnte nicht wiederhergestellt werden')
      }
    },
    tlDragStart(event, idx) {
      this.dragZeitleisteVonIdx = idx
      event.dataTransfer.effectAllowed = 'move'
    },
    tlDragOver(event, idx) {
      event.dataTransfer.dropEffect = 'move'
      this.dragZeitleisteUeberIdx = idx
    },
    tlDragLeave() {
      this.dragZeitleisteUeberIdx = -1
    },
    tlDrop(event, zuIdx) {
      const vonIdx = this.dragZeitleisteVonIdx
      this.dragZeitleisteUeberIdx = -1
      this.dragZeitleisteVonIdx = -1
      if (vonIdx < 0 || vonIdx === zuIdx) return
      const eintraege = [...this.zeitleisteEintraege]
      const [verschoben] = eintraege.splice(vonIdx, 1)
      eintraege.splice(zuIdx, 0, verschoben)
      this.zeitleisteReihenfolge = eintraege.map(e => e._key)
    },
    tlDragEnd() {
      this.dragZeitleisteVonIdx = -1
      this.dragZeitleisteUeberIdx = -1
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
/* Lösch-Vermerk einer gelöschten Notiz in der Zeitleiste. */
.pw-timeline-geloescht {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.pw-timeline-geloescht-text {
  color: var(--pw-muted);
  font-style: italic;
}
</style>
