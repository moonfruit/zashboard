import { officialSingboxDriver as driver } from '@/assembly/driver/singbox-official'
import { officialSingboxCaps } from '@/assembly/singbox/capabilities'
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
