<script setup lang="ts">
import type { ConnectionOutcome } from './assistantWording'
import { computed, ref, watch } from 'vue'
import { testAssistantConnection } from '@/api/assistant'
import Button from '@/components/Button.vue'
import { failureReason } from '@/components/failureReason'
import ResultLine from '@/components/ResultLine.vue'
import ReadRow from '@/patterns/ReadRow.vue'
import { CONNECTION_NOTE, connectionLine } from './assistantWording'

const props = defineProps<{
  /** The model in force, which the result names. */
  model: string
  /** How many times a Setting of the provider was saved: a result is about the values it was tested with. */
  saves: number
  /** Resolves once no save of a Setting is under way, so the test asks about what the admin just entered. */
  settled: () => Promise<void>
}>()

const outcome = ref<ConnectionOutcome>()
const testedModel = ref('')
const why = ref<string>()

const line = computed(() => outcome.value && connectionLine(outcome.value, testedModel.value))

function show(next?: ConnectionOutcome, reason?: string) {
  outcome.value = next
  why.value = reason
}

// A test under way decides for itself, once it is answered, whether its result is still about the saved values.
watch(() => props.saves, () => {
  if (outcome.value !== 'testing')
    show()
})

async function test() {
  show('testing')
  await props.settled()
  const savesAsked = props.saves
  testedModel.value = props.model
  const [next, reason] = await testAssistantConnection().then(
    answer => [answer.result, answer.result === 'refused' ? answer.message : undefined] as const,
    (error: unknown) => ['not-tested', failureReason(error)] as const,
  )
  if (props.saves === savesAsked)
    show(next, reason)
  else
    show()
}
</script>

<template>
  <ReadRow label="Connection">
    <Button :disabled="outcome === 'testing'" @click="test">
      Test connection
    </Button>
    <template #side>
      <ResultLine class="outcome" :class="{ failed: line?.icon === 'problem' }" :running="outcome === 'testing'" :icon="line?.icon">
        <template v-if="line" #default>
          {{ line.sentence }}
        </template>
      </ResultLine>
    </template>
    <template #note>
      <span v-if="why" class="why">{{ why }}</span>
      <template v-else>
        {{ CONNECTION_NOTE }}
      </template>
    </template>
  </ReadRow>
</template>

<style scoped>
@layer components {
  .outcome {
    text-align: left;
  }

  /* A failure is ink, never red: it is told by its weight and the problem icon. */
  .outcome.failed,
  .why {
    color: var(--color-ink);
  }

  .outcome.failed {
    font-weight: var(--weight-medium);
  }

  .why {
    overflow-wrap: anywhere;
  }
}
</style>
