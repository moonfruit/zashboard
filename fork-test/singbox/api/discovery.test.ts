import { discoverBackend } from '@/assembly/singbox/api/discovery'
import { afterEach, expect, it, vi } from 'vitest'

const backend = {
  type: 'clash' as const,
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

it.each([{ status: 404 }, { status: 0, type: 'opaqueredirect' }])(
  'probes the original endpoint after %o',
  async (response) => {
    const fetch = vi.fn().mockResolvedValue(response)
    vi.stubGlobal('fetch', fetch)
    probe.mockResolvedValue({
      ok: true,
      info: { version: '1.15.0-alpha.13', apiVersion: 4 },
      startedAt: 1,
    })
    expect(await discoverBackend(backend, 3000)).toMatchObject({
      ok: true,
      version: 'sing-box 1.15.0-alpha.13',
    })
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:9090/api/version',
      expect.objectContaining({ redirect: 'manual' }),
    )
    expect(probe.mock.calls[0]?.[0]).toEqual({
      baseUrl: 'http://localhost:9090/api',
      secret: 'secret',
    })
  },
)

it('preserves authentication failures', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 401 }))
  expect(await discoverBackend(backend, 3000)).toMatchObject({ ok: false, kind: 'unauthorized' })
  expect(probe).not.toHaveBeenCalled()
})

it.each(['1.15.0-alpha.13-reF1nd', '1.15.0-moonfruit.1'])(
  'excludes %s from standalone sessions',
  async (version) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 404 }))
    probe.mockResolvedValue({ ok: true, info: { version, apiVersion: 6 }, startedAt: 1 })
    expect(await discoverBackend(backend, 3000)).toMatchObject({ ok: false, kind: 'http' })
  },
)
