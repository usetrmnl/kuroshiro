import type { ToolSet, UIMessage } from 'ai'
import type { AssistantModelsResponse, AssistantTestResponse } from 'kuroshiro-shared'
import type { ServerResponse } from 'node:http'
import type { AssistantProvider } from '../settings/instance-settings.service.js'
import type { Requester } from '../utils/ssrfGuard.js'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { APICallError, convertToModelMessages, generateText, isStepCount, pipeUIMessageStreamToResponse, streamText, tool, toUIMessageStream, validateUIMessages } from 'ai'
import { ASSISTANT_STEP_LIMIT } from 'kuroshiro-shared'
import { z } from 'zod'
import { McpToolsService } from '../mcp/mcp-tools.service.js'
import { PLUGIN_TOOL_INSTRUCTIONS } from '../mcp/plugin-tools.js'
import { InstanceSettingsService } from '../settings/instance-settings.service.js'
import { requesterFor } from '../utils/ssrfGuard.js'
import { assistantTools } from './assistant-tools.js'

const REQUEST_TIMEOUT_MS = 30_000
const MODELS_TIMEOUT_MS = 10_000
/** What differs for the Assistant: its model is told that a render happened, never shown the image (ADR-0081). */
export const ASSISTANT_INSTRUCTIONS_ADDENDUM = `In this conversation a render answers with either the Liquid error or that it rendered. The image is shown to the admin; it is not shown to you.
So render to catch a Liquid error. After a render that worked, ask the admin how it looks instead of judging the layout yourself or rendering again unprompted.
A change is saved the moment you make it, without the admin confirming it, so say what you changed.`

/** How long a step waits for the provider's first answer before the turn ends (a slow local model may need a while to load). */
export const ASSISTANT_FIRST_ANSWER_TIMEOUT_MS = 120_000
/** A comment sent this often keeps a proxy's idle timeout from cutting a stream that has nothing to say yet. */
const KEEP_ALIVE_MS = 15_000

/** A provider with a base URL and a model in force, as the Assistant uses it. */
export interface ConfiguredAssistantProvider {
  baseUrl: string
  model: string
  apiKey: string | null
}

/** The provider of the Assistant (ADR-0081), built from the saved Settings for each request so a saved change applies at once. */
export function createAssistantProvider({ baseUrl, apiKey }: Pick<ConfiguredAssistantProvider, 'baseUrl' | 'apiKey'>, fetch?: typeof globalThis.fetch) {
  return createOpenAICompatible({ name: 'assistant', baseURL: baseUrl.replace(/\/+$/, ''), ...(apiKey ? { apiKey } : {}), ...(fetch ? { fetch } : {}) })
}

/** The words a turn ends with when the provider does not answer in time. */
function notAnsweredText(timeoutMs: number): string {
  return `The provider did not answer within ${Math.round(timeoutMs / 1000)} seconds.`
}

/** A `fetch` that gives up when the provider has sent no response head within `timeoutMs`; the body of an answer is then bounded by the stream's own first-chunk timeout. */
function fetchWithAnswerTimeout(timeoutMs: number, requester: Requester): typeof globalThis.fetch {
  return async (input, init) => {
    const timer = new AbortController()
    const handle = setTimeout(() => timer.abort(new Error(notAnsweredText(timeoutMs))), timeoutMs)
    try {
      return await requester(input instanceof Request ? input.url : String(input), { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timer.signal]) : timer.signal })
    }
    finally {
      clearTimeout(handle)
    }
  }
}

/**
 * A stream the provider cut short rejects its reader, and one it left silent past the first-answer timeout ends with an `abort` part; this turns both into
 * the `error` part an early failure is, so the turn ends with the failure's words. `onAbort` gives the error an abort stands for.
 */
