import * as geoip from '@/api/geoip'
import {
  earthOriginAPIs,
  getIPCheckInfo,
  getTraceIPInfo,
  ipCheckAPIOptions,
  ipCheckEndpointNotes,
  ipCheckOptionsWithNotes,
  isTraceIPCheckHost,
  parseTrace,
} from '@/assembly/overview-fork/ip-check'
import { IP_INFO_API, LANG } from '@/constant'
import { language } from '@/store/settings'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const TRACE = 'fl=1\nh=ptest-1.ipcheck.ing\nip=203.0.113.7\nts=1\ncolo=NRT\nloc=JP\n'

const lookup: geoip.IPInfo = {
  ip: '203.0.113.7',
  country: 'Japan',
  region: 'Tokyo',
  city: 'Tokyo',
  asn: '64500',
  organization: 'Example Cloud',
  latitude: 35.6,
  longitude: 139.7,
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('parseTrace', () => {
  it('parses key=value lines and keeps "=" inside values', () => {
    expect(parseTrace('ip=1.2.3.4\nuag=a=b\n\ninvalid\n')).toEqual({ ip: '1.2.3.4', uag: 'a=b' })
  })
})

describe('earth origin services', () => {
  it('offers ipinfo.io alongside the built-in globe origin services', () => {
    expect(earthOriginAPIs).toEqual([...Object.values(IP_INFO_API), 'ipinfo.io'])
  })
})

describe('trace hosts', () => {
  it('recognises the eleven trace hosts', () => {
    expect(isTraceIPCheckHost('ptest-1.ipcheck.ing')).toBe(true)
    expect(isTraceIPCheckHost('ptest-8.ipcheck.ing')).toBe(true)
    expect(isTraceIPCheckHost('4.ipcheck.ing')).toBe(true)
    expect(isTraceIPCheckHost('6.ipcheck.ing')).toBe(true)
    expect(isTraceIPCheckHost('64.ipcheck.ing')).toBe(true)
    expect(isTraceIPCheckHost('ptest-9.ipcheck.ing')).toBe(false)
    expect(isTraceIPCheckHost(IP_INFO_API.IPSB)).toBe(false)
  })

  it('lists ipinfo.io between the built-in APIs and the trace hosts', () => {
    const values = ipCheckAPIOptions.map((option) => option.value)
    expect(values).toEqual([
      ...Object.values(IP_INFO_API),
      'ipinfo.io',
      '64.ipcheck.ing',
      '4.ipcheck.ing',
      '6.ipcheck.ing',
      ...Array.from({ length: 8 }, (_, i) => `ptest-${i + 1}.ipcheck.ing`),
    ])
  })
})

describe('endpoint notes', () => {
  it('persists notes by endpoint and keeps the selected API value intact', async () => {
    const host = 'ptest-1.ipcheck.ing'
    const other = 'ptest-2.ipcheck.ing'
    const option = (api: typeof host | typeof other) =>
      ipCheckOptionsWithNotes.value.find(({ value }) => value === api)

    ipCheckEndpointNotes.value[host] = 'Hong Kong'
    expect(option(host)).toEqual({ value: host, label: `${host} · Hong Kong` })
    expect(option(other)?.label).toBe(other)
    await nextTick()
    expect(JSON.parse(localStorage.getItem('config/ip-check-endpoint-notes')!)).toEqual({
      [host]: 'Hong Kong',
    })

    ipCheckEndpointNotes.value[host] = ''
    expect(option(host)?.label).toBe(host)
  })
})

describe('getTraceIPInfo', () => {
  it('reads the trace and enriches it with the global GeoIP lookup', async () => {
    fetchMock.mockResolvedValue(new Response(TRACE))
    const getIPInfo = vi.spyOn(geoip, 'getIPInfo').mockResolvedValue(lookup)

    await expect(getTraceIPInfo('ptest-1.ipcheck.ing')).resolves.toEqual(lookup)
    expect(fetchMock).toHaveBeenCalledWith('https://ptest-1.ipcheck.ing/cdn-cgi/trace', {
      cache: 'no-store',
    })
    expect(getIPInfo).toHaveBeenCalledWith('203.0.113.7')
  })

  it('falls back to the trace location when the lookup has no country', async () => {
    fetchMock.mockResolvedValue(new Response(TRACE))
    vi.spyOn(geoip, 'getIPInfo').mockResolvedValue({ ...lookup, country: '' })

    await expect(getTraceIPInfo('ptest-1.ipcheck.ing')).resolves.toMatchObject({ country: 'JP' })
  })

  it('falls back to loc and colo when the lookup fails', async () => {
    fetchMock.mockResolvedValue(new Response(TRACE))
    vi.spyOn(geoip, 'getIPInfo').mockRejectedValue(new Error('down'))

    await expect(getTraceIPInfo('ptest-1.ipcheck.ing')).resolves.toEqual({
      ip: '203.0.113.7',
      country: 'JP',
      region: '',
      city: '',
      asn: '',
      organization: 'NRT',
      latitude: null,
      longitude: null,
    })
  })

  it('rejects on HTTP errors and invalid IPs', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 403 }))
    await expect(getTraceIPInfo('ptest-1.ipcheck.ing')).rejects.toThrow('403')

    fetchMock.mockResolvedValueOnce(new Response('ip=nope\n'))
    await expect(getTraceIPInfo('ptest-1.ipcheck.ing')).rejects.toThrow('invalid')
  })
})

