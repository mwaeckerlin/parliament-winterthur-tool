<template>
  <div class="pw-filter-body" @focusin="feldNachOben">
    <slot />
    <div class="pw-filter-fix">
      <NcButton type="tertiary" wide @click="$emit('reset')">Filter zurücksetzen</NcButton>
    </div>
  </div>
</template>

<script>
import NcButton from '@nextcloud/vue/components/NcButton'

export default {
  name: 'FilterPanel',
  components: { NcButton },
  emits: ['reset'],
  methods: {
    // Das Auswahlfeld rückt nach oben, damit die Bildschirmtastatur seine Liste weniger verdeckt.
    feldNachOben(ereignis) {
      const feld = ereignis.target && ereignis.target.closest
        ? ereignis.target.closest('.v-select')
        : null
      if (feld && typeof feld.scrollIntoView === 'function') {
        feld.scrollIntoView({ block: 'start', behavior: 'smooth' })
      }
    },
  },
}
</script>
