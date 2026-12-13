<script setup lang="ts">
import type { ToolCallStory } from './toolCalls'
import { RouterLink } from 'vue-router'
import Icon from '@/components/Icon.vue'
import LoadingMark from '@/components/LoadingMark.vue'
import Plate from '@/components/Plate.vue'

defineProps<{
  story: ToolCallStory
}>()
</script>

<template>
  <div class="tool-call">
    <p class="line">
      <LoadingMark v-if="story.state === 'running'" class="mark" decorative />
      <Icon v-else :name="story.state === 'done' ? 'check' : 'problem'" class="mark" />
      <span>
        {{ story.words }}
        <template v-if="story.plugin">
          <RouterLink v-if="story.plugin.to" class="plugin" :to="story.plugin.to">{{ story.plugin.name }}</RouterLink>
          <b v-else class="plugin">{{ story.plugin.name }}</b>
        </template>
      </span>
    </p>
    <pre v-if="story.detail" class="detail">{{ story.detail }}</pre>
    <div v-if="story.image" class="render">
      <Plate :src="story.image" :name="`${story.plugin?.name ?? 'The Plugin'} as rendered`" />
    </div>
  </div>
</template>

<style scoped>
@layer components {
  .tool-call {
    padding: var(--space-3) var(--space-4);
    border: var(--rule);
    border-radius: var(--radius);
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
    font-size: var(--text-sm);
  }

  .mark {
    flex: none;
    align-self: center;
  }

  .plugin {
    font-weight: var(--weight-semibold);
  }

  a.plugin {
    text-underline-offset: 3px;
  }

  .detail {
    margin-top: var(--space-3);
    padding: var(--space-3) var(--space-4);
    background: var(--color-wash);
    font-size: var(--text-sm);
    font-family: var(--font-mono);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .render {
    max-width: 25rem;
    margin-top: var(--space-3);
  }
}
</style>
