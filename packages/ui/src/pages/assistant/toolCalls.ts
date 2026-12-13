import type { DynamicToolUIPart, ToolUIPart, UIMessage } from 'ai'
import { getToolName, isToolUIPart } from 'ai'
import { pluginPath } from '@/pages/plugins/pluginPaths'

export type ToolCallPart = ToolUIPart | DynamicToolUIPart

export interface ToolCallStory {
  state: 'running' | 'done' | 'failed' | 'stopped'
  /** What the call does, did or could not do. With a `plugin`, its name follows: "Created", "Could not render". */
  words: string
  /** The Plugin the call touched. Without `to` it has no page yet. */
  plugin?: { name: string, to?: string }
  /** Why a call failed, in the tool's or Liquid's own words. */
  detail?: string
  /** The address of the PNG a render answered. */
  image?: string
}

type Wording = Record<ToolCallStory['state'], string>

/** The tools that work on one Plugin, each worded so that the Plugin's name follows. */
const ON_A_PLUGIN: Record<string, Wording> = {
  'get-plugin': { running: 'Reading', done: 'Read', failed: 'Could not read', stopped: 'Stopped while reading' },
  'create-plugin': { running: 'Creating', done: 'Created', failed: 'Could not create', stopped: 'Stopped while creating' },
  'update-plugin': { running: 'Changing', done: 'Changed', failed: 'Could not change', stopped: 'Stopped while changing' },
  'preview-plugin-data': { running: 'Reading the data of', done: 'Read the data of', failed: 'Could not read the data of', stopped: 'Stopped while reading the data of' },
  'render-plugin': { running: 'Rendering', done: 'Rendered', failed: 'Could not render', stopped: 'Stopped while rendering' },
}

const LISTING: Wording = { running: 'Listing the Plugins', done: 'Listed the Plugins', failed: 'Could not list the Plugins', stopped: 'Stopped while listing the Plugins' }

const unknownTool = (tool: string): Wording => ({ running: `Calling ${tool}`, done: `Called ${tool}`, failed: `${tool} failed`, stopped: `Stopped while calling ${tool}` })

const UNNAMED_PLUGIN = 'this Plugin'

/** The tools whose `name` input is the Plugin's own name. The data preview and the render take an instance name override there. */
const TOOLS_NAMING_THEIR_PLUGIN = new Set(['create-plugin', 'update-plugin'])

type Fields = Record<string, unknown>

const fieldsOf = (value: unknown): Fields => typeof value === 'object' && value !== null ? value as Fields : {}

const textOf = (value: unknown) => typeof value === 'string' && value ? value : undefined

/** Every tool call of a conversation, in the order they were made. */
export function toolCallsIn(messages: UIMessage[]): ToolCallPart[] {
  return messages.flatMap(message => message.parts.filter(isToolUIPart))
}

/** The Plugins the tools have named so far, by id: a later call has only the id to go by. */
export function pluginNamesIn(calls: ToolCallPart[]): Map<string, string> {
  const named = calls
    .flatMap(call => Array.isArray(call.output) ? call.output : [call.output])
    .map(fieldsOf)
    .flatMap(({ id, name }) => textOf(id) && textOf(name) ? [[id, name] as [string, string]] : [])
  return new Map(named)
}

/** The conversation as it is posted: without the image of each render, which the API does not read. */
export function withoutRenderImages(messages: UIMessage[]): UIMessage[] {
  return messages.map(message => ({
    ...message,
    parts: message.parts.map(part => isToolUIPart(part) && renderedImageOf(part)
      ? { ...part, output: { render: 'image' } } as typeof part
      : part),
  }))
}

interface RenderedImage { base64: string, mediaType: string }

function renderedImageOf(call: ToolCallPart): RenderedImage | undefined {
  const output = fieldsOf(call.output)
  const base64 = output.render === 'image' ? textOf(output.image) : undefined
  return base64 ? { base64, mediaType: textOf(output.mediaType) ?? 'image/png' } : undefined
}

const addressOf = ({ base64, mediaType }: RenderedImage) => `data:${mediaType};base64,${base64}`

function uncachedAddressOf(call: ToolCallPart) {
  const image = renderedImageOf(call)
  return image && addressOf(image)
}

/**
 * The address of the image each render answered, built once per tool call and kept for as long as the call holds
 * that image: an address is megabytes of text, and a conversation tells every one of its calls again with each
 * streamed chunk.
 */
export function keptRenderImages() {
  const kept = new Map<string, { base64: string, address: string }>()
  return {
    of(call: ToolCallPart): string | undefined {
      const image = renderedImageOf(call)
      if (!image)
        return undefined
      const held = kept.get(call.toolCallId)
      if (held?.base64 === image.base64)
        return held.address
      const address = addressOf(image)
      kept.set(call.toolCallId, { base64: image.base64, address })
      return address
    },
    forget: () => kept.clear(),
  }
}

function stateOf(call: ToolCallPart, output: Fields, turnRunning: boolean): ToolCallStory['state'] {
  if (call.state === 'output-error' || output.render === 'liquid-error')
    return 'failed'
  if (call.state === 'output-available')
    return 'done'
  return turnRunning ? 'running' : 'stopped'
}

function pluginOf(tool: string, input: Fields, output: Fields, names: Map<string, string>): ToolCallStory['plugin'] {
  const id = textOf(input.id) ?? textOf(output.id)
  const givenName = TOOLS_NAMING_THEIR_PLUGIN.has(tool) ? textOf(input.name) : undefined
  const name = (id && names.get(id)) ?? textOf(output.name) ?? givenName ?? UNNAMED_PLUGIN
  return id ? { name, to: pluginPath(id) } : { name }
}

/**
 * One tool call as the conversation tells it. `names` is {@link pluginNamesIn} of the whole conversation, and
 * `imageOf` gives a render's image where the conversation keeps them.
 * A call without an answer is running only while its turn is: a turn that was stopped or failed leaves it without one.
 * It says "stopped while", not "did not": the server may have finished what it had begun.
 */
export function toolCallStory(call: ToolCallPart, names: Map<string, string>, turnRunning: boolean, imageOf = uncachedAddressOf): ToolCallStory {
  const tool = getToolName(call)
  const input = fieldsOf(call.input)
  const output = fieldsOf(call.output)
  const state = stateOf(call, output, turnRunning)
  const onAPlugin = ON_A_PLUGIN[tool]
  const wording = onAPlugin ?? (tool === 'list-plugins' ? LISTING : unknownTool(tool))
  const detail = call.errorText ?? (output.render === 'liquid-error' ? textOf(output.text) : undefined)
  const image = imageOf(call)
  return {
    state,
    words: wording[state],
    ...(onAPlugin ? { plugin: pluginOf(tool, input, output, names) } : {}),
    ...(detail ? { detail } : {}),
    ...(image ? { image } : {}),
  }
}

/**
 * Whether the turn that failed can be asked again as it was: only while it made no tool call. Asking again
 * runs the turn from its start, and a call it had made, such as creating a Plugin, would be made a second time.
 */
export function repeatable(messages: UIMessage[]): boolean {
  const last = messages.at(-1)
  return last !== undefined && (last.role === 'user' || !last.parts.some(isToolUIPart))
}
