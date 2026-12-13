import type { AssistantModelsResponse } from 'kuroshiro-shared'
import { defineBuilder } from './defineBuilder'

export const buildAssistantModels = defineBuilder<AssistantModelsResponse>(() => ({
  models: ['llama3.1', 'qwen3'],
}))
