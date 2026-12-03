// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const wurzel = [0, 1, 2, 3].reduce(ort => path.dirname(ort), path.dirname(fileURLToPath(import.meta.url)))
const ablagen = []
afterEach(() => { for (const p of ablagen.splice(0)) fs.rmSync(p, { recursive: true, force: true }) })

function ablage() {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'parlwin-nextcloud-vertrag-'))
  ablagen.push(p)
  return p
}

function konfiguration(beispiel, appapi = false, umgebung = {}) {
  const basis = ablage()
  for (const datei of ['docker-compose.yml', 'docker-compose.appapi.yml', 'example/docker-compose.yml', 'example/docker-compose.appapi.yml', 'tests/e2e/docker-compose.e2e.yml']) {
    const quelle = path.join(wurzel, datei)
    if (!fs.existsSync(quelle)) continue
    const ziel = path.join(basis, datei)
    fs.mkdirSync(path.dirname(ziel), { recursive: true })
    fs.copyFileSync(quelle, ziel)
  }
  const envDatei = path.join(basis, 'synthetisch.env')
  fs.writeFileSync(envDatei, '')
  const prefix = beispiel ? 'example/' : ''
  const argumente = ['compose', '--env-file', envDatei, '-f', path.join(basis, prefix + 'docker-compose.yml')]
  if (appapi) argumente.push('-f', path.join(basis, prefix + 'docker-compose.appapi.yml'), '--profile', 'appapi')
  const r = spawnSync('docker', [...argumente, 'config', '--no-env-resolution', '--format', 'json'], {
    cwd: basis, encoding: 'utf8', timeout: 30_000,
    env: {
      PATH: process.env.PATH, HOME: basis, COMPOSE_DISABLE_ENV_FILE: '1',
      HOST: 'cloud.example.test', WEBROOT: '', PROTOCOL: 'https', LETSENCRYPT_EMAIL: 'admin@example.test',
      NEXTCLOUD_DB_PASSWORD: 'isolated-db', NEXTCLOUD_ADMIN_PASSWORD: 'isolated-admin',
      NEXTCLOUD_SIGNALING_SECRET: 's'.repeat(64), NEXTCLOUD_TURN_SECRET: 't'.repeat(64), NEXTCLOUD_HARP_SECRET: 'h'.repeat(64),
      BIND_ADDRESS: '127.0.0.1', TALK_PUBLIC_IP: '192.0.2.10',
      TURN_PORT: '43478', TURN_MIN_PORT: '51000', TURN_MAX_PORT: '51008', JANUS_RTP_MIN_PORT: '21000', JANUS_RTP_MAX_PORT: '21008',
      ...umgebung,
    },
  })
  expect(r.status, r.stdout + r.stderr).toBe(0)
  expect(r.stderr).toBe('')
  return JSON.parse(r.stdout)
}

const netze = s => new Set(Object.keys(s.networks || {}))
const gemeinsam = (a, b) => [...netze(a)].filter(n => netze(b).has(n))
const secrets = s => (s.secrets || []).map(x => typeof x === 'string' ? x : x.source)

