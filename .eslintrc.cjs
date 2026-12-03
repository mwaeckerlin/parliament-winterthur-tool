module.exports = {
  root: true,
  env: { browser: true, node: true, es2022: true },
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
  extends: ['eslint:recommended', 'plugin:vue/vue3-essential'],
  globals: { OC: 'readonly', OCA: 'readonly', t: 'readonly', n: 'readonly' },
  rules: {
    'vue/multi-word-component-names': ['error', { ignores: [
      'Aktionszeitleiste', 'Bedienungsanleitung', 'Budgetliste', 'Changelog',
      'Fragestunde', 'Geschaeftsliste', 'Kommissionsliste', 'Mitgliederliste',
      'Protokoll', 'Sitzungsliste', 'Sitzungstypenliste', 'Stadtratsbeschluesseliste', 'Vorstoesseliste',
    ] }],
  },
  overrides: [{
    files: ['parlwin/src/js/components/BudgetAntragForm.vue'],
    rules: { 'vue/no-mutating-props': ['error', { shallowOnly: true }] },
  }],
}
