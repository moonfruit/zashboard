import type { IPInfo } from '@/api/geoip'
import * as ipaddr from 'ipaddr.js'

export const IPINFO_HOST = 'ipinfo.io'

export const getIPinfo = async (): Promise<IPInfo> => {
  const response = await fetch(`https://${IPINFO_HOST}/json`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`ipinfo.io lookup failed: ${response.status}`)

  const data: {
    ip: string
    country?: string
    region?: string
    city?: string
    org?: string
    loc?: string
  } = await response.json()
  if (!data.ip || !ipaddr.isValid(data.ip))
    throw new Error('ipinfo.io returned an invalid public IP')

  const org = data.org ?? ''
  const countryCode = data.country?.trim() ?? ''
  const asn = /^AS(\d+)(?:\s+|$)/.exec(org)
  const [latitude, longitude] = (data.loc ?? '').split(',').map((part) => {
    const value = Number(part)
    return part.trim() && Number.isFinite(value) ? value : null
  })

  return {
    ip: data.ip,
    country: /^[a-z]{2}$/i.test(countryCode)
      ? (new Intl.DisplayNames('en', { type: 'region' }).of(countryCode.toUpperCase()) ??
        countryCode)
      : countryCode,
    region: data.region ?? '',
    city: data.city ?? '',
    asn: asn?.[1] ?? '',
    organization: org.slice(asn?.[0].length ?? 0),
    latitude: latitude ?? null,
    longitude: longitude ?? null,
  }
}
