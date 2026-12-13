import type { AssistantModelsResponse, AssistantTestResponse } from 'kuroshiro-shared'
import { apiGet, apiSend, apiSendForStream } from './client'

/** The model names the saved provider lists. Refused with a 404 until a base URL is in force. */
export function listAssistantModels() {
  return apiGet<AssistantModelsResponse>('assistant/models')
}

/** One small chat request to the saved provider and model, with a tool offered. Refused with a 404 while the Assistant is off. */
export function testAssistantConnection() {
  return apiSend<AssistantTestResponse>('POST', 'assistant/test')
}

/** One turn of the conversation, answered as the AI SDK's UI message stream. Refused with a 404 while the Assistant is off. */
export function streamAssistantTurn(init: RequestInit) {
  return apiSendForStream('assistant/chat', init)
}
