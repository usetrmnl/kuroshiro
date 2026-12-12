import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { DraftRender } from '../plugins/services/plugin-draft-render.service.js'
import type { McpToolsService } from './mcp-tools.service.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { DATA_SOURCE_METHODS, DATA_SOURCE_MODES, MERGE_STRATEGIES, PLUGIN_KINDS, REFRESH_INTERVAL_BOUNDS, TEMPLATE_SIZES } from 'kuroshiro-shared'
import { z } from 'zod'
import { toApiError } from '../errors/api-exception.filter.js'

const MCP_INSTRUCTIONS = `Kuroshiro is a self-hosted server that renders TRMNL e-ink screens from Plugins. These tools read and change Plugins.

Workflow: read the Plugin (list-plugins, get-plugin), look at the data its Templates can read (preview-plugin-data), change it (update-plugin), then read it again (get-plugin) to confirm. Preview the data before writing a Template, so it names what exists.

Render before you save: render-plugin draws a draft (Templates, Data Sources and Field Values you have not saved) as the Device would show it, as a PNG, or answers the Liquid error. Write the draft, render it, look at the image, fix it, and only then save it with update-plugin. A saved change reaches the Devices at their next render.

A Plugin has Liquid Templates in four sizes: full, half_horizontal, half_vertical and quadrant. A Plugin always has a full Template; a smaller one is used when the Plugin shares a screen. Templates use TRMNL's framework, documented at https://trmnl.com/framework

Rules:
- update-plugin takes a partial body: a key left out keeps what is stored. But each list you send is the whole set. A Data Source (or Template, or Plugin Field) left out of its list is deleted, so send every Data Source you want to keep, each with its id.
- Secrets are never shown. Data Source header values, password Field Values and the Webhook Token (and so the Webhook URL) come back as "__KUROSHIRO_REDACTED__". Writing that value back keeps the stored one, so a get-plugin answer can be edited and sent to update-plugin as it is.
- A saved change reaches every Device the Plugin is assigned to at its next render. Nothing here deletes a Plugin or changes Screens, Assignments or Devices.`

const templateSchema = z.object({
  size: z.enum(TEMPLATE_SIZES),
  liquidMarkup: z.string().describe('The Liquid and HTML of the Template.'),
}).strict()

const dataSourceSchema = z.object({
  id: z.string().optional().describe('The id of a stored Data Source, to update it in place. Without one, a new Data Source is created.'),
  name: z.string().describe('The name a Template reads the data by.'),
  mode: z.enum(DATA_SOURCE_MODES).describe('"fetch" requests a URL; "literal" holds a value in literalValue.'),
  method: z.enum(DATA_SOURCE_METHODS).optional(),
  url: z.string().optional().describe('http or https. Fetch mode only.'),
  headers: z.record(z.string(), z.string()).optional().describe('Fetch mode only. A value of "__KUROSHIRO_REDACTED__" keeps the stored value.'),
  body: z.record(z.string(), z.unknown()).optional(),
  transformJs: z.string().nullable().optional().describe('JavaScript that reshapes the data on the server, or null.'),
  literalValue: z.unknown().optional().describe('Literal mode only.'),
}).strict()

const fieldValuesSchema = z.record(z.string(), z.string().nullable()).describe('By Plugin Field keyname. null or an empty string clears a value; a keyname left out keeps its stored value.')

const fieldSchema = z.object({
  keyname: z.string(),
  name: z.string(),
  fieldType: z.string().optional(),
  description: z.string().optional(),
  defaultValue: z.string().optional(),
  options: z.array(z.object({ label: z.string(), value: z.string() }).strict()).nullable().optional(),
  required: z.boolean().optional(),
  order: z.number().int().optional(),
  attributes: z.record(z.string(), z.unknown()).optional(),
}).strict()

const answer = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] })

/** A refusal the admin API would answer with its error envelope, as a tool error the model can read and act on. */
function refusal(error: unknown): CallToolResult {
  const apiError = toApiError(error)
  if (!apiError)
    throw error
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(apiError, null, 2) }] }
}

async function run(work: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return answer(await work())
  }
  catch (error) {
    return refusal(error)
  }
}

/** A render as the model reads it: the PNG, or the Liquid error as text. */
async function runRender(work: () => Promise<DraftRender>): Promise<CallToolResult> {
  try {
    const render = await work()
    if (render.kind === 'image')
      return { content: [{ type: 'image', data: render.png.toString('base64'), mimeType: 'image/png' }] }
    const { message, line } = render.problem
    return { isError: true, content: [{ type: 'text', text: line === null ? message : `${message} (line ${line})` }] }
  }
  catch (error) {
    return refusal(error)
  }
}

