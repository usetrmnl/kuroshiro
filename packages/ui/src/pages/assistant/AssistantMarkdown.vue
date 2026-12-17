<script setup lang="ts">
import { computed } from 'vue'
import { renderMarkdown } from './markdown'

const props = defineProps<{
  /** A reply as the model wrote it, whole or as far as it has arrived. */
  text: string
}>()

const html = computed(() => renderMarkdown(props.text))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- sanitised by renderMarkdown -->
  <div class="markdown" v-html="html" />
</template>

<style scoped>
@layer components {
  .markdown {
    max-width: var(--measure);
    overflow-wrap: anywhere;
  }

  .markdown :deep(> * + *) {
    margin-top: var(--space-3);
  }

  .markdown :deep(:is(h1, h2, h3, h4, h5, h6)) {
    margin-top: var(--space-5);
    font-weight: var(--weight-semibold);
    font-size: var(--text-md);
  }

  .markdown :deep(:is(ul, ol)) {
    padding-left: var(--space-6);
  }

  .markdown :deep(ul) {
    list-style: square;
  }

  .markdown :deep(ol) {
    list-style: decimal;
  }

  .markdown :deep(li + li) {
    margin-top: var(--space-1);
  }

  .markdown :deep(a) {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .markdown :deep(code) {
    font-size: var(--text-sm);
    font-family: var(--font-mono);
  }

  .markdown :deep(pre) {
    padding: var(--space-3) var(--space-4);
    overflow-x: auto;
    border: var(--rule);
    border-radius: var(--radius);
    background: var(--color-wash);
    overflow-wrap: normal;
  }

  .markdown :deep(blockquote) {
    padding-left: var(--space-4);
    border-left: var(--rule-heavy);
    color: var(--color-ink-soft);
  }

  .markdown :deep(hr) {
    border: 0;
    border-top: var(--rule);
  }

  .markdown :deep(table) {
    display: block;
    max-width: 100%;
    overflow-x: auto;
    border-collapse: collapse;
    overflow-wrap: normal;
  }

  .markdown :deep(:is(th, td)) {
    min-width: 6ch;
    padding: var(--space-2) var(--space-3);
    border-bottom: var(--rule);
    text-align: left;
  }

  .markdown :deep(th) {
    font-weight: var(--weight-semibold);
  }
}
</style>
