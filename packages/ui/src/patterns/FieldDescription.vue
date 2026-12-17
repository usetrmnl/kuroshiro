<script setup lang="ts">
import { computed } from 'vue'
import { describeField } from './fieldDescription'

/** A Plugin Field's description as TRMNL wrote it: its text, with the links it holds, and no markup shown. */
const props = defineProps<{ description: string }>()

const parts = computed(() => describeField(props.description))
</script>

<template>
  <template v-for="(part, index) in parts" :key="index">
    <a v-if="part.href" :href="part.href" target="_blank" rel="noopener noreferrer">{{ part.text }}</a>
    <template v-else>
      {{ part.text }}
    </template>
  </template>
</template>