describe('getIPCheckInfo', () => {
  it('reads the public IP and network details directly from ipinfo.io', async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        ip: lookup.ip,
        country: 'JP',
        region: lookup.region,
        city: lookup.city,
        org: 'AS64500 Example Cloud',
        loc: '35.6,139.7',
      }),
    )

    vi.spyOn(language, 'value', 'get').mockReturnValue(LANG.ZH_CN)
    await expect(getIPCheckInfo('ipinfo.io')).resolves.toEqual(lookup)
    expect(fetchMock).toHaveBeenCalledWith('https://ipinfo.io/json', { cache: 'no-store' })
  })

  it('handles missing ipinfo.io metadata and rejects failed probes', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ ip: '2001:db8::1' }))
    await expect(getIPCheckInfo('ipinfo.io')).resolves.toMatchObject({
      ip: '2001:db8::1',
      country: '',
      organization: '',
      asn: '',
      latitude: null,
      longitude: null,
    })

    fetchMock.mockResolvedValueOnce(Response.json({ ip: 'invalid' }))
    await expect(getIPCheckInfo('ipinfo.io')).rejects.toThrow('invalid public IP')
    fetchMock.mockResolvedValueOnce(new Response('', { status: 429 }))
    await expect(getIPCheckInfo('ipinfo.io')).rejects.toThrow('429')
  })

  it('routes built-in APIs to getPublicIPInfo', async () => {
    const getPublicIPInfo = vi.spyOn(geoip, 'getPublicIPInfo').mockResolvedValue(lookup)

    await expect(getIPCheckInfo(IP_INFO_API.IPSB)).resolves.toBe(lookup)
    expect(getPublicIPInfo).toHaveBeenCalledWith(IP_INFO_API.IPSB)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('routes trace hosts to the trace endpoint', async () => {
    fetchMock.mockResolvedValue(new Response(TRACE))
    vi.spyOn(geoip, 'getIPInfo').mockResolvedValue(lookup)
    const getPublicIPInfo = vi.spyOn(geoip, 'getPublicIPInfo')

    await getIPCheckInfo('64.ipcheck.ing')
    expect(fetchMock).toHaveBeenCalledWith('https://64.ipcheck.ing/cdn-cgi/trace', {
      cache: 'no-store',
    })
    expect(getPublicIPInfo).not.toHaveBeenCalled()
  })
})
