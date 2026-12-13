<script setup lang="ts">
import type { UIMessage } from 'ai'
import type { ToolCallPart, ToolCallStory } from './toolCalls'
import { isToolUIPart } from 'ai'
import { computed } from 'vue'
import AssistantMarkdown from './AssistantMarkdown.vue'
import AssistantToolCall from './AssistantToolCall.vue'
import { toolCallStory } from './toolCalls'

const props = defineProps<{
  message: UIMessage
  /** The Plugins the conversation's tools have named, by id. */
  pluginNames: Map<string, string>
  renderImageOf: (call: ToolCallPart) => string | undefined
  /** This message's turn is still under way. */
  turnRunning: boolean
}>()

type ShownPart = { key: string, story: ToolCallStory, text?: never } | { key: string, text: string, story?: never }

const fromAdmin = computed(() => props.message.role === 'user')

/** What of a message is shown: its text and its tool calls, in the order they came. A model's reasoning and the marks between steps are not. */
const shown = computed(() => props.message.parts.flatMap((part, index): ShownPart[] => {
  if (isToolUIPart(part))
    return [{ key: part.toolCallId, story: toolCallStory(part, props.pluginNames, props.turnRunning, props.renderImageOf) }]
  return part.type === 'text' && part.text.trim() ? [{ key: `text-${index}`, text: part.text }] : []
}))
</script>

<template>
  <article v-if="shown.length > 0" class="message" :class="{ 'from-admin': fromAdmin }">
    <h2 class="who">
      {{ fromAdmin ? 'You' : 'Assistant' }}
    </h2>
    <template v-for="part in shown" :key="part.key">
      <AssistantToolCall v-if="part.story" :story="part.story" />
      <p v-else-if="fromAdmin" class="said">
        {{ part.text }}
      </p>
      <AssistantMarkdown v-else :text="part.text" />
    </template>
  </article>
</template>

<style scoped>
@layer components {
  .message {
    display: grid;
    /* A line of code longer than the column scrolls inside its block and does not widen the page. */
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    padding-block: var(--space-5);
    border-bottom: var(--rule);
  }

  .who {
    color: var(--color-ink-soft);
    font-weight: var(--weight-semibold);
    font-size: var(--text-sm);
  }

  .said {
    max-width: var(--measure);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
}
</style>
