import { activeBackend } from '@/store/setup'
import { computed, ref, shallowRef } from 'vue'

export type SingboxApiInfo = {
  version: string
  apiVersion: number
}

export type SingboxApiError = 'unauthorized' | 'unimplemented' | 'timeout' | 'network' | 'subpath'

export type SingboxRuntime = {
  startedAt: number
  goroutines: number
  connectionsIn: number
  connectionsOut: number
}

export const hasOfficialModes = ref(false)
export const standalone = computed(() => activeBackend.value?.type === 'sing-box')
export const singboxApi = shallowRef<SingboxApiInfo>()
export const singboxApiError = ref<SingboxApiError>()
export const singboxRuntime = ref<SingboxRuntime>()
export const singboxApiModule = shallowRef<typeof import('./runtime')>()

export const resetSingboxApi = () => {
  hasOfficialModes.value = false
  singboxApi.value = undefined
  singboxApiError.value = undefined
  singboxRuntime.value = undefined
}

export const requiredRuntime = () => {
  const runtime = singboxApiModule.value
  if (!runtime) throw new Error('sing-box API is not loaded')
  return runtime
}
