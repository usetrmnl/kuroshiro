import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { HttpTestApp } from '../../test/httpApp.js'
import { Buffer } from 'node:buffer'
import { createServer } from 'node:http'
import { ConfigService } from '@nestjs/config'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { McpToolsService } from '../../mcp/mcp-tools.service.js'
import { InstanceSettingsService } from '../../settings/instance-settings.service.js'
import { createHttpTestApp } from '../../test/httpApp.js'
import { AssistantController } from '../assistant.controller.js'
import { AssistantService } from '../assistant.service.js'

const PASSWORD = 'correct horse'

interface Received {
  method: string
  url: string
  authorization: string | undefined
  body: { model?: string, tools?: unknown[] } | null
}

/** The provider the Assistant talks to, faked: `handle` answers each request and every one is recorded. */
describe('the Assistant routes', () => {
  let provider: Server
  let baseUrl: string
  let received: Received[]
  let handle: (request: Received, response: ServerResponse) => void
  let configured: { baseUrl: string | null, model: string | null, apiKey: string | null }
  let open: HttpTestApp
  let locked: HttpTestApp
  let demoMode = false

  const completion = (response: ServerResponse, content = 'ok') => {
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({
      id: 'c1',
      object: 'chat.completion',
      created: 1,
      model: 'm',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }))
  }
  const refuse = (response: ServerResponse, status: number, message: string) => {
    response.statusCode = status
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ error: { message } }))
  }

  beforeAll(async () => {
    provider = createServer((request: IncomingMessage, response: ServerResponse) => {
      const chunks: Buffer[] = []
      request.on('data', chunk => chunks.push(chunk))
      request.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        const record: Received = { method: request.method ?? '', url: request.url ?? '', authorization: request.headers.authorization, body: text ? JSON.parse(text) : null }
        received.push(record)
        handle(record, response)
      })
    })
    await new Promise<void>(resolve => provider.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${(provider.address() as AddressInfo).port}/v1`
    const metadata = {
      controllers: [AssistantController],
      providers: [AssistantService, { provide: McpToolsService, useValue: {} }, { provide: InstanceSettingsService, useValue: { resolveAssistantProvider: async () => configured } }, { provide: ConfigService, useValue: { get: () => demoMode } }],
    }
    open = await createHttpTestApp(metadata as never)
    locked = await createHttpTestApp(metadata as never, PASSWORD)
  })
  beforeEach(() => {
    received = []
    configured = { baseUrl, model: 'llama3', apiKey: 'sk-secret' }
    handle = (_request, response) => completion(response)
  })
  afterAll(async () => {
    await open.app.close()
    await locked.app.close()
    await new Promise(resolve => provider.close(resolve))
  })

  const test = (http = open) => http.postJson('/api/assistant/test', {})

  describe('in demo mode', () => {
    beforeEach(() => {
      demoMode = true
    })
    afterAll(() => {
      demoMode = false
    })

    it('never connects to a private address: refused from the test, no names from the suggestions', async () => {
      for (const host of ['127.0.0.1', 'localhost', '10.0.0.5', '169.254.169.254']) {
        configured.baseUrl = host === '127.0.0.1' ? baseUrl : `http://${host}:${new URL(baseUrl).port}/v1`
        const answer = await (await test()).json() as { result: string, message: string }
        expect(answer.result).toBe('refused')
        expect(answer.message).toContain('not allowed in demo mode')
        expect(await (await open.request('/api/assistant/models')).json()).toEqual({ models: [] })
      }
      expect(received).toHaveLength(0)
    })
  })

  describe('model suggestions', () => {
    it('answers the names the provider lists, asked with the saved key', async () => {
      handle = (_request, response) => {
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify({ data: [{ id: 'qwen3' }, { id: 'llama3' }, { id: 'llama3' }, { notAModel: true }] }))
      }
      const response = await open.request('/api/assistant/models')
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ models: ['llama3', 'qwen3'] })
      expect(received).toMatchObject([{ method: 'GET', url: '/v1/models', authorization: 'Bearer sk-secret' }])
    })

    it('asks without an Authorization header when no key is in force', async () => {
      configured.apiKey = null
      await open.request('/api/assistant/models')
      expect(received[0]!.authorization).toBeUndefined()
    })

    it('answers an empty list, not an error, for a provider that refuses, has no list or sends nonsense', async () => {
      for (const answer of [
        (response: ServerResponse) => refuse(response, 401, 'bad key'),
        (response: ServerResponse) => refuse(response, 404, 'no such route'),
        (response: ServerResponse) => response.end('<html>not json</html>'),
        (response: ServerResponse) => response.end(JSON.stringify({ data: 'nope' })),
      ]) {
        handle = (_request, response) => answer(response)
        const response = await open.request('/api/assistant/models')
        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({ models: [] })
      }
    })

    it('answers an empty list for a provider that cannot be reached', async () => {
      configured.baseUrl = 'http://127.0.0.1:1/v1'
      const response = await open.request('/api/assistant/models')
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ models: [] })
    })
  })

  describe('the connection test', () => {
    it('works when the provider accepts one request with a tool offered, whether or not the model calls it', async () => {
      const response = await test()
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ result: 'works' })
      expect(received).toHaveLength(1)
      expect(received[0]).toMatchObject({ method: 'POST', url: '/v1/chat/completions', authorization: 'Bearer sk-secret' })
      expect(received[0]!.body).toMatchObject({ model: 'llama3' })
      expect(received[0]!.body!.tools).toHaveLength(1)
    })

    it('sends no token cap, which a reasoning model refuses under the name max_tokens', async () => {
      handle = (request, response) => 'max_tokens' in request.body! || 'max_completion_tokens' in request.body! ? refuse(response, 400, 'unsupported max_tokens') : completion(response)
      expect(await (await test()).json()).toEqual({ result: 'works' })
      expect(received[0]!.body).not.toHaveProperty('max_tokens')
      expect(received[0]!.body).not.toHaveProperty('max_completion_tokens')
    })

    it('says the model rejects tools when the provider refuses the request with a tool but takes it without', async () => {
      handle = (request, response) => request.body?.tools ? refuse(response, 400, 'llama3 does not support tools') : completion(response)
      expect(await (await test()).json()).toEqual({ result: 'noTools' })
      expect(received.map(request => Boolean(request.body?.tools))).toEqual([true, false])
    })

    it('says the provider refused, in its own words, when the request fails with and without a tool', async () => {
      handle = (_request, response) => refuse(response, 401, 'Incorrect API key provided')
      expect(await (await test()).json()).toEqual({ result: 'refused', message: 'Incorrect API key provided' })
    })

    it('does not mistake a rate limit or a server fault for a model that rejects tools, and asks once', async () => {
      for (const status of [429, 500]) {
        received = []
        handle = (_request, response) => refuse(response, status, 'try later')
        expect(await (await test()).json()).toEqual({ result: 'refused', message: 'try later' })
        expect(received).toHaveLength(1)
      }
    })

    it('says the provider refused when it answers with something that is not an error object', async () => {
      handle = (_request, response) => {
        response.statusCode = 502
        response.end('Bad gateway')
      }
      const answer = await (await test()).json() as { result: string, message: string }
      expect(answer.result).toBe('refused')
      expect(answer.message).toContain('Bad gateway')
    })

    it('says the provider refused, with the network error as its text, when it cannot be reached', async () => {
      configured.baseUrl = 'http://127.0.0.1:1/v1'
      const answer = await (await test()).json() as { result: string, message: string }
      expect(answer.result).toBe('refused')
      expect(answer.message.length).toBeGreaterThan(0)
    })

    it('never carries the API key in its answer', async () => {
      handle = (_request, response) => refuse(response, 401, 'bad key')
      expect(JSON.stringify(await (await test()).json())).not.toContain('sk-secret')
    })
  })

  describe('while the Assistant is off', () => {
    it('refuses both routes with a 404 when no base URL is in force', async () => {
      configured = { ...configured, baseUrl: null }
      expect((await open.request('/api/assistant/models')).status).toBe(404)
      expect((await test()).status).toBe(404)
      expect(received).toEqual([])
    })

    it('refuses the test with a 404 when no model is in force, and still answers the models to pick one from', async () => {
      configured = { ...configured, model: null }
      handle = (_request, response) => response.end(JSON.stringify({ data: [{ id: 'llama3' }] }))

      expect((await test()).status).toBe(404)
      const models = await open.request('/api/assistant/models')

      expect(models.status).toBe(200)
      expect(await models.json()).toEqual({ models: ['llama3'] })
      expect(received.map(({ method, url }) => `${method} ${url}`)).toEqual(['GET /v1/models'])
    })
  })

  describe('as admin routes', () => {
    it('ask for the admin password', async () => {
      expect((await locked.request('/api/assistant/models')).status).toBe(401)
      expect((await test(locked)).status).toBe(401)
      const headers = { authorization: `Bearer ${PASSWORD}` }
      expect((await locked.request('/api/assistant/models', { headers })).status).toBe(200)
      expect((await locked.postJson('/api/assistant/test', {}, { headers })).status).toBe(200)
    })

    it('refuse a request another site sent through the admin\'s browser', async () => {
      expect((await open.postJson('/api/assistant/test', {}, { headers: { 'sec-fetch-site': 'cross-site' } })).status).toBe(403)
      expect(received).toEqual([])
    })
  })
})
