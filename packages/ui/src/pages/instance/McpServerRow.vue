<script setup lang="ts">
import type { InstanceSettingValue } from 'kuroshiro-shared'
import { BOOLEAN_SETTING_ENV_VARS } from 'kuroshiro-shared'
import { ref, watch } from 'vue'
import { updateInstanceSettings } from '@/api/instance'
import Button from '@/components/Button.vue'
import CodeBlock from '@/components/CodeBlock.vue'
import CopyValue from '@/components/CopyValue.vue'
import SettingRow from '@/components/SettingRow.vue'
import { useSaveAsChanged } from '@/components/useSaveAsChanged'
import ReadRow from '@/patterns/ReadRow.vue'
import { mcpAddress, mcpClientConfiguration, mcpClientConfigurationNote, mcpServerNote } from './mcpServerWording'
import SettingSwitch from './SettingSwitch.vue'

const props = defineProps<{
  /** The Setting as the Instance Settings were loaded. The row follows its own saves from there. */
  setting: InstanceSettingValue<boolean>
  serverUrl: string
  /** Whether the client has to send the admin password. */
  adminPasswordSet: boolean
}>()

const inForce = ref(props.setting)
const entered = ref(props.setting.value)
/** What the next save sends: a boolean overrides, `null` clears the override. */
const override = ref<boolean | null>(props.setting.override)

const save = useSaveAsChanged(async (sent: boolean | null) => {
  const answer = await updateInstanceSettings({ mcpEnabled: sent })
  inForce.value = answer.mcpEnabled
  if (override.value === sent)
    entered.value = inForce.value.value
}, override)

watch(() => props.setting, (setting) => {
  inForce.value = setting
  if (save.status !== 'saving' && save.status !== 'failed')
    entered.value = setting.value
})

function switchTo(on: boolean) {
  entered.value = on
  override.value = on
  save.commit()
}

function resetToFallback() {
  entered.value = inForce.value.fallbackValue
  override.value = null
  save.commit()
}
</script>

<template>
  <SettingRow label="MCP Server" :status="save.status" :reason="save.reason" @retry="save.retry">
    <template #default="{ control }">
      <SettingSwitch :control="control" :on="entered" :status="save.status" @switched="switchTo" />
    </template>
    <template #source>
      <template v-if="inForce.override !== null">
        Set here ·
        <Button variant="quiet" @click="resetToFallback">
          Reset to {{ inForce.fallbackValue ? 'On' : 'Off' }}
        </Button>
      </template>
      <template v-else-if="inForce.fallbackSource === 'env'">
        From <code class="variable">{{ BOOLEAN_SETTING_ENV_VARS.mcpEnabled }}</code>
      </template>
      <template v-else>
        Built-in default
      </template>
    </template>
    <template #note>
      {{ mcpServerNote(entered) }}
    </template>
  </SettingRow>
  <!-- The address answers only once the server has the switch on, so the way to connect waits for the save. -->
  <template v-if="entered && inForce.value">
    <ReadRow class="address" label="Address">
      <CopyValue :value="mcpAddress(serverUrl)" label="Copy address" />
      <template #note>
        Where a client connects. It answers only while the MCP Server is on.
      </template>
    </ReadRow>
    <ReadRow class="client-configuration" label="Client configuration">
      <CodeBlock class="configuration" :code="mcpClientConfiguration(serverUrl, adminPasswordSet)" copy copy-label="Copy configuration" />
      <template #note>
        {{ mcpClientConfigurationNote(adminPasswordSet) }}
      </template>
    </ReadRow>
  </template>
</template>

<style scoped>
@layer components {
  .variable {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
  }

  .address {
    border-top: var(--rule);
  }

  .configuration {
    max-width: var(--measure);
  }

  /* The label of a block many lines high stands at the block's first line, where a one-line value centres it. */
  @media (min-width: 821px) {
    .client-configuration {
      align-items: start;
    }

    .client-configuration :deep(.label) {
      padding-top: var(--space-3);
    }
  }
}
</style>
