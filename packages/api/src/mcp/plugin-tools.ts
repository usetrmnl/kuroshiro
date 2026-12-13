import type { Buffer } from 'node:buffer'
import type { DraftRender } from '../plugins/services/plugin-draft-render.service.js'
import type { McpToolsService } from './mcp-tools.service.js'
import { Logger } from '@nestjs/common'
import { DATA_SOURCE_METHODS, DATA_SOURCE_MODES, MERGE_STRATEGIES, PLUGIN_KINDS, REFRESH_INTERVAL_BOUNDS, TEMPLATE_SIZES } from 'kuroshiro-shared'
import { z } from 'zod'
import { toApiError } from '../errors/api-exception.filter.js'

export const PLUGIN_TOOL_INSTRUCTIONS = `Kuroshiro is a self-hosted server that renders TRMNL e-ink screens from Plugins. These tools read and change Plugins.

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

/** What a tool did, before a transport (MCP, or the Assistant's chat) words it for its own reader. */
export type ToolOutcome
  = | { kind: 'json', value: unknown }
    /** A refusal the admin API would answer with its error envelope. */
    | { kind: 'refusal', value: unknown }
    /** An unexpected error: only a fixed sentence leaves the server; the error itself is in the log. */
    | { kind: 'failure', text: string }
    | { kind: 'image', png: Buffer }
    | { kind: 'liquid-error', text: string }

export interface PluginToolDefinition {
  name: string
  description: string
  inputSchema?: z.ZodRawShape
  annotations?: { readOnlyHint?: boolean, destructiveHint?: boolean, idempotentHint?: boolean }
  // Each tool's handler types its own input; the transports hand over what the schema parsed.
  // eslint-disable-next-line ts/no-explicit-any
  run: (input: any) => Promise<ToolOutcome>
}

async function run(work: () => Promise<unknown>): Promise<ToolOutcome> {
  try {
    return { kind: 'json', value: await work() }
  }
  catch (error) {
    return refusal(error)
  }
}

const TOOL_FAILURE_TEXT = 'The tool failed on the server. Nothing more is known to you; the cause is in the server log.'

const logger = new Logger('PluginTools')

/**
 * A refusal the admin API would answer with its error envelope, as an outcome the model can read and act on.
 * Anything else may carry a connection string or a path: it is logged and answered as a fixed sentence.
 */
function refusal(error: unknown): ToolOutcome {
  const apiError = toApiError(error)
  if (!apiError) {
    logger.error(`A tool failed: ${error instanceof Error ? error.message : String(error)}`, error instanceof Error ? error.stack : undefined)
    return { kind: 'failure', text: TOOL_FAILURE_TEXT }
  }
  return { kind: 'refusal', value: apiError }
}

/** A render as the model is told of it: the PNG, or the Liquid error as text. */
async function runRender(work: () => Promise<DraftRender>): Promise<ToolOutcome> {
  try {
    const render = await work()
    if (render.kind === 'image')
      return { kind: 'image', png: render.png }
    const { message, line } = render.problem
    return { kind: 'liquid-error', text: line === null ? message : `${message} (line ${line})` }
  }
  catch (error) {
    return refusal(error)
  }
}

/** The six Plugin tools (ADR-0080, ADR-0081): one definition serves the MCP Server and the Assistant. */
export function pluginToolDefinitions(tools: McpToolsService): PluginToolDefinition[] {
  return [
    {
      name: 'list-plugins',
      description: 'List every Plugin: id, name, kind, the Devices it is assigned to and whether it needs values. Read one with get-plugin.',
      annotations: { readOnlyHint: true },
      run: () => run(() => tools.listPlugins()),
    },
    {
      name: 'get-plugin',
      description: 'Read a Plugin whole: Templates, Data Sources, Plugin Fields, Field Values, settings and assignments. Secrets are shown as "__KUROSHIRO_REDACTED__".',
      inputSchema: { id: z.string().describe('The Plugin id from list-plugins.') },
      annotations: { readOnlyHint: true },
      run: ({ id }) => run(() => tools.getPlugin(id)),
    },
    {
      name: 'create-plugin',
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
      run: input => run(() => tools.createPlugin(input)),
    },
    {
      name: 'update-plugin',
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
      run: ({ id, ...patch }) => run(() => tools.updatePlugin(id, patch)),
    },
    {
      name: 'preview-plugin-data',
      description: 'Show what a Template can read: the Plugin\'s Field Values, the data its Data Sources answer (fetched now) or its Webhook Payload, the Device Sensors and the trmnl object. Without a draft it answers for the stored Plugin; send dataSources or fieldValues to try a change before saving it. Stores nothing.',
      inputSchema: {
        id: z.string().describe('The Plugin id.'),
        deviceId: z.string().nullable().optional().describe('A Device id, for its Sensors and trmnl.device; null or left out for none.'),
        name: z.string().optional().describe('For trmnl.plugin_settings.instance_name.'),
        dataSources: z.array(dataSourceSchema).optional().describe('A draft of the whole set of Data Sources. Poll only.'),
        fieldValues: fieldValuesSchema.optional(),
      },
      annotations: { readOnlyHint: true },
      run: ({ id, ...draft }) => run(() => tools.previewPluginData(id, draft)),
    },
    {
      name: 'render-plugin',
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
      run: ({ id, ...draft }) => runRender(() => tools.renderPlugin(id, draft)),
    },
  ]
}
