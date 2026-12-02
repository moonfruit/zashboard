import { Code, ConnectError, createClient } from '@connectrpc/connect'
import { activeEndpoint, serviceTransport } from '../api/client'
import {
  TailscaleServeRule_Mode as Mode,
  TailscaleServeService,
  type TailscaleServeRule,
} from '../api/gen/daemon/tailscale_serve_pb'

export { Mode }
export type ServeRule = Pick<TailscaleServeRule, 'mode' | 'port' | 'path' | 'target'>

export const webMode = (mode: Mode) => mode === Mode.HTTP || mode === Mode.HTTPS

export const removal = (endpointTag: string, rule: ServeRule) => ({
  endpointTag,
  port: rule.port,
  path: webMode(rule.mode) ? rule.path || '/' : '',
})

export const accessAddress = (dnsName: string, rule: ServeRule) => {
  const host = dnsName.replace(/\.$/, '')
  if (!host) return ''
  if (!webMode(rule.mode)) return `${host}:${rule.port}`
  const secure = rule.mode === Mode.HTTPS
  const port = rule.port === (secure ? 443 : 80) ? '' : `:${rule.port}`
  return `${secure ? 'https' : 'http'}://${host}${port}${rule.path || '/'}`
}

export const sameServeRule = (a: ServeRule, b: ServeRule) =>
  a.mode === b.mode && a.port === b.port && a.path === b.path && a.target === b.target

export const ruleConflict = (rules: ServeRule[], draft: ServeRule) =>
  rules.some(
    (rule) =>
      rule.port === draft.port &&
      (rule.mode !== draft.mode ||
        !webMode(rule.mode) ||
        rule.path.replace(/\/$/, '') === draft.path.replace(/\/$/, '')),
  )

export const unsupportedServe = (error: unknown) =>
  ConnectError.from(error).code === Code.Unimplemented

export const localServe = (endpointTag: string, signal: AbortSignal) => {
  const client = createClient(TailscaleServeService, serviceTransport(activeEndpoint()))
  const options = { signal, timeoutMs: 10000 }
  return {
    list: async () => (await client.listTailscaleServe({ endpointTag }, options)).rules,
    set: (rule: ServeRule) => client.setTailscaleServe({ endpointTag, rule }, options),
    remove: (rule: ServeRule) => client.removeTailscaleServe(removal(endpointTag, rule), options),
  }
}
