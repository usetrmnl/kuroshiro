<script setup lang="ts">
import type { InstanceSettingsResponse, TextSettingKey } from 'kuroshiro-shared'
import { computed, ref, shallowRef, watch } from 'vue'
import { listAssistantModels } from '@/api/assistant'
import { updateInstanceSettings } from '@/api/instance'
import { useInstanceFacts } from '@/reads/sharedReads'
import AssistantApiKeyRow from './AssistantApiKeyRow.vue'
import AssistantConnectionRow from './AssistantConnectionRow.vue'
import AssistantTextRow from './AssistantTextRow.vue'
import { ASSISTANT_BASE_URL_NOTE, ASSISTANT_MODEL_NOTE, assistantNote, WHAT_LEAVES_THE_INSTANCE } from './assistantWording'

type ProviderSettings = Pick<InstanceSettingsResponse, TextSettingKey>

const props = defineProps<{
  /** The Instance Settings as they were loaded. The section follows its own saves from there. */
  settings: ProviderSettings
}>()

const inForce = shallowRef<ProviderSettings>(props.settings)
watch(() => props.settings, (settings) => {
  inForce.value = settings
})

const model = computed(() => inForce.value.assistantModel.value)
const on = computed(() => Boolean(inForce.value.assistantBaseUrl.value && model.value))

// The shell shows the Assistant's entry by the Instance facts, which are otherwise read once.
const facts = useInstanceFacts()
watch(on, () => facts.reload())

const models = shallowRef<string[]>([])
let asked = 0

/** The list is asked by the API with the saved base URL and key, so it is asked again when either was saved. A provider without one leaves a plain field. */
async function suggestModels() {
  const ask = ++asked
  const answer = inForce.value.assistantBaseUrl.value
    ? await listAssistantModels().catch(() => ({ models: [] }))
    : { models: [] }
  if (ask === asked)
    models.value = answer.models
}
suggestModels()

const saves = ref(0)
const underWay = new Set<Promise<unknown>>()

function write(key: TextSettingKey, override: string | null) {
  const saving = updateInstanceSettings({ [key]: override }).then((answer) => {
    inForce.value = { ...inForce.value, [key]: answer[key] }
    saves.value++
    // Another address is another provider, whose models the last one's list does not name.
    if (key === 'assistantBaseUrl')
      models.value = []
    if (key !== 'assistantModel')
      suggestModels()
    return answer[key]
  })
  underWay.add(saving)
  saving.catch(() => {}).finally(() => underWay.delete(saving))
  return saving
}

const writeBaseUrl = (override: string | null) => write('assistantBaseUrl', override)
const writeModel = (override: string | null) => write('assistantModel', override)
const writeApiKey = (override: string | null) => write('assistantApiKey', override)

async function settled() {
  await Promise.allSettled([...underWay])
}
</script>

<template>
  <AssistantTextRow
    label="Base URL"
    :setting="inForce.assistantBaseUrl"
    setting-key="assistantBaseUrl"
    :write="writeBaseUrl"
    placeholder="https://api.openai.com/v1"
    inputmode="url"
  >
    <template #note>
      {{ ASSISTANT_BASE_URL_NOTE }}
    </template>
  </AssistantTextRow>
  <AssistantTextRow
    label="Model"
    :setting="inForce.assistantModel"
    setting-key="assistantModel"
    :write="writeModel"
    :suggestions="models"
  >
    <template #note>
      {{ ASSISTANT_MODEL_NOTE }}
    </template>
  </AssistantTextRow>
  <AssistantApiKeyRow :setting="inForce.assistantApiKey" :write="writeApiKey" />
  <AssistantConnectionRow v-if="on && model" class="connection" :model="model" :saves="saves" :settled="settled" />
  <p class="under">
    {{ assistantNote(on) }}
  </p>
  <p class="under">
    {{ WHAT_LEAVES_THE_INSTANCE }}
  </p>
</template>

<style scoped>
@layer components {
  .connection {
    border-top: var(--rule);
  }

  .under {
    max-width: var(--measure);
    margin-top: var(--space-3);
    color: var(--color-ink-soft);
    text-wrap: pretty;
  }
}
</style>
