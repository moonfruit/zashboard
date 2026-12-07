import type { Proxy } from '@/types'
import type { EventsDriver } from '../driver/types'
import type { Group, GroupItem } from './api/gen/daemon/started_service_pb'
import { hasOfficialModes, requiredRuntime } from './api/state'

let groups: Group[] = []
let nodes: GroupItem[] = []
let session: AbortController | undefined
let modeList: string[] = []
let currentMode = ''

export const modeStatus = () => ({ currentMode, modeList })

export const selectOutbound = async (groupTag: string, outboundTag: string) => {
  const snapshot = groups
  await requiredRuntime().api().selectOutbound({ groupTag, outboundTag })
  if (snapshot !== groups) return
  const index = groups.findIndex((group) => group.tag === groupTag)
  const group = groups[index]
  if (group) groups[index] = { ...group, selected: outboundTag }
}

export const officialEvents: EventsDriver = {
  subscribe(onEvent) {
    const runtime = requiredRuntime()
    const controller = new AbortController()
    session = controller
    const off = [
      runtime.groupsStream.subscribe((message) => {
        groups = [...message.group]
        onEvent('proxies.changed', undefined)
      }),
      runtime.outboundsStream.subscribe((message) => {
        nodes = message.outbounds
        onEvent('proxies.changed', undefined)
      }),
    ]
    void runtime
      .api()
      .getClashModeStatus({}, { signal: controller.signal })
      .then((status) => {
        if (controller.signal.aborted) return
        modeList = status.modeList
        hasOfficialModes.value = modeList.length > 0
        currentMode = status.currentMode
        onEvent('configs.changed', undefined)
        off.push(
          runtime.clashModeStream.subscribe((message) => {
            currentMode = message.mode
            onEvent('configs.changed', undefined)
          }),
        )
      })
      .catch(() => {})
    return {
      close() {
        controller.abort()
        off.forEach((stop) => stop())
        groups = []
        nodes = []
        modeList = []
        hasOfficialModes.value = false
        currentMode = ''
        session = undefined
      },
    }
  },
}

export const proxySnapshot = () => {
  const proxies: Record<string, Proxy> = Object.create(null)
  for (const item of [...groups.flatMap((group) => group.items), ...nodes]) {
    proxies[item.tag] = {
      name: item.tag,
      type: item.type,
      now: '',
      icon: '',
      extra: {},
      history:
        item.urlTestDelay > 0
          ? [
              {
                time: new Date(Number(item.urlTestTime) * 1000).toISOString(),
                delay: item.urlTestDelay,
              },
            ]
          : [],
    }
  }
  for (const group of groups) {
    proxies[group.tag] = {
      name: group.tag,
      type: group.type,
      now: group.selected,
      all: group.items.map((item) => item.tag),
      selectable: group.selectable,
      history: [],
      extra: {},
      icon: '',
    }
  }
  return { proxies, providers: [], groupOrder: groups.map((group) => group.tag) }
}

export const testOutbound = async (name: string, timeout: number) => {
  const runtime = requiredRuntime()
  if (!session) throw new Error('sing-box session closed')
  const signal = AbortSignal.any([session.signal, AbortSignal.timeout(timeout)])
  const targets = groups.find((group) => group.tag === name)?.items.map((item) => item.tag) ?? [
    name,
  ]
  const before = new Map(nodes.map((item) => [item.tag, item]))
  const delays: Record<string, number> = Object.create(null)
  let stop: (() => void) | undefined
  let abort: (() => void) | undefined
  const result = new Promise<Record<string, number>>((resolve, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    stop = runtime.outboundsStream.subscribe((message) => {
      for (const item of message.outbounds) {
        const previous = before.get(item.tag)
        if (
          targets.includes(item.tag) &&
          (item.urlTestTime !== (previous?.urlTestTime ?? 0n) ||
            item.urlTestDelay !== (previous?.urlTestDelay ?? 0))
        )
          delays[item.tag] = item.urlTestDelay
      }
      if (Object.keys(delays).length === targets.length) resolve(delays)
    })
  })
  try {
    await Promise.all([runtime.api().uRLTest({ outboundTag: name }, { signal }), result])
    return delays
  } finally {
    stop?.()
    if (abort) signal.removeEventListener('abort', abort)
  }
}
