<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { RouterLink } from 'vue-router'
import Button from '@/components/Button.vue'
import EmptyState from '@/components/EmptyState.vue'
import { ASSISTANT_SETTINGS_PATH } from '@/pages/instance/instancePaths'
import LoadBody from '@/patterns/LoadBody.vue'
import TitleLine from '@/patterns/TitleLine.vue'
import { useInstanceFacts } from '@/reads/sharedReads'
import AssistantConversation from './AssistantConversation.vue'

const facts = useInstanceFacts()
const on = computed(() => facts.data?.assistantEnabled ?? false)
const conversation = useTemplateRef('conversation')
</script>

<template>
  <TitleLine title="Assistant">
    <template v-if="on" #actions>
      <Button @click="conversation?.startOver()">
        New conversation
      </Button>
    </template>
  </TitleLine>
  <LoadBody v-slot="{ data }" :load="facts" loading="Loading the Assistant" failed="Could not load the Assistant.">
    <AssistantConversation v-if="data.assistantEnabled" ref="conversation" />
    <EmptyState v-else title="The Assistant is off">
      It is on once a base URL and a model are set for its provider.
      <template #action>
        <Button as-child>
          <RouterLink :to="ASSISTANT_SETTINGS_PATH">
            Set up the Assistant
          </RouterLink>
        </Button>
      </template>
    </EmptyState>
  </LoadBody>
</template>
