<script setup lang="ts">
import type { InstanceSettingValue } from 'kuroshiro-shared'
import Button from '@/components/Button.vue'

defineProps<{
  /** The Setting as it is in force. */
  setting: InstanceSettingValue<number> | InstanceSettingValue<boolean> | InstanceSettingValue<string | null>
  /** The environment variable the Setting falls back to. */
  variable: string
  /** The fallback as the row says its value: "20", "On", or "unset" for a text Setting with nothing to fall back to. */
  fallback: string
}>()

defineEmits<{
  reset: []
}>()
</script>

<template>
  <template v-if="setting.override !== null">
    Set here ·
    <Button variant="quiet" @click="$emit('reset')">
      Reset to {{ fallback }}
    </Button>
  </template>
  <template v-else-if="setting.fallbackSource === 'env'">
    From <code class="variable">{{ variable }}</code>
  </template>
  <template v-else-if="setting.fallbackValue === null">
    Not set
  </template>
  <template v-else>
    Built-in default
  </template>
</template>

<style scoped>
@layer components {
  .variable {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
  }
}
</style>
