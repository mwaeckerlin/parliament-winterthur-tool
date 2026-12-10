import js from '@eslint/js'
import globals from 'globals'
import pluginVue from 'eslint-plugin-vue'

export default [
  js.configs.recommended,
  ...pluginVue.configs['flat/essential'],
  {
    files: ['**/*.js', '**/*.vue'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
        OC: 'readonly',
        OCA: 'readonly',
        t: 'readonly',
        n: 'readonly',
      },
    },
    rules: {
      'vue/multi-word-component-names': ['error', { ignores: [
        'Aktionszeitleiste', 'Bedienungsanleitung', 'Budgetliste', 'Changelog',
        'Fragestunde', 'Geschaeftsliste', 'Kommissionsliste', 'Mitgliederliste',
        'Protokoll', 'Sitzungsliste', 'Sitzungstypenliste', 'Stadtratsbeschluesseliste', 'Vorstoesseliste',
      ] }],
    },
  },
  {
    files: ['parlwin/src/js/components/BudgetAntragForm.vue'],
    rules: { 'vue/no-mutating-props': ['error', { shallowOnly: true }] },
  },
]
