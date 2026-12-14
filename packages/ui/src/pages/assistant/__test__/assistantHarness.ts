import type { FinishReason, UIMessage, UIMessageChunk } from 'ai'
import { createUIMessageStreamResponse } from 'ai'
import { http } from 'msw'
import { expect } from 'vitest'
import { userEvent } from 'vitest/browser'
import { screenArt } from '@/gallery/screenArt'
import { api, apiUrl } from '@/testing/api/server'
import { fakeShellReads, mountApp } from '@/testing/app'
import { buildInstanceFacts } from '@/testing/fixtures/instance'

/** A reply's text, as the chunks the stream carries it in: one per piece, so a test can hold a reply half said. */
export function said(...pieces: string[]): UIMessageChunk[] {
  const id = `text-${pieces.join('').length}-${pieces.length}`
  return [{ type: 'text-start', id }, ...pieces.map(delta => ({ type: 'text-delta' as const, id, delta })), { type: 'text-end', id }]
}

/** A tool call that was made, before its answer. */
export function calling(toolCallId: string, toolName: string, input: unknown): UIMessageChunk[] {
  return [{ type: 'tool-input-available', toolCallId, toolName, input }]
}

/** A tool call with what the tool answered. */
export function called(toolCallId: string, toolName: string, input: unknown, output: unknown): UIMessageChunk[] {
  return [...calling(toolCallId, toolName, input), { type: 'tool-output-available', toolCallId, output }]
}

/** A tool call the tool refused, in the tool's words. */
export function refused(toolCallId: string, toolName: string, input: unknown, errorText: string): UIMessageChunk[] {
  return [...calling(toolCallId, toolName, input), { type: 'tool-output-error', toolCallId, errorText }]
}

/** What `render-plugin` puts on the stream for the admin: the image as base64. The drawing is the one every faked Screen image is. */
export const RENDERED = {
  render: 'image',
  image: btoa(decodeURIComponent(screenArt(800, 480).replace('data:image/svg+xml,', ''))),
  mediaType: 'image/svg+xml',
}

/** A model's reasoning, which the page does not show. */
export function reasoned(text: string): UIMessageChunk[] {
  const id = `reasoning-${text.length}`
  return [{ type: 'reasoning-start', id }, { type: 'reasoning-delta', id, delta: text }, { type: 'reasoning-end', id }]
}

/** The marks of `count` steps the model took before what follows, each a model call and its tools, with nothing of them shown. */
export function afterSteps(count: number): UIMessageChunk[] {
  return Array.from({ length: count }, (): UIMessageChunk[] => [{ type: 'finish-step' }, { type: 'start-step' }]).flat()
}

/** The end of an answer as the API sends it. Last in an answer, it stands in for the "stop" every other answer ends with. */
export function ended(finishReason: FinishReason): UIMessageChunk[] {
  return [{ type: 'finish-step' }, { type: 'finish', finishReason }]
}

const OPENING: UIMessageChunk[] = [{ type: 'start' }, { type: 'start-step' }]

const withItsEnd = (answer: UIMessageChunk[]) => answer.some(chunk => chunk.type === 'finish') ? answer : [...answer, ...ended('stop')]

interface HeldTurn {
  /** Puts more of the answer on the stream, which stays open, once the turn's request has arrived. */
  say: (...chunks: UIMessageChunk[][]) => Promise<void>
  /** Ends the answer as a turn that finished. */
  finish: () => Promise<void>
  /** Closes the stream with no `finish`, as a proxy that cuts the answer short does. */
  cutShort: () => Promise<void>
  /** Breaks the connection under the answer. */
  breakConnection: () => Promise<void>
}

/**
 * Fakes an Instance whose Assistant is on, and `POST /api/assistant/chat` as the API answers it: the AI SDK's own
 * UI message stream. Each turn is answered with the next of `answers` (each a list of {@link said}, {@link called}, …),
 * and with "Done." once they are used up. `turns` keeps the conversation each request sent.
 */
