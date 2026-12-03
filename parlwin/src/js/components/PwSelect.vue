<template>
  <NcSelect
    v-bind="$attrs"
    :model-value="gewaehlt"
    :options="aufbereitet"
    :calculate-position="filterDropdownPosition"
    @update:model-value="onUpdate"
  >
    <template #footer>
      <span v-if="!gewaehlt" class="pw-select-print-empty">{{ $attrs.placeholder || '—' }}</span>
    </template>
  </NcSelect>
</template>

<script>
import NcSelect from '@nextcloud/vue/components/NcSelect'
import { filterDropdownPosition } from '../filter-dropdown'

/**
 * Gemeinsame Einzelauswahl für Kommission, Priorität und Typ. Ein- und
 * Ausgabe verwenden den Rohwert. options enthält einfache Werte oder
 * Objekte mit label und value; format verändert nur die Beschriftung.
 * Weitere Attribute werden an NcSelect weitergegeben.
 */
export default {
  name: 'PwSelect',
  components: { NcSelect },
  inheritAttrs: false,
  props: {
    modelValue: { default: null },
    options: { type: Array, default: () => [] },
    // Formatiert die Beschriftung; der Rohwert bleibt erhalten.
    format: { type: Function, default: null },
  },
  emits: ['update:model-value'],
  computed: {
    aufbereitet() {
      return this.options.map((o) => this.eintrag(o))
    },
    gewaehlt() {
      if (this.modelValue === null || this.modelValue === undefined || this.modelValue === '') return null
      return this.aufbereitet.find((o) => o.value === this.modelValue) || this.eintrag(this.modelValue)
    },
  },
  methods: {
    // Die Liste bleibt im sichtbaren Bereich, auch wenn die Bildschirmtastatur
    // ihn halbiert (filter-dropdown.js).
    filterDropdownPosition,
    eintrag(o) {
      const wert = (o !== null && typeof o === 'object') ? o.value : o
      const roh = (o !== null && typeof o === 'object') ? (o.label ?? o.value) : o
      return { value: wert, label: this.format ? this.format(roh) : String(roh) }
    },
    onUpdate(option) {
      const wert = (option !== null && typeof option === 'object') ? option.value : option
      this.$emit('update:model-value', wert === undefined ? null : wert)
    },
  },
}
</script>
