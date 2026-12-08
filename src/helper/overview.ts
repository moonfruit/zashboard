import type { IPInfo } from '@/api/geoip'
import type { EarthOriginAPI, IPCheckAPI } from '@/assembly/overview-fork/ip-check'
import { ref } from 'vue'

export type IPCheckResult = {
  api: IPCheckAPI | null
  ip: string[]
  ipWithPrivacy: string[]
  info: IPInfo | null
}

export const ipCheckPrimaryResult = ref<IPCheckResult>({
  api: null,
  ip: [],
  ipWithPrivacy: [],
  info: null,
})
export const ipCheckSecondaryResult = ref<IPCheckResult>({
  api: null,
  ip: [],
  ipWithPrivacy: [],
  info: null,
})

export const getCachedPublicIPInfo = (api: EarthOriginAPI) =>
  [ipCheckPrimaryResult.value, ipCheckSecondaryResult.value].find(
    (result) => result.api === api && result.info,
  )?.info ?? null

export const baiduLatency = ref<number[]>([])
export const githubLatency = ref<number[]>([])
export const youtubeLatency = ref<number[]>([])
export const cloudflareLatency = ref<number[]>([])
