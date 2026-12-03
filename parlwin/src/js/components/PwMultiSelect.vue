<template>
  <NcSelect
    v-bind="$attrs"
    :model-value="modelValue"
    :options="verfuegbareOptionen"
    multiple
    :close-on-select="false"
    :calculate-position="filterDropdownPosition"
    @update:model-value="$emit('update:model-value', $event)"
  >
    <template #footer>
      <span v-if="!modelValue?.length" class="pw-select-print-empty">{{ $attrs.placeholder || '—' }}</span>
    </template>
  </NcSelect>
</template>

<script>
import NcSelect from '@nextcloud/vue/components/NcSelect'
import { filterDropdownPosition } from '../filter-dropdown'

/**
 * Gemeinsame Mehrfachauswahl. Gewählte Einträge bleiben im Feld sichtbar
 * und werden aus der geöffnet bleibenden Auswahlliste entfernt. Weitere
 * Attribute werden an NcSelect weitergegeben.
 *
 * Bei Objekten bestimmt zuerst value, danach key oder id die Identität.
 * Fehlen diese Felder, gilt die Objektidentität; einfache Werte werden
 * unmittelbar verglichen.
 */
export default {
  name: 'PwMultiSelect',
  components: { NcSelect },
  inheritAttrs: false,
  props: {
    modelValue: {
      type: Array,
      default: () => [],
    },
    options: {
      type: Array,
      default: () => [],
    },
  },
  emits: ['update:model-value'],
  methods: {
    // Die Liste bleibt im sichtbaren Bereich, auch wenn die Bildschirmtastatur
    // ihn halbiert (filter-dropdown.js).
    filterDropdownPosition,
  },
  computed: {
    verfuegbareOptionen() {
      const gewaehlt = Array.isArray(this.modelValue) ? this.modelValue : []
      const ident = (x) => {
        if (x === null || typeof x !== 'object') return x
        if ('value' in x) return x.value
        if ('key' in x) return x.key
        if ('id' in x) return x.id
        return x
      }
      const gewaehltIds = new Set(gewaehlt.map(ident))
      return this.options.filter((o) => !gewaehltIds.has(ident(o)))
    },
  },
}
</script>
