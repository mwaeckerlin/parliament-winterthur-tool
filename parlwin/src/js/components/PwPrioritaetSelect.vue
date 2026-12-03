<template>
  <PwSelect
    v-bind="$attrs"
    :model-value="modelValue || null"
    :options="optionen"
    :clearable="true"
    placeholder="—"
    @update:model-value="$emit('update:model-value', $event || '')"
  />
</template>

<script>
import PwSelect from './PwSelect.vue'
import { PRIORITAETEN } from '../utils'

/**
 * Gemeinsame Prioritätsauswahl für Geschäfte und Vorstösse mit den Werten
 * aus PRIORITAETEN. PwSelect wandelt zwischen Rohwert und Auswahleintrag um.
 */
export default {
  name: 'PwPrioritaetSelect',
  components: { PwSelect },
  inheritAttrs: false,
  props: {
    modelValue: { type: String, default: '' },
  },
  emits: ['update:model-value'],
  computed: {
    optionen() {
      return PRIORITAETEN
    },
  },
}
</script>
