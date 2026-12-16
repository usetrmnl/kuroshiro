<script setup lang="ts">
import { computed, useId } from 'vue'
import Button from './Button.vue'
import { notSavedSentence } from './failureReason'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  /** The form differs from what is saved. The bar is there only while it does. */
  changed: boolean
  /** The label of the page's primary button: "Save Plugin". */
  saveLabel: string
  /** The label of the button that puts every field back: "Discard changes". */
  cancelLabel?: string
  /** The save is running. */
  saving?: boolean
  /** What stops the save, when a value is invalid: "2 things to fix before this can be saved." It comes with "Show the first". */
  invalid?: string
  /** The save was refused or did not arrive. */
  failed?: boolean
  /** Why, as a sentence. */
  reason?: string
}>(), {
  cancelLabel: 'Cancel',
})

defineEmits<{
  /** The primary button or "Try again" was pressed. */
  save: []
  cancel: []
  /** "Show the first" was pressed: the page opens what holds the first invalid field and focuses it. */
  showFirst: []
}>()

defineSlots<{
  /** What has changed, after "Unsaved changes": "to the template and Data Sources. The preview already shows them." */
  default?: () => unknown
}>()

const whatId = useId()

/** A refusal or an invalid value is shown whole, so the phone's one-row bar gives way to as many rows as it needs. */
const refused = computed(() => Boolean(props.invalid) || Boolean(props.failed))

const notSaved = computed(() => notSavedSentence(props.reason))

const announcement = computed(() => {
  if (!props.changed)
    return ''
  if (props.invalid)
    return props.invalid
  return props.failed ? notSaved.value : 'Unsaved changes'
})
</script>

<template>
  <span class="visually-hidden" role="status">{{ announcement }}</span>
  <section
    v-if="changed"
    v-bind="$attrs"
    class="save-bar"
    :class="{ refused }"
    aria-label="Unsaved changes"
    :aria-describedby="refused ? undefined : whatId"
  >
    <p v-if="invalid" class="said">
      <b>{{ invalid }}</b>
      <Button variant="quiet" @click="$emit('showFirst')">
        Show the first
      </Button>
    </p>
    <p v-else-if="failed" class="said">
      <b>{{ notSaved }}</b>
      <Button variant="quiet" :disabled="saving" @click="$emit('save')">
        Try again
      </Button>
    </p>
    <p v-else class="said">
      <span :id="whatId" class="what"><b>Unsaved changes</b> <slot /></span>
    </p>
    <div class="buttons">
      <Button variant="quiet" :disabled="saving" @click="$emit('cancel')">
        {{ cancelLabel }}
      </Button>
      <Button variant="primary" :loading="saving" @click="$emit('save')">
        {{ saveLabel }}
      </Button>
    </div>
  </section>
</template>

<style scoped>
@layer components {
  /*
  Sticky, not fixed: at the end of the page the bar stands in its own place under the last
  content and covers none of it. No shadow: the heavy rule is what lifts it off the page.
  */
  .save-bar {
    position: sticky;
    bottom: 0;
    z-index: var(--layer-bar);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-6);
    margin-top: var(--space-10);
    padding: var(--space-3) 0;
    border-top: var(--rule-heavy);
    background: var(--color-paper);
  }

  .said {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-3);
    max-width: var(--measure);
  }

  .what {
    color: var(--color-ink-soft);
  }

  .said b {
    color: var(--color-ink);
    font-weight: var(--weight-semibold);
  }

  .buttons {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    margin-left: auto;
  }

  /* On a phone the bottom tabs are fixed to the window's edge, and the bar stands on them. */
  @media (max-width: 820px) {
    .save-bar {
      bottom: calc(var(--bar-height) + env(safe-area-inset-bottom));
    }

    /*
    One row, at most 64 px: a short text, then Discard and Save. The text is cut to one line; the
    rest of it stays in the DOM and in the bar's description. A refusal (`.refused` on the bar) is
    not cut: that bar wraps and grows.
    */
    .save-bar:not(.refused) {
      flex-wrap: nowrap;
      gap: var(--space-3);
      max-height: 4rem;
      /* Both buttons are 44 px high on a phone, a touch screen or not. */
      --control-height: 2.75rem;
      padding: var(--space-2) 0;
    }

    .save-bar:not(.refused) > p {
      flex: 1 1 0;
      min-width: 0;
    }

    .save-bar:not(.refused) .what {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .save-bar:not(.refused) .buttons {
      flex: none;
      gap: var(--space-2);
    }
  }
}
</style>
