import type { FinishReason, TextUIPart, UIMessage } from 'ai'
import type { ToolCallPart } from './toolCalls'
import { isToolUIPart } from 'ai'
import { ASSISTANT_STEP_LIMIT } from 'kuroshiro-shared'
import { isRefusal } from '@/api/client'
import { ANSWER_BROKE_OFF, ASSISTANT_TURNED_OFF, CONVERSATION_TOO_LARGE, ENDED_WITHOUT_A_REPLY, STOPPED_AT_THE_STEP_LIMIT } from './assistantWording'

/** What of a message is shown: its text and its tool calls. A model's reasoning and the marks between steps are not. */
export function isShown(part: UIMessage['parts'][number]): part is TextUIPart | ToolCallPart {
  return isToolUIPart(part) || (part.type === 'text' && part.text.trim() !== '')
}

export interface TurnFailure {
  /** Why the turn got no answer, as a sentence. */
  reason: string
  /** What may put it right: asking for the answer again, or a conversation that starts empty. */
  remedy: 'ask-again' | 'new-conversation'
}

/** Whether the chat route answered that there is no Assistant: it was turned off after the page had read that it is on. */
export function saysAssistantIsOff(error: unknown) {
  return isRefusal(error) && error.statusCode === 404
}

/** A turn that was refused, or failed on its way, in the provider's or the API client's words, except where the chat route's refusal means something of its own. */
export function failureOf(error: Error): TurnFailure {
  if (isRefusal(error) && error.statusCode === 413)
    return { reason: CONVERSATION_TOO_LARGE, remedy: 'new-conversation' }
  return { reason: saysAssistantIsOff(error) ? ASSISTANT_TURNED_OFF : error.message, remedy: 'ask-again' }
}

/** What a turn that was neither stopped nor refused leaves to say under it: a note, a failure or nothing. */
export interface TurnEnding {
  note?: string
  failure?: TurnFailure
}

/**
 * Whether the step limit ended the turn: it took every step it may and its last one called a tool, where any other turn
 * ends on a step that calls none. The steps are counted, since the finish reason of a step is the provider's own word.
 */
function endedAtTheStepLimit(reply: UIMessage) {
  const steps = reply.parts.filter(part => part.type === 'step-start').length
  const last = reply.parts.at(-1)
  return steps >= ASSISTANT_STEP_LIMIT && last !== undefined && isToolUIPart(last)
}

/**
 * How a turn ended whose stream ran out by itself. `reply` is what the turn added to the conversation, and
 * `finishReason` what the stream's `finish` named: without one the stream was cut before its end.
 */
export function endingOf(reply: UIMessage, finishReason: FinishReason | undefined): TurnEnding {
  if (finishReason === undefined)
    return { failure: { reason: ANSWER_BROKE_OFF, remedy: 'ask-again' } }
  if (endedAtTheStepLimit(reply))
    return { note: STOPPED_AT_THE_STEP_LIMIT }
  return reply.parts.some(isShown) ? {} : { note: ENDED_WITHOUT_A_REPLY }
}
