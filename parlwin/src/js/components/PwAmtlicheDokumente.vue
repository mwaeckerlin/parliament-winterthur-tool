<template>
  <!-- F121: Gemeinsame Dokumentanzeige für Liste und Geschäftsdetail. -->
  <div v-if="dokumente && dokumente.length" class="pw-amtliche-dokumente">
    <div
      v-for="dokument in dokumente"
      :key="dokument.id"
      class="pw-dokument"
    >
      <div
        class="pw-dokument-kopf"
        role="button"
        tabindex="0"
        :aria-expanded="String(istOffen(dokument.id))"
        @click="umschalten(dokument)"
        @keydown.enter.prevent="umschalten(dokument)"
        @keydown.space.prevent="umschalten(dokument)"
      >
        <span class="pw-toggle">{{ istOffen(dokument.id) ? '▲' : '▼' }}</span>
        <strong class="pw-dokument-titel">{{ dokument.titel }}</strong>
        <span v-if="dokument.kategorie" class="pw-dokument-kategorie">{{ dokument.kategorie }}</span>
        <span v-if="dokument.datum" class="pw-dokument-datum">{{ formatiereDatum(dokument.datum) }}</span>
        <span v-if="dokument.seiten" class="pw-dokument-seiten">{{ dokument.seiten }}&nbsp;S.</span>
        <a
          v-if="dokument.url"
          :href="dokument.url"
          target="_blank"
          rel="noopener noreferrer"
          class="pw-inline-link"
          title="Original auf der Website"
          @click.stop
        >↗</a>
      </div>
      <!-- F149: Das PDF wird erst beim Aufklappen angefordert. -->
      <div v-if="istOffen(dokument.id)" class="pw-dokument-inhalt">
        <template v-if="dokument.hatOriginal">
          <iframe
            class="pw-dokument-original"
            :src="originalUrl(dokument)"
            :title="dokument.titel"
          />
          <a :href="originalUrl(dokument)" target="_blank" rel="noopener noreferrer">PDF in neuem Fenster öffnen</a>
        </template>
        <p v-else class="pw-hinweis">
          {{ dokument.fehler || 'Das Original dieses Dokuments liegt noch nicht vor; die App holt es nach.' }}
          <a v-if="dokument.url" :href="dokument.url" target="_blank" rel="noopener noreferrer">Original auf der Website</a>
        </p>
      </div>
    </div>
  </div>
</template>

<script>
import { generateUrl } from '@nextcloud/router'
import { formatiereDatum } from '../utils.js'

export default {
  name: 'PwAmtlicheDokumente',
  props: {
    geschaeftId: { type: Number, required: true },
    // Die Köpfe der Dokumente, wie sie am Geschäft stehen.
    dokumente: { type: Array, default: () => [] },
  },
  data() {
    return {
      offene: [],
    }
  },
  methods: {
    istOffen(id) {
      return this.offene.includes(id)
    },
    umschalten(dokument) {
      this.offene = this.istOffen(dokument.id)
        ? this.offene.filter(id => id !== dokument.id)
        : [...this.offene, dokument.id]
    },
    originalUrl(dokument) {
      return generateUrl(`/apps/parlwin/geschaefte/${this.geschaeftId}/amtliche-dokumente/${dokument.id}/original`)
    },
    formatiereDatum(datum) {
      return formatiereDatum(datum)
    },
  },
}
</script>

<style scoped lang="scss">
.pw-dokument-kopf {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  cursor: pointer;
  padding: 0.25rem 0;
}

.pw-dokument-titel {
  font-weight: bold;
}

.pw-dokument-kategorie,
.pw-dokument-datum,
.pw-dokument-seiten {
  color: var(--color-text-maxcontrast);
  font-size: 0.9em;
  font-weight: normal;
}

.pw-dokument-kopf .pw-inline-link {
  margin-inline-start: auto;
}

.pw-dokument-inhalt {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0 0 1rem 1.5rem;
}

.pw-dokument-original {
  inline-size: 100%;
  block-size: 80vh;
  border: var(--pw-border-thin) solid var(--pw-border);
  border-radius: var(--pw-radius-small);
}
</style>
