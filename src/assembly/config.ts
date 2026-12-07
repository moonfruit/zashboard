import type { Config, DNSQuery, DNSQueryParams } from '@/types'
import { ref } from 'vue'
import { defaultConfig } from './default-config'
import { driver } from './driver'

export { defaultConfig } from './default-config'

export const configs = ref<Config>({ ...defaultConfig })

export const fetchConfigs = async () => {
  configs.value = await driver().config.fetch()
}

export const updateConfigs = async (cfg: Record<string, string | boolean | object | number>) => {
  await driver().config.patch(cfg)
  fetchConfigs()
}

export const reloadConfigs = () => driver().config.reload()

export const loadConfigs = (config: { path?: string; payload?: string }, force?: boolean) =>
  driver().config.load(config, force)

export const updateGeoData = () => driver().config.updateGeoData()

export const flushFakeIP = () => driver().config.flushFakeIP()

export const flushDNSCache = () => driver().config.flushDNSCache()

export const queryDNS = (params: DNSQueryParams, signal?: AbortSignal): Promise<DNSQuery> =>
  driver().config.queryDNS(params, signal)
