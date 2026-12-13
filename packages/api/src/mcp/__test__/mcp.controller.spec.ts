import type { HttpTestApp } from '../../test/httpApp.js'
import { Buffer } from 'node:buffer'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Logger } from '@nestjs/common'
import { CONFIGURATION_REDACTION_SENTINEL as SENTINEL } from 'kuroshiro-shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PluginsService } from '../../plugins/plugins.service.js'
import { PluginDraftRenderService } from '../../plugins/services/plugin-draft-render.service.js'
import { PluginPreviewDataService } from '../../plugins/services/plugin-preview-data.service.js'
import { PluginReadsService } from '../../plugins/services/plugin-reads.service.js'
import { InstanceSettingsService } from '../../settings/instance-settings.service.js'
import { createHttpTestApp } from '../../test/httpApp.js'
import { McpToolsService } from '../mcp-tools.service.js'
import { McpController } from '../mcp.controller.js'

const PASSWORD = 'correct horse'
const PLUGIN_ID = '5b0c1c4e-2b0e-4d0e-9c53-0d8d6f3a8b11'
const DATA_SOURCE_ID = '7a7f3b1e-6d0c-4b52-8e0b-1f6a0d3c9a22'

function storedDetail() {
  return {
    id: PLUGIN_ID,
    name: 'Weather',
    kind: 'Poll',
    dataSources: [{ id: DATA_SOURCE_ID, name: 'weather', mode: 'fetch', method: 'GET', url: 'https://example.com', headers: { Authorization: 'Bearer secret-token' } }],
    fieldValues: { api_key: { secret: true, set: true } },
    webhook: { token: 'tok-secret', url: 'http://kuroshiro/api/webhook/tok-secret', mergeStrategy: 'standard', streamLimit: null, payload: null, payloadReceivedAt: null },
  }
}