describe('Nextcloud: Talk, Redis und optionaler AppAPI-Daemon', () => {
  it.each([false, true])('liefert das vollständige Talk-Backend in der Standard-Compose, Beispiel=%s', beispiel => {
    const { services } = konfiguration(beispiel)
    for (const dienst of ['signaling', 'nats', 'janus', 'coturn']) expect(services[dienst], dienst).toBeDefined()
    const php = services['nextcloud-php-fpm']
    expect(php.environment.TALK_SIGNALING_HOST).toBe('signaling')
    expect(php.environment.TURN_HOST).toBe('cloud.example.test')
    expect(String(php.environment.TURN_PORT)).toBe('43478')
    expect(secrets(php)).toEqual(expect.arrayContaining(['nextcloud_signaling_secret', 'nextcloud_turn_secret']))
    expect(secrets(services.signaling)).toContain('nextcloud_signaling_secret')
    expect(secrets(services.coturn)).toContain('nextcloud_turn_secret')
    for (const [a, b] of [['nextcloud-nginx', 'signaling'], ['signaling', 'janus'], ['signaling', 'nats']]) expect(gemeinsam(services[a], services[b]), a + '/' + b).not.toEqual([])
    expect(services.signaling.environment.NEXTCLOUD_URL).toContain('nextcloud-nginx:8080')
    expect(services.signaling.environment.JANUS_URL).toBe('ws://janus:8188')
    expect(services.signaling.environment.NATS_URL).toBe('nats://nats:4222')
  })

  it.each([false, true])('veröffentlicht nur die konfigurierten Medien- und TURN-Ports, Beispiel=%s', beispiel => {
    const { services } = konfiguration(beispiel)
    expect(services.janus.environment.JANUS_PUBLIC_IP).toBe('192.0.2.10')
    expect(services.coturn.environment.TURN_EXTERNAL_IP).toBe('192.0.2.10')
    for (const dienst of ['janus', 'coturn']) {
      expect(services[dienst].ports.length).toBeGreaterThan(0)
      expect(services[dienst].ports.every(p => p.host_ip === '127.0.0.1')).toBe(true)
    }
    expect(services.janus.ports.every(p => p.target !== 8188 && p.protocol === 'udp')).toBe(true)
    expect(services.coturn.ports.filter(p => p.target === 43478).map(p => p.protocol).sort()).toEqual(['tcp', 'udp'])
    for (const dienst of ['signaling', 'nats', 'redis']) expect(services[dienst].ports || []).toEqual([])
  })

  it.each([false, true])('verbindet PHP mit persistentem Redis und verwendet MariaDB latest, Beispiel=%s', beispiel => {
    const { services } = konfiguration(beispiel)
    expect(services['nextcloud-php-fpm'].environment.REDIS_HOST).toBe('redis')
    expect(gemeinsam(services['nextcloud-php-fpm'], services.redis)).not.toEqual([])
    expect(services.redis.volumes).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'volume', target: '/data' })]))
    expect(services['nextcloud-db'].image).toBe('mariadb:latest')
  })

  it.each([false, true])('startet HaRP nur ausdrücklich und verbindet einen externen Docker-Endpunkt ohne Host-Socket, Beispiel=%s', beispiel => {
    expect(konfiguration(beispiel).services['appapi-harp']).toBeUndefined()
    const { services } = konfiguration(beispiel, true)
    const harp = services['appapi-harp']
    expect(harp.profiles).toContain('appapi')
    expect(String(harp.user)).toBe('65532:65532')
    expect(harp.read_only).toBe(true)
    expect(harp.privileged || false).toBe(false)
    expect(harp.cap_drop).toContain('ALL')
    expect(harp.volumes.every(v => v.type === 'volume' && v.target !== '/var/run/docker.sock')).toBe(true)
    expect(harp.volumes).toEqual(expect.arrayContaining([expect.objectContaining({ target: '/certs', type: 'volume' })]))
    expect(String(harp.environment.HP_DOCKER_ENGINE_PORTS)).toBe('24001')
    expect(String(harp.environment.HP_FRP_DISABLE_TLS)).toBe('false')
    expect(String(harp.environment.HP_EXAPP_BIND_MOUNTS_DISABLED)).toBe('true')
    expect(secrets(harp)).toContain('nextcloud_harp_secret')
    expect(gemeinsam(services['nextcloud-nginx'], harp)).not.toEqual([])
    expect(gemeinsam(services['nextcloud-php-fpm'], harp)).not.toEqual([])
    expect(harp.ports.map(p => p.target)).toEqual([8782])
  })
})

describe('Client Push in Standard- und Beispiel-Compose', () => {
  it.each([false, true])('verbindet Client Push mit Nextcloud, Datenbank und Redis ohne öffentlichen Port, Beispiel=%s', beispiel => {
    const { services } = konfiguration(beispiel)
    const php = services['nextcloud-php-fpm']
    const push = services['notify-push']
    expect(php.environment.NOTIFY_PUSH_HOST).toBe('notify-push')
    expect(php.environment.NOTIFY_PUSH_ENDPOINT).toBe('')
    expect(push).toBeDefined()
    expect(push.image).toBe('mwaeckerlin/nextcloud:notify-push')
    expect(push.user).toBe('somebody')
    expect(push.privileged || false).toBe(false)
    expect(push.environment.NEXTCLOUD_URL).toBe('http://nextcloud-nginx:8080')
    expect(push.volumes).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'volume', source: php.volumes.find(v => v.target === '/app/config').source, target: '/app/config', read_only: true }),
    ]))
    expect(push.depends_on['nextcloud-php-fpm'].condition).toBe('service_healthy')
    for (const dienst of ['nextcloud-nginx', 'nextcloud-db', 'redis']) {
      expect(gemeinsam(push, services[dienst]), dienst).not.toEqual([])
    }
    expect(push.ports || []).toEqual([])
    const abweichend = konfiguration(beispiel, false, {
      WEBROOT: '/cloud', NOTIFY_PUSH_ENDPOINT: 'https://push.example.test/push',
    }).services
    expect(abweichend['nextcloud-php-fpm'].environment.NOTIFY_PUSH_ENDPOINT).toBe('https://push.example.test/push')
    expect(abweichend['notify-push'].environment.NEXTCLOUD_URL).toBe('http://nextcloud-nginx:8080/cloud')
  })
})
