import { TailscaleServeRule_Mode as Mode } from '@/assembly/singbox/api/gen/daemon/tailscale_serve_pb'
import {
  accessAddress,
  removal,
  ruleConflict,
  sameServeRule,
} from '@/assembly/singbox/tools/tailscale-serve'
import { describe, expect, it } from 'vitest'

const web = { mode: Mode.HTTPS, port: 443, path: '/', target: 'http://localhost:8000' }
const tcp = { mode: Mode.TCP, port: 8443, path: '', target: '[::1]:443' }

describe('local Tailscale Serve rules', () => {
  it('always scopes web removal to its mount, including the root', () => {
    expect(removal('home', web)).toEqual({ endpointTag: 'home', port: 443, path: '/' })
    expect(removal('home', { ...web, path: '' }).path).toBe('/')
    expect(removal('home', tcp).path).toBe('')
  })

  it('distinguishes the public address from the backend target', () => {
    expect(accessAddress('home.example.ts.net.', web)).toBe('https://home.example.ts.net/')
    expect(accessAddress('home.example.ts.net.', tcp)).toBe('home.example.ts.net:8443')
    expect(accessAddress('', web)).toBe('')
  })

  it('detects a replaced listener before modifying a previously displayed rule', () => {
    expect(sameServeRule(web, { ...web })).toBe(true)
    expect(sameServeRule(web, { ...web, target: 'http://localhost:9999' })).toBe(false)
    expect(sameServeRule(tcp, { ...tcp, mode: Mode.TLS_TERMINATED_TCP })).toBe(false)
  })

  it('protects existing listeners, paths and trailing slash aliases on create', () => {
    const rules = [web, { ...web, path: '/app/' }, tcp]
    expect(ruleConflict(rules, web)).toBe(true)
    expect(ruleConflict(rules, { ...web, path: '/app' })).toBe(true)
    expect(ruleConflict(rules, { ...web, mode: Mode.HTTP, path: '/other' })).toBe(true)
    expect(ruleConflict(rules, tcp)).toBe(true)
    expect(ruleConflict(rules, { ...web, path: '/other' })).toBe(false)
  })
})
