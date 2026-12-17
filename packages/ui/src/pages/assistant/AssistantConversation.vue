<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref, useTemplateRef, watch } from 'vue'
import Button from '@/components/Button.vue'
import Notice from '@/components/Notice.vue'
import Textarea from '@/components/Textarea.vue'
import LoadingLine from '@/patterns/LoadingLine.vue'
import AssistantMessage from './AssistantMessage.vue'
import { EXAMPLE_PROMPTS, TURN_ENDED, WHAT_THE_ASSISTANT_DOES, WRITES_ARE_NOT_CONFIRMED } from './assistantWording'
import { useConversation } from './conversation'
import { useFollowNewest } from './followNewest'
import { pluginNamesIn, repeatable, toolCallsIn } from './toolCalls'

const conversation = useConversation()
const { messages, running, failure, closingNote, outcome, draft } = conversation

const pluginNames = computed(() => pluginNamesIn(toolCallsIn(messages.value)))
const lastMessage = computed(() => messages.value.at(-1))

useFollowNewest(messages)

const composer = useTemplateRef('composer')

const focusInput = () => composer.value?.querySelector('textarea')?.focus()

function send() {
  focusInput()
  const text = draft.value.trim()
  if (running.value || !text)
    return
  conversation.send(text)
  draft.value = ''
}

function stop() {
  conversation.stop()
  focusInput()
}

function retry() {
  conversation.retry()
  focusInput()
}

/*
"Stop" and "Send" take each other's place, so the one that has the focus leaves the page with it when a turn
starts or ends. Whether the composer has the focus is read before the page is rendered again, while it still
does.
*/
watch(running, async () => {
  if (!composer.value?.contains(document.activeElement))
    return
  await nextTick()
  focusInput()
})

/** A touch keyboard has no Shift, so there Enter is a new line and only Send sends. Read when the key is pressed. */
const coarse = window.matchMedia('(pointer: coarse)')
const touchKeyboard = ref(coarse.matches)
function followPointer() {
  touchKeyboard.value = coarse.matches
}
coarse.addEventListener('change', followPointer)
onScopeDispose(() => coarse.removeEventListener('change', followPointer))

/** Enter sends and Shift+Enter is a new line. Enter that only confirms a composed character (an IME) does neither. */
function sendOnEnter(event: KeyboardEvent) {
  if (coarse.matches || event.key !== 'Enter' || event.shiftKey || event.isComposing)
    return
  event.preventDefault()
  send()
}

/** Where `field-sizing` is unknown, the field on a phone is sized from what it holds. The stylesheet caps it. */
const sizesItself = CSS.supports('field-sizing', 'content')

function fitField() {
  if (sizesItself)
    return
  const field = composer.value?.querySelector('textarea')
  if (!field)
    return
  field.style.height = 'auto'
  if (window.matchMedia('(max-width: 820px)').matches)
    field.style.height = `${field.scrollHeight}px`
}

watch(draft, async () => {
  await nextTick()
  fitField()
}, { flush: 'post' })

async function offer(prompt: string) {
  draft.value = prompt
  await nextTick()
  focusInput()
}

async function startOver() {
  await conversation.startOver()
  focusInput()
}

/** The button of a failed turn's notice. A turn that made a tool call is not asked again. */
const remedy = computed(() => {
  if (failure.value?.remedy === 'new-conversation')
    return { label: 'New conversation', act: startOver }
  return repeatable(messages.value) ? { label: 'Try again', act: retry } : undefined
})

defineExpose({ startOver })
</script>

