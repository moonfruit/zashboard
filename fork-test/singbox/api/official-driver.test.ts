import { Core, core, resetCore } from '@/assembly/backend'
import { singboxDriver as driver } from '@/assembly/driver/singbox'
import { fetchProxies, proxyGroupList, proxyMap } from '@/assembly/proxies'
import { officialSingboxCaps } from '@/assembly/singbox/capabilities'
import { backendList, setActiveBackend } from '@/store/setup'
import { expect, it, vi } from 'vitest'
import { fakeShared, installRuntime } from './fake-runtime'

const node = (tag: string, urlTestTime = 0n, urlTestDelay = 0) => ({
  tag,
  type: 'direct',
  urlTestTime,
  urlTestDelay,
})

it('uses matching outbound measurements and cancels pending work on session close', async () => {
  const outboundsStream = fakeShared<{ outbounds: ReturnType<typeof node>[] }>()
  const groupsStream = fakeShared<{ group: unknown[] }>()
  const clashModeStream = fakeShared<{ mode: string }>()
  const api = {
    uRLTest: vi.fn().mockResolvedValue({}),
    getClashModeStatus: vi
      .fn()
      .mockResolvedValue({ currentMode: 'Rule', modeList: ['Rule', 'Direct'] }),
    setClashMode: vi.fn().mockResolvedValue({}),
    selectOutbound: vi.fn().mockResolvedValue({}),
    closeAllConnections: vi.fn().mockResolvedValue({}),
  }
  installRuntime({ api: () => api, outboundsStream, groupsStream, clashModeStream })
  const subscription = driver.events!.subscribe(vi.fn())
  const items = [node('a'), node('b')]
  groupsStream.emit({
    group: [{ tag: 'group', type: 'selector', selected: 'a', selectable: true, items }],
  })
  outboundsStream.emit({ outbounds: items })
  expect((await driver.proxies.fetch()).proxies.group).toMatchObject({ now: 'a', all: ['a', 'b'] })
  expect((await driver.config.fetch()).mode).toBe('Rule')
  await driver.config.patch({ mode: 'Direct' })
  expect(api.setClashMode).toHaveBeenCalledWith({ mode: 'Direct' })
  await driver.proxies.select('group', 'b')
  expect(api.selectOutbound).toHaveBeenCalledWith({ groupTag: 'group', outboundTag: 'b' })
  expect((await driver.proxies.fetch()).proxies.group.now).toBe('b')
  const lateSelection = driver.proxies.select('group', 'b')
  groupsStream.emit({
    group: [{ tag: 'group', type: 'selector', selected: 'a', selectable: true, items }],
  })
  await lateSelection
  expect((await driver.proxies.fetch()).proxies.group.now).toBe('a')
  const test = driver.proxies.testNode('a', '', 5000)
  outboundsStream.emit({ outbounds: [node('a'), node('b', 1n, 10)] })
  outboundsStream.emit({ outbounds: [node('a', 2n, 42), node('b', 1n, 10)] })
  expect(await test).toBe(42)
  const pending = driver.proxies.testNode('b', '', 5000)
  subscription.close()
  await expect(pending).rejects.toThrow()
  expect(outboundsStream.size()).toBe(0)
  expect((await driver.proxies.fetch()).proxies).toEqual({})
  await expect(driver.connections.disconnectAll({ type: 'tcp' })).rejects.toThrow()
  expect(api.closeAllConnections).not.toHaveBeenCalled()
})

it('keeps fork extensions disabled even for higher official API versions', () => {
  const caps = officialSingboxCaps(99, false)
  expect(caps.tailscale).toBe(true)
  expect(caps.tailscaleServe).toBeUndefined()
  expect(caps.ebpfDiagnostics).toBeUndefined()
  expect(caps.modeSwitch).toBe(false)
})

it('keeps the subscribed group order when a member is also a group', async () => {
  const backend = {
    uuid: 'standalone',
    type: 'sing-box' as const,
    protocol: 'http',
    host: 'localhost',
    port: '9999',
    secondaryPath: '',
    password: '',
  }
  backendList.value = [backend]
  setActiveBackend(backend.uuid)
  core.value = Core.Singbox
  const groupsStream = fakeShared<{ group: unknown[] }>()
  installRuntime({
    groupsStream,
    outboundsStream: fakeShared(),
    api: () => ({ getClashModeStatus: vi.fn().mockRejectedValue(new Error()) }),
  })
  const subscription = driver.events!.subscribe(vi.fn())
  try {
    groupsStream.emit({
      group: [
        { tag: 'default', type: 'selector', items: [node('auto'), node('2')] },
        { tag: 'auto', type: 'urltest', items: [node('a')] },
        { tag: '2', type: 'selector', items: [node('b')] },
      ],
    })
    await fetchProxies()
    expect(proxyGroupList.value).toEqual(['default', 'auto', '2'])
    expect(proxyMap.value.default?.all).toEqual(['auto', '2'])
  } finally {
    subscription.close()
    resetCore()
  }
})
