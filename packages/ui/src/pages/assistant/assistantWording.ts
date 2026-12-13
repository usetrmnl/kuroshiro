import type { TurnOutcome } from './conversation'
import { ASSISTANT_STEP_LIMIT } from 'kuroshiro-shared'

/** What an empty conversation offers. Pressing one fills the input; nothing is sent until the admin sends it. */
export const EXAMPLE_PROMPTS = [
  'List my Plugins and say what each one shows.',
  'Create a Poll Plugin named "Morning weather" that fetches https://api.open-meteo.com/v1/forecast?latitude=48.2&longitude=16.4&current=temperature_2m, look at the data it answers, write a full Template that shows the temperature and render it for me to check.',
  'Render one of my Plugins and tell me what you would improve about its Template.',
]

export const WHAT_THE_ASSISTANT_DOES = 'It lists and reads your Plugins, creates and changes them, reads the data a Template can see and renders a Template to the image a Device would receive. It does not delete anything and does not touch Devices or Screens.'

export const WRITES_ARE_NOT_CONFIRMED = 'A change it makes to a Plugin is saved at once, without asking, and there is no undo.'

export const STOPPED_AT_THE_STEP_LIMIT = `It stopped after ${ASSISTANT_STEP_LIMIT} steps. Send a message to let it go on.`

export const ENDED_WITHOUT_A_REPLY = 'It ended its turn without a reply. Send a message to ask again.'

export const ANSWER_BROKE_OFF = 'The answer broke off before it was finished.'

export const ASSISTANT_TURNED_OFF = 'The Assistant has been turned off.'

export const CONVERSATION_TOO_LARGE = 'The conversation has grown too large to send.'

/** What a screen reader is told when a turn ends: the reply itself is not read out as it streams in. */
export const TURN_ENDED: Record<TurnOutcome, string> = {
  answered: 'The Assistant answered.',
  stopped: 'The Assistant was stopped.',
  failed: 'The Assistant did not answer.',
}
