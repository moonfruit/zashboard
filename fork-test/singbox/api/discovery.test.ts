import { driver, driverFor } from '@/assembly/driver'
import { probeBackend } from '@/assembly/probe'
import { probeActiveBackend } from '@/assembly/version'
import { backendList, setActiveBackend } from '@/store/setup'
import { afterEach, expect, it, vi } from 'vitest'

const backend = {
  type: 'sing-box' as const,
  uuid: 'one',
  host: 'localhost',
  port: '9090',
  protocol: 'http',
  secondaryPath: '/api',
  password: 'secret',
}
const { probe } = vi.hoisted(() => ({ probe: vi.fn() }))
vi.mock('@/assembly/singbox/api/runtime', () => ({ probe }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it.each(['1.15.0-alpha.17', '1.15.0-alpha.17-moonfruit.1'])(
  'uses the native API directly for %s',
  async (version) => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    probe.mockResolvedValue({ ok: true, info: { version, apiVersion: 5 }, startedAt: 1 })
    expect(driverFor(backend).type).toBe('sing-box')
    expect(await probeBackend(backend)).toMatchObject({ ok: true })
    expect(fetch).not.toHaveBeenCalled()
    expect(probe.mock.calls[0]?.[0]).toEqual({
      baseUrl: 'http://localhost:9090/api',
      secret: 'secret',
    })
  },
)

it.each([404, 302])('keeps Clash discovery on the Clash API after HTTP %s', async (status) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status }))
  expect(await probeBackend({ ...backend, type: 'clash' })).toMatchObject({ ok: false })
  expect(probe).not.toHaveBeenCalled()
})

it('preserves native authentication failures', async () => {
  probe.mockResolvedValue({ ok: false, error: 'unauthorized' })
  expect(await probeBackend(backend)).toMatchObject({ ok: false, kind: 'unauthorized' })
})

it('keeps native and dual API sessions distinct on the same moonfruit endpoint', async () => {
  const version = 'sing-box 1.15.0-moonfruit.1'
  const clash = { ...backend, uuid: 'dual', type: 'clash' as const, secondaryPath: '' }
  const native = { ...clash, uuid: 'native', type: 'sing-box' as const }
  probe.mockResolvedValue({ ok: true, info: { version, apiVersion: 5 }, startedAt: 1 })
  const clashVersion = vi.spyOn(driverFor(clash).system, 'fetchVersion').mockResolvedValue(version)
  try {
    backendList.value = [native, clash]
    setActiveBackend(native.uuid)
    await probeActiveBackend()
    expect(driver()).toBe(driverFor(native))
    expect(probe).toHaveBeenCalledTimes(1)
    expect(clashVersion).not.toHaveBeenCalled()

    setActiveBackend(clash.uuid)
    await probeActiveBackend()
    expect(clashVersion).toHaveBeenCalledOnce()
    expect(probe).toHaveBeenCalledTimes(2)
    expect(driver().proxies.select).toBe(driverFor(clash).proxies.select)
    expect(driver().logs).toBe(driverFor(native).logs)
  } finally {
    clashVersion.mockRestore()
  }
})
