import type { IconName } from '@/components/icons'

export const ASSISTANT_BASE_URL_NOTE = 'Where a server that speaks OpenAI-compatible chat completions answers, as Kuroshiro\'s server reaches it: OpenAI, OpenRouter, Ollama, LM Studio and others.'

export const ASSISTANT_MODEL_NOTE = 'The model\'s name as the provider knows it. It has to accept tool calling.'

export function assistantApiKeyNote(stored: boolean) {
  return stored
    ? 'A key is set. It is never shown again; a new one takes its place.'
    : 'Sent to the provider with every request. A server that asks for none needs none.'
}

export function assistantNote(on: boolean) {
  return on
    ? 'The Assistant is on: a base URL and a model are set.'
    : 'The Assistant is off until a base URL and a model are set.'
}

export const WHAT_LEAVES_THE_INSTANCE = 'Plugin Templates and the data the Assistant\'s tools read are sent to this provider: Field Values that are not passwords, and what a Data Source answered. Data Source header values, password Field Values and the Webhook Token are hidden. A secret written into a Data Source\'s URL or body is sent.'

/** What "Reset to" names when a text Setting has nothing to fall back to. */
export const UNSET = 'unset'

export const ENVIRONMENT_KEY = 'the environment\'s key'

/** Where a connection test stands; the last three are what the API answers. */
export type ConnectionOutcome = 'testing' | 'not-tested' | 'works' | 'refused' | 'noTools'

export function connectionLine(outcome: ConnectionOutcome, model: string): { sentence: string, icon?: IconName } {
  const lines: Record<ConnectionOutcome, { sentence: string, icon?: IconName }> = {
    'testing': { sentence: 'Testing, up to a minute' },
    'not-tested': { sentence: 'Not tested', icon: 'problem' },
    'works': { sentence: `It works. ${model} answered and accepts tools.`, icon: 'check' },
    'refused': { sentence: 'The provider refused', icon: 'problem' },
    'noTools': { sentence: `${model} answered but rejects tools, so the Assistant cannot use it.`, icon: 'problem' },
  }
  return lines[outcome]
}

export const CONNECTION_NOTE = 'Sends one small chat request to the saved model with a tool offered.'
