<template>
  <template v-if="visible">
    <div class="settings-section-label">{{ $t('networkInfo') }}</div>
    <div class="settings-grid">
      <SettingItem :setting-key="settingKey">
        <label
          class="setting-item-label"
          :for="inputId"
        >
          {{ $t('ipCheckEndpointNote') }}
        </label>
        <div class="flex min-w-0 flex-col gap-2">
          <SelectInput
            v-model="endpoint"
            class="select-sm w-full"
            :aria-label="$t('IPInfoAPI')"
            :options="ipCheckAPIOptions"
          />
          <input
            :id="inputId"
            v-model.trim="ipCheckEndpointNotes[endpoint]"
            class="input input-sm w-full"
            type="text"
          />
        </div>
      </SettingItem>
    </div>
  </template>
</template>

<script setup lang="ts">
import {
  ipCheckAPIOptions,
  ipCheckEndpointNotes,
  type IPCheckAPI,
} from '@/assembly/overview-fork/ip-check'
import SelectInput from '@/components/common/SelectInput.vue'
import SettingItem from '@/components/settings/SettingItem.vue'
import { useIsSettingVisible } from '@/composables/use-setting-visibility'
import { OVERVIEW_ITEM_KEYS } from '@/config/settings-items'
import { ipCheckPrimaryAPI } from '@/store/settings'
import { ref, useId } from 'vue'

const settingKey = OVERVIEW_ITEM_KEYS.ipCheckEndpointNote
const visible = useIsSettingVisible(settingKey)
const endpoint = ref<IPCheckAPI>(ipCheckPrimaryAPI.value)
const inputId = useId()
</script>
