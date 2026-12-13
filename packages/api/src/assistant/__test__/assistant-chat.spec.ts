import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { HttpTestApp } from '../../test/httpApp.js'
import { Buffer } from 'node:buffer'
import { createServer } from 'node:http'
import { Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { CONFIGURATION_REDACTION_SENTINEL as SENTINEL } from 'kuroshiro-shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { McpToolsService } from '../../mcp/mcp-tools.service.js'
import { PLUGIN_TOOL_INSTRUCTIONS } from '../../mcp/plugin-tools.js'
import { PluginsService } from '../../plugins/plugins.service.js'
import { PluginDraftRenderService } from '../../plugins/services/plugin-draft-render.service.js'
import { PluginPreviewDataService } from '../../plugins/services/plugin-preview-data.service.js'
import { PluginReadsService } from '../../plugins/services/plugin-reads.service.js'
import { InstanceSettingsService } from '../../settings/instance-settings.service.js'
import { createHttpTestApp } from '../../test/httpApp.js'
import { ASSISTANT_CHAT_BODY_BYTES, JSON_BODY_BYTES } from '../../uploads/upload-limits.js'
import { AssistantController } from '../assistant.controller.js'
import { ASSISTANT_INSTRUCTIONS_ADDENDUM, AssistantService } from '../assistant.service.js'

const PASSWORD = 'correct horse'
const PLUGIN_ID = '5b0c1c4e-2b0e-4d0e-9c53-0d8d6f3a8b11'
const PNG = Buffer.from('fake-png-bytes')

function storedDetail() {
  return {
    id: PLUGIN_ID,
    name: 'Weather',
    kind: 'Poll',
    dataSources: [{ id: 'ds1', name: 'weather', mode: 'fetch', method: 'GET', url: 'https://example.com', headers: { Authorization: 'Bearer secret-token' } }],
    fieldValues: { api_key: { secret: true, set: true } },
    webhook: null,
  }
}

interface Received { url: string, body: { messages?: Array<{ role: string, content?: unknown }>, tools?: unknown[] } }
type Step = (response: ServerResponse, request: Received) => void

/** A streamed chat completion that says `text`, or calls tools. */
function sse(response: ServerResponse, delta: Record<string, unknown>, finish: string) {
  response.setHeader('content-type', 'text/event-stream')
  const chunk = (d: Record<string, unknown>, finish_reason: string | null) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta: d, finish_reason }] })}\n\n`
  response.write(chunk({ role: 'assistant', ...delta }, null))
  response.write(chunk({}, finish))
  response.end('data: [DONE]\n\n')
}
const says = (text: string): Step => response => sse(response, { content: text }, 'stop')
function calls(name: string, args: unknown, id = 'call_1'): Step {
  return response =>
    sse(response, { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, 'tool_calls')
}

const user = (text: string) => [{ id: 'u1', role: 'user', parts: [{ type: 'text', text }] }]

describe('the Assistant chat route', () => {
  let provider: Server
  let baseUrl: string
  let received: Received[]
  let steps: Step[]
  let providerClosed: boolean
  let configured: { baseUrl: string | null, model: string | null, apiKey: string | null }
  let open: HttpTestApp
  let locked: HttpTestApp
  let demoMode = false
  const plugins = { build: vi.fn(), update: vi.fn(), requireWhole: vi.fn() }
  const reads = { list: vi.fn(), detail: vi.fn() }
  const preview = { previewData: vi.fn() }
  const draftRender = { render: vi.fn() }

  beforeAll(async () => {
    provider = createServer((request: IncomingMessage, response: ServerResponse) => {
      const chunks: Buffer[] = []
      request.on('data', chunk => chunks.push(chunk))
      request.on('end', () => {
        const record: Received = { url: request.url ?? '', body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') }
        received.push(record)
        response.on('close', () => {
          if (!response.writableFinished)
            providerClosed = true
        })
        const step = steps[received.length - 1] ?? steps.at(-1)!
        step(response, record)
      })
    })
    await new Promise<void>(resolve => provider.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${(provider.address() as AddressInfo).port}/v1`
    const metadata = {
      controllers: [AssistantController],
      providers: [
        AssistantService,
        McpToolsService,
        { provide: InstanceSettingsService, useValue: { resolveAssistantProvider: async () => configured, resolveMcpEnabled: async () => false } },
        { provide: PluginsService, useValue: plugins },
        { provide: ConfigService, useValue: { get: () => demoMode } },
        { provide: PluginReadsService, useValue: reads },
        { provide: PluginPreviewDataService, useValue: preview },
        { provide: PluginDraftRenderService, useValue: draftRender },
      ],
    }
    open = await createHttpTestApp(metadata as never)
    locked = await createHttpTestApp(metadata as never, PASSWORD)
  })
  beforeEach(() => {
    received = []
    providerClosed = false
    steps = [says('hello')]
    configured = { baseUrl, model: 'llama3', apiKey: 'sk-secret' }
    vi.resetAllMocks()
    reads.detail.mockResolvedValue(storedDetail())
    reads.list.mockResolvedValue([])
    plugins.build.mockResolvedValue(PLUGIN_ID)
    plugins.requireWhole.mockResolvedValue({ dataSources: storedDetail().dataSources })
  })
  afterAll(async () => {
    await open.app.close()
    await locked.app.close()
    await new Promise(resolve => provider.close(resolve))
  })

  const chat = (messages: unknown = user('hi'), http = open, init: RequestInit = {}) => http.postJson('/api/assistant/chat', { messages }, init)

  it('streams the model\'s text as the AI SDK\'s UI message stream and sends the system prompt and the six tools', async () => {
    const response = await chat()
    expect(response.status).toBe(200)
    expect(response.headers.get('x-vercel-ai-ui-message-stream')).toBe('v1')
    const text = await response.text()
    expect(text).toContain('"type":"text-delta"')
    expect(text).toContain('hello')
    expect(text).toContain('[DONE]')
    const [request] = received
    expect(request!.url).toBe('/v1/chat/completions')
    expect(request!.body.messages![0]).toMatchObject({ role: 'system' })
    const system = String(request!.body.messages![0]!.content)
    expect(system.startsWith(PLUGIN_TOOL_INSTRUCTIONS)).toBe(true)
    expect(system.slice(PLUGIN_TOOL_INSTRUCTIONS.length)).toBe(`\n\n${ASSISTANT_INSTRUCTIONS_ADDENDUM}`)
    expect(ASSISTANT_INSTRUCTIONS_ADDENDUM).toContain('not shown to you')
    expect((request!.body.tools as Array<{ function: { name: string } }>).map(tool => tool.function.name).sort())
      .toEqual(['create-plugin', 'get-plugin', 'list-plugins', 'preview-plugin-data', 'render-plugin', 'update-plugin'])
  })

  it('runs the tools the model asks for, sends it the result and ends with its text', async () => {
    reads.list.mockResolvedValue([{ id: PLUGIN_ID, name: 'Weather' }])
    steps = [calls('list-plugins', {}), says('You have one Plugin.')]
    const text = await (await chat()).text()
    expect(text).toContain('"type":"tool-input-available"')
    expect(text).toContain('"type":"tool-output-available"')
    expect(text).toContain('You have one Plugin.')
    expect(received).toHaveLength(2)
    expect(JSON.stringify(received[1]!.body.messages)).toContain('Weather')
  })

  it('changes the stored Plugin when the model calls create-plugin or update-plugin, and shows the provider no secret', async () => {
    steps = [
      calls('create-plugin', { kind: 'Poll', name: 'Weather' }, 'c1'),
      calls('update-plugin', { id: PLUGIN_ID, name: 'Forecast' }, 'c2'),
      says('Done.'),
    ]
    const text = await (await chat()).text()
    expect(plugins.build).toHaveBeenCalledTimes(1)
    expect(plugins.update).toHaveBeenCalledWith(PLUGIN_ID, expect.objectContaining({ name: 'Forecast' }))
    expect(text).toContain('Done.')
    for (const request of received)
      expect(JSON.stringify(request.body)).not.toContain('secret-token')
    expect(JSON.stringify(received[2]!.body)).toContain(SENTINEL)
  })

  it('answers an unexpected tool error with a fixed sentence, logs it, and sends neither the provider nor the stream its message', async () => {
    reads.list.mockRejectedValue(new Error('connect ECONNREFUSED postgres://user:pw@db'))
    steps = [calls('list-plugins', {}), says('Sorry.')]
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
    const text = await (await chat()).text()
    expect(text).toContain('failed on the server')
    expect(text).not.toContain('ECONNREFUSED')
    expect(JSON.stringify(received[1]!.body)).toContain('failed on the server')
    expect(JSON.stringify(received[1]!.body)).not.toContain('ECONNREFUSED')
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('ECONNREFUSED'), expect.stringContaining('Error'))
    logged.mockRestore()
  })

  it('still answers a refusal in full', async () => {
    reads.detail.mockRejectedValue(new (await import('@nestjs/common')).NotFoundException('Plugin nope does not exist'))
    steps = [calls('get-plugin', { id: PLUGIN_ID }), says('Oh.')]
    await (await chat()).text()
    expect(JSON.stringify(received[1]!.body)).toContain('does not exist')
  })

  it('streams a render\'s PNG to the admin and tells the model only that it rendered', async () => {
    draftRender.render.mockResolvedValue({ kind: 'image', png: PNG })
    steps = [calls('render-plugin', { id: PLUGIN_ID }), says('Looks good.')]
    const text = await (await chat()).text()
    expect(text).toContain(PNG.toString('base64'))
    const toModel = JSON.stringify(received[1]!.body)
    expect(toModel).not.toContain(PNG.toString('base64'))
    expect(toModel.toLowerCase()).toContain('rendered')
  })

  it('tells the model the Liquid error when a render fails', async () => {
    draftRender.render.mockResolvedValue({ kind: 'error', problem: { message: 'Unknown tag', line: 3 } })
    steps = [calls('render-plugin', { id: PLUGIN_ID }), says('Fixing.')]
    await (await chat()).text()
    expect(JSON.stringify(received[1]!.body)).toContain('Unknown tag (line 3)')
  })

  it('keeps a render out of the provider\'s hands on the next turn too, when the browser sends the conversation back', async () => {
    const conversation = [
      ...user('draw it'),
      { id: 'a1', role: 'assistant', parts: [{ type: 'tool-render-plugin', toolCallId: 'c1', state: 'output-available', input: { id: PLUGIN_ID }, output: { render: 'image', image: PNG.toString('base64'), mediaType: 'image/png' } }] },
      { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'ok' }] },
    ]
    await (await chat(conversation)).text()
    expect(JSON.stringify(received[0]!.body)).not.toContain(PNG.toString('base64'))
  })

  it('accepts a render the browser sends back without its image, and tells the provider that it rendered', async () => {
    const conversation = [
      ...user('draw it'),
      { id: 'a1', role: 'assistant', parts: [{ type: 'tool-render-plugin', toolCallId: 'c1', state: 'output-available', input: { id: PLUGIN_ID }, output: { render: 'image' } }] },
      { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'ok' }] },
    ]

    const response = await chat(conversation)

    expect(response.status).toBe(200)
    expect(await response.text()).toContain('hello')
    const toolResult = received[0]!.body.messages!.find(message => message.role === 'tool')
    expect(JSON.stringify(toolResult)).toContain('Rendered.')
  })

  it('answers a conversation that holds a tool call a stopped turn left without its answer', async () => {
    const stopped = [
      ...user('render it'),
      { id: 'a1', role: 'assistant', parts: [
        { type: 'text', text: 'One moment' },
        { type: 'tool-render-plugin', toolCallId: 'call_1', state: 'input-available', input: { id: PLUGIN_ID } },
      ] },
      { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'never mind' }] },
    ]

    const response = await chat(stopped)

    expect(response.status).toBe(200)
    expect(await response.text()).toContain('hello')
    expect(JSON.stringify(received[0]!.body.messages)).not.toContain('call_1')
  })

  it('stops a turn after twenty steps', async () => {
    steps = [calls('list-plugins', {})]
    const text = await (await chat()).text()
    expect(received).toHaveLength(20)
    expect(text).toContain('[DONE]')
  })

  it('aborts the request to the provider when the browser aborts', async () => {
    steps = [(response) => {
      response.setHeader('content-type', 'text/event-stream')
      response.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta: { role: 'assistant', content: 'thinking' }, finish_reason: null }] })}\n\n`)
    }]
    const controller = new AbortController()
    const response = await chat(user('hi'), open, { signal: controller.signal })
    const reader = response.body!.getReader()
    await reader.read()
    controller.abort()
    await vi.waitFor(() => expect(providerClosed).toBe(true))
  })

  it('ends the stream with the provider\'s own error text', async () => {
    steps = [(response) => {
      response.statusCode = 401
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ error: { message: 'Incorrect API key provided' } }))
    }]
    const text = await (await chat()).text()
    expect(text).toContain('"type":"error"')
    expect(text).toContain('Incorrect API key provided')
    expect(text).not.toContain('sk-secret')
  })

  it('keeps a turn off a private address in demo mode, and ends the stream with the guard\'s text', async () => {
    demoMode = true
    try {
      const text = await (await chat()).text()
      expect(text).toContain('"type":"error"')
      expect(text).toContain('not allowed in demo mode')
      expect(received).toHaveLength(0)
    }
    finally {
      demoMode = false
    }
  })

  it('ends the stream with an error chunk when the provider drops the connection after some text, and logs no internal error', async () => {
    steps = [(response) => {
      response.setHeader('content-type', 'text/event-stream')
      response.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta: { role: 'assistant', content: 'partial' }, finish_reason: null }] })}\n\n`)
      setTimeout(() => response.destroy(), 50)
    }]
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
    const text = await (await chat()).text()
    expect(text).toContain('partial')
    expect(text).toContain('"type":"error"')
    expect(logged).not.toHaveBeenCalled()
    logged.mockRestore()
  })

  it('ends the turn with an error when the provider never answers', async () => {
    open.app.get(AssistantService).firstAnswerTimeoutMs = 200
    steps = [() => {}]
    const text = await (await chat()).text()
    expect(text).toContain('"type":"error"')
    expect(text).toContain('did not answer')
    await vi.waitFor(() => expect(providerClosed).toBe(true))
  })

  it('ends the turn with an error when the provider answers its head but sends nothing', async () => {
    open.app.get(AssistantService).firstAnswerTimeoutMs = 200
    steps = [(response) => {
      response.setHeader('content-type', 'text/event-stream')
      response.flushHeaders()
    }]
    const text = await (await chat()).text()
    expect(text).toContain('"type":"error"')
    expect(text).toContain('did not answer')
  })

  it('refuses a body that is not a conversation', async () => {
    expect((await chat([])).status).toBe(400)
    expect((await chat('nope')).status).toBe(400)
    expect((await open.postJson('/api/assistant/chat', {})).status).toBe(400)
    expect(received).toEqual([])
  })

  describe('the size of a body', () => {
    const textOf = (bytes: number) => 'x'.repeat(bytes)

    it('accepts a conversation larger than the regular JSON limit', async () => {
      const response = await chat(user(textOf(JSON_BODY_BYTES * 2)))
      expect(response.status).toBe(200)
      expect(await response.text()).toContain('hello')
    })

    it('answers 413 to a conversation larger than its own limit', async () => {
      expect((await chat(user(textOf(ASSISTANT_CHAT_BODY_BYTES)))).status).toBe(413)
      expect(received).toEqual([])
    })

    it('keeps the connection test at the regular JSON limit', async () => {
      expect((await open.postJson('/api/assistant/test', { pad: textOf(JSON_BODY_BYTES) })).status).toBe(413)
    })
  })

  it('refuses with a 404 while the Assistant is off, and works with the MCP Server off', async () => {
    expect((await chat()).status).toBe(200)
    configured = { ...configured, model: null }
    expect((await chat()).status).toBe(404)
  })

  it('is an admin route: the password and the cross-site guard apply', async () => {
    expect((await chat(user('hi'), locked)).status).toBe(401)
    expect((await chat(user('hi'), locked, { headers: { authorization: `Bearer ${PASSWORD}` } })).status).toBe(200)
    expect((await chat(user('hi'), open, { headers: { 'sec-fetch-site': 'cross-site' } })).status).toBe(403)
  })
})