function endsWithErrorChunk<T extends { type: string }>(source: ReadableStream<T>, onAbort: () => unknown): ReadableStream<T> {
  const reader = source.getReader()
  return new ReadableStream<T>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (done)
          controller.close()
        else
          controller.enqueue(value.type === 'abort' ? ({ type: 'error', error: onAbort() } as unknown as T) : value)
      }
      catch (error) {
        controller.enqueue({ type: 'error', error } as unknown as T)
        controller.close()
      }
    },
    cancel: reason => reader.cancel(reason),
  })
}

/** The text a provider refusal or a network failure carries: the provider's own words where it gave any. */
function refusalText(error: unknown): string {
  if (APICallError.isInstance(error)) {
    const body = error.responseBody?.trim()
    return parseProviderError(body) ?? (body ? body.slice(0, 500) : (error.message || 'The provider refused the request.'))
  }
  if (error instanceof Error)
    return error.cause instanceof Error && error.cause.message ? `${error.message}: ${error.cause.message}` : error.message
  return 'The provider could not be reached.'
}

/** `{ error: { message } }` and `{ error: "text" }` are the two shapes OpenAI-compatible servers answer a refusal in. */
function parseProviderError(body: string | undefined): string | null {
  if (!body)
    return null
  try {
    const { error } = JSON.parse(body) as { error?: unknown }
    if (typeof error === 'string' && error)
      return error
    const message = (error as { message?: unknown } | undefined)?.message
    return typeof message === 'string' && message ? message : null
  }
  catch {
    return null
  }
}

/** A refusal of the request's own content (400, 404, 422), the kind a model without tools answers; a bad key, a rate limit, a server fault or no answer at all is not worth asking again without the tool. */
function isRequestRefusal(error: unknown): boolean {
  return APICallError.isInstance(error) && [400, 404, 422].includes(error.statusCode ?? 0)
}

const connectionTestTool = tool({
  description: 'Answers the current time. It is offered so the provider has to accept a request with tools; it need not be called.',
  inputSchema: z.object({}),
})

@Injectable()
export class AssistantService {
  /** Settable so a test need not wait out the real timeout. */
  firstAnswerTimeoutMs = ASSISTANT_FIRST_ANSWER_TIMEOUT_MS

  constructor(
    private readonly settings: InstanceSettingsService,
    private readonly pluginTools: McpToolsService,
    private readonly configService: ConfigService,
  ) {}

  /** Every request to the provider goes through the demo mode guard, as the other fetches of the server do. */
  private guardedFetch(): typeof globalThis.fetch {
    const requester = this.requester()
    return (input, init) => requester(input instanceof Request ? input.url : String(input), init)
  }

  private requester(): Requester {
    return requesterFor(this.configService.get<boolean>('demo_mode'))
  }

  /** The provider in force, or a 404 while the Assistant is off: as for the MCP Server, there is nothing at the route until it is configured. */
  private async requireProvider(): Promise<ConfiguredAssistantProvider> {
    const { baseUrl, model, apiKey }: AssistantProvider = await this.settings.resolveAssistantProvider()
    if (!baseUrl || !model)
      throw new NotFoundException()
    return { baseUrl, model, apiKey }
  }

