<script setup lang="ts">
import type { InstanceSettingValue } from 'kuroshiro-shared'
import { MAX_TEXT_SETTING_LENGTH, TEXT_SETTING_ENV_VARS } from 'kuroshiro-shared'
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import SecretField from '@/components/SecretField.vue'
import SettingRow from '@/components/SettingRow.vue'
import { useSaveAsChanged } from '@/components/useSaveAsChanged'
import { assistantApiKeyNote, ENVIRONMENT_KEY, UNSET } from './assistantWording'
import SettingSource from './SettingSource.vue'

const props = defineProps<{
  /** The Setting as it is in force. The API answers a key as the Redaction Sentinel, so all it tells is whether there is one. */
  setting: InstanceSettingValue<string | null>
  /** Saves a new key, or clears the override with `null`, and answers the Setting as it then is. */
  write: (override: string | null) => Promise<InstanceSettingValue<string | null>>
}>()

const field = useTemplateRef('field')

/** The new key as typed. A stored key is never put here. */
const key = ref('')
const sending = ref<string | null>(null)
// Enter and the blur that follows it are one entry of the key, not two.
let offered = ''

const stored = computed(() => props.setting.value !== null)

function focusField() {
  const root: HTMLElement | undefined = field.value?.$el
  const target = root?.matches('input') ? root : root?.querySelector('button')
  target?.focus()
}

const save = useSaveAsChanged(async (sent: string | null) => {
  await props.write(sent)
  if (sent !== null && key.value.trim() !== sent)
    return
  const root: HTMLElement | undefined = field.value?.$el
  const heldTheFocus = Boolean(root?.contains(document.activeElement))
  // The server has the key: the field goes back to saying only that one is set.
  key.value = ''
  offered = ''
  // The field that was typed in gives way to the stored mark, and "Reset" left with the override: the focus goes to what stands there now.
  if (heldTheFocus || sent === null) {
    await nextTick()
    focusField()
  }
}, sending)

function saveKey() {
  const typed = key.value.trim()
  if (!typed) {
    offered = ''
    if (save.status === 'failed')
      save.reset()
    return
  }
  if (typed === offered)
    return
  offered = typed
  sending.value = typed
  save.commit()
}

function resetToFallback() {
  key.value = ''
  offered = ''
  sending.value = null
  save.commit()
}
</script>

<template>
  <SettingRow label="API key" :status="save.status" :reason="save.reason" @retry="save.retry">
    <template #default="{ control }">
      <SecretField
        ref="field"
        v-model="key"
        v-bind="control"
        class="key"
        :stored="stored"
        :maxlength="MAX_TEXT_SETTING_LENGTH"
        replace-label="Replace API key"
        @blur="saveKey"
        @keydown.enter="saveKey"
      />
    </template>
    <template #source>
      <SettingSource
        :setting="setting"
        :variable="TEXT_SETTING_ENV_VARS.assistantApiKey"
        :fallback="setting.fallbackValue === null ? UNSET : ENVIRONMENT_KEY"
        @reset="resetToFallback"
      />
    </template>
    <template #note>
      {{ assistantApiKeyNote(stored) }}
    </template>
  </SettingRow>
</template>

<style scoped>
@layer components {
  :deep(.key) {
    width: 20rem;
    max-width: 100%;
  }
}
</style>
