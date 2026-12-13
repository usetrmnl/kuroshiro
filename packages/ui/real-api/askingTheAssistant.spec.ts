import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Browser } from 'playwright'
import { Buffer } from 'node:buffer'
import { createServer } from 'node:http'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'

const baseUrl = inject('baseUrl')

interface ChatMessage { role: string, content?: unknown }

function chunk(delta: Record<string, unknown>, finishReason: string | null) {
  return `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: 'tide-model', choices: [{ index: 0, delta, finish_reason: finishReason }] })}\n\n`
}

function answer(response: ServerResponse, delta: Record<string, unknown>, finishReason: string) {
  response.write(chunk({ role: 'assistant', ...delta }, null))
  response.write(chunk({}, finishReason))
  response.end('data: [DONE]\n\n')
}

function callTool(response: ServerResponse, name: string, args: unknown) {
  answer(response, { tool_calls: [{ index: 0, id: `call_${name}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, 'tool_calls')
}

const textOf = (message: ChatMessage) => typeof message.content === 'string' ? message.content : JSON.stringify(message.content)

/**
 * A server that speaks OpenAI-compatible chat completions and plays one model: asked for a Plugin it creates
 * "Tide table", renders it and says so; asked to answer slowly it starts an answer and never ends it.
 */
function playProvider() {
  const state = { slowAnswerClosed: false }
  const server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
    const body = JSON.parse(Buffer.concat(await request.toArray()).toString() || '{}') as { messages?: ChatMessage[] }
    const messages = body.messages ?? []
    const sinceAsked = messages.slice(messages.findLastIndex(message => message.role === 'user'))
    const toolAnswers = sinceAsked.filter(message => message.role === 'tool')
    response.setHeader('content-type', 'text/event-stream')

    if (textOf(sinceAsked[0]!).includes('slowly')) {
      response.on('close', () => {
        state.slowAnswerClosed = true
      })
      response.write(chunk({ role: 'assistant', content: 'One moment' }, null))
      return
    }
    if (toolAnswers.length === 0)
      return callTool(response, 'create-plugin', { kind: 'Poll', name: 'Tide table' })
    if (toolAnswers.length === 1)
      return callTool(response, 'render-plugin', { id: /"id":\s*"([^"]+)"/.exec(textOf(toolAnswers[0]!))![1] })
    answer(response, { content: 'Created **Tide table** and rendered it.' }, 'stop')
  })
  return { server, state }
}

async function configureAssistant(settings: { assistantBaseUrl: string | null, assistantModel: string | null }) {
  const response = await fetch(new URL('api/settings', baseUrl), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  })
  expect(response.status).toBe(200)
}

describe('asking the Assistant', () => {
  let browser: Browser
  let provider: Server
  let played: ReturnType<typeof playProvider>['state']

  beforeAll(async () => {
    const { server, state } = playProvider()
    provider = server
    played = state
    await new Promise<void>(listening => provider.listen(0, '127.0.0.1', listening))
    await configureAssistant({ assistantBaseUrl: `http://127.0.0.1:${(provider.address() as AddressInfo).port}/v1`, assistantModel: 'tide-model' })
    browser = await chromium.launch()
  })

  afterAll(async () => {
    await browser.close()
    await configureAssistant({ assistantBaseUrl: null, assistantModel: null })
    provider.closeAllConnections()
    await new Promise(closed => provider.close(closed))
  })

  it('asks for a new Plugin, sees it created, rendered and linked, and finds the conversation again after a look at the Plugin', { timeout: 120_000 }, async () => {
    const page = await browser.newPage()
    await page.goto(baseUrl)
    await page.getByRole('banner').getByRole('link', { name: 'Assistant' }).click()

    await page.getByRole('textbox', { name: 'Message to the Assistant' }).fill('Make me a Plugin for the tides.')
    await page.getByRole('button', { name: 'Send' }).click()

    const conversation = page.getByRole('region', { name: 'Conversation' })
    await conversation.getByText('Created Tide table and rendered it.').waitFor({ timeout: 90_000 })
    const render = conversation.getByRole('img', { name: 'Tide table as rendered' })
    await render.waitFor()
    // The suite's own types have no DOM, so the image is read as the one thing asked of it.
    await expect.poll(() => render.evaluate(image => (image as unknown as { naturalWidth: number }).naturalWidth)).toBeGreaterThan(0)

    await conversation.getByRole('link', { name: 'Tide table' }).first().click()
    await page.getByRole('heading', { name: 'Tide table', level: 1 }).waitFor()

    await page.goBack()
    await conversation.getByText('Created Tide table and rendered it.').waitFor()
    await page.close()
  })

  it('ends a running turn on Stop, which ends the request to the provider', { timeout: 60_000 }, async () => {
    const page = await browser.newPage()
    await page.goto(new URL('assistant', baseUrl).href)
    await page.getByRole('textbox', { name: 'Message to the Assistant' }).fill('Answer slowly.')
    await page.getByRole('button', { name: 'Send' }).click()
    await page.getByRole('region', { name: 'Conversation' }).getByText('One moment').waitFor()

    await page.getByRole('button', { name: 'Stop' }).click()

    await page.getByRole('button', { name: 'Send' }).waitFor()
    await expect.poll(() => played.slowAnswerClosed).toBe(true)
    await page.close()
  })
})