  /**
   * One turn of the conversation (ADR-0081): the browser sends all of it as UI messages, the model runs against the
   * configured provider with the six Plugin tools, and the AI SDK's UI message stream is piped onto the response.
   * Nothing is stored. A provider error, a connection dropped part-way and a provider that does not answer in time each end the stream with an `error` chunk; a keep-alive comment keeps a proxy from cutting a quiet stream. Aborting the request aborts
   * the provider request.
   */
  async streamTurn(body: unknown, response: ServerResponse): Promise<void> {
    const provider = await this.requireProvider()
    const tools = assistantTools(this.pluginTools)
    const messages = await this.readMessages(body, tools)
    const abort = new AbortController()
    response.on('close', () => {
      if (!response.writableFinished)
        abort.abort()
    })
    const result = streamText({
      model: createAssistantProvider(provider, fetchWithAnswerTimeout(this.firstAnswerTimeoutMs, this.requester()))(provider.model),
      system: `${PLUGIN_TOOL_INSTRUCTIONS}\n\n${ASSISTANT_INSTRUCTIONS_ADDENDUM}`,
      // A turn the admin stopped, or one that failed, leaves a tool call without its answer in the conversation the browser sends back.
      messages: await convertToModelMessages(messages, { tools, ignoreIncompleteToolCalls: true }),
      tools,
      stopWhen: isStepCount(ASSISTANT_STEP_LIMIT),
      maxRetries: 0,
      abortSignal: abort.signal,
      timeout: { firstChunkMs: this.firstAnswerTimeoutMs },
      onError: () => {},
    })
    await pipeUIMessageStreamToResponse({
      response,
      stream: toUIMessageStream({ stream: endsWithErrorChunk(result.stream, () => abort.signal.aborted ? new Error('The turn was stopped.') : new Error(notAnsweredText(this.firstAnswerTimeoutMs))), tools, onError: refusalText, redactToolErrors: false }),
      keepAliveMs: KEEP_ALIVE_MS,
    })
  }

  private async readMessages(body: unknown, tools: ToolSet): Promise<UIMessage[]> {
    const messages = (body as { messages?: unknown } | null)?.messages
    if (!Array.isArray(messages) || messages.length === 0)
      throw new BadRequestException('Send the conversation as { messages: [...] }, with at least one message.')
    try {
      return await validateUIMessages({ messages, tools })
    }
    catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'The conversation is not a list of UI messages.')
    }
  }

  /**
   * The model names the provider lists at `/models`. A provider with no list, one that refuses and one that cannot be reached all answer none.
   * It asks once a base URL is in force, before there is a model: the list is what the admin picks the model from.
   */
  async listModels(): Promise<AssistantModelsResponse> {
    const { baseUrl, apiKey } = await this.settings.resolveAssistantProvider()
    if (!baseUrl)
      throw new NotFoundException()
    try {
      const response = await this.requester()(`${baseUrl.replace(/\/+$/, '')}/models`, {
        headers: { Accept: 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        redirect: 'manual',
        signal: AbortSignal.timeout(MODELS_TIMEOUT_MS),
      })
      if (!response.ok)
        return { models: [] }
      return { models: modelNames(await response.json()) }
    }
    catch {
      return { models: [] }
    }
  }

  /**
   * One small chat completion to the saved model with one tool offered (ADR-0081). The model need not call the tool: the request has to be accepted.
   * A provider that refuses the request's content with the tool is asked again without it, to tell a model that rejects tools from a provider that refuses anything.
   */
  async testConnection(): Promise<AssistantTestResponse> {
    const provider = await this.requireProvider()
    const withTool = await this.attempt(provider, true)
    if (withTool === null)
      return { result: 'works' }
    if (!isRequestRefusal(withTool))
      return { result: 'refused', message: refusalText(withTool) }
    const withoutTool = await this.attempt(provider, false)
    return withoutTool === null ? { result: 'noTools' } : { result: 'refused', message: refusalText(withoutTool) }
  }

  /** `null` when the provider accepted the request, else what it raised. */
  private async attempt(provider: ConfiguredAssistantProvider, withTool: boolean): Promise<unknown> {
    try {
      await generateText({
        model: createAssistantProvider(provider, this.guardedFetch())(provider.model),
        prompt: 'Reply with the single word: ok',
        maxOutputTokens: 16,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ...(withTool ? { tools: { currentTime: connectionTestTool } } : {}),
      })
      return null
    }
    catch (error) {
      return error ?? new Error('The provider refused the request.')
    }
  }
}

function modelNames(body: unknown): string[] {
  const list = (body as { data?: unknown } | null)?.data
  if (!Array.isArray(list))
    return []
  const names = list.map(entry => (entry as { id?: unknown } | null)?.id).filter((id): id is string => typeof id === 'string' && id !== '')
  return [...new Set(names)].sort((a, b) => a.localeCompare(b))
}
