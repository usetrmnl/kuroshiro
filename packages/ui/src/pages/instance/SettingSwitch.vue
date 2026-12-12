<script setup lang="ts">
import type { SaveStatus } from '@/components/useSaveAsChanged'
import Switch from '@/components/Switch.vue'

defineProps<{
  /** What `SettingRow` hands its one control: the id its label points at and what describes it. */
  control: { 'id': string, 'aria-describedby': string | undefined }
  on: boolean
  /** Where the Setting's save stands. */
  status: SaveStatus
}>()

defineEmits<{
  switched: [on: boolean]
}>()
</script>

<template>
  <Switch
    :id="control.id"
    :model-value="on"
    :saving="status === 'saving'"
    :error="status === 'failed'"
    :aria-describedby="control['aria-describedby']"
    @update:model-value="$emit('switched', $event)"
  />
  <span>{{ on ? 'On' : 'Off' }}</span>
</template>
