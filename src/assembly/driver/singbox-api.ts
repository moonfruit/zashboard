import type { ClashMode } from '@/assembly/singbox/api/gen/daemon/started_service_pb'
import { requiredRuntime as runtime } from '@/assembly/singbox/api/state'
import { createChangeDetector, groupsSignature } from '@/assembly/singbox/events'
import { singboxDriver } from './singbox'
import { grpcOperations } from './singbox-grpc'
import type { Driver } from './types'

export const singboxApiDriver: Driver = {
  ...singboxDriver,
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
  metrics: { ...singboxDriver.metrics, ...grpcOperations.metrics },
  logs: grpcOperations.logs,
  connections: {
    ...singboxDriver.connections,
    ...grpcOperations.connections,
    disconnectAll: (filter) =>
      filter
        ? singboxDriver.connections.disconnectAll(filter)
        : grpcOperations.connections.disconnectAll(),
  },
}
