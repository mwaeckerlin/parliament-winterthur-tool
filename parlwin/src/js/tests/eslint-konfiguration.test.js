import { describe, expect, it } from 'vitest'
import { ESLint } from 'eslint'

const pruefen = async (quelle, datei) => {
  const eslint = new ESLint({ cwd: process.cwd(), fix: false })
  const [ergebnis] = await eslint.lintText(quelle, { filePath: datei })
  return ergebnis
}

describe('ESLint: JavaScript und Vue 3', () => {
  it('prüft gültiges JavaScript mit der Projektkonfiguration', async () => {
    const ergebnis = await pruefen('export const wert = 1\n', 'parlwin/src/js/LintBeispiel.js')
    expect(ergebnis.messages).toEqual([])
  })

  it('meldet einen unbekannten Namen in JavaScript', async () => {
    const ergebnis = await pruefen('export default unbekannterWert\n', 'parlwin/src/js/LintBeispiel.js')
    expect(ergebnis.fatalErrorCount).toBe(0)
    expect(ergebnis.messages.some((m) => m.ruleId === 'no-undef' && m.severity === 2)).toBe(true)
  })

  it('liest Vue 3 und meldet einen doppelten Schlüssel der Komponente', async () => {
    const quelle = '<template><p>{{ wert }}</p></template>\n<script>\nexport default { data: () => ({ wert: 1 }), computed: { wert: () => 2 } }\n</script>\n'
    const ergebnis = await pruefen(quelle, 'parlwin/src/js/components/LintBeispiel.vue')
    expect(ergebnis.fatalErrorCount).toBe(0)
    expect(ergebnis.messages.some((m) => m.ruleId === 'vue/no-dupe-keys' && m.severity === 2)).toBe(true)
  })

  it('erhält die vorhandenen deutschen Komponentennamen', async () => {
    const quelle = '<template><p>Budget</p></template>\n<script>\nexport default { name: "Budgetliste" }\n</script>\n'
    const ergebnis = await pruefen(quelle, 'parlwin/src/js/components/Budgetliste.vue')
    expect(ergebnis.messages).toEqual([])
  })

  it('erlaubt dem Antragsformular Änderungen am gemeinsam gehaltenen Formularobjekt', async () => {
    const quelle = '<template><p>{{ form.betrag }}</p></template>\n<script>\nexport default { props: { form: Object }, methods: { setzen() { this.form.betrag = 1 } } }\n</script>\n'
    const ergebnis = await pruefen(quelle, 'parlwin/src/js/components/BudgetAntragForm.vue')
    expect(ergebnis.messages).toEqual([])
  })

  it('verweigert dem Antragsformular eine neue Referenz auf das Prop', async () => {
    const quelle = '<template><p>{{ form.betrag }}</p></template>\n<script>\nexport default { props: { form: Object }, methods: { setzen() { this.form = {} } } }\n</script>\n'
    const ergebnis = await pruefen(quelle, 'parlwin/src/js/components/BudgetAntragForm.vue')
    expect(ergebnis.fatalErrorCount).toBe(0)
    expect(ergebnis.messages.some((m) => m.ruleId === 'vue/no-mutating-props' && m.severity === 2)).toBe(true)
  })
})
