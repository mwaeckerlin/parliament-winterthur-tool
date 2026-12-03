<template>
  <PwSelect
    v-bind="$attrs"
    :model-value="modelValue || null"
    :options="options"
    :format="kuerze"
    :clearable="true"
    placeholder="—"
    @update:model-value="$emit('update:model-value', $event || '')"
  />
</template>

<script>
import PwSelect from './PwSelect.vue'
import { kuerze } from '../utils'

/**
 * Gemeinsame Kommissionsauswahl. Zeigt die konfigurierten Kürzel an und
 * gibt den vollen Namen zurück. Höchstens eine Kommission ist wählbar;
 * Leeren gibt eine leere Zeichenkette zurück.
 */
export default {
  name: 'PwKommissionSelect',
  components: { PwSelect },
  inheritAttrs: false,
  props: {
    modelValue: { type: String, default: '' },
    // Aktive Kommissionsnamen (volle Namen).
    options: { type: Array, default: () => [] },
  },
  emits: ['update:model-value'],
  methods: { kuerze },
}
</script>