describe('the MCP Server', () => {
  let enabled = false
  const plugins = {
    build: vi.fn(),
    update: vi.fn(),
    requireWhole: vi.fn(),
  }
  const reads = { list: vi.fn(), detail: vi.fn() }
  const preview = { previewData: vi.fn() }
  const draftRender = { render: vi.fn() }
  let open: HttpTestApp
  let locked: HttpTestApp

  const metadata = () => ({
    controllers: [McpController],
    providers: [
      McpToolsService,
      { provide: InstanceSettingsService, useValue: { resolveMcpEnabled: async () => enabled } },
      { provide: PluginsService, useValue: plugins },
      { provide: PluginReadsService, useValue: reads },
      { provide: PluginPreviewDataService, useValue: preview },
      { provide: PluginDraftRenderService, useValue: draftRender },
    ],
  })

  beforeAll(async () => {
    open = await createHttpTestApp(metadata() as never)
    locked = await createHttpTestApp(metadata() as never, PASSWORD)
  })
  beforeEach(() => {
    enabled = true
    vi.resetAllMocks()
    reads.detail.mockImplementation(async () => storedDetail())
    plugins.requireWhole.mockImplementation(async () => ({ dataSources: [{ id: DATA_SOURCE_ID, headers: { Authorization: 'Bearer secret-token' } }] }))
  })
  afterAll(async () => {
    await open.app.close()
    await locked.app.close()
  })
  const urlOf = (http: HttpTestApp) => new URL(`http://127.0.0.1:${(http.app.getHttpServer().address() as { port: number }).port}/mcp`)

  async function connect(http: HttpTestApp, headers: Record<string, string> = {}): Promise<Client> {
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(new StreamableHTTPClientTransport(urlOf(http), { requestInit: { headers } }))
    return client
  }

  const textOf = (result: Awaited<ReturnType<Client['callTool']>>) => (result.content as Array<{ text: string }>)[0]!.text

  it('answers 404 while the Setting is off', async () => {
    enabled = false
    const response = await open.postJson('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })
    expect(response.status).toBe(404)
  })

  it('lists the six tools when it is on', async () => {
    const client = await connect(open)
    const { tools } = await client.listTools()
    expect(tools.map(tool => tool.name).sort()).toEqual(['create-plugin', 'get-plugin', 'list-plugins', 'preview-plugin-data', 'render-plugin', 'update-plugin'])
    expect(tools.find(tool => tool.name === 'update-plugin')!.description).toMatch(/WHOLE set.*DELETED/)
    expect(client.getInstructions()).toMatch(/half_horizontal/)
    await client.close()
  })

  it('answers 405 to a GET, since no session is kept', async () => {
    expect((await open.request('/mcp')).status).toBe(405)
  })

  it('asks for the admin password, and accepts it as a Bearer token', async () => {
    const response = await locked.postJson('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })
    expect(response.status).toBe(401)

    const client = await connect(locked, { Authorization: `Bearer ${PASSWORD}` })
    expect((await client.listTools()).tools).toHaveLength(6)
    await client.close()
  })

  it('refuses a POST another site sent through the admin\'s browser', async () => {
    const response = await open.postJson('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { headers: { 'sec-fetch-site': 'cross-site' } })
    expect(response.status).toBe(403)
  })

  it('lists Plugins', async () => {
    reads.list.mockResolvedValue([{ id: PLUGIN_ID, name: 'Weather' }])
    const client = await connect(open)
    expect(JSON.parse(textOf(await client.callTool({ name: 'list-plugins', arguments: {} })))).toEqual([{ id: PLUGIN_ID, name: 'Weather' }])
    await client.close()
  })

  it('never answers a stored secret', async () => {
    const client = await connect(open)
    const text = textOf(await client.callTool({ name: 'get-plugin', arguments: { id: PLUGIN_ID } }))
    expect(text).not.toContain('secret-token')
    expect(text).not.toContain('tok-secret')
    const plugin = JSON.parse(text)
    expect(plugin.dataSources[0].headers).toEqual({ Authorization: SENTINEL })
    expect(plugin.webhook.token).toBe(SENTINEL)
    expect(plugin.fieldValues.api_key.value).toBe(SENTINEL)
    await client.close()
  })

  it('keeps every secret when get-plugin\'s answer is written back to update-plugin', async () => {
    const client = await connect(open)
    const { id, dataSources, fieldValues } = JSON.parse(textOf(await client.callTool({ name: 'get-plugin', arguments: { id: PLUGIN_ID } })))
    await client.callTool({ name: 'update-plugin', arguments: { id, dataSources, fieldValues: { api_key: fieldValues.api_key.value } } })

    expect(plugins.update).toHaveBeenCalledOnce()
    const [, dto] = plugins.update.mock.calls[0]!
    expect(dto.dataSources[0].headers).toEqual({ Authorization: 'Bearer secret-token' })
    expect(dto).not.toHaveProperty('fieldValues.api_key')
    await client.close()
  })

  it('passes the Data Source list on as the whole set, so one left out is deleted by the service', async () => {
    const client = await connect(open)
    await client.callTool({ name: 'update-plugin', arguments: { id: PLUGIN_ID, dataSources: [], name: ' Renamed ' } })

    const [id, dto] = plugins.update.mock.calls[0]!
    expect(id).toBe(PLUGIN_ID)
    expect(dto.dataSources).toEqual([])
    expect(dto.name).toBe('Renamed')
    expect(dto).not.toHaveProperty('templates')
    await client.close()
  })

  it('answers a refusal as a tool error carrying the admin API\'s error', async () => {
    const client = await connect(open)
    const result = await client.callTool({ name: 'update-plugin', arguments: { id: PLUGIN_ID, name: '   ' } })
    expect(result.isError).toBe(true)
    expect(JSON.parse(textOf(result))).toMatchObject({ statusCode: 400, code: 'validation' })
    expect(plugins.update).not.toHaveBeenCalled()
    await client.close()
  })

  it('answers an unexpected error with a fixed sentence and logs the error', async () => {
    reads.list.mockRejectedValue(new Error('connect ECONNREFUSED postgres://user:pw@db'))
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
    const client = await connect(open)
    const result = await client.callTool({ name: 'list-plugins', arguments: {} })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('failed on the server')
    expect(textOf(result)).not.toContain('ECONNREFUSED')
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('ECONNREFUSED'), expect.any(String))
    logged.mockRestore()
    await client.close()
  })

  it('creates a Poll and a Webhook Plugin through the service', async () => {
    plugins.build.mockResolvedValue(PLUGIN_ID)
    const client = await connect(open)
    await client.callTool({ name: 'create-plugin', arguments: { kind: 'Poll', name: 'New' } })
    await client.callTool({ name: 'create-plugin', arguments: { kind: 'Webhook', name: 'Hook', mergeStrategy: 'standard' } })

    expect(plugins.build.mock.calls.map(([dto]) => dto)).toMatchObject([{ kind: 'Poll', name: 'New' }, { kind: 'Webhook', name: 'Hook', mergeStrategy: 'standard' }])
    await client.close()
  })

  it('previews a stored Plugin without a Device, and a draft with the stored header restored', async () => {
    preview.previewData.mockResolvedValue({ context: {}, names: [], fetchedAt: 'now', webhookPayloadReceivedAt: null })
    const client = await connect(open)
    await client.callTool({ name: 'preview-plugin-data', arguments: { id: PLUGIN_ID } })
    await client.callTool({ name: 'preview-plugin-data', arguments: { id: PLUGIN_ID, dataSources: [{ id: DATA_SOURCE_ID, name: 'weather', mode: 'fetch', url: 'https://example.com', headers: { Authorization: SENTINEL } }] } })

    expect(preview.previewData.mock.calls[0]).toMatchObject([PLUGIN_ID, { deviceId: null }])
    expect(preview.previewData.mock.calls[1]![1].dataSources[0].headers).toEqual({ Authorization: 'Bearer secret-token' })
    await client.close()
  })

  it('answers a Template that fails as the Liquid error text', async () => {
    draftRender.render.mockResolvedValue({ kind: 'error', problem: { message: 'unexpected token', line: 3 } })
    const client = await connect(open)
    const result = await client.callTool({ name: 'render-plugin', arguments: { id: PLUGIN_ID, templates: [{ size: 'full', liquidMarkup: '{% if %}' }] } })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe('unexpected token (line 3)')
    expect(plugins.update).not.toHaveBeenCalled()
    expect(draftRender.render.mock.calls[0]![1]).toMatchObject({ size: 'full', templates: [{ size: 'full', liquidMarkup: '{% if %}' }] })
    await client.close()
  })

  it('answers a render as a PNG, for the named Device and Template size', async () => {
    draftRender.render.mockResolvedValue({ kind: 'image', png: Buffer.from('png-bytes') })
    const device = '0f7c2b1e-6d0c-4b52-8e0b-1f6a0d3c9a33'
    const client = await connect(open)
    const result = await client.callTool({ name: 'render-plugin', arguments: { id: PLUGIN_ID, size: 'quadrant', deviceId: device } })

    expect(result.content).toEqual([{ type: 'image', data: Buffer.from('png-bytes').toString('base64'), mimeType: 'image/png' }])
    expect(draftRender.render.mock.calls[0]).toMatchObject([PLUGIN_ID, { size: 'quadrant', deviceId: device }])
    await client.close()
  })

  it('renders a draft with the stored header and Field Value behind each sentinel, and saves nothing', async () => {
    draftRender.render.mockResolvedValue({ kind: 'image', png: Buffer.from('x') })
    const client = await connect(open)
    await client.callTool({ name: 'render-plugin', arguments: { id: PLUGIN_ID, dataSources: [{ id: DATA_SOURCE_ID, name: 'weather', mode: 'fetch', url: 'https://example.com', headers: { Authorization: SENTINEL } }], fieldValues: { api_key: SENTINEL, city: 'Oslo' } } })

    const [, input] = draftRender.render.mock.calls[0]!
    expect(input.dataSources[0].headers).toEqual({ Authorization: 'Bearer secret-token' })
    expect(input.fieldValues).toEqual({ city: 'Oslo' })
    expect(input.size).toBe('full')
    expect(plugins.update).not.toHaveBeenCalled()
    expect(plugins.build).not.toHaveBeenCalled()
    await client.close()
  })
})
