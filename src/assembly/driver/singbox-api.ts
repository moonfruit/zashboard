import type { ClashMode } from '@/assembly/singbox/api/gen/daemon/started_service_pb'
import { requiredRuntime as runtime } from '@/assembly/singbox/api/state'
import { createChangeDetector, groupsSignature } from '@/assembly/singbox/events'
import { singboxClashDriver } from './singbox-clash'
import { grpcOperations } from './singbox-grpc'
import type { Driver } from './types'

export const singboxApiDriver: Driver = {
  ...singboxClashDriver,
  events: {
    subscribe: (onEvent) => {
      const groupsChanged = createChangeDetector(groupsSignature)
      const modeChanged = createChangeDetector((mode: ClashMode) => mode.mode.toLowerCase())
      const offGroups = runtime().groupsStream.subscribe((groups) => {
        if (groupsChanged(groups)) onEvent('proxies.changed', undefined)
      })
      const offMode = runtime().clashModeStream.subscribe((mode) => {
        if (modeChanged(mode)) onEvent('configs.changed', undefined)
      })

      return {
        close: () => {
          offGroups()
          offMode()
        },
      }
    },
  },
  metrics: { ...singboxClashDriver.metrics, ...grpcOperations.metrics },
  logs: grpcOperations.logs,
  connections: {
    ...singboxClashDriver.connections,
    ...grpcOperations.connections,
    disconnectAll: (filter) =>
      filter
        ? singboxClashDriver.connections.disconnectAll(filter)
        : grpcOperations.connections.disconnectAll(),
  },
}
