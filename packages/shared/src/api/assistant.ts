/** What `GET /api/assistant/models` answers: the model names the provider lists, or none when it has no list, refuses or cannot be reached. */
export interface AssistantModelsResponse {
  models: string[]
}

/** The three results of `POST /api/assistant/test` (ADR-0081). */
export type AssistantTestResponse
  = | { result: 'works' }
    | { result: 'refused', message: string }
    | { result: 'noTools' }
