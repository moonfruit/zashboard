import { getUrlFromBackend } from '@/helper/utils'
import type { Backend } from '@/types'

export type SingboxEndpoint = {
  baseUrl: string
  secret: string
}

export const endpointOf = (
  backend: Pick<Backend, 'protocol' | 'host' | 'port' | 'password'> & { secondaryPath?: string },
): SingboxEndpoint => ({
  baseUrl: getUrlFromBackend(backend).replace(/\/+$/, ''),
  secret: backend.password,
})

export const websocketUrl = (endpoint: SingboxEndpoint, service: string, method: string) =>
  `${endpoint.baseUrl.replace(/^http/, 'ws')}/${service}/${method}`
