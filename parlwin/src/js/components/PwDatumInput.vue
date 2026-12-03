<template>
  <input
    v-bind="$attrs"
    :value="modelValue || ''"
    type="date"
    @change="$emit('update:model-value', $event.target.value)"
  />
</template>

<script>
/**
 * Gemeinsames Datumsfeld mit dem nativen type="date". Eine Änderung gibt
 * den Wert im Format YYYY-MM-DD als update:model-value weiter. Der Aufrufer
 * übergibt die Layout-Klasse, etwa pw-input oder pw-form-feld.
 */
export default {
  name: 'PwDatumInput',
  inheritAttrs: false,
  props: {
    modelValue: { type: String, default: '' },
  },
  emits: ['update:model-value'],
}
</script>
