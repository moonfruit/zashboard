<template>
  <template v-if="available">
    <div class="settings-section-label flex items-center justify-between gap-2">
      <h3>
        {{ $t('serveRules') }}<template v-if="showEndpoint"> · {{ endpointTag }}</template>
      </h3>
      <div class="text-base-content/60 flex items-center gap-3">
        <button
          type="button"
          :title="$t('refresh')"
          :aria-label="$t('refresh')"
          class="hover:text-base-content p-1"
          :disabled="busy"
          @click="refresh"
        >
          <ArrowPathIcon
            class="size-4"
            :class="{ 'animate-spin': busy }"
          />
        </button>
        <button
          type="button"
          :title="$t('serveAdd')"
          :aria-label="$t('serveAdd')"
          class="hover:text-base-content p-1 disabled:opacity-40"
          :disabled="busy || !loaded"
          @click="newRule()"
        >
          <PlusIcon class="size-4" />
        </button>
      </div>
    </div>
    <div class="settings-grid">
      <p
        v-if="error && !action"
        role="alert"
        class="setting-item text-error text-sm break-words"
      >
        {{ error }}
      </p>
      <p
        v-if="loaded && !rules.length"
        class="setting-item text-base-content/50 text-sm"
      >
        {{ $t('serveEmpty') }}
      </p>
      <button
        v-for="rule in rules"
        :key="JSON.stringify([rule.port, rule.path])"
        type="button"
        class="setting-item hover:bg-base-content/3 active:bg-base-content/5 w-full text-left transition-colors"
        :disabled="busy || !loaded || !modes.includes(rule.mode)"
        @click="begin('edit', rule)"
      >
        <span class="setting-item-label truncate">{{ ruleLabel(rule) }}</span>
        <span
          class="text-base-content/50 max-w-1/2 truncate text-sm"
          :title="rule.target"
          >{{ rule.target }}</span
        >
        <ChevronRightIcon class="text-base-content/25 size-4 shrink-0" />
      </button>
    </div>
    <DialogWrapper
      :model-value="!!action"
      :title="dialogTitle"
      @update:model-value="closeDialog"
    >
      <form
        v-if="action"
        class="grid gap-4 text-sm"
        @submit.prevent="submit"
      >
        <div
          v-if="action === 'edit' && original"
          class="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            v-if="address(original)"
            class="btn btn-sm btn-ghost"
            @click="copyAddress(original)"
          >
            {{ $t('serveCopy') }}
          </button>
          <button
            type="button"
            v-if="webMode(original.mode)"
            :disabled="busy"
            class="btn btn-sm btn-ghost"
            @click="newRule(original)"
          >
            {{ $t('serveAddPath') }}
          </button>
        </div>
        <template v-if="action !== 'delete'">
          <div class="grid grid-cols-2 gap-2">
            <label class="grid gap-1"
              >{{ $t('protocol') }}
              <select
                v-model="draft.mode"
                class="select select-sm w-full"
                :disabled="locked || busy"
                @change="changeMode"
              >
                <option
                  v-for="mode in modes"
                  :key="mode"
                  :value="mode"
                >
                  {{ modeName(mode) }}
                </option>
              </select>
            </label>
            <label class="grid gap-1"
              >{{ $t('port') }}
              <input
                v-model.number="draft.port"
                type="number"
                min="1"
                max="65535"
                required
                class="input input-sm w-full"
                :disabled="locked || busy"
              />
            </label>
          </div>
          <small
            v-if="draft.mode === Mode.TLS_TERMINATED_TCP"
            class="text-base-content/60"
            >{{ $t('serveTlsHint') }}</small
          >
          <label
            v-if="webMode(draft.mode)"
            class="grid gap-1"
            >{{ $t('servePath') }}
            <input
              v-model="draft.path"
              required
              pattern="/.*"
              class="input input-sm w-full"
              :disabled="action === 'edit' || busy"
            />
          </label>
          <label class="grid gap-1"
            >{{ $t('serveTarget') }}
            <input
              v-model.trim="draft.target"
              required
              class="input input-sm w-full"
              :disabled="busy"
              :placeholder="webMode(draft.mode) ? 'http://127.0.0.1:3000' : '127.0.0.1:2222'"
            />
            <small class="text-base-content/60">{{ $t('serveLoopback') }}</small>
          </label>
        </template>
        <p
          v-else
          class="break-all"
        >
          → {{ draft.target }}
        </p>
        <small class="text-base-content/60">{{ $t('servePersistence') }}</small>
        <p
          v-if="error"
          role="alert"
          class="text-error break-words"
        >
          {{ error }}
        </p>
        <div class="flex justify-end gap-2">
          <button
            v-if="action === 'edit' && original"
            type="button"
            class="btn btn-ghost btn-sm text-error mr-auto"
            :disabled="busy"
            @click="begin('delete', original)"
          >
            {{ $t('delete') }}
          </button>
          <button
            type="button"
            class="btn btn-sm"
            :disabled="busy"
            @click="cancel"
          >
            {{ $t('cancel') }}
          </button>
          <button
            class="btn btn-sm"
            :class="action === 'delete' ? 'btn-error' : 'btn-primary'"
            :disabled="busy"
          >
            {{ $t(action === 'delete' ? 'delete' : 'save') }}
          </button>
        </div>
      </form>
    </DialogWrapper>
  </template>