/** One MCP server per request (stateless, ADR-0080): nothing is kept between calls. */
export function createMcpServer(tools: McpToolsService, version: string): McpServer {
  const server = new McpServer({ name: 'kuroshiro', version }, { instructions: MCP_INSTRUCTIONS })

  server.registerTool('list-plugins', {
    description: 'List every Plugin: id, name, kind, the Devices it is assigned to and whether it needs values. Read one with get-plugin.',
    annotations: { readOnlyHint: true },
  }, () => run(() => tools.listPlugins()))

  server.registerTool('get-plugin', {
    description: 'Read a Plugin whole: Templates, Data Sources, Plugin Fields, Field Values, settings and assignments. Secrets are shown as "__KUROSHIRO_REDACTED__".',
    inputSchema: { id: z.string().describe('The Plugin id from list-plugins.') },
    annotations: { readOnlyHint: true },
  }, ({ id }) => run(() => tools.getPlugin(id)))

  server.registerTool('create-plugin', {
    description: 'Create a Plugin of kind Poll (fetches its Data Sources on a refresh interval) or Webhook (receives a payload pushed to its Webhook URL). It starts with one starter full Template and is assigned to no Device; change it with update-plugin.',
    inputSchema: {
      kind: z.enum(PLUGIN_KINDS),
      name: z.string().describe('Not empty.'),
      mergeStrategy: z.enum(MERGE_STRATEGIES).optional().describe('Webhook only, and required there: how a new payload joins the stored one.'),
      streamLimit: z.number().int().min(1).optional().describe('Webhook only: required with mergeStrategy "stream", refused with any other.'),
      dither: z.boolean().optional().describe('Defaults to true.'),
      noScreenPadding: z.boolean().optional(),
      darkMode: z.boolean().optional(),
    },
  }, input => run(() => tools.createPlugin(input)))

  server.registerTool('update-plugin', {
    description: 'Change a Plugin. A key left out keeps what is stored, but each list is the WHOLE set: a Data Source, Template or Plugin Field left out of its list is DELETED. Send every Data Source you want to keep, each with its id, as get-plugin shows it. "__KUROSHIRO_REDACTED__" written as a header value or Field Value keeps the stored one. A saved change reaches the assigned Devices at their next render.',
    inputSchema: {
      id: z.string().describe('The Plugin id.'),
      name: z.string().optional(),
      description: z.string().nullable().optional(),
      refreshInterval: z.number().int().min(REFRESH_INTERVAL_BOUNDS.min).max(REFRESH_INTERVAL_BOUNDS.max).optional().describe('Minutes. Poll only.'),
      frameworkVersion: z.string().nullable().optional().describe('An exact X.Y.Z, or null for the Instance pin.'),
      dither: z.boolean().optional(),
      noScreenPadding: z.boolean().optional(),
      darkMode: z.boolean().optional(),
      templates: z.array(templateSchema).optional().describe('The whole set; always include size "full".'),
      dataSources: z.array(dataSourceSchema).optional().describe('The whole set: one left out is deleted. Poll only.'),
      fields: z.array(fieldSchema).optional().describe('The whole set of Plugin Fields, matched by keyname.'),
      fieldValues: fieldValuesSchema.optional(),
    },
    annotations: { destructiveHint: true, idempotentHint: true },
  }, ({ id, ...patch }) => run(() => tools.updatePlugin(id, patch)))

  server.registerTool('preview-plugin-data', {
    description: 'Show what a Template can read: the Plugin\'s Field Values, the data its Data Sources answer (fetched now) or its Webhook Payload, the Device Sensors and the trmnl object. Without a draft it answers for the stored Plugin; send dataSources or fieldValues to try a change before saving it. Stores nothing.',
    inputSchema: {
      id: z.string().describe('The Plugin id.'),
      deviceId: z.string().nullable().optional().describe('A Device id, for its Sensors and trmnl.device; null or left out for none.'),
      name: z.string().optional().describe('For trmnl.plugin_settings.instance_name.'),
      dataSources: z.array(dataSourceSchema).optional().describe('A draft of the whole set of Data Sources. Poll only.'),
      fieldValues: fieldValuesSchema.optional(),
    },
    annotations: { readOnlyHint: true },
  }, ({ id, ...draft }) => run(() => tools.previewPluginData(id, draft)))

  server.registerTool('render-plugin', {
    description: 'Render a Plugin to the image a Device would receive: the Device Model\'s size, dithered and in its Palette, with its Sensors in the context, or the default Device Model with no Device. Send templates, dataSources or fieldValues to render a draft; what is left out is read from the stored Plugin. Answers the Liquid error as text when a Template fails. Stores nothing. Poll data is fetched now.',
    inputSchema: {
      id: z.string().describe('The Plugin id.'),
      size: z.enum(TEMPLATE_SIZES).default('full').describe('The Template size to render; the full Template is used when the Plugin has none of this size.'),
      deviceId: z.string().nullable().optional().describe('A Device id: its Device Model, Palette, Sensors and trmnl.device. null or left out for the default Device Model.'),
      name: z.string().optional().describe('For trmnl.plugin_settings.instance_name.'),
      templates: z.array(templateSchema).optional().describe('A draft of the whole set of Templates, as update-plugin takes it.'),
      dataSources: z.array(dataSourceSchema).optional().describe('A draft of the whole set of Data Sources. Poll only.'),
      fieldValues: fieldValuesSchema.optional(),
    },
    annotations: { readOnlyHint: true },
  }, ({ id, ...draft }) => runRender(() => tools.renderPlugin(id, draft)))

  return server
}
