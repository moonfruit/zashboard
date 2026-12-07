import type { ProbeFailureKind, ProbeResult } from '@/helper/connectivity'
import { activeBackend, openBackendManager } from '@/store/setup'
import type { Backend } from '@/types'
import type { ProbeResult as ApiProbe } from './client'
import { applySingboxApi, probeEndpoint } from './probe'
import type { SingboxApiError } from './state'

const probeFailureKind = (error: SingboxApiError): ProbeFailureKind =>
  error === 'unimplemented' || error === 'subpath' ? 'http' : error

type Discovery =
  | Extract<ProbeResult, { ok: false }>
  | {
      ok: true
      latency: number
      version: string
      native: { runtime: typeof import('./runtime'); result: Extract<ApiProbe, { ok: true }> }
    }

export const discoverBackend = async (
  backend: Backend,
  timeout: number,
  signal?: AbortSignal,
): Promise<Discovery> => {
  const start = Date.now()
  const deadline = AbortSignal.timeout(timeout)
  const requestSignal = signal ? AbortSignal.any([deadline, signal]) : deadline
  const fail = (kind: ProbeFailureKind, message: string): Discovery => ({
    ok: false,
    kind,
    message,
    latency: Date.now() - start,
  })

  try {
    const { runtime, result } = await probeEndpoint(backend, timeout, requestSignal)
    if (!result.ok)
      return fail(
        deadline.aborted ? 'timeout' : probeFailureKind(result.error),
        'sing-box GetVersion: ' + result.error,
      )
    const version = result.info.version.trim()
    if (!version) return fail('http', 'Empty sing-box API version')
    return {
      ok: true,
      latency: Date.now() - start,
      version: version.includes('sing-box') ? version : 'sing-box ' + version,
      native: { runtime, result },
    }
  } catch (error) {
    return fail(
      deadline.aborted ? 'timeout' : 'network',
      error instanceof Error ? error.message : String(error),
    )
  }
}

let activeProbe: AbortController | undefined

export const discoverActiveVersion = async () => {
  const backend = activeBackend.value
  if (!backend) throw new Error('No active backend')
  activeProbe?.abort()
  const controller = new AbortController()
  activeProbe = controller
  const result = await discoverBackend(backend, 10000, controller.signal)
  if (controller.signal.aborted || activeBackend.value !== backend) return ''
  if (!result.ok) {
    if (result.kind === 'unauthorized') openBackendManager({ mode: 'edit', uuid: backend.uuid })
    throw new Error(result.message)
  }
  applySingboxApi(result.native.runtime, result.native.result)
  return result.version
}