</template>

<script setup lang="ts">
import { toolErrorMessage } from '@/assembly/singbox/tools/common'
import {
  accessAddress,
  localServe,
  Mode,
  ruleConflict,
  sameServeRule,
  unsupportedServe,
  webMode,
  type ServeRule,
} from '@/assembly/singbox/tools/tailscale-serve'
import DialogWrapper from '@/components/common/DialogWrapper.vue'
import { ArrowPathIcon, ChevronRightIcon, PlusIcon } from '@heroicons/vue/24/outline'
import { showNotification } from '@/helper/notification'
import { useClipboard } from '@vueuse/core'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ endpointTag: string; dnsName: string; showEndpoint: boolean }>()
const { copy } = useClipboard()
const { t } = useI18n()
const modes = [Mode.HTTPS, Mode.HTTP, Mode.TCP, Mode.TLS_TERMINATED_TCP]
const modeName = (mode: Mode) => (mode === Mode.TLS_TERMINATED_TCP ? 'TLS' : Mode[mode])
const address = (rule: ServeRule) => accessAddress(props.dnsName, rule)
const copyAddress = async (rule: ServeRule) => {
  await copy(address(rule))
  showNotification({ content: 'copySuccess', type: 'alert-success', timeout: 2000 })
}
const controller = new AbortController()
const service = localServe(props.endpointTag, controller.signal)
const available = ref(false)
const busy = ref(false)
const loaded = ref(false)
const error = ref('')
const rules = ref<ServeRule[]>([])
const action = ref<'add' | 'edit' | 'delete'>()
const emptyRule = (): ServeRule => ({ mode: Mode.HTTPS, port: 443, path: '/', target: '' })
const draft = ref(emptyRule())
const locked = ref(false)
const original = ref<ServeRule>()
const ruleLabel = (rule: ServeRule) => `${modeName(rule.mode)} · ${rule.port} ${rule.path}`.trim()
const dialogTitle = computed(() =>
  action.value === 'delete'
    ? t('serveRemove', { listener: ruleLabel(draft.value) })
    : t(action.value === 'edit' ? 'serveEdit' : 'serveAdd'),
)
const closeDialog = (open: boolean | undefined) => {
  if (!open && !busy.value) cancel()
}

const read = async (changed = false) => {
  try {
    rules.value = await service.list()
    loaded.value = available.value = true
  } catch (cause) {
    loaded.value = false
    available.value = !unsupportedServe(cause)
    error.value = (changed ? t('serveChanged') + ' ' : '') + toolErrorMessage(cause)
  }
}
const refresh = async () => {
  busy.value = true
  error.value = ''
  await read()
  busy.value = false
}
const newRule = (base?: ServeRule) => {
  draft.value = base ? { mode: base.mode, port: base.port, target: '', path: '' } : emptyRule()
  original.value = undefined
  locked.value = !!base
  error.value = ''
  action.value = 'add'
}
const begin = (kind: 'edit' | 'delete', rule: ServeRule) => {
  draft.value = { mode: rule.mode, port: rule.port, path: rule.path, target: rule.target }
  original.value = rule
  locked.value = true
  error.value = ''
  action.value = kind
}
const changeMode = () => {
  draft.value.path = webMode(draft.value.mode) ? '/' : ''
  if (draft.value.mode === Mode.HTTPS) draft.value.port = 443
  if (draft.value.mode === Mode.HTTP) draft.value.port = 80
}
const cancel = () => {
  action.value = undefined
  error.value = ''
}
const submit = async () => {
  if (busy.value || !action.value) return
  busy.value = true
  error.value = ''
  try {
    const latest = await service.list()
    rules.value = latest
    if (action.value === 'add' && ruleConflict(latest, draft.value)) {
      error.value = t('serveConflict')
      return
    }
    const previous = original.value
    if (previous && !latest.some((rule) => sameServeRule(rule, previous))) {
      action.value = undefined
      error.value = t('serveStale')
      return
    }
    if (action.value === 'delete') await service.remove(draft.value)
    else await service.set(draft.value)
    action.value = undefined
    if (!controller.signal.aborted) await read(true)
  } catch (cause) {
    error.value = toolErrorMessage(cause)
  } finally {
    busy.value = false
  }
}
onMounted(refresh)
onBeforeUnmount(() => controller.abort())
</script>
