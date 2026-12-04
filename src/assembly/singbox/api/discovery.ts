import type { ProbeFailureKind, ProbeResult } from '@/helper/connectivity'
import { activeBackend, openBackendManager } from '@/store/setup'
import type { Backend } from '@/types'
import { detectSingboxVariant } from '../variant'
import type { ProbeResult as ApiProbe } from './client'
import { endpointOf } from './endpoint'
import { applySingboxApi } from './probe'
import { standalone } from './state'

type Discovery =
  | Extract<ProbeResult, { ok: false }>
  | {
      ok: true
      latency: number
      version: string
      native?: { runtime: typeof import('./runtime'); result: Extract<ApiProbe, { ok: true }> }
    }

export const discoverBackend = async (
  backend: Backend,
  timeout: number,
  signal?: AbortSignal,
): Promise<Discovery> => {
  const start = Date.now()
  const deadline = AbortSignal.timeout(timeout)
  const requestSignal = signal ? AbortSignal.any([deadline, signal]) : deadline
  const endpoint = endpointOf(backend)
  const fail = (kind: ProbeFailureKind, message: string): Discovery => ({
    ok: false,
    kind,
    message,
    latency: Date.now() - start,
  })

  try {
    const response = await fetch(endpoint.baseUrl + '/version', {
      redirect: 'manual',
      signal: requestSignal,
      headers: backend.password ? { Authorization: 'Bearer ' + backend.password } : {},
    })
    if (response.status === 404 || response.type === 'opaqueredirect') {
      const runtime = await import('./runtime')
      const result = await runtime.probe(endpoint, timeout, requestSignal)
      if (!result.ok)
        return fail(
          result.error === 'unimplemented' || result.error === 'subpath' ? 'http' : result.error,
          'sing-box GetVersion: ' + result.error,
        )
      const version = result.info.version.trim()
      if (!version || detectSingboxVariant(version) !== 'official')
        return fail('http', 'Expected an official sing-box API version')
      return {
        ok: true,
        latency: Date.now() - start,
        version: version.includes('sing-box') ? version : 'sing-box ' + version,
        native: { runtime, result },
      }
    }
    if (!response.ok)
      return fail(
        [401, 403].includes(response.status) ? 'unauthorized' : 'http',
        'HTTP ' + response.status,
      )
    const data = await response.json().catch(() => null)
    if (typeof data?.version !== 'string' || !data.version.trim())
      return fail('http', 'Invalid Clash API version response')
    return { ok: true, latency: Date.now() - start, version: data.version }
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
  if (result.native) {
    standalone.value = true
    applySingboxApi(result.native.runtime, result.native.result)
  }
  return result.version
}
