import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'

const GiB = 1024 ** 3
const { WURZEL } = await import(pathToFileURL(path.resolve('tests/regression/hilfen.mjs')).href)
const quelle = process.env.PARLWIN_START_SPEICHER_QUELLE || WURZEL
if (!quelle || !path.isAbsolute(quelle)) throw Error('Die private Quellvariante fehlt')

async function erlaubt(current, high, bedarf) {
  fs.mkdirSync(path.join(quelle, 'tests/.regression/high-fixture'), { recursive: true })
  vi.stubEnv('PARLWIN_REGRESSION_ABLAGE', path.join(quelle, 'tests/.regression/high-fixture'))
  vi.resetModules()
  const read = fs.readFileSync.bind(fs)
  vi.spyOn(fs, 'readFileSync').mockImplementation((file, ...args) => {
    const name = String(file)
    if (name === '/proc/meminfo') return `MemAvailable: ${32 * GiB / 1024} kB\n`
    if (name === '/proc/self/cgroup') return '0::/parlwin-high-fixture\n'
    if (name === '/sys/fs/cgroup/parlwin-high-fixture/memory.current') return String(current)
    if (name === '/sys/fs/cgroup/parlwin-high-fixture/memory.high') return String(high)
    if (name === '/sys/fs/cgroup/parlwin-high-fixture/memory.max') return String(30 * GiB)
    if (name === '/sys/fs/cgroup/parlwin-high-fixture/memory.events') return 'oom 0\noom_kill 0\n'
    return read(file, ...args)
  })
  const { Waechter } = await import(pathToFileURL(path.join(quelle, 'tests/regression/speicher.mjs')).href)
  return new Waechter().lokalErlaubt(bedarf)
}

afterEach(() => { vi.restoreAllMocks(); vi.resetModules(); vi.unstubAllEnvs() })

describe('Zusätzlicher Bedarf unter 90% von memory.high', () => {
  it('verweigert 21GiB plus 2GiB bei memory.high 24GiB', async () => {
    expect(await erlaubt(21 * GiB, 24 * GiB, 2 * GiB)).toBe(false)
  })

  it('erhält einen Start genau auf der Grenze von 90%', async () => {
    expect(await erlaubt(16 * GiB, 20 * GiB, 2 * GiB)).toBe(true)
  })

  it('verweigert bereits ein zusätzliches Byte über der Grenze', async () => {
    expect(await erlaubt(16 * GiB, 20 * GiB, 2 * GiB + 1)).toBe(false)
  })
})
