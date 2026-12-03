<template>
  <NcButton type="tertiary" class="pw-loeschen" :aria-label="label" :title="label" @click.stop="$emit('click', $event)">✕</NcButton>
</template>

<script>
import NcButton from '@nextcloud/vue/components/NcButton'

/**
 * Gemeinsamer tertiärer Löschknopf mit dem Symbol «✕». Die übergebene
 * Beschriftung dient als Titel und als Name für Hilfstechnologien.
 */
export default {
  name: 'PwLoeschen',
  components: { NcButton },
  props: {
    // Barrierefreie Beschriftung, konkret benannt («Antrag löschen», «Notiz löschen»).
    label: { type: String, default: 'Löschen' },
  },
  emits: ['click'],
}
</script>
