<script setup lang="ts">
import type { DeviceModelRead } from 'kuroshiro-shared'
import type { Fits } from './uploadFirmware'
import type { RadioChoice } from '@/components/RadioRow.vue'
import { computed, ref, useId } from 'vue'
import FieldError from '@/components/FieldError.vue'
import RadioRow from '@/components/RadioRow.vue'
import SearchField from '@/components/SearchField.vue'
import { inUseAndOthers, modelsMatching, noneCalled } from './deviceModelsWording'
import FirmwareFitsList from './FirmwareFitsList.vue'

const props = defineProps<{
  /** The Device Models a Firmware can be said to fit. */
  models: DeviceModelRead[]
  error?: string
}>()

const fits = defineModel<Fits>('fits', { required: true })
const ticked = defineModel<string[]>('ticked', { required: true })

const CHOICES: RadioChoice<Fits>[] = [
  { value: 'some', label: 'Only these Device Models', hint: 'It is offered to, and can be pushed to, Devices of these Device Models only.' },
  { value: 'all', label: 'Every Device Model', hint: 'Nothing stops it from being pushed to a Device it was not built for.' },
]

const labelId = useId()
const errorId = useId()

const query = ref('')
const byUse = computed(() => inUseAndOthers(props.models))
/** The Device Models no Device uses that the search finds, and any that is ticked, whatever the search says. */
const found = computed(() => {
  const matching = new Set(modelsMatching(byUse.value.others, query.value))
  return byUse.value.others.filter(model => matching.has(model) || ticked.value.includes(model.name))
})

/** Kept in the order the Device Models are offered in, whatever the order they were ticked in. */
function tick(name: string, on: boolean) {
  ticked.value = props.models.map(model => model.name).filter(offeredName => offeredName === name ? on : ticked.value.includes(offeredName))
}
</script>

<template>
  <div class="firmware-fits">
    <p :id="labelId" class="label">
      Fits
    </p>
    <RadioRow v-model="fits" :choices="CHOICES" :aria-labelledby="labelId" :aria-describedby="error ? errorId : undefined">
      <template #under="{ choice }">
        <div v-if="choice.value === 'some' && fits === 'some'" class="models" role="group" aria-label="Device Models">
          <FirmwareFitsList v-if="byUse.inUse.length > 0" :models="byUse.inUse" :ticked="ticked" :invalid="Boolean(error)" label="Device Models in use" @tick="tick" />
          <div v-if="byUse.others.length > 0" class="others">
            <p v-if="byUse.inUse.length > 0" class="others-title">
              The other Device Models
            </p>
            <div class="find">
              <SearchField v-model="query" aria-label="Find a Device Model" placeholder="Find a Device Model" />
            </div>
            <FirmwareFitsList v-if="found.length > 0" :models="found" :ticked="ticked" :invalid="Boolean(error)" label="Device Models found" scrolls @tick="tick" />
            <p v-else class="none-called">
              {{ noneCalled(query) }}
            </p>
          </div>
        </div>
      </template>
    </RadioRow>
    <FieldError :id="errorId" :message="error" />
  </div>
</template>

<style scoped>
@layer components {
  .label {
    font-weight: var(--weight-medium);
  }

  .models {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-1) 0 var(--space-2) calc(var(--icon) + var(--space-3));
    border-bottom: var(--rule);
  }

  .others {
    display: grid;
    gap: var(--space-2);
  }

  .others-title {
    font-weight: var(--weight-medium);
  }

  .find {
    max-width: 22rem;
  }

  .none-called {
    color: var(--color-ink-soft);
  }
}
</style>