<template>
  <section class="conversation" aria-label="Conversation">
    <div v-if="messages.length === 0" class="opening">
      <p>{{ WHAT_THE_ASSISTANT_DOES }}</p>
      <p>{{ WRITES_ARE_NOT_CONFIRMED }}</p>
      <h2 class="try">
        Try one of these
      </h2>
      <ul class="prompts">
        <li v-for="prompt in EXAMPLE_PROMPTS" :key="prompt">
          <button type="button" class="prompt" @click="offer(prompt)">
            {{ prompt }}
          </button>
        </li>
      </ul>
    </div>
    <AssistantMessage
      v-for="message in messages"
      :key="message.id"
      :message="message"
      :plugin-names="pluginNames"
      :render-image-of="conversation.renderImageOf"
      :turn-running="running && message === lastMessage"
    />
    <LoadingLine class="working" :shown="running">
      The Assistant is working
    </LoadingLine>
    <p class="turn-ended visually-hidden" role="status">
      {{ outcome ? TURN_ENDED[outcome] : '' }}
    </p>
    <p class="closing" role="status">
      {{ closingNote }}
    </p>
    <Notice
      v-if="failure"
      class="failed"
      title="The Assistant did not answer."
      :reason="failure.reason"
      :action="remedy?.label"
      @act="remedy?.act()"
    />
  </section>

  <form ref="composer" class="composer" @submit.prevent="send">
    <Textarea
      v-model="draft"
      aria-label="Message to the Assistant"
      placeholder="Ask for a Plugin, or for a change to one"
      rows="1"
      enterkeyhint="enter"
      @keydown="sendOnEnter"
    />
    <div class="foot">
      <p v-if="!touchKeyboard" class="hint">
        Enter sends, Shift and Enter starts a new line.
      </p>
      <Button v-if="running" @click="stop">
        Stop
      </Button>
      <Button v-else variant="primary" type="submit">
        Send
      </Button>
    </div>
  </form>
</template>

<style scoped>
@layer components {
  .conversation {
    border-top: var(--rule-heavy);
  }

  .opening {
    display: grid;
    gap: var(--space-3);
    max-width: var(--measure);
    padding-block: var(--space-6);
  }

  .try {
    margin-top: var(--space-4);
    font-weight: var(--weight-semibold);
    font-size: var(--text-md);
  }

  .prompts {
    display: grid;
    gap: var(--space-2);
  }

  .prompt {
    width: 100%;
    padding: var(--space-3) var(--space-4);
    border: var(--rule);
    border-radius: var(--radius);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
    transition: background-color var(--duration-quick) var(--ease-out);
  }

  .prompt:hover {
    background: var(--color-wash);
  }

  .working {
    min-height: var(--control-height);
    margin-top: var(--space-3);
  }

  .closing {
    max-width: var(--measure);
    color: var(--color-ink-soft);
  }

  .closing:not(:empty) {
    padding-block: var(--space-3);
  }

  .failed {
    margin-top: var(--space-3);
  }

  /* The composer stays in reach under a long conversation, above the phone's bottom tabs. */
  .composer {
    position: sticky;
    bottom: 0;
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-3);
    padding-block: var(--space-4);
    border-top: var(--rule);
    background: var(--color-paper);
  }

  /* Three lines in the wide layout; the field's one row is what lets a phone start at a single line. */
  .composer :deep(.textarea) {
    min-height: calc(3lh + 2 * var(--space-2) + 2px);
  }

  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
  }

  .foot > :last-child {
    margin-inline-start: auto;
  }

  .hint {
    color: var(--color-ink-soft);
    font-size: var(--text-sm);
  }

  /* On a phone the field and Send share one row, so the composer at rest is one line high and the conversation keeps the window. */
  @media (max-width: 820px) {
    .composer {
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: end;
      gap: var(--space-2);
      margin-top: var(--space-2);
      padding-block: var(--space-2);
      bottom: calc(var(--bar-height) + env(safe-area-inset-bottom));
    }

    .composer :deep(.textarea) {
      min-height: 2.75rem;
      max-height: 9.5rem;
      field-sizing: content;
      resize: none;
    }

    /* The placeholder is part of what `field-sizing` measures: on one line it keeps the empty field one row high. */
    .composer :deep(.textarea::placeholder) {
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .foot {
      display: contents;
    }

    .hint {
      display: none;
    }

    .foot :deep(.button) {
      min-height: 2.75rem;
    }
  }
}
</style>
