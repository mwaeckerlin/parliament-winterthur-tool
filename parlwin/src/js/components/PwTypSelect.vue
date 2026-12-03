<template>
  <PwSelect
    v-bind="$attrs"
    :model-value="modelValue || null"
    :options="options"
    :clearable="false"
    placeholder="Typ wählen …"
    @update:model-value="$emit('update:model-value', $event || '')"
  />
</template>

<script>
import PwSelect from './PwSelect.vue'

/**
 * Gemeinsame Typauswahl für eigene Geschäfte. Der Administrator pflegt
 * die Typen; der Aufrufer übergibt sie als options.
 */
export default {
  name: 'PwTypSelect',
  components: { PwSelect },
  inheritAttrs: false,
  props: {
    modelValue: { type: String, default: '' },
    options: { type: Array, default: () => [] },
  },
  emits: ['update:model-value'],
}
</script>
