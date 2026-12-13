import type { UIMessage } from 'ai'
import { ASSISTANT_STEP_LIMIT } from 'kuroshiro-shared'
import { describe, expect, it } from 'vitest'
import { ApiRefusal, ServerUnreachable } from '@/api/client'
import { buildApiError } from '@/testing/fixtures/errors'
import { endingOf, failureOf, saysAssistantIsOff } from '../turnEnding'

type Part = UIMessage['parts'][number]

const reply = (...parts: Part[]): UIMessage => ({ id: 'reply', role: 'assistant', parts })

const text = (said: string): Part => ({ type: 'text', text: said })

const toolCall = { type: 'tool-get-plugin', toolCallId: 'call-1', state: 'output-available', input: {}, output: {} } as Part

const steps = (count: number): Part[] => Array.from({ length: count }, (): Part => ({ type: 'step-start' }))

describe('endingOf', () => {
  it('leaves nothing to say under a turn that replied', () => {
    expect(endingOf(reply(...steps(1), text('Done.')), 'stop')).toEqual({})
  })

  it('is a failure when the stream named no finish reason', () => {
    expect(endingOf(reply(...steps(1), text('Let me')), undefined).failure).toEqual({ reason: 'The answer broke off before it was finished.', remedy: 'ask-again' })
  })

  it.each(['tool-calls', 'stop'] as const)('notes the step limit under a turn that took every step and ended on a tool call, finished with "%s"', (finishReason) => {
    expect(endingOf(reply(...steps(ASSISTANT_STEP_LIMIT), toolCall), finishReason).note).toBe(`It stopped after ${ASSISTANT_STEP_LIMIT} steps. Send a message to let it go on.`)
  })

  it('notes no step limit under a turn that ended on a tool call before it, whatever its finish reason', () => {
    expect(endingOf(reply(...steps(ASSISTANT_STEP_LIMIT - 1), toolCall), 'tool-calls')).toEqual({})
  })

  it('notes no step limit under a turn that replied in its last step', () => {
    expect(endingOf(reply(...steps(ASSISTANT_STEP_LIMIT), toolCall, text('Done.')), 'stop')).toEqual({})
  })

  it.each([
    ['nothing', []],
    ['only white space', [text(' \n')]],
    ['only reasoning', [{ type: 'reasoning', text: 'The admin greets me.' } as Part]],
  ])('notes a turn that left %s', (_what, parts) => {
    expect(endingOf(reply(...steps(1), ...parts), 'stop').note).toBe('It ended its turn without a reply. Send a message to ask again.')
  })
})

describe('failureOf', () => {
  const refusal = (statusCode: number, code: 'not-found' | 'payload-too-large' | 'internal') => new ApiRefusal(buildApiError({ statusCode, code }))

  it('offers a new conversation for one too large to send', () => {
    expect(failureOf(refusal(413, 'payload-too-large'))).toEqual({ reason: 'The conversation has grown too large to send.', remedy: 'new-conversation' })
  })

  it('says that the Assistant has been turned off for a chat route that is not there', () => {
    expect(saysAssistantIsOff(refusal(404, 'not-found'))).toBe(true)
    expect(failureOf(refusal(404, 'not-found'))).toEqual({ reason: 'The Assistant has been turned off.', remedy: 'ask-again' })
  })

  it('keeps the words of any other failure', () => {
    expect(failureOf(refusal(500, 'internal')).reason).toBe('Something went wrong on the server.')
    expect(failureOf(new ServerUnreachable()).reason).toBe('Kuroshiro\'s server is not answering.')
    expect(failureOf(new Error('Rate limit reached.'))).toEqual({ reason: 'Rate limit reached.', remedy: 'ask-again' })
  })
})
