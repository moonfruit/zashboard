import type { Cap } from '../backend'
import type { SingboxVariant } from './variant'

export type SingboxApiCaps = {
  apiVersion: number
}

export const officialSingboxCaps = (
  version: number,
  hasModes: boolean,
): Partial<Record<Cap, boolean>> => ({
  officialSingboxApi: true,
  singboxApi: true,
  tools: true,
  backendEvents: true,
  modeSwitch: hasModes,
  latencyTest: true,
  nodeLatencyTest: true,
  connectionsClose: true,
  extraLogLevels: true,
  traceLogLevel: true,
  tailscale: version >= 3,
  openvpn: version >= 3,
  openconnect: version >= 3,
})

export const singboxCaps = (
  variant: SingboxVariant,
  forkOverride: boolean,
  api?: SingboxApiCaps,
): Partial<Record<Cap, boolean>> => {
  const refind = variant !== 'official'
  const apiVersion = api?.apiVersion ?? 0

  return {
    coreUpgrade: forkOverride,
    coreRestart: refind || forkOverride,
    dashboardUpgrade: true,
    reloadConfigs: refind || forkOverride,
    updateConfigs: forkOverride,
    updateGeoDatabase: forkOverride,
    syncSettings: forkOverride,
    independentLatency: true,

    traceLogLevel: true,
    extraLogLevels: true,

    customGlobalNode: true,
    logTypeFilter: true,
    logConnectionDetail: true,
    disconnectOnModeChange: true,
    modeSwitch: true,

    latencyTest: true,
    proxyProviderUpdate: refind,
    proxyProviderHealthCheck: refind,
    ruleProviders: refind,
    flushDNSCache: true,
    flushFakeIP: true,
    dnsQuery: true,
    connectionsClose: true,
    customTestUrl: true,
    nodeLatencyTest: true,

    singboxApi: !!api,
    tools: !!api,
    backendEvents: !!api,
    tailscaleServe: variant === 'moonfruit' && apiVersion >= 3,
    tailscale: !!api && apiVersion >= 3,
    openvpn: !!api && apiVersion >= 3,
    openconnect: !!api && apiVersion >= 3,
    ebpfDiagnostics: !!api && apiVersion >= 5,
  }
}