export function fakeAssistant(...answers: UIMessageChunk[][][]) {
  const turns: UIMessage[][] = []
  const waiting = [...answers]
  let holdNext: ((stream: ReadableStreamDefaultController<UIMessageChunk>) => void) | undefined

  fakeShellReads({ instance: buildInstanceFacts({ assistantEnabled: true }) })
  api.use(http.post(apiUrl('assistant/chat'), async ({ request }) => {
    turns.push((await request.json() as { messages: UIMessage[] }).messages)
    const stream = new ReadableStream<UIMessageChunk>({
      start(controller) {
        OPENING.forEach(chunk => controller.enqueue(chunk))
        if (holdNext) {
          holdNext(controller)
          holdNext = undefined
          return
        }
        const answer = waiting.shift() ?? [said('Done.')]
        withItsEnd(answer.flat()).forEach(chunk => controller.enqueue(chunk))
        controller.close()
      },
    })
    return createUIMessageStreamResponse({ stream })
  }))

  return {
    turns,
    /** Leaves the next turn's answer open, to be said piece by piece. */
    hold(): HeldTurn {
      const held = new Promise<ReadableStreamDefaultController<UIMessageChunk>>((arrived) => {
        holdNext = arrived
      })
      return {
        say: async (...chunks) => {
          const stream = await held
          chunks.flat().forEach(chunk => stream.enqueue(chunk))
        },
        finish: async () => {
          const stream = await held
          ended('stop').forEach(chunk => stream.enqueue(chunk))
          stream.close()
        },
        cutShort: async () => (await held).close(),
        breakConnection: async () => (await held).error(new Error('The connection broke.')),
      }
    },
  }
}

export type AssistantScreen = Awaited<ReturnType<typeof mountApp>>

export async function mountAssistant() {
  const screen = await mountApp({ at: '/assistant' })
  await expect.element(screen.getByRole('textbox', { name: 'Message to the Assistant' })).toBeVisible()
  return screen
}

export const input = (screen: AssistantScreen) => screen.getByRole('textbox', { name: 'Message to the Assistant' })

let turnsThatArrived = 0

api.events.on('request:start', ({ request }) => {
  if (request.method === 'POST' && request.url === apiUrl('assistant/chat'))
    turnsThatArrived += 1
})

/**
 * Sends a turn and waits until its request has reached the faked API. The page shows a turn as running before the
 * request is there, and one still on its way when its test ends is answered by the next test's fake, which then has
 * one answer fewer for its own turn.
 */
async function sendTurn(send: () => Promise<void>) {
  const before = turnsThatArrived
  await send()
  await expect.poll(() => turnsThatArrived).toBeGreaterThan(before)
}

/** Types a message and sends it with the button. */
export async function ask(screen: AssistantScreen, text: string) {
  await input(screen).fill(text)
  await sendTurn(() => screen.getByRole('button', { name: 'Send' }).click())
}

const words = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim() ?? ''

const conversation = (screen: AssistantScreen) => screen.getByRole('region', { name: 'Conversation' }).element()

/** The status region that says how the last turn ended, which is in the page before it says anything. */
export const turnEnded = (screen: AssistantScreen) => screen.container.querySelector('.turn-ended')!

export const announced = (screen: AssistantScreen) => words(turnEnded(screen))

/** Types a message and sends it with Enter: a shot reaches its state without a click. */
export async function askByKeyboard(screen: AssistantScreen, text: string) {
  await input(screen).fill(text)
  await sendTurn(() => userEvent.keyboard('{Enter}'))
}

/** The conversation as it reads: who spoke, then each thing the message holds, white space collapsed. */
export function spoken(screen: AssistantScreen) {
  return [...conversation(screen).querySelectorAll('article')].map(message => [...message.children].map(words).join(' '))
}

/** Every tool call the conversation tells: its line, where its Plugin's link leads and why it failed. */
export function toolCalls(screen: AssistantScreen) {
  return [...conversation(screen).querySelectorAll('.tool-call')].map(call => ({
    line: words(call.querySelector('.line')!),
    opens: call.querySelector('a')?.getAttribute('href') ?? undefined,
    why: call.querySelector('.detail')?.textContent ?? undefined,
  }))
}
