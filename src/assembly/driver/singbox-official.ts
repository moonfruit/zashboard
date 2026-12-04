import { defaultConfig } from '../config'
import { discoverBackend } from '../singbox/api/discovery'
import { requiredRuntime, singboxApi } from '../singbox/api/state'
import {
  modeStatus,
  officialEvents,
  proxySnapshot,
  testOutbound,
} from '../singbox/official-proxies'
import { grpcOperations } from './singbox-grpc'
import type { Driver } from './types'

const unsupported = async (): Promise<never> => {
  throw new Error('Unsupported by official sing-box API')
}

export const officialSingboxDriver: Driver = {
  type: 'clash',
  system: {
    probe: discoverBackend,
    fetchVersion: async () => singboxApi.value?.version ?? '',
    restartCore: unsupported,
    upgradeCore: unsupported,
    upgradeUI: unsupported,
    getStorage: unsupported,
    setStorage: unsupported,
    deleteStorage: unsupported,
  },
  metrics: {
    ...grpcOperations.metrics,
    fetchRuntimeStats: unsupported,
  },
  logs: grpcOperations.logs,
  connections: {
    ...grpcOperations.connections,
    disconnectAll: async (filter) => {
      if (filter) return unsupported()
      await grpcOperations.connections.disconnectAll()
    },
    block: unsupported,
  },
  events: officialEvents,
  proxies: {
    fetch: async () => proxySnapshot(),
    select: async (groupTag, outboundTag) => {
      await requiredRuntime().api().selectOutbound({ groupTag, outboundTag })
    },
    testNode: async (tag, _url, timeout) => (await testOutbound(tag, timeout))[tag] ?? 0,
    testGroup: (tag, _url, timeout) => testOutbound(tag, timeout),
    testProviderNode: unsupported,
    clearFixed: unsupported,
    updateProvider: unsupported,
    healthCheckProvider: unsupported,
    fetchSmartWeights: unsupported,
    flushSmartWeights: unsupported,
  },
  config: {
    fetch: async () => {
      const { currentMode, modeList } = modeStatus()
      return { ...defaultConfig, mode: currentMode, modes: modeList, 'mode-list': modeList }
    },
    patch: async (cfg) => {
      if (Object.keys(cfg).length !== 1 || typeof cfg.mode !== 'string') return unsupported()
      await requiredRuntime().api().setClashMode({ mode: cfg.mode })
    },
    reload: unsupported,
    load: unsupported,
    updateGeoData: unsupported,
    flushFakeIP: unsupported,
    flushDNSCache: unsupported,
    queryDNS: unsupported,
  },
  rules: {
    fetch: async () => ({ rules: [], providers: [] }),
    updateProvider: unsupported,
    toggleDisabled: unsupported,
  },
}
