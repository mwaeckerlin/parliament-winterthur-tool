const path = require('node:path')

// Jeder Pfad geht von dieser Datei aus. Mit absoluten Pfaden lief die Suite nur
// auf dem einen Rechner, auf dem sie geschrieben wurde: Auf dem GitHub-Runner
// liegt das Repository woanders, keine einzige Zuordnung griff, und 63 Tests
// scheiterten an «Failed to resolve import "@nextcloud/axios"» (02.10.2026).
const hier = (pfad) => path.resolve(__dirname, pfad)

const attrappe = (name) => hier(`./parlwin/src/js/tests/__mocks__/${name}`)
const ncKomponente = attrappe('@nextcloud/vue/NcComponent.js')

const ncKomponenten = [
  'NcContent', 'NcAppNavigation', 'NcAppNavigationItem', 'NcAppContent',
  'NcIconSvgWrapper', 'NcSelect', 'NcActions', 'NcActionButton',
  'NcActionCaption', 'NcButton', 'NcCheckboxRadioSwitch', 'NcLoadingIcon',
  'NcTextField', 'NcEmptyContent',
]

module.exports = async () => ({
  envDir: false,
  plugins: [(await import('@vitejs/plugin-vue')).default()],
  test: {
    experimental: { fsModuleCache: true, fsModuleCachePath: 'tests/.regression/vitest-module-cache' },
    environment: 'jsdom',
    // Höchstens zwei Worker: vitest läuft in der Speichergrenze der
    // Entwicklungsumgebung (Snap-Scope mit memory.high 24GiB, memory.max 30GiB).
    maxWorkers: 2,
    // Viele Fälle starten ein echtes Shell-Skript mit Docker-Attrappen; gemessen brauchen sie
    // 1 bis 15 Sekunden, auf einem belasteten Rechner und dem Runner der Pipeline mehr. Die
    // Grenze von fünf Sekunden meldete dort Zeitüberschreitungen statt Fehler.
    testTimeout: 30_000,
    globals: true,
    setupFiles: [hier('./parlwin/src/js/tests/setup.js')],
    // `.claude` enthält die Aufnahme für den Design-Test: ein Playwright-Lauf
    // in einem eigenen Image, der hier nur als Fehler auftaucht.
    // `build` trägt Belege und Kopien eines Laufs (Audits, Aufnahmen, Kopien für die negative Phase).
    exclude: ['tests/e2e/**', 'tests/.regression/**', '.claude/**', 'build/**', 'node_modules'],
  },
  resolve: {
    alias: {
      '@parlwin': hier('./parlwin/src/js'),
      '@changelog': attrappe('changelog.js'),
      '@readme': attrappe('readme.js'),
      '@nextcloud/router': attrappe('@nextcloud/router.js'),
      '@nextcloud/auth': attrappe('@nextcloud/auth.js'),
      '@nextcloud/axios': attrappe('@nextcloud/axios.js'),
      '@nextcloud/dialogs/style.css': attrappe('empty.js'),
      '@nextcloud/dialogs': attrappe('@nextcloud/dialogs.js'),
      ...Object.fromEntries(
        ncKomponenten.map((name) => [`@nextcloud/vue/components/${name}`, ncKomponente]),
      ),
      '../realtime': attrappe('realtime.js'),
      './realtime': attrappe('realtime.js'),
    },
  },
})
