<script setup lang="ts">
import type { DeviceModelRead } from 'kuroshiro-shared'
import Checkbox from '@/components/Checkbox.vue'

defineProps<{
  models: DeviceModelRead[]
  ticked: string[]
  invalid: boolean
  /** A list of limited height that scrolls inside itself. */
  scrolls?: boolean
  label: string
}>()

defineEmits<{ tick: [name: string, on: boolean] }>()
</script>

<template>
  <div class="list" :class="{ scrolls }" role="group" :aria-label="label" :tabindex="scrolls ? 0 : undefined">
    <Checkbox
      v-for="model in models"
      :key="model.name"
      :model-value="ticked.includes(model.name)"
      :invalid="invalid"
      @update:model-value="$emit('tick', model.name, $event)"
    >
      {{ model.label }}
    </Checkbox>
  </div>
</template>

<style scoped>
@layer components {
  .list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 var(--space-4);
    align-content: start;
  }

  .scrolls {
    max-height: 14rem;
    overflow-y: auto;
    padding-right: var(--space-2);
  }

  @media (max-width: 820px) {
    .list {
      grid-template-columns: minmax(0, 1fr);
    }
  }
}
</style>
