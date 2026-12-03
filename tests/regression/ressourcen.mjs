// Ausschliesslich Grenzen und Startbudgets der isolierten Testumgebung.
const MiB = 1024 ** 2
export const STANDARD_TEST_LIMITS_MIB = Object.freeze({
  'nextcloud-nginx': 64,
  'nextcloud-php-fpm': 2048,
  'nextcloud-db': 768,
  'parlwin-realtime': 256,
  'parlwin-quelle': 64,
  'smtp-relay': 16,
  'access-fix': 16,
  collabora: 1536,
  playwright: 7168,
  redis: 256,
  'notify-push': 256,
  signaling: 512,
  nats: 128,
  janus: 512,
  coturn: 128,
  'talk-media': 1024,
  sicherung: 32,
})

export function bytes(wert) {
  const match = String(wert).match(/^(\d+(?:\.\d+)?)\s*(b|k|kb|kib|m|mb|mib|g|gb|gib)?$/i)
  if (!match) throw Error('Ungültige Speichergrenze: ' + wert)
  const faktor = { b: 1, k: 1024, kb: 1024, kib: 1024, m: MiB, mb: MiB, mib: MiB, g: 1024 ** 3, gb: 1024 ** 3, gib: 1024 ** 3 }[(match[2] || 'b').toLowerCase()]
  const result = Number(match[1]) * faktor
  if (!Number.isSafeInteger(result) || result <= 0) throw Error('Die Speichergrenze muss eine positive ganze Bytezahl sein')
  return result
}

export function testLimits(env = process.env) {
  return Object.fromEntries(Object.entries(STANDARD_TEST_LIMITS_MIB).map(([name, standard]) => {
    const variable = 'PARLWIN_TEST_MEMORY_' + name.toUpperCase().replaceAll('-', '_')
    return [name, env[variable] ? bytes(env[variable]) : standard * MiB]
  }))
}

// Gemessen in 3633 Stichproben alle 30 Sekunden über volle E2E-Läufe (Protokolle der
// Läufe in tests/.regression): Der Stack belegte höchstens 4,07 GiB mit Chromium und
// 5,33 GiB mit Firefox, im Median 2,2 GiB. Das Budget ist die höchste gemessene Spitze
// plus 30 % Reserve, aufgerundet auf 7 GiB. Die Summe der Grenzen je Dienst (14,4 GiB)
// verlangte vom Rechner mehr, als ein Stack je belegt hat, und blockierte jeden Start.
// Die Grenzen je Dienst (testLimits) bleiben die harte Obergrenze eines einzelnen Containers.
export const STACK_BUDGET_STANDARD_MIB = 7 * 1024

export function stackBudget(env = process.env) {
  return env.PARLWIN_TEST_STACK_BUDGET ? bytes(env.PARLWIN_TEST_STACK_BUDGET) : STACK_BUDGET_STANDARD_MIB * MiB
}

export function phpBudget(env = process.env) {
  return bytes(env.PARLWIN_PHP_TEST_MEMORY_LIMIT || '3g')
}

// Diese Startschätzung begrenzt den Docker-Daemon und BuildKit nicht.
export function buildBudget(env = process.env) {
  return bytes(env.PARLWIN_TEST_BUILD_MEMORY_BUDGET || '8g')
}

export function nodeUmgebung(env = process.env) {
  if (!process.env.PACTA_LOCK_HOLDER_MACHINE) return env
  const options = env.NODE_OPTIONS ?? process.env.NODE_OPTIONS ?? ''
  const heap = [...options.matchAll(/--max[-_]old[-_]space[-_]size(?:=|\s+)(\d+)/g)]
  if (heap.some((m) => Number(m[1]) > 512)) throw Error('Die verwalteten Node-Tests erlauben höchstens 512MiB Heap je Prozess')
  return { ...env, NODE_OPTIONS: heap.length ? options : `${options} --max-old-space-size=512`.trim() }
}
