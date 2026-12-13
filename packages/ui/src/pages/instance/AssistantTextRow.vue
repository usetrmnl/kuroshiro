<script setup lang="ts">
import type { InstanceSettingValue, TextSettingKey } from 'kuroshiro-shared'
import { MAX_TEXT_SETTING_LENGTH, TEXT_SETTING_ENV_VARS } from 'kuroshiro-shared'
import { nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import SettingRow from '@/components/SettingRow.vue'
import TextInput from '@/components/TextInput.vue'
import { useSaveAsChanged } from '@/components/useSaveAsChanged'
import { UNSET } from './assistantWording'
import SettingSource from './SettingSource.vue'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  label: string
  /** The Setting as it is in force. */
  setting: InstanceSettingValue<string | null>
  settingKey: TextSettingKey
  /** Saves the override, or clears it with `null`, and answers the Setting as it then is. */
  write: (override: string | null) => Promise<InstanceSettingValue<string | null>>
  /** Values the field offers. They never restrict what is typed. */
  suggestions?: string[]
}>()

defineSlots<{
  note: () => unknown
}>()

const suggestionsId = useId()
const field = useTemplateRef('field')

const entered = ref(props.setting.value ?? '')
/** What the next save sends: text overrides, `null` clears the override. */
const override = ref<string | null>(props.setting.override)

// A field the admin has not touched follows a value that changed under it.
watch(() => props.setting.value, (next, previous) => {
  if (entered.value.trim() === (previous ?? ''))
    entered.value = next ?? ''
})

const save = useSaveAsChanged(async (sent: string | null) => {
  const shown = sent ?? props.setting.fallbackValue ?? ''
  const answer = await props.write(sent)
  if (entered.value.trim() === shown)
    entered.value = answer.value ?? ''
}, override)

function clearOverride() {
  entered.value = props.setting.fallbackValue ?? ''
  override.value = null
  save.commit()
}

function takeBack() {
  entered.value = props.setting.value ?? ''
  save.reset()
}

/** What the field holds when there is nothing to save: the value in force, or the one a save under way is about to put in force. */
function settledText() {
  return save.status === 'saving'
    ? override.value ?? props.setting.fallbackValue ?? ''
    : props.setting.value ?? ''
}

function saveEntered() {
  const text = entered.value.trim()
  if (text === settledText() && save.status !== 'failed')
    return
  // An emptied field is the Setting without an override: there is no saving "nothing" over an environment variable.
  if (!text)
    return props.setting.override === null && save.status !== 'saving' ? takeBack() : clearOverride()
  override.value = text
  save.commit()
}

async function resetToFallback() {
  clearOverride()
  // The button leaves with the override. The field takes the focus once it holds the fallback, so leaving it saves nothing.
  await nextTick()
  field.value?.$el.querySelector('input')?.focus()
}
</script>

<template>
  <SettingRow :label="label" :status="save.status" :reason="save.reason" @retry="save.retry">
    <template #default="{ control }">
      <TextInput
        ref="field"
        v-model="entered"
        v-bind="{ ...$attrs, ...control }"
        class="text"
        autocomplete="off"
        spellcheck="false"
        :maxlength="MAX_TEXT_SETTING_LENGTH"
        :list="suggestions?.length ? suggestionsId : undefined"
        @commit="saveEntered"
      />
      <datalist v-if="suggestions?.length" :id="suggestionsId">
        <option v-for="suggestion in suggestions" :key="suggestion" :value="suggestion" />
      </datalist>
    </template>
    <template #source>
      <SettingSource :setting="setting" :variable="TEXT_SETTING_ENV_VARS[settingKey]" :fallback="setting.fallbackValue ?? UNSET" @reset="resetToFallback" />
    </template>
    <template #note>
      <slot name="note" />
    </template>
  </SettingRow>
</template>

<style scoped>
@layer components {
  :deep(.text) {
    width: 20rem;
    max-width: 100%;
  }
}
</style>
